import './env.js'; // zuerst: .env laden, bevor config/web ihre Werte lesen
import {
  ActionRowBuilder, ButtonStyle, ChannelType, Client, Events, GatewayIntentBits, InteractionContextType,
  MessageFlags, ModalBuilder, PermissionFlagsBits, SlashCommandBuilder, TextInputStyle,
} from 'discord.js';
import { GUILD_ID, MANAGER_ID, OG_WEEK, OWNER_ID, ROLES, STAFF, isOgWeek } from './config.js';
import { runSetup } from './setup.js';
import { claimTicket, closeTicket, createTicket, openTicket } from './tickets.js';
import { button, card, em, ephemeral, state, syncEmojis } from './ui.js';
import { acceptCall, onVoiceState, resumeVoice } from './voice.js';
import { startWeb } from './web.js';

if (!process.env.DISCORD_TOKEN) throw new Error('DISCORD_TOKEN fehlt. Lege eine .env nach Vorlage .env.example an.');

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages],
  // Emoji-Uploads hat Discord stark limitiert (teils eine Stunde Sperre): lieber abbrechen als still warten.
  rest: { rejectOnRateLimit: (d) => d.route.includes('/emojis') && Math.max(d.retryAfter, d.sublimitTimeout ?? 0) > 30_000 },
});
client.rest.on('rateLimited', (d) => console.log(`[discord] Rate-Limit ${d.method} ${d.route}: ${Math.ceil(d.retryAfter / 1000)} s warten`));

// ---------- Slash-Commands (nur auf dem Ayvo-Server) ----------
const pingOption = (c) => c.addBooleanOption((o) => o.setName('ping').setDescription('Abonnenten der Rolle benachrichtigen'));
const COMMANDS = [
  // Nur für Leute mit "Server verwalten" sichtbar; ausführen darf ihn zusätzlich nur MANAGER_ID.
  new SlashCommandBuilder().setName('setup').setDescription('Server einrichten (nur Inhaber)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setContexts(InteractionContextType.Guild)
    .addBooleanOption((o) => o.setName('alles_loeschen').setRequired(true)
      .setDescription('True: vorher ALLE Kanäle, Rollen und Emojis löschen. False: nur aktualisieren.')),
  // Sichtbar für alle mit "@everyone erwähnen" (Owner, Discord Manager, Management, Developer).
  pingOption(new SlashCommandBuilder().setName('ankuendigung').setDescription('Ankündigung im Ayvo-Design veröffentlichen')
    .setDefaultMemberPermissions(PermissionFlagsBits.MentionEveryone).setContexts(InteractionContextType.Guild)),
  pingOption(new SlashCommandBuilder().setName('changelog').setDescription('Changelog im Ayvo-Design veröffentlichen')
    .setDefaultMemberPermissions(PermissionFlagsBits.MentionEveryone).setContexts(InteractionContextType.Guild)),
  // Wie /setup alles_loeschen:False: legt neue Kanäle/Rollen aus config.js an, löscht nichts.
  new SlashCommandBuilder().setName('server').setDescription('Server verwalten')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('update').setDescription('Neue Kanäle, Rollen und Panels übernehmen, ohne etwas zu löschen')),
  // Sichtbar für alle mit "Rollen verwalten" (Owner, Discord Manager, Management).
  new SlashCommandBuilder().setName('teamupdate').setDescription('Rolle im Team vergeben und in #team-updates verkünden')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles).setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('user').setDescription('Wer kommt ins Team oder steigt auf?').setRequired(true))
    .addRoleOption((o) => o.setName('role').setDescription('Die neue Rolle').setRequired(true)),
];

client.once(Events.ClientReady, async () => {
  console.log(`Online als ${client.user.tag}`);
  const guild = await client.guilds.fetch(GUILD_ID).catch(() => null);
  if (!guild) {
    console.error(`Bot ist nicht auf dem Server ${GUILD_ID}. Einladen mit:\n` +
      `https://discord.com/oauth2/authorize?client_id=${client.user.id}&scope=bot+applications.commands&permissions=8`);
    return;
  }
  await guild.commands.set(COMMANDS);
  await syncEmojis(guild);
  console.log('Slash-Commands registriert.');
  await resumeVoice(guild);
  ogBackfill(guild).catch(console.error);
  startWeb(client);
});

client.on(Events.VoiceStateUpdate, (oldS, newS) => {
  if (newS.guild.id === GUILD_ID) onVoiceState(oldS, newS).catch(console.error);
});

// OG-Woche: wer in den ersten Tagen schreibt, bekommt die Rolle OG.
client.on(Events.MessageCreate, (msg) => {
  const og = state.roles.og;
  if (msg.guildId !== GUILD_ID || msg.author.bot || !og || !isOgWeek() || !msg.member || msg.member.roles.cache.has(og)) return;
  msg.member.roles.add(og, 'OG-Woche: in den ersten Tagen geschrieben').catch(console.error);
});

// Nachträglich: alle, die seit Beginn der OG-Woche geschrieben haben (auch bevor der Bot lief), bekommen OG.
async function ogBackfill(guild) {
  const og = state.roles.og;
  if (!og || !isOgWeek()) return;
  const from = OG_WEEK.from.getTime();
  const authors = new Set();
  const threads = (await guild.channels.fetchActiveThreads().catch(() => null))?.threads.values() ?? [];
  for (const channel of [...(await guild.channels.fetch()).values(), ...threads]) {
    if (!channel?.isTextBased() || !channel.viewable) continue;
    let before;
    for (;;) { // rückwärts blättern, bis die Nachrichten älter als der Beginn sind
      const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
      if (!batch?.size) break;
      for (const m of batch.values()) if (m.createdTimestamp >= from && !m.author.bot) authors.add(m.author.id);
      if (batch.last().createdTimestamp < from) break;
      before = batch.last().id;
    }
  }
  let given = 0;
  for (const id of authors) {
    const member = await guild.members.fetch(id).catch(() => null);
    if (member && !member.roles.cache.has(og)) given += await member.roles.add(og, 'OG-Woche: nachträglich').then(() => 1, () => 0);
  }
  console.log(`[og] ${authors.size} Schreiber seit ${OG_WEEK.from.toLocaleDateString('de-DE')}, ${given} haben OG neu bekommen.`);
}

// ---------- Ankündigung / Changelog ----------
const field = (id, label, style, required, max, description) => (l) => {
  l.setLabel(label).setTextInputComponent((x) => x.setCustomId(id).setStyle(style).setRequired(required).setMaxLength(max));
  return description ? l.setDescription(description) : l;
};
const announceModal = (ping) => new ModalBuilder().setCustomId(`announce:${ping ? 1 : 0}`).setTitle('Ankündigung').addLabelComponents(
  field('title', 'Titel', TextInputStyle.Short, true, 100),
  field('text', 'Text', TextInputStyle.Paragraph, true, 3000, 'Markdown erlaubt. Emojis z.B. mit :ayvo_neu:'),
);
const CL = [['new', 'Neu', 'neu'], ['improved', 'Verbessert', 'verbessert'], ['fixed', 'Behoben', 'behoben'], ['removed', 'Entfernt', 'entfernt']];
const changelogModal = (ping) => new ModalBuilder().setCustomId(`changelog:${ping ? 1 : 0}`).setTitle('Changelog').addLabelComponents(
  field('version', 'Version', TextInputStyle.Short, true, 30, 'z.B. 1.4.0'),
  ...CL.map(([id, label]) => field(id, label, TextInputStyle.Paragraph, false, 900, 'Ein Punkt pro Zeile')),
);

// Discord ersetzt :name: in Modals nicht, daher eigene Emojis im Text selbst auflösen.
const withEmojis = (s) => s.replace(/(?<!<):(ayvo(?:_[a-z]+)?):/g, (m, n) => (state.emojis[n] ? `<:${n}:${state.emojis[n]}>` : m));

async function publish(i, channelKey, payload, pingKey) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = i.guild.channels.cache.get(state.channels[channelKey]);
  if (pingKey) {
    payload.components[0].addTextDisplayComponents((t) => t.setContent(`<@&${state.roles[pingKey]}>`));
    payload.allowedMentions.roles = [state.roles[pingKey]];
  }
  const msg = await channel.send(payload);
  if (channel.type === ChannelType.GuildAnnouncement) await msg.crosspost().catch(console.error);
  await i.editReply(`${em('erfolg')} Veröffentlicht: ${msg.url}`);
}

const footer = (i) => `${i.user.displayName} · Ayvo Team · <t:${Math.floor(Date.now() / 1000)}:D>`;

function postAnnouncement(i, ping) {
  const title = i.fields.getTextInputValue('title');
  const text = withEmojis(i.fields.getTextInputValue('text'));
  return publish(i, 'news', card({ header: 'ankuendigung', sections: [`## ${title}\n${text}`], footer: footer(i) }), ping && 'pingNews');
}

function postChangelog(i, ping) {
  const version = i.fields.getTextInputValue('version');
  const sections = CL.map(([id, label, icon]) => {
    const lines = i.fields.getTextInputValue(id).split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
    return lines.length && `### ${em(icon)} ${label}\n${lines.map((l) => `- ${withEmojis(l)}`).join('\n')}`;
  }).filter(Boolean);
  if (!sections.length) return i.reply(ephemeral('Bitte mindestens einen Punkt eintragen.'));
  return publish(i, 'changelog', card({
    header: 'changelog',
    sections: [`## ${em('version')} Ayvo ${version}`, ...sections],
    footer: footer(i),
  }), ping && 'pingUpdates');
}

async function postTeamNews(i) {
  const role = i.options.getRole('role');
  const member = i.options.getMember('user');
  if (!member) return i.reply(ephemeral('Diese Person ist nicht auf dem Server.'));
  if (!i.guild.channels.cache.get(state.channels.teamUpdates)) return i.reply(ephemeral('#team-updates gibt es noch nicht. Bitte zuerst /server update ausführen.'));
  // Niemand vergibt über den Bot Rollen, die er selbst nicht vergeben dürfte.
  const allowed = i.user.id === i.guild.ownerId || role.position < i.member.roles.highest.position;
  if (!allowed || role.managed || role.id === i.guild.id || !role.editable) {
    return i.reply(ephemeral(`Die Rolle **${role.name}** kannst du über diesen Befehl nicht vergeben.`));
  }
  const staff = STAFF.map((k) => state.roles[k]);
  const wasTeam = member.roles.cache.some((r) => r.id !== role.id && staff.includes(r.id));
  await member.roles.add(role, `Team-Update durch ${i.user.tag}`);
  const text = wasTeam
    ? `## ${em('verbessert')} Neue Rolle
<@${member.id}> ist ab sofort **${role.name}**. Herzlichen Glückwunsch!`
    : `## ${em('community')} Willkommen im Team
<@${member.id}> verstärkt ab sofort das Ayvo Team als **${role.name}**. Herzlich willkommen!`;
  return publish(i, 'teamUpdates', card({ header: 'team', sections: [text], footer: footer(i), mentions: { users: [member.id] } }));
}

// ---------- Regeln & Rollen ----------
async function acceptRules(i) {
  const role = state.roles.member;
  if (i.member.roles.cache.has(role)) return i.reply(ephemeral(`${em('info')} Du bist bereits freigeschaltet.`));
  await i.member.roles.add(role, 'Regeln akzeptiert');
  await i.reply(ephemeral(`${em('erfolg')} Willkommen! Alle Kanäle sind jetzt freigeschaltet. Schau doch mal in <#${state.channels.general}> vorbei.`));
}

async function toggleRole(i, key) {
  const def = ROLES.find((r) => r.key === key && r.ping); // nur Ping-Rollen sind selbst wählbar
  if (!def) return;
  const id = state.roles[key];
  const has = i.member.roles.cache.has(id);
  await (has ? i.member.roles.remove(id, 'Selbstwahl') : i.member.roles.add(id, 'Selbstwahl'));
  await i.reply(ephemeral(has
    ? `${em('entfernt')} Rolle **${def.name}** entfernt. Du wirst dafür nicht mehr erwähnt.`
    : `${em('erfolg')} Rolle **${def.name}** hinzugefügt. Du wirst ab jetzt dafür erwähnt.`));
}

// ---------- Setup ----------
async function serverUpdate(i) {
  if (![MANAGER_ID, OWNER_ID].includes(i.user.id)) return i.reply(ephemeral('Dieser Befehl ist nur für Owner und Discord Manager.'));
  await syncEmojis(i.guild);
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  return finishSetup(i, false);
}

async function setupCommand(i) {
  if (i.user.id !== MANAGER_ID) return i.reply(ephemeral('Dieser Befehl ist nicht verfügbar.'));
  await syncEmojis(i.guild); // Emojis können seit dem letzten Lauf gelöscht worden sein
  if (!i.options.getBoolean('alles_loeschen')) {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    return finishSetup(i, false);
  }
  // Löschen ist unwiderruflich: erst bestätigen lassen.
  const count = i.guild.channels.cache.filter((c) => !c.isThread()).size;
  await i.reply({
    ...ephemeral(`${em('warnung')} **Achtung:** Alle ${count} Kanäle und Kategorien dieses Servers werden **unwiderruflich gelöscht**, ` +
      'inklusive Nachrichtenverlauf und Tickets. Außerdem werden **alle Rollen und Emojis gelöscht**: Alle Mitglieder verlieren ihre Rollen ' +
      'und müssen die Regeln neu bestätigen. Danach baut der Bot den Server neu auf und vergibt Owner und Discord Manager wieder.'),
    components: [new ActionRowBuilder().addComponents(
      button('setup:wipe', 'Alles löschen und neu aufsetzen', 'warnung', ButtonStyle.Danger),
      button('setup:cancel', 'Abbrechen', 'fehler'),
    )],
  });
}

async function setupButton(i, action) {
  if (i.user.id !== MANAGER_ID) return i.reply(ephemeral('Dieser Befehl ist nicht verfügbar.'));
  if (action !== 'wipe') return i.update({ content: 'Abgebrochen. Es wurde nichts geändert.', components: [] });
  await i.update({ content: `${em('einstellungen')} Server wird neu aufgesetzt. Da dieser Kanal gelöscht wird, kommt das Ergebnis per DM.`, components: [] });
  return finishSetup(i, true);
}

async function finishSetup(i, wipe) {
  let report;
  try {
    const notes = await runSetup(i.guild, { wipe });
    await ogBackfill(i.guild).catch(console.error); // die Rolle OG kann gerade erst entstanden sein
    report = `${em('erfolg')} Setup abgeschlossen.` + (notes.length ? `\n\n**Hinweise:**\n${notes.map((n) => `- ${n}`).join('\n')}` : '');
  } catch (err) {
    console.error(err);
    report = `Setup abgebrochen: ${err.message}` + (err.code === 50013
      ? '\n\nUrsache: fehlende Rechte. Die Bot-Rolle muss ganz oben stehen und Administrator haben.' : '');
  }
  // Der Kanal mit der Antwort kann gelöscht sein: dann per DM, und wenn DMs blockiert sind, in #team-chat.
  const toTeam = () => i.guild.channels.cache.get(state.channels.teamChat)?.send({ content: `<@${i.user.id}> ${report}`, allowedMentions: { users: [i.user.id] } });
  await i.editReply({ content: report, components: [] })
    .catch(() => i.user.send(report))
    .catch(toTeam)
    .catch(console.error);
}

// ---------- Routing ----------
client.on(Events.InteractionCreate, async (i) => {
  if (i.guildId !== GUILD_ID) return;
  try {
    if (i.isChatInputCommand()) {
      if (i.commandName === 'setup') return await setupCommand(i);
      if (i.commandName === 'server') return await serverUpdate(i);
      if (i.commandName === 'teamupdate') return await postTeamNews(i);
      const ping = i.options.getBoolean('ping') ?? false;
      if (i.commandName === 'ankuendigung') return await i.showModal(announceModal(ping));
      if (i.commandName === 'changelog') return await i.showModal(changelogModal(ping));
      return;
    }
    const [scope, action, arg] = (i.customId ?? '').split(':');
    if (i.isButton()) {
      if (scope === 'setup') return await setupButton(i, action);
      if (scope === 'rules') return await acceptRules(i);
      if (scope === 'role') return await toggleRole(i, action);
      if (scope === 'ticket' && action === 'open') return await openTicket(i, arg);
      if (scope === 'ticket' && action === 'claim') return await claimTicket(i);
      if (scope === 'ticket' && action === 'close') return await closeTicket(i);
      if (scope === 'voice' && action === 'accept') return await acceptCall(i, arg);
    }
    if (i.isModalSubmit()) {
      if (scope === 'ticket') return await createTicket(i, arg);
      if (scope === 'announce') return await postAnnouncement(i, action === '1');
      if (scope === 'changelog') return await postChangelog(i, action === '1');
    }
  } catch (err) {
    console.error(err);
    const msg = 'Da ist etwas schiefgelaufen. Bitte versuche es erneut oder wende dich an das Team.';
    if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
    else if (i.isRepliable()) await i.reply(ephemeral(msg)).catch(() => {});
  }
});

client.login(process.env.DISCORD_TOKEN);
