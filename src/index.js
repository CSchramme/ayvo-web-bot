import './env.js'; // zuerst: .env laden, bevor config/web ihre Werte lesen
import {
  ActionRowBuilder, ButtonStyle, Client, Events, GatewayIntentBits,
  MessageFlags, ModalBuilder, Partials, TextInputStyle,
} from 'discord.js';
import { COMMANDS, TEAM_SEES } from './commands.js';
import { GUILD_ID, MANAGER_ID, OWNER_ID, ROLES } from './config.js';
import { startBeobachtung, trackInteraction, trackMessage, trackRoleChange, trackVoice } from './beobachtung.js';
import { runSetup } from './setup.js';
import { goodbye, welcome } from './members.js';
import { manageSuggestion, onSuggestion, setSuggestionStatus, suggestionToTask, voteSuggestion } from './suggestions.js';
import { abschiedeNachtragen, teamEnde } from './teamakte.js';
import { announceLeave, announceTeam, leaveTeam, setTeamRole, syncTeam, syncTeamRole, teamRolesOf } from './team.js';
import { openTeamForm, submitTeamForm } from './teamform.js';
import { backfillDots, blockMessage, claimTicket, closeCommand, closeTicket, createTicket, humanTicket, keepTicket, mayWrite, noteActivity, onTicketActivity, openTicket, reopenAutocomplete, reopenButton, reopenCommand, sweepTickets, ticketCommand } from './tickets.js';
import { button, card, em, ephemeral, save, state, syncEmojis } from './ui.js';
import { acceptCall, keepUnmuted, onVoiceState, resumeVoice } from './voice.js';
import { protokollCommand } from './protokoll.js';
import { demoCommand } from './demoapp.js';
import { startInbox } from './websupport.js';
import { meetCommand, onMeetVoice } from './meet.js';
import { onVoiceTime, startVoiceTime } from './voicetime.js';
import { startWeb } from './web.js';
import { decideApplication } from './apply.js';
import { dropTeamData, teamDataCommand } from './teamdata.js';
import { aufraeumen } from './stimmen.js';
import { onAutoMod, onHoneypot, onJoinRaid, onSpam, onTeamPing, warnAutocomplete, warnCommand } from './automod.js';
import { onCount, quickLinks, tbCommand, websiteCommand } from './extras.js';
import { checkTrainees } from './trainees.js';
import { woranCommand } from './devboard.js';
import { activityButton, activityCommand, startActivity } from './aktivcheck.js';
import { awayCommand } from './away.js';
import { aiReady, backfillApplications, onTicketMessage, resumeBotTickets } from './triage.js';
import { securityCommand, startSecurityScan } from './secscan.js';
import { antragFormular, antragKnopf, startAntraege } from './antraege.js';
import { onDevNachricht, startDateien } from './devdateien.js';
import { startFaelle } from './faelle.js';
import { startZuhause, zuhauseAktion, zuhauseVoice } from './zuhause.js';
import { bannAutocomplete, STRAF_BEFEHLE, strafCommand } from './massnahmen.js';
import { startWahlen, wahlenCommand } from './wahlen.js';
import { startFeiertage } from './feiertage.js';
import { startServerbild } from './serverbild.js';
import { stelleUm } from './teamgesetz.js';
import { startStatusTrigger } from './statusmessung.js';
import { betaAutocomplete, betaButton, betaCommand, submitBeta } from './beta.js';
import { finishDue, giveawayAutocomplete, giveawayCommand, giveawayJoin } from './giveaway.js';
import { officeCommand, officeDecide, officePick, officeVoice, refreshPeoplePanels } from './office.js';
import { levelCommand, onMessage as levelMessage } from './levels.js';
import { complaintButton, complaintModal, replyComplaint, submitComplaint } from './complaints.js';
import { devTaskButton, devTaskCommand, submitDevTask } from './devtask.js';
import { CL, changelogCard, footer, postChangelog, publish, withEmojis } from './posts.js';

if (!process.env.DISCORD_TOKEN) throw new Error('DISCORD_TOKEN fehlt. Lege eine .env nach Vorlage .env.example an.');

// Privilegierte Intents nur anfordern, wenn sie im Developer Portal eingeschaltet sind: sonst scheitert der Login.
const app = await fetch('https://discord.com/api/v10/applications/@me', { headers: { Authorization: `Bot ${process.env.DISCORD_TOKEN}` } })
  .then((r) => (r.ok ? r.json() : null)).catch(() => null);
const flag = (bits) => ((app?.flags ?? 0) & bits) !== 0;
const MEMBERS = flag((1 << 14) | (1 << 15)); // GATEWAY_GUILD_MEMBERS(_LIMITED)
const CONTENT = flag((1 << 18) | (1 << 19)); // GATEWAY_MESSAGE_CONTENT(_LIMITED)
const PRESENCE = flag((1 << 12) | (1 << 13)); // GATEWAY_PRESENCE(_LIMITED)
if (app) console.log(`Intents: Server Members ${MEMBERS ? 'an' : 'AUS (keine Begrüßung)'}, Message Content ${CONTENT ? 'an' : 'AUS (keine Vorschlags-Karten)'}, Presence ${PRESENCE ? 'an' : 'AUS (kein Live-Status)'}`);

// Von Hand angelegte Rollen (id in config.js) gelten sofort, nicht erst nach /server update
for (const r of ROLES) if (r.id) state.roles[r.key] ??= r.id;

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages,
    GatewayIntentBits.AutoModerationExecution, ...(MEMBERS ? [GatewayIntentBits.GuildMembers] : []), ...(CONTENT ? [GatewayIntentBits.MessageContent] : []),
    ...(PRESENCE ? [GatewayIntentBits.GuildPresences] : [])],
  partials: [Partials.GuildMember], // Abschied auch für Mitglieder, die der Bot seit dem Start nicht gesehen hat
  // Emoji-Uploads hat Discord stark limitiert (teils eine Stunde Sperre): lieber abbrechen als still warten.
  rest: { rejectOnRateLimit: (d) => d.route.includes('/emojis') && Math.max(d.retryAfter, d.sublimitTimeout ?? 0) > 30_000 },
});
client.rest.on('rateLimited', (d) => console.log(`[discord] Rate-Limit ${d.method} ${d.route}: ${Math.ceil(d.retryAfter / 1000)} s warten`));

/** Befehle anmelden. Team-Befehle sieht nur, wer das Erkennungszeichen der Rolle „Ayvo Team“ hat (TEAM_SEES). Lässt es sich nicht setzen, bleiben sie für alle sichtbar. */
async function registerCommands(guild) {
  const role = guild.roles.cache.get(state.roles.team);
  const marked = !!role && (role.permissions.has(TEAM_SEES) || await role.setPermissions(role.permissions.add(TEAM_SEES), 'Team-Befehle nur dem Team anzeigen').then(() => true, (e) => { console.warn(`Team-Befehle bleiben für alle sichtbar: ${e.message}`); return false; }));
  const officeGuests = Object.keys(state.officeBinds ?? {}).some((id) => !guild.members.cache.get(id)?.roles.cache.has(role?.id)); // eigenes Büro ohne Team-Rolle
  const mark = String(TEAM_SEES);
  await guild.commands.set(COMMANDS.map((c) => c.toJSON()).map((c) => (c.default_member_permissions === mark && (!marked || (c.name === 'büro' && officeGuests)) ? { ...c, default_member_permissions: null } : c)));
}

client.once(Events.ClientReady, async () => {
  console.log(`Online als ${client.user.tag}`);
  console.log(aiReady() ? "KI-Vorprüfung: an (Ayvo AI)" : "KI-Vorprüfung: aus, Ayvo AI hat keinen aktiven Anbieter (Verwaltung, KI-Hub)");
  const guild = await client.guilds.fetch(GUILD_ID).catch(() => null);
  if (!guild) {
    console.error(`Bot ist nicht auf dem Server ${GUILD_ID}. Einladen mit:\n` +
      `https://discord.com/oauth2/authorize?client_id=${client.user.id}&scope=bot+applications.commands&permissions=8`);
    return;
  }
  keepUnmuted(guild.voiceStates.cache.get(MANAGER_ID)).catch((e) => console.error('[stumm]', e.message)); // während eines Neustarts stummgeschaltet
  await registerCommands(guild);
  await syncEmojis(guild);
  console.log('Slash-Commands registriert.');
  await resumeVoice(guild);
  startVoiceTime(guild);
  abschiedeNachtragen(guild).catch(console.error); // einmalig: frühere Abschiede in die Team-Akte
  syncTeam(guild).catch(console.error);
  startInbox(client); // Online-Support: Antworten der Kunden aus dem Postfach holen
  backfillDots(client).catch(console.error); // Statuspunkt an alten offenen Tickets nachziehen
  backfillApplications(guild).catch(console.error); // laufende Bewerbungen ohne KI-Zusammenfassung nachholen
  resumeBotTickets(guild).catch(console.error); // Tickets, bei denen der Neustart eine Antwort des Bots verhindert hat
  refreshPeoplePanels(guild); // feste Büros, Rezeption und Zuständigkeiten nach dem Start abgleichen
  // Ohne Server-Members-Events: Rollen, die in Discord von Hand geändert werden, alle 10 Minuten abgleichen.
  setInterval(() => {
    syncTeam(guild).catch(console.error);
    checkTrainees(guild).catch(console.error); // Testphase der Trainees (14 Tage)
  }, 10 * 60_000);
  finishDue(client).catch(console.error); // Giveaways, die während eines Neustarts abgelaufen sind
  setInterval(() => finishDue(client).catch(console.error), 30_000);
  setInterval(() => sweepTickets(client).catch(console.error), 30_000); // fertige Tickets löschen
  aufraeumen(); setInterval(aufraeumen, 600_000); // zurückgezogene Stimmen, falls der Sprachdienst beim Löschen nicht lief
  startActivity(guild); // Aktivitäts-Check fürs Team, Termin über /aktivcheck
  startAntraege(guild); // Fristen und Aufbewahrung der Anträge
  startFaelle(guild); // eingereichte Formulare: Vorprüfung nachholen, Aufbewahrung
  if (stelleUm()) save(); // Akten nennen den Paragraphen mit der heutigen Nummer
  startWahlen(guild); // Kandidatur, Abstimmung, Auswertung
  startFeiertage(guild); // Grüße zu Neujahr, Ostern, Weihnachten und mehr
  startBeobachtung(); // Protokoll-Einträge nach 60 Tagen löschen, täglich
  startServerbild(guild); // Logo und Banner des Servers zu den Festen, danach wieder das vorherige Bild
  startZuhause(guild).catch((e) => console.error('[zuhause]', e.message)); // leere eigene Sprachkanäle aufräumen
  startDateien(guild); // Dateien der Entwicklung: Ablauf, Prüfung nach einem Neustart fortsetzen
  startWeb(client);
  startSecurityScan(guild); // eigene Pakete, Websites und Rechte prüfen, Neues in #security-news
  startStatusTrigger(); // Messung für status.<domain> alle 5 Minuten bei GitHub anstoßen
});

client.on(Events.AutoModerationActionExecution, (x) => { if (x.guild.id === GUILD_ID) onAutoMod(x).catch(console.error); });
client.on(Events.VoiceStateUpdate, (oldS, newS) => {
  if (newS.guild.id !== GUILD_ID) return;
  keepUnmuted(newS).catch((e) => console.error('[stumm]', e.message)); // zuerst, damit es ohne Wartezeit passiert
  onVoiceState(oldS, newS).catch(console.error);
  onVoiceTime(oldS, newS);
  officeVoice(oldS, newS).catch(console.error);
  zuhauseVoice(oldS, newS).catch((e) => console.error('[zuhause]', e.message));
  onMeetVoice(oldS, newS).catch(console.error);
});

// Begrüßung, Abschied und Team-Rolle sofort abgleichen (nur mit Server Members Intent)
client.on(Events.GuildMemberAdd, (m) => { if (m.guild.id === GUILD_ID) { onJoinRaid(m).catch(console.error); welcome(m).catch(console.error); } });
client.on(Events.GuildMemberRemove, (m) => {
  if (m.guild.id !== GUILD_ID) return;
  dropTeamData(m.id);
  teamEnde(m.id, 'Nicht mehr auf dem Server');
  refreshPeoplePanels(m.guild); // Büro und Listen
  goodbye(m).catch(console.error);
  // Rollen kennt der Bot nur, wenn das Mitglied im Cache war (Server Members Intent)
  if (!m.user.bot) announceLeave(m.guild, m, teamRolesOf(m).map((k) => m.guild.roles.cache.get(state.roles[k])?.name).filter(Boolean)).catch(console.error);
});
client.on(Events.GuildMemberUpdate, (old, m) => {
  if (m.guild.id !== GUILD_ID) return;
  syncTeamRole(m).catch(console.error);
  if (old.roles?.cache.size !== undefined && !old.roles.cache.equals(m.roles.cache)) refreshPeoplePanels(m.guild); // Rezeption und Zuständigkeiten
});

// #vorschläge: Nachrichten werden zu Abstimmungskarten
client.on(Events.MessageCreate, (msg) => {
  if (msg.guildId === GUILD_ID && msg.channelId === state.channels.ideas && !msg.author.bot && !msg.system) onSuggestion(msg).catch(console.error);
});

client.on(Events.MessageCreate, (msg) => { if (msg.guildId === GUILD_ID) levelMessage(msg).catch(console.error); });
client.on(Events.MessageCreate, (msg) => { if (msg.guildId === GUILD_ID) onCount(msg).catch(console.error); });
// Tickets: erst prüfen, ob die Person hier schreiben darf. Sonst ginge ihre Nachricht bei Online-Tickets schon als Mail an den Kunden.
client.on(Events.MessageCreate, (msg) => {
  const t = msg.guildId === GUILD_ID && state.tickets[msg.channelId];
  if (!t) return;
  const person = msg.member ?? { id: msg.author.id, permissions: { has: () => false } };
  if (!t.closedAt && !msg.author.bot && !msg.system && !mayWrite(t, person)) return void blockMessage(msg, t).catch(console.error);
  onTicketMessage(msg).catch(console.error);
  onTicketActivity(msg).catch(console.error);
});
client.on(Events.MessageCreate, (msg) => { if (msg.guildId === GUILD_ID) onTeamPing(msg).catch(console.error); });
client.on(Events.MessageCreate, (msg) => { if (msg.guildId === GUILD_ID) onSpam(msg).catch(console.error); });
client.on(Events.MessageCreate, (msg) => { if (msg.guildId === GUILD_ID) onDevNachricht(msg).catch(console.error); });
client.on(Events.MessageCreate, (msg) => { if (msg.guildId === GUILD_ID) onHoneypot(msg).catch(console.error); });
// Wer im Team schreibt, gilt 30 Minuten als aktiv und bekommt Tickets zugewiesen
client.on(Events.MessageCreate, (msg) => { if (msg.guildId === GUILD_ID && msg.member) noteActivity(msg.member); });

// Beobachtungs-Status: Aktivität von Mitgliedern mit der Rolle „Beobachtung“ festhalten, nur für den Discord Manager sichtbar
client.on(Events.MessageCreate, (msg) => { if (msg.guildId === GUILD_ID) { try { trackMessage(msg); } catch (e) { console.error(e); } } });
client.on(Events.VoiceStateUpdate, (o, n) => { if (n.guild.id === GUILD_ID) { try { trackVoice(o, n); } catch (e) { console.error(e); } } });
client.on(Events.GuildMemberUpdate, (o, m) => { if (m.guild.id === GUILD_ID) { try { trackRoleChange(o, m); } catch (e) { console.error(e); } } });
client.on(Events.InteractionCreate, (i) => { try { trackInteraction(i); } catch (e) { console.error(e); } });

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
  const member = i.options.getMember('person');
  if (!member) return i.reply(ephemeral('Diese Person ist nicht auf dem Server.'));
  if (sub === 'formular') return openTeamForm(i, member);
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const reason = i.options.getString('grund');
  const done = (text, msg) => i.editReply(`${em('erfolg')} ${text}${msg ? ` Verkündet: ${msg.url}` : ''}`);

  if (sub === 'verlassen') {
    const res = await leaveTeam(i.member, member);
    if (typeof res === 'string') return i.editReply(`${em('fehler')} ${res}`);
    return done(`${member.displayName} ist nicht mehr im Team.`,
      await announceLeave(i.guild, member, res.names, i.member.displayName, reason));
  }
  const role = i.options.getRole('rolle');
  const key = Object.keys(state.roles).find((k) => state.roles[k] === role.id);
  const add = sub === 'vergeben';
  const res = key ? await setTeamRole(i.member, member, key, add) : 'Diese Rolle gehört nicht zur Ayvo-Struktur.';
  if (typeof res === 'string') return i.editReply(`${em('fehler')} ${res}`);
  if (add) return done(`${member.displayName} hat jetzt **${role.name}**.`, await announceTeam(i.guild, member, key, { ...res, byName: i.member.displayName, reason }));
  return done(`${member.displayName} hat **${role.name}** nicht mehr.${res.leftTeam ? ' Damit ist die Person nicht mehr im Team.' : ''}`,
    res.leftTeam ? await announceLeave(i.guild, member, [role.name], i.member.displayName, reason) : null);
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
  if (![MANAGER_ID, OWNER_ID].includes(i.user.id)) return i.reply(ephemeral('Dieser Befehl ist nur für Founder und Discord Manager.'));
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
      'und müssen die Regeln neu bestätigen. Danach baut der Bot den Server neu auf und vergibt Founder und Discord Manager wieder.'),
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
    await syncTeam(i.guild).catch(console.error); // "Ayvo Team" kann gerade erst entstanden sein
    await registerCommands(i.guild).catch(console.error);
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
  // In einer DM vom Bot geht nur der Knopf „Wieder öffnen“
  const dm = !i.guildId && i.isButton() && i.customId.startsWith('ticket:reopen:');
  if (i.guildId !== GUILD_ID && !dm) return;
  try {
    if (i.isAutocomplete()) {
      if (i.commandName === 'reopen') return await reopenAutocomplete(i);
      if (i.commandName === 'links') {
        const q = String(i.options.getFocused()).toLowerCase();
        return await i.respond(quickLinks().filter((l) => l.label.toLowerCase().includes(q)).map((l) => ({ name: l.label, value: l.label })).slice(0, 25));
      }
      if (i.commandName === 'beta') return await betaAutocomplete(i);
      if (i.commandName === 'entbannen') return await bannAutocomplete(i);
      if (i.commandName === 'verwarnung' || STRAF_BEFEHLE.includes(i.commandName)) return await warnAutocomplete(i);
      return i.commandName === 'giveaway' ? await giveawayAutocomplete(i) : await i.respond([]);
    }
    if (i.isChatInputCommand()) {
      if (i.commandName === 'setup') return await setupCommand(i);
      if (i.commandName === 'server') return await serverUpdate(i);
      if (i.commandName === 'teamupdate') return await postTeamNews(i);
      if (i.commandName === 'teamdaten') return await teamDataCommand(i);
      if (i.commandName === 'verwarnung') return await warnCommand(i);
      if (STRAF_BEFEHLE.includes(i.commandName)) return await strafCommand(i);
      if (i.commandName === 'wahlen') return await wahlenCommand(i);
      if (['level', 'rangliste'].includes(i.commandName)) return await levelCommand(i);
      if (i.commandName === 'woran') return await woranCommand(i);
      if (i.commandName === 'aktivcheck') return await activityCommand(i);
      if (['abwesend', 'wieder-da'].includes(i.commandName)) return await awayCommand(i);
      if (i.commandName === 'testaufgabe') return await devTaskCommand(i);
      if (i.commandName === 'giveaway') return await giveawayCommand(i);
      if (i.commandName === 'beta') return await betaCommand(i);
      if (i.commandName === 'sicherheit') return await securityCommand(i);
      if (i.commandName === 'besprechung') return await tbCommand(i);
      if (i.commandName === 'protokoll') return await protokollCommand(i);
      if (i.commandName === 'demozugang') return await demoCommand(i);
      if (i.commandName === 'büro') return await officeCommand(i);
      if (i.commandName === 'meeting') return await meetCommand(i);
      if (i.commandName === 'links') return await websiteCommand(i);
      if (['claim', 'unclaim', 'call', 'assign', 'add'].includes(i.commandName)) return await ticketCommand(i);
      if (i.commandName === 'close') return await closeCommand(i);
      if (i.commandName === 'reopen') return await reopenCommand(i);
      const ping = i.options.getBoolean('ping') ?? false;
      if (i.commandName === 'ankündigung') return await i.showModal(announceModal(ping));
      if (i.commandName === 'changelog') return await i.showModal(changelogModal(ping));
      return;
    }
    const [scope, action, arg] = (i.customId ?? '').split(':');
    if (i.isButton()) {
      if (scope === 'setup') return await setupButton(i, action);
      if (scope === 'rules') return await acceptRules(i);
      if (scope === 'role') return await toggleRole(i, action);
      if (scope === 'ticket' && action === 'open') return await openTicket(i, arg);
      if (scope === 'ticket' && action === 'reopen') return await reopenButton(i, arg, client.guilds.cache.get(GUILD_ID));
      if (scope === 'ticket' && action === 'claim') return await claimTicket(i);
      if (scope === 'ticket' && action === 'close') return await closeTicket(i);
      if (scope === 'ticket' && action === 'human') return await humanTicket(i);
      if (scope === 'ticket' && action === 'keep') return await keepTicket(i);
      if (scope === 'voice' && action === 'accept') return await acceptCall(i, arg);
      if (scope === 'apply') return await decideApplication(i, action === 'accept', arg);
      if (scope === 'idea' && action === 'manage') return await manageSuggestion(i);
      if (scope === 'idea' && action === 'set') return await setSuggestionStatus(i, arg);
      if (scope === 'idea' && action === 'task') return await suggestionToTask(i, arg);
      if (scope === 'idea') return await voteSuggestion(i, action);
      if (scope === 'complaint' && action === 'open') return await i.showModal(complaintModal());
      if (scope === 'complaint') return await complaintButton(i, action, arg);
      if (scope === 'devtask') return await devTaskButton(i, arg);
      if (scope === 'giveaway') return await giveawayJoin(i, arg);
      if (scope === 'activity') return await activityButton(i, arg);
      if (scope === 'beta') return await betaButton(i, action, arg);
      if (scope === 'antrag') return await antragKnopf(i, action, arg);
    }
    if (i.isMessageComponent() && scope === 'zuhause') return await zuhauseAktion(i, action);
    if (i.isUserSelectMenu() && scope === 'beta') return await betaButton(i, action, arg);
    if (i.isStringSelectMenu() && scope === 'office') return await officePick(i);
    if (i.isButton() && scope === 'office') return await officeDecide(i, action === 'accept', arg);
    if (i.isModalSubmit()) {
      if (scope === 'ticket') return await createTicket(i, arg);
      if (scope === 'antrag') return await antragFormular(i, action, arg);
      if (scope === 'beta') return await submitBeta(i);
      if (scope === 'announce') return await postAnnouncement(i, action === '1');
      if (scope === 'changelog') return await changelogCommand(i, action === '1');
      if (scope === 'complaint' && action === 'submit') return await submitComplaint(i);
      if (scope === 'complaint' && action === 'reply') return await replyComplaint(i, arg);
      if (scope === 'devtask') return await submitDevTask(i, arg);
      if (scope === 'teamform') return await submitTeamForm(i, arg);
    }
  } catch (err) {
    console.error(err);
    const msg = 'Da ist etwas schiefgelaufen. Bitte versuche es erneut oder wende dich an das Team.';
    if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
    else if (i.isRepliable()) await i.reply(ephemeral(msg)).catch(() => {});
  }
});

client.login(process.env.DISCORD_TOKEN);
