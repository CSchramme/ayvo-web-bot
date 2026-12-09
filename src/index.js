import './env.js'; // zuerst: .env laden, bevor config/web ihre Werte lesen
import {
  ActionRowBuilder, ButtonStyle, Client, Events, GatewayIntentBits, InteractionContextType,
  MessageFlags, ModalBuilder, Partials, PermissionFlagsBits, SlashCommandBuilder, TextInputStyle,
} from 'discord.js';
import { CALLS, GUILD_ID, MANAGER_ID, OG_WEEK, OWNER_ID, ROLES, isOgWeek } from './config.js';
import { runSetup } from './setup.js';
import { goodbye, welcome } from './members.js';
import { onSuggestion, voteSuggestion } from './suggestions.js';
import { announceLeave, announceTeam, leaveTeam, setTeamRole, syncTeam, syncTeamRole, teamRolesOf } from './team.js';
import { claimTicket, closeTicket, createTicket, openTicket, ticketCommand } from './tickets.js';
import { button, card, em, ephemeral, state, syncEmojis } from './ui.js';
import { acceptCall, onVoiceState, resumeVoice } from './voice.js';
import { startWeb } from './web.js';
import { decideApplication } from './apply.js';
import { dropTeamData, teamDataCommand } from './teamdata.js';
import { onAutoMod, warnCommand } from './automod.js';
import { complaintButton, complaintModal, replyComplaint, submitComplaint } from './complaints.js';
import { CL, changelogCard, footer, postChangelog, publish, withEmojis } from './posts.js';

if (!process.env.DISCORD_TOKEN) throw new Error('DISCORD_TOKEN fehlt. Lege eine .env nach Vorlage .env.example an.');

// Privilegierte Intents nur anfordern, wenn sie im Developer Portal eingeschaltet sind: sonst scheitert der Login.
const app = await fetch('https://discord.com/api/v10/applications/@me', { headers: { Authorization: `Bot ${process.env.DISCORD_TOKEN}` } })
  .then((r) => (r.ok ? r.json() : null)).catch(() => null);
const flag = (bits) => ((app?.flags ?? 0) & bits) !== 0;
const MEMBERS = flag((1 << 14) | (1 << 15)); // GATEWAY_GUILD_MEMBERS(_LIMITED)
const CONTENT = flag((1 << 18) | (1 << 19)); // GATEWAY_MESSAGE_CONTENT(_LIMITED)
if (app) console.log(`Intents: Server Members ${MEMBERS ? 'an' : 'AUS (keine Begrüßung)'}, Message Content ${CONTENT ? 'an' : 'AUS (keine Vorschlags-Karten)'}`);

// Von Hand angelegte Rollen (id in config.js) gelten sofort, nicht erst nach /server update
for (const r of ROLES) if (r.id) state.roles[r.key] ??= r.id;

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages,
    GatewayIntentBits.AutoModerationExecution, ...(MEMBERS ? [GatewayIntentBits.GuildMembers] : []), ...(CONTENT ? [GatewayIntentBits.MessageContent] : [])],
  partials: [Partials.GuildMember], // Abschied auch für Mitglieder, die der Bot seit dem Start nicht gesehen hat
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
  // Sichtbar für alle mit "Rollen verwalten" (Owner, Discord Manager, Management). Team-Leitungen nutzen das Team-Panel.
  new SlashCommandBuilder().setName('teamupdate').setDescription('Team-Rollen ändern und in #team-updates verkünden')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles).setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('vergeben').setDescription('Rolle vergeben: neu im Team oder aufgestiegen (wird verkündet)')
      .addUserOption((o) => o.setName('user').setDescription('Wer kommt ins Team oder steigt auf?').setRequired(true))
      .addRoleOption((o) => o.setName('role').setDescription('Die neue Rolle').setRequired(true)))
    .addSubcommand((s) => s.setName('entziehen').setDescription('Eine Rolle entziehen (verkündet nur, wenn danach keine Team-Rolle bleibt)')
      .addUserOption((o) => o.setName('user').setDescription('Wem?').setRequired(true))
      .addRoleOption((o) => o.setName('role').setDescription('Welche Rolle?').setRequired(true)))
    .addSubcommand((s) => s.setName('verlassen').setDescription('Jemand verlässt das Team: alle Team-Rollen weg, Abschied wird verkündet')
      .addUserOption((o) => o.setName('user').setDescription('Wer verlässt das Team?').setRequired(true))
      .addStringOption((o) => o.setName('grund').setDescription('Optional, steht im Abschied (z.B. "Mehr Zeit für das Studium")').setMaxLength(300))),
  // Stammdaten des Teams: Anfrage an alle in #team-news bzw. Übersicht (nur für Rollen verwalten).
  new SlashCommandBuilder().setName('teamdaten').setDescription('Teamdaten der Teammitglieder')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles).setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('anfrage').setDescription('Alle im Team bitten, ihre Daten auf der Website zu prüfen'))
    .addSubcommand((s) => s.setName('liste').setDescription('Teamdaten anzeigen (nur für dich sichtbar)')),
  // Sichtbar für alle mit "Mitglieder moderieren" (Moderation, Leitungen, Management).
  new SlashCommandBuilder().setName('verwarnung').setDescription('Verwarnungen geben, ansehen und entfernen')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('geben').setDescription('Jemanden verwarnen (per DM mitgeteilt, ab 3 aktiven gibt es einen Timeout)')
      .addUserOption((o) => o.setName('user').setDescription('Wer?').setRequired(true))
      .addStringOption((o) => o.setName('grund').setDescription('Steht in der DM und im Protokoll').setRequired(true).setMaxLength(300)))
    .addSubcommand((s) => s.setName('liste').setDescription('Verwarnungen einer Person ansehen (nur für dich sichtbar)')
      .addUserOption((o) => o.setName('user').setDescription('Wer?').setRequired(true)))
    .addSubcommand((s) => s.setName('entfernen').setDescription('Eine oder alle Verwarnungen einer Person entfernen')
      .addUserOption((o) => o.setName('user').setDescription('Wer?').setRequired(true))
      .addIntegerOption((o) => o.setName('nummer').setDescription('Nummer aus /verwarnung liste. Leer: alle').setMinValue(1))),
  // Nur in Ticket-Threads und nur fürs Support-Team (prüft der Bot selbst, weil Support die Rechte nur in #support hat).
  ...[['claim', 'Ticket übernehmen'], ['unclaim', 'Ticket wieder freigeben']]
    .map(([name, text]) => new SlashCommandBuilder().setName(name).setDescription(text).setContexts(InteractionContextType.Guild)),
  new SlashCommandBuilder().setName('call').setDescription('Jemanden aus Leitung oder Management ins Ticket rufen').setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('rolle').setDescription('Wen brauchst du? Dahinter steht, wofür').setRequired(true)
      .addChoices(...CALLS.map(([value, name]) => ({ name, value })))),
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
  syncTeam(guild).catch(console.error);
  // Ohne Server-Members-Events: Rollen, die in Discord von Hand geändert werden, alle 10 Minuten abgleichen.
  setInterval(() => syncTeam(guild).catch(console.error), 10 * 60_000);
  startWeb(client);
});

client.on(Events.AutoModerationActionExecution, (x) => { if (x.guild.id === GUILD_ID) onAutoMod(x).catch(console.error); });
client.on(Events.VoiceStateUpdate, (oldS, newS) => {
  if (newS.guild.id === GUILD_ID) onVoiceState(oldS, newS).catch(console.error);
});

// Begrüßung, Abschied und Team-Rolle sofort abgleichen (nur mit Server Members Intent)
client.on(Events.GuildMemberAdd, (m) => { if (m.guild.id === GUILD_ID) welcome(m).catch(console.error); });
client.on(Events.GuildMemberRemove, (m) => {
  if (m.guild.id !== GUILD_ID) return;
  dropTeamData(m.id);
  goodbye(m).catch(console.error);
  // Rollen kennt der Bot nur, wenn das Mitglied im Cache war (Server Members Intent)
  if (!m.user.bot) announceLeave(m.guild, m, teamRolesOf(m).map((k) => m.guild.roles.cache.get(state.roles[k])?.name).filter(Boolean)).catch(console.error);
});
client.on(Events.GuildMemberUpdate, (_, m) => { if (m.guild.id === GUILD_ID) syncTeamRole(m).catch(console.error); });

// #vorschläge: Nachrichten werden zu Abstimmungskarten
client.on(Events.MessageCreate, (msg) => {
  if (msg.guildId === GUILD_ID && msg.channelId === state.channels.ideas && !msg.author.bot && !msg.system) onSuggestion(msg).catch(console.error);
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
const changelogModal = (ping) => new ModalBuilder().setCustomId(`changelog:${ping ? 1 : 0}`).setTitle('Changelog').addLabelComponents(
  field('version', 'Version', TextInputStyle.Short, true, 30, 'z.B. 1.4.0'),
  ...CL.map(([id, label]) => field(id, label, TextInputStyle.Paragraph, false, 900, 'Ein Punkt pro Zeile')),
);

async function done(i, post) {
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const msg = await post();
  await i.editReply(`${em('erfolg')} Veröffentlicht: ${msg.url}`);
}

function postAnnouncement(i, ping) {
  const title = i.fields.getTextInputValue('title');
  const text = withEmojis(i.fields.getTextInputValue('text'));
  return done(i, () => publish(i.guild, 'news', card({ header: 'ankuendigung', sections: [`## ${title}\n${text}`], footer: footer(i.user.displayName) }), ping && 'pingNews'));
}

function changelogCommand(i, ping) {
  const fields = Object.fromEntries(['version', ...CL.map(([id]) => id)].map((id) => [id, i.fields.getTextInputValue(id)]));
  if (!changelogCard(fields, '')) return i.reply(ephemeral('Bitte mindestens einen Punkt eintragen.'));
  return done(i, () => postChangelog(i.guild, fields, i.user.displayName, ping));
}

async function postTeamNews(i) {
  const sub = i.options.getSubcommand();
  const member = i.options.getMember('user');
  if (!member) return i.reply(ephemeral('Diese Person ist nicht auf dem Server.'));
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const done = (text, msg) => i.editReply(`${em('erfolg')} ${text}${msg ? ` Verkündet: ${msg.url}` : ''}`);

  if (sub === 'verlassen') {
    const res = await leaveTeam(i.member, member);
    if (typeof res === 'string') return i.editReply(`${em('fehler')} ${res}`);
    return done(`${member.displayName} ist nicht mehr im Team.`,
      await announceLeave(i.guild, member, res.names, i.member.displayName, i.options.getString('grund')));
  }
  const role = i.options.getRole('role');
  const key = Object.keys(state.roles).find((k) => state.roles[k] === role.id);
  const add = sub === 'vergeben';
  const res = key ? await setTeamRole(i.member, member, key, add) : 'Diese Rolle gehört nicht zur Ayvo-Struktur.';
  if (typeof res === 'string') return i.editReply(`${em('fehler')} ${res}`);
  if (add) return done(`${member.displayName} hat jetzt **${role.name}**.`, await announceTeam(i.guild, member, key, res.wasTeam, i.member.displayName));
  return done(`${member.displayName} hat **${role.name}** nicht mehr.${res.leftTeam ? ' Damit ist die Person nicht mehr im Team.' : ''}`,
    res.leftTeam ? await announceLeave(i.guild, member, [role.name], i.member.displayName) : null);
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
    await syncTeam(i.guild).catch(console.error); // ebenso "Ayvo Team"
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
      if (i.commandName === 'teamdaten') return await teamDataCommand(i);
      if (i.commandName === 'verwarnung') return await warnCommand(i);
      if (['claim', 'unclaim', 'call'].includes(i.commandName)) return await ticketCommand(i);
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
      if (scope === 'apply') return await decideApplication(i, action === 'accept', arg);
      if (scope === 'idea') return await voteSuggestion(i, action);
      if (scope === 'complaint' && action === 'open') return await i.showModal(complaintModal());
      if (scope === 'complaint') return await complaintButton(i, action, arg);
    }
    if (i.isModalSubmit()) {
      if (scope === 'ticket') return await createTicket(i, arg);
      if (scope === 'announce') return await postAnnouncement(i, action === '1');
      if (scope === 'changelog') return await changelogCommand(i, action === '1');
      if (scope === 'complaint' && action === 'submit') return await submitComplaint(i);
      if (scope === 'complaint' && action === 'reply') return await replyComplaint(i, arg);
    }
  } catch (err) {
    console.error(err);
    const msg = 'Da ist etwas schiefgelaufen. Bitte versuche es erneut oder wende dich an das Team.';
    if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
    else if (i.isRepliable()) await i.reply(ephemeral(msg)).catch(() => {});
  }
});

client.login(process.env.DISCORD_TOKEN);
