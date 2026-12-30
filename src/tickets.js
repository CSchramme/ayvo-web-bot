// Ticket-System über private Threads im #support-Kanal.
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, MessageFlags, ModalBuilder, PermissionFlagsBits,
  TextInputStyle, ThreadAutoArchiveDuration, escapeMarkdown,
} from 'discord.js';
import { mailClosed, mailReply } from './websupport.js';
import { APPLY_PING, CALLS, DEV_ROLES, DEV_TICKET_TYPES, STAFF, TICKET_PING, TICKET_TYPES } from './config.js';
import { withEmojis } from './posts.js';
import { awayNow } from './away.js';
import { allMessages, saveMessages, transcriptHtml, transcriptName } from './transcript.js';
import { text } from './messages.js';
import { aiReady, noteTeamReply, triageTicket } from './triage.js';
import { button, card, em, ephemeral, save, state, teamPing, webUrl } from './ui.js';

// Staff = darf Threads in #support verwalten (Support, Moderator, Developer, Management, Discord Manager, Founder).
// Ohne bekannten #support-Kanal (z.B. vor /setup) zählt das Server-weite Recht.
export function isStaff(member) {
  const support = member.guild.channels.cache.get(state.channels.support);
  return (support ? member.permissionsIn(support) : member.permissions).has(PermissionFlagsBits.ManageThreads);
}
/** Ticket-Kategorien, die jemand sieht: null = alle. Reine Developer und Cyber Security sehen nur Fehler- und Technik-Tickets. */
export function ticketScope(member) {
  const has = (k) => member.roles.cache.has(state.roles[k]);
  const tech = [...DEV_ROLES, 'securityLead', 'security'];
  const full = member.permissions.has(PermissionFlagsBits.Administrator) || STAFF.some((k) => !tech.includes(k) && has(k));
  return !full && tech.some(has) ? DEV_TICKET_TYPES : null;
}
export const visible = (scope, t) => !scope || scope.includes(t.type);

// ---------- Zuweisen: nur an Teammitglieder, die in den letzten 30 Minuten geschrieben haben ----------
// shortcut: nur im Speicher, nach einem Neustart zählt erst die nächste Nachricht. Bei Bedarf in state speichern.
export const ACTIVE_MINUTES = 30;
const lastActive = new Map(); // userId -> Zeitpunkt der letzten Nachricht (Discord oder Antwort im Team-Panel)
export function noteActivity(member) {
  if (member && !member.user.bot && isStaff(member)) lastActive.set(member.id, Date.now());
}
/** Aktive Teammitglieder, die dieses Ticket sehen dürfen (nicht die Person, die es eröffnet hat, und nicht, wer sich mit /abwesend abgemeldet hat). */
export async function activeTeam(guild, t) {
  const since = Date.now() - ACTIVE_MINUTES * 60_000;
  const team = [];
  for (const [id, at] of lastActive) {
    if (at < since || id === t.user || awayNow(id)) continue;
    const m = await guild.members.fetch(id).catch(() => null);
    if (m && isStaff(m) && visible(ticketScope(m), t)) team.push(m);
  }
  return team;
}
const openLoad = (id) => Object.values(state.tickets).filter((t) => t.claimedBy === id && !t.closedAt && t.type !== 'beta').length;

const log = (guild, payload) => guild.channels.cache.get(state.channels.ticketLog)?.send(payload).catch(console.error);
const threadOf = (client, id) => client.channels.fetch(id).catch(() => null);

// state.tickets[threadId] bleibt nach dem Schließen als Verlauf für das Team-Panel erhalten (closedAt gesetzt).
// shortcut: alle Tickets liegen in data/state.json, bei vielen tausend Tickets auf eine Datenbank umstellen.

/** Darf dieses Ticket führen: das Support-Team, bei Beta-Gesprächen auch die zuständige Person (sie muss nicht im Support sein). */
const runs = (m, t) => isStaff(m) || (t.type === 'beta' && t.claimedBy === m.id);
/**
 * Darf in diesem Ticket schreiben: wer es eröffnet hat, wer es übernommen hat, wer dazugeholt wurde (/add, /call).
 * Administratoren und das Management (Server verwalten) immer.
 * Ohne t.added (Tickets von früher, bis backfillDots sie nachgetragen hat) dürfen alle.
 */
export const mayWrite = (t, m) => !t.added || [t.user, t.claimedBy, ...t.added].includes(m.id) || m.permissions.has(PermissionFlagsBits.ManageGuild); // Administrator zählt hier mit
const noteAdded = (t, ids) => { t.added = [...new Set([...(t.added ?? []), ...ids])]; save(); };
export const writeHint = (t) => (t.type === 'beta' ? 'In diesem Gespräch schreibt nur, wer die Bewerbung betreut.'
  : t.claimedBy ? `Hier schreibt nur, wer das Ticket hat. ${t.claimedByName} kann dich mit /add dazuholen.`
    : 'Übernimm das Ticket zuerst mit /claim oder dem Knopf „Übernehmen“, dann kannst du hier schreiben.');

/** Nachricht von jemandem, der hier nicht schreiben darf: löschen und der Person per DM sagen, warum. Ihr Text steht dabei, damit nichts verloren geht. */
export async function blockMessage(msg, t) {
  await msg.delete();
  const text = msg.content?.trim();
  const sent = await msg.author.send(card({ sections: [`### ${em('schloss')} Ticket #${t.num}: Nachricht gelöscht\n${writeHint(t)}\n<#${msg.channelId}>` +
    (text ? `\n\n**Dein Text:**\n>>> ${text.slice(0, 1800)}` : '')] })).then(() => true, () => false);
  if (sent) return;
  const note = await msg.channel.send({ content: `<@${msg.author.id}> ${writeHint(t)}`, allowedMentions: { users: [msg.author.id] } }); // DMs zu: kurz im Ticket
  setTimeout(() => note.delete().catch(() => {}), 15_000).unref();
}
const BETA_FIXED = 'Beta-Gespräche gehören zur Bewerbung. Wer zuständig ist, ändert die Leitung mit /beta zuteilen oder im Team-Panel unter Beta.';

/** Offenes Ticket eines Users (Beta-Gespräche zählen nicht, sonst könnte die Person kein Support-Ticket öffnen). Gelöschte/archivierte Threads werden als geschlossen markiert. */
async function openTicketOf(client, userId) {
  for (const [id, t] of Object.entries(state.tickets)) {
    if (t.user !== userId || t.closedAt || t.type === 'beta') continue;
    const thread = await threadOf(client, id);
    if (thread && !thread.archived) return thread;
    Object.assign(t, { closedAt: Date.now(), closedByName: 'System (Thread archiviert)' });
    save();
  }
  return null;
}

// Button im Panel -> Formular
export async function openTicket(i, type) {
  const t = TICKET_TYPES[type];
  if (!t) return;
  const open = await openTicketOf(i.client, i.user.id);
  if (open) return i.reply(ephemeral(`${em('info')} Du hast bereits ein offenes Ticket: ${open}`));
  await i.showModal(new ModalBuilder()
    .setCustomId(`ticket:create:${type}`)
    .setTitle(t.label)
    .addLabelComponents(
      (l) => l.setLabel(t.subject?.[0] ?? 'Betreff').setDescription(t.subject?.[1] ?? 'Worum geht es in einem Satz?')
        .setTextInputComponent((x) => x.setCustomId('subject').setStyle(TextInputStyle.Short).setMinLength(3).setMaxLength(100)),
      (l) => l.setLabel(t.details?.[0] ?? 'Beschreibung').setDescription(t.details?.[1] ?? 'Was ist passiert, was hast du schon versucht, welche Version nutzt du?')
        .setTextInputComponent((x) => x.setCustomId('details').setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(1500)),
    ));
}

/** Legt den privaten Ticket-Thread an, begrüßt und protokolliert. Auch für Bewerbungen über die Website. */
// Status am Thread-Namen: rot offen, gelb in Bearbeitung (übernommen), grün abgeschlossen. Discord erlaubt nur 2 Umbenennungen je 10 Minuten,
// darum nicht abwarten (der Name zieht eben nach) und nur umbenennen, wenn er sich ändert.
const DOT = { open: '🔴', work: '🟡', done: '🟢' };
const dotName = (name, s) => `${DOT[s]} ${name.replace(/^[🔴🟡🟢]\s*/u, '')}`.slice(0, 100);
const setDot = (thread, s) => { if (thread && thread.name !== dotName(thread.name, s)) thread.setName(dotName(thread.name, s)).catch(() => {}); };

/** Nach dem Start: offene Tickets ohne Statuspunkt nachziehen (rot oder gelb). Geschlossene sind archiviert und bleiben, wie sie sind. */
export async function backfillDots(client) {
  for (const [id, t] of Object.entries(state.tickets)) {
    if (t.closedAt) continue;
    const thread = await threadOf(client, id);
    if (thread && !t.added) { // Tickets von vor der Schreibregel: wer schon drin ist, darf weiter schreiben
      const inside = await thread.members.fetch().catch(() => null);
      if (inside) noteAdded(t, [...inside.keys()].filter((uid) => uid !== client.user.id));
    }
    if (thread && !thread.archived) setDot(thread, t.claimedBy ? 'work' : 'open');
  }
}

/** Automatisch zuweisen: wer im Team gerade aktiv ist und am wenigsten offene Tickets hat. Niemand aktiv: undefined. */
async function autoAssign(guild, thread, ticket) {
  const pick = (await activeTeam(guild, ticket)).sort((a, b) => openLoad(a.id) - openLoad(b.id) || lastActive.get(b.id) - lastActive.get(a.id))[0];
  if (pick) {
    Object.assign(ticket, { claimedBy: pick.id, claimedByName: pick.displayName, claimedAt: Date.now(), assignedAuto: true });
    save();
    await thread.members.add(pick.id).catch(() => {});
    setDot(thread, 'work');
  }
  return pick;
}
// Allgemeine Fragen: ohne Moderation, das ist Sache des Supports
const pingKeysFor = (type) => (type === 'apply' ? APPLY_PING : type === 'general' ? TICKET_PING.filter((k) => k !== 'moderator') : TICKET_PING);
const humanRow = () => new ActionRowBuilder().addComponents(button('ticket:human', 'Team rufen', 'community'));

/** Karte des Bots im Ticket. Solange er das Ticket allein betreut, mit dem Knopf „Team rufen“. */
export const botCard = (t, title, answer, note) => card({
  sections: [`### ${em('support')} ${title}\n${answer}\n-# ${note}`],
  rows: t.bot ? [humanRow()] : [],
});

/**
 * Der Bot kommt nicht weiter (oder die Person möchte einen Menschen): jetzt erst zuweisen und das Team pingen.
 * Passiert je Ticket nur einmal. why: Grund, steht im Ticket und im Ticket-Log.
 */
export async function callTeam(guild, id, why) {
  const t = state.tickets[id];
  if (!t?.bot || t.closedAt) return false;
  delete t.bot; // zuerst: zwei Auslöser gleichzeitig pingen sonst doppelt
  t.teamAt = Date.now();
  save();
  const thread = await guild.channels.fetch(id).catch(() => null);
  if (!thread) { // nicht erreichbar: wenigstens im Ticket-Log Bescheid sagen
    log(guild, card({ sections: [`### ${em('warnung')} Ticket #${t.num} braucht das Team\n${why}\nDer Bot konnte im Ticket nicht pingen.\n<#${id}>`] }));
    return false;
  }
  const pick = t.claimedBy ? null : await autoAssign(guild, thread, t).catch((err) => { console.error(err); });
  const ping = teamPing(pingKeysFor(t.type));
  await thread.send(card({
    sections: [`### ${em('community')} Das Team ist gerufen\n${why}\n` +
      (pick ? `<@${pick.id}> aus dem Team kümmert sich darum.` : 'Jemand aus dem Team meldet sich hier so schnell wie möglich.') +
      `\n${waitText((await activeTeam(guild, t)).length)}`],
    mentions: { users: pick ? [pick.id] : [] },
  })).catch(console.error);
  if (ping.ids.length) await thread.send({ content: `${ping.text} · Ticket #${t.num} braucht euch`, allowedMentions: { roles: ping.ids } }).catch(console.error);
  log(guild, card({ sections: [`### ${em('community')} Ticket #${t.num}: Team gerufen\n${why}${pick ? `\n**Zugewiesen:** <@${pick.id}> (automatisch)` : ''}\n<#${id}>`] }));
  return true;
}

/** Knopf „Team rufen“ unter den Antworten des Bots. */
export async function humanTicket(i) {
  const t = state.tickets[i.channelId];
  if (!t || t.closedAt) return i.reply(ephemeral('Dieses Ticket ist bereits geschlossen.'));
  if (i.user.id !== t.user && !isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Das entscheidet die Person, die das Ticket eröffnet hat.`));
  if (!t.bot) return i.reply(ephemeral(`${em('info')} Das Team weiß schon Bescheid und meldet sich hier.`));
  await i.deferUpdate();
  await callTeam(i.guild, i.channelId, `**${escapeMarkdown(i.member.displayName)}** möchte mit dem Team sprechen.`);
}

export async function openThread(guild, member, type, subject, details, pingKeys) {
  const t = TICKET_TYPES[type];
  const num = String(++state.ticketCount).padStart(4, '0');
  save();

  const support = guild.channels.cache.get(state.channels.support);
  const thread = await support.threads.create({
    name: dotName(`${num} · ${t.label} · ${member.user.username}`, 'open'),
    type: ChannelType.PrivateThread,
    invitable: false,
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
    reason: `Ticket ${num} von ${member.user.tag}`,
  });
  await thread.members.add(member.id);
  state.tickets[thread.id] = {
    num, type, subject, details, createdAt: Date.now(), added: [],
    user: member.id, userName: member.displayName, userTag: member.user.username, userAvatar: member.user.displayAvatarURL({ size: 64 }),
  };
  save();

  // Zuerst der Bot (sofern die KI eingerichtet ist): niemand wird zugewiesen oder gepingt, bis callTeam das Team holt.
  const ticket = state.tickets[thread.id];
  const bot = !!t.bot && aiReady();
  if (bot) { ticket.bot = true; save(); }
  // Sonst gleich zuweisen. Bewerbungen nicht (gehen an die Leitungen).
  const pick = type === 'apply' || bot ? null : await autoAssign(guild, thread, ticket);
  const load = type === 'apply' || bot ? '' : waitText((await activeTeam(guild, ticket)).length);
  // Ohne Bot pingt jedes neue Ticket das ganze Support-Team (Bewerbungen: die Leitungen), auch wenn es schon jemandem zugewiesen ist
  const ping = teamPing(bot ? [] : pingKeys ?? pingKeysFor(type));
  // In der Karte nur Rollennamen: Erwähnungen in Components-V2-Karten zeigt Discord am Handy als „unknown role“
  const roleNames = ping.ids.map((id) => guild.roles.cache.get(id)?.name).filter(Boolean).join(', ') || 'Support';
  await thread.send(card({
    sections: [
      `## ${em('ticket')} Ticket #${num}\n` +
      // Begrüßung im Team-Panel unter Nachrichten einstellbar
      text('ticketGreeting', { person: `<@${member.id}>`,
        zuständig: bot ? 'Unser KI-Assistent antwortet dir gleich hier. Kommt er nicht weiter, holt er das Team dazu.' : pick ? `<@${pick.id}> aus dem Team kümmert sich darum und meldet sich hier (${roleNames}).` : `Das Team (${roleNames}) meldet sich hier so schnell wie möglich.` }) + '\n\n' +
      `**Kategorie:** ${em(t.emoji)} ${t.label}\n**Betreff:** ${subject}${load ? `\n${load}` : ''}`,
      `>>> ${details}`,
    ],
    footer: text('ticketFooter'),
    rows: [new ActionRowBuilder().addComponents(
      button('ticket:claim', 'Übernehmen', 'support'),
      button('ticket:close', 'Ticket schließen', 'schloss', ButtonStyle.Danger),
    )],
    mentions: { users: [member.id, ...(pick ? [pick.id] : [])] },
  }));
  // Der eigentliche Ping als normale Nachricht: dort zeigt auch die Handy-App die Rollen richtig an
  if (ping.ids.length) await thread.send({ content: `${ping.text} · neues Ticket`, allowedMentions: { roles: ping.ids } }).catch(console.error);

  const panel = process.env.DISCORD_CLIENT_SECRET && process.env.PUBLIC_URL;
  log(guild, card({
    sections: [`### ${em('ticket')} Ticket #${num} eröffnet\n**Von:** <@${member.id}> (${member.user.tag})\n**Kategorie:** ${t.label}\n**Betreff:** ${subject}\n**Thread:** ${thread}` +
      (bot ? '\n-# Der Bot antwortet zuerst. Das Team wird gerufen, wenn er nicht weiterkommt.' : '') +
      (pick ? `\n**Zugewiesen:** <@${pick.id}> (automatisch, hat in den letzten ${ACTIVE_MINUTES} Minuten geschrieben)` : '')],
    rows: panel ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link)
      .setLabel('Im Team-Panel öffnen').setURL(`${panel.replace(/\/$/, '')}/panel#ticket=${thread.id}`))] : [],
  }));
  if (type !== 'apply') triageTicket(guild, thread.id).catch(console.error); // KI-Einschätzung nebenher; Bewerbungen startet apply.js, wenn die Bewerbung verknüpft ist
  return thread;
}

/** Ticket von der Website (Online-Support): Der Kunde ist nicht auf Discord, alles läuft über E-Mail. Gibt den Ticket-Eintrag zurück. */
export async function openWebThread(guild, { name, email, label, subject, message }) {
  const num = String(++state.ticketCount).padStart(4, '0');
  save();
  const support = guild.channels.cache.get(state.channels.support);
  const thread = await support.threads.create({
    name: dotName(`${num} · Online · ${name}`, 'open'), type: ChannelType.PrivateThread, invitable: false,
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek, reason: `Online-Support ${num}`,
  });
  const ticket = state.tickets[thread.id] = {
    num, type: 'online', subject, details: message, createdAt: Date.now(), added: [],
    user: `web:${num}`, userName: name, userTag: 'Online-Support', userAvatar: null, web: { e: email, ids: [] },
  };
  save();
  const pick = await autoAssign(guild, thread, ticket);
  const ping = teamPing(TICKET_PING.filter((k) => k !== 'moderator'));
  await thread.send(card({
    sections: [
      `## ${em('ticket')} Ticket #${num} · Online-Support\n**Von:** ${name} (schreibt per E-Mail, kein Discord)\n**Kategorie:** ${label}\n**Betreff:** ${subject}` +
        (pick ? `\n<@${pick.id}> kümmert sich darum.` : ''),
      `>>> ${message.slice(0, 3500)}`,
      'Jede Antwort in diesem Thread geht automatisch per E-Mail an den Kunden, auch Antworten aus dem Team-Panel. Eine interne Notiz beginnt mit `//`, sie bleibt hier im Team. Antwortet der Kunde, erscheint seine Mail hier.',
    ],
    rows: [new ActionRowBuilder().addComponents(button('ticket:claim', 'Übernehmen', 'support'), button('ticket:close', 'Ticket schließen', 'schloss', ButtonStyle.Danger))],
    mentions: { users: pick ? [pick.id] : [] },
  }));
  if (ping.ids.length) await thread.send({ content: `${ping.text} · neues Online-Ticket`, allowedMentions: { roles: ping.ids } }).catch(console.error);
  log(guild, card({ sections: [`### ${em('ticket')} Online-Ticket #${num} eröffnet\n**Von:** ${name}\n**Kategorie:** ${label}\n**Betreff:** ${subject}\n**Thread:** ${thread}`] }));
  return ticket;
}

/** Beta-Gespräch: privater Thread zwischen der zuständigen Person und dem Bewerber. Läuft als Ticket mit (Verlauf, /close, DM bei Antwort), ohne Ping an den Support. */
export async function openBetaThread(guild, member, lead) {
  const num = String(++state.ticketCount).padStart(4, '0');
  save();
  const thread = await guild.channels.cache.get(state.channels.support).threads.create({
    name: dotName(`${num} · Beta · ${member.user.username}`, 'work'), type: ChannelType.PrivateThread, invitable: false,
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek, reason: `Beta-Gespräch ${num}`,
  });
  state.tickets[thread.id] = {
    num, type: 'beta', subject: 'Deine Beta-Bewerbung', details: '', createdAt: Date.now(), added: [],
    user: member.id, userName: member.displayName, userTag: member.user.username, userAvatar: member.user.displayAvatarURL({ size: 64 }),
    claimedBy: lead.id, claimedByName: lead.displayName, claimedAt: Date.now(),
  };
  save();
  await thread.members.add(member.id);
  await thread.members.add(lead.id).catch(() => {});
  await thread.send(card({
    sections: [`## ${em('beta')} Deine Beta-Bewerbung\nHallo <@${member.id}>! <@${lead.id}> aus dem Ayvo Team betreut deine Bewerbung und schreibt hier mit dir. Fragen zur Beta kannst du direkt hier stellen.`],
    rows: [new ActionRowBuilder().addComponents(button('ticket:close', 'Gespräch beenden', 'schloss'))],
    mentions: { users: [member.id, lead.id] },
  }));
  return thread;
}

/** Offener Thread eines Beta-Gesprächs oder null (geschlossen, gelöscht oder archiviert). */
export async function betaThread(client, id) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return null;
  const thread = await threadOf(client, id);
  if (!thread) { Object.assign(t, { closedAt: Date.now(), closedByName: 'System (Thread gelöscht)' }); save(); }
  if (thread?.archived) await thread.setArchived(false).catch(() => {}); // nach einer Woche Ruhe archiviert Discord von selbst
  return thread;
}

/** Beta-Gespräch an eine andere Person geben: neue dazu, bisherige raus, im Thread Bescheid sagen. */
export async function moveBetaThread(client, id, lead) {
  const t = state.tickets[id];
  if (!t || t.closedAt || t.claimedBy === lead.id) return;
  const before = t.claimedBy;
  Object.assign(t, { claimedBy: lead.id, claimedByName: lead.displayName, claimedAt: Date.now() });
  save();
  const thread = await betaThread(client, id);
  await thread?.members.add(lead.id).catch(() => {});
  if (before) await thread?.members.remove(before).catch(() => {});
  await thread?.send({ content: `${em('beta')} Ab jetzt betreut dich <@${lead.id}>.`, allowedMentions: { users: [lead.id] } }).catch(console.error);
}

/** Offenes Ticket eines Users (für die Website ohne Interaction). */
export const openTicketFor = (client, userId) => openTicketOf(client, userId);

// Formular abgeschickt -> privater Thread
export async function createTicket(i, type) {
  const t = TICKET_TYPES[type];
  if (!t) return;
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const open = await openTicketOf(i.client, i.user.id); // zweites Formular parallel abgeschickt
  if (open) return i.editReply(`${em('info')} Du hast bereits ein offenes Ticket: ${open}`);

  const thread = await openThread(i.guild, i.member, type, i.fields.getTextInputValue('subject'), i.fields.getTextInputValue('details'));
  await i.editReply(`${em('erfolg')} Dein Ticket ist eröffnet: ${thread}`);
}

// ---------- Aktionen (genutzt von Discord-Buttons und Team-Panel). Rückgabe: Fehlertext oder null ----------
export async function claim(client, id, member) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  if (t.type === 'beta') return BETA_FIXED;
  if (t.claimedBy) return `Bereits übernommen von ${t.claimedByName}.`;
  Object.assign(t, { claimedBy: member.id, claimedByName: member.displayName, claimedAt: Date.now() });
  delete t.bot; // ab jetzt ist ein Mensch zuständig
  save();
  const thread = await threadOf(client, id);
  setDot(thread, 'work');
  await thread?.send({ content: `${em('support')} <@${member.id}> kümmert sich ab jetzt um dein Ticket.`, allowedMentions: { parse: [] } });
  log(member.guild, card({ sections: [`### ${em('support')} Ticket #${t.num} übernommen
von <@${member.id}> · <#${id}>`] }));
  return null;
}

/** Ticket an ein aktives Teammitglied geben (/zuweisen, Team-Panel). Weitergeben darf, wer es hat, oder das Management. */
export async function assign(client, id, actor, targetId) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  if (t.type === 'beta') return BETA_FIXED;
  if (t.claimedBy === targetId) return `Das Ticket liegt schon bei ${t.claimedByName}.`;
  if (t.claimedBy && t.claimedBy !== actor.id && !actor.permissions.has(PermissionFlagsBits.ManageGuild)) {
    return `Nur ${t.claimedByName} oder das Management kann das Ticket weitergeben.`;
  }
  const team = await activeTeam(actor.guild, t);
  const target = team.find((m) => m.id === targetId);
  if (!target) {
    return `Zuweisen geht nur an Teammitglieder, die in den letzten ${ACTIVE_MINUTES} Minuten etwas geschrieben haben` +
      (team.length ? `: ${team.map((m) => m.displayName).join(', ')}.` : '. Gerade ist niemand aktiv.');
  }
  const before = t.claimedByName;
  Object.assign(t, { claimedBy: target.id, claimedByName: target.displayName, claimedAt: Date.now(), assignedAuto: false });
  delete t.bot;
  save();
  const thread = await threadOf(client, id);
  await thread?.members.add(target.id).catch(() => {});
  await thread?.send({ content: `${em('support')} <@${target.id}>, **${actor.displayName}** hat dir dieses Ticket zugewiesen.`, allowedMentions: { users: [target.id] } });
  log(actor.guild, card({ sections: [`### ${em('support')} Ticket #${t.num} zugewiesen\nan <@${target.id}> von <@${actor.id}>${before ? ` (vorher bei ${before})` : ''} · <#${id}>`] }));
  return null;
}

/** Übernahme zurückgeben. Darf, wer das Ticket hat, oder das Management (Server verwalten). */
export async function unclaim(client, id, member) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  if (t.type === 'beta') return BETA_FIXED;
  if (!t.claimedBy) return 'Das Ticket hat noch niemand übernommen.';
  if (t.claimedBy !== member.id && !member.permissions.has(PermissionFlagsBits.ManageGuild)) {
    return `Nur ${t.claimedByName} oder das Management kann das Ticket freigeben.`;
  }
  const before = t.claimedByName;
  delete t.claimedBy; delete t.claimedByName; delete t.claimedAt;
  save();
  const thread = await threadOf(client, id);
  setDot(thread, 'open');
  await thread?.send({ content: `${em('info')} Das Ticket ist wieder frei. Gleich übernimmt ein anderes Teammitglied.`, allowedMentions: { parse: [] } });
  log(member.guild, card({ sections: [`### ${em('info')} Ticket #${t.num} freigegeben\nvon <@${member.id}> (vorher bei ${before}) · <#${id}>`] }));
  return null;
}

/** /call: holt alle mit der Rolle `key` (siehe CALLS) in den Thread und pingt sie. Je Rolle höchstens alle 10 Minuten. */
export async function callRole(client, id, member, key) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  const role = member.guild.roles.cache.get(state.roles[key]);
  if (!CALLS.some(([k]) => k === key) || !role) return 'Diese Rolle gibt es nicht.';
  t.called ??= {};
  if (Date.now() - (t.called[key] ?? 0) < 10 * 60_000) return `${role.name} wurde gerade erst gerufen. Bitte warte ein paar Minuten.`;
  const thread = await threadOf(client, id);
  if (!thread) return 'Der Ticket-Thread existiert nicht mehr.';
  // Braucht den "Server Members Intent" für alle Mitglieder, sonst nur die, die der Bot kennt.
  const all = await member.guild.members.list({ limit: 1000 }).catch(() => member.guild.members.cache);
  const ids = [...all.values()].filter((m) => !m.user.bot && m.id !== member.id && m.roles.cache.has(role.id)).slice(0, 10).map((m) => m.id);
  if (!ids.length) return `Außer dir hat niemand die Rolle ${role.name}.`;
  t.called[key] = Date.now();
  noteAdded(t, ids);
  for (const uid of ids) await thread.members.add(uid).catch(() => {}); // privater Thread: sonst sehen sie ihn nicht in ihrer Liste
  await thread.send({
    content: `${em('warnung')} ${ids.map((uid) => `<@${uid}>`).join(' ')}, ihr werdet als **${role.name}** in diesem Ticket gebraucht. Gerufen von **${member.displayName}**.`,
    allowedMentions: { users: ids },
  });
  log(member.guild, card({ sections: [`### ${em('warnung')} ${role.name} gerufen\nTicket #${t.num} · von <@${member.id}> · <#${id}>`] }));
  return null;
}

// ---------- Fertige Tickets: kurz nach dem Schließen löscht der Bot den Thread, der Verlauf bleibt im Panel und als Transkript ----------
const DELETE_AFTER = 5 * 60_000; // so lange kann man die Abschlussnachricht noch lesen
/** Antwort auf eine Bewerbung in einem schon geschlossenen Ticket: erst einen Tag später löschen. */
export function keepClosed(id) {
  const t = state.tickets[id];
  if (t?.deleteAt) { t.deleteAt = Date.now() + 24 * 60 * 60_000; save(); }
}
// Bewerbung noch offen: Die Entscheidung kommt in diesen Thread, also bleibt er bis dahin
const waits = (id, t) => t.type === 'apply' && Object.values(state.applications ?? {}).some((a) => a.thread === id && a.status === 'offen');
let sweeping = false;
/** Fällige Threads löschen. Erst wenn der Verlauf gesichert ist, sonst bleibt der Thread und der nächste Versuch kommt in 10 Minuten. */
export async function sweepTickets(client) {
  if (sweeping) return;
  sweeping = true;
  try {
    for (const [id, t] of Object.entries(state.tickets)) {
      if (!t.deleteAt || t.deleteAt > Date.now() || waits(id, t)) continue;
      try {
        const thread = await client.channels.fetch(id);
        saveMessages(id, await allMessages(thread));
        await thread.delete(`Ticket ${t.num} ist fertig`);
        delete t.deleteAt;
      } catch (e) {
        if (e.code === 10003) delete t.deleteAt; // Thread gibt es schon nicht mehr
        else { t.deleteAt = Date.now() + 10 * 60_000; console.error(`[tickets] Ticket ${t.num} nicht gelöscht:`, e.message); }
      }
      save();
    }
  } finally { sweeping = false; }
}

export async function close(client, id, member, reason = null) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  Object.assign(t, { closedAt: Date.now(), closedBy: member.id, closedByName: member.displayName, closeReason: reason, deleteAt: Date.now() + DELETE_AFTER });
  const why = reason ? `
**Grund:** ${reason}` : '';
  save();
  const thread = await threadOf(client, id);
  await thread?.send(card({
    sections: [`### ${em('schloss')} Ticket geschlossen
Geschlossen von <@${member.id}>.${why}
Danke, dass du dich an den Ayvo Support gewandt hast. ` +
      `Neue Fragen? Öffne jederzeit ein neues Ticket in <#${state.channels.support}>.\n-# Der Bot löscht dieses Ticket gleich.${t.web ? '' : ' Den Verlauf bekommst du per DM.'}`],
  }));
  // Transkript vor dem Archivieren: ins Ticket-Log und per DM an den Ersteller
  const file = thread && await allMessages(thread).then((msgs) => ({ name: transcriptName(t), data: transcriptHtml(t, msgs) }))
    .catch((err) => { console.error('Transkript:', err); return null; });
  // Link zum Transkript auf der Website (Login mit Discord: Team und die Person, die das Ticket eröffnet hat)
  const web = webUrl(`/transkript/${id}`);
  const view = (label) => (web && file ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(web))] : []);
  log(member.guild, card({
    rows: view('Transkript ansehen'),
    sections: [`### ${em('schloss')} Ticket #${t.num} geschlossen
von <@${member.id}> · eröffnet von ${escapeMarkdown(t.userName ?? 'Unbekannt')}${why}${file ? '' : '\n-# Kein Transkript: Der Verlauf konnte nicht gelesen werden.'}`],
    attachments: file ? [file] : [],
  }));
  if (t.web) mailClosed(t).catch(console.error);
  else if (file) {
    client.users.send(t.user, card({
      sections: [`### ${em('schloss')} Dein Ticket #${t.num} wurde geschlossen${why}
Im Anhang findest du den kompletten Verlauf zum Nachlesen. Neue Fragen? Öffne jederzeit ein neues Ticket in <#${state.channels.support}>.`],
      attachments: [file],
      rows: view('Im Browser ansehen'),
    })).catch(() => {}); // DMs geschlossen: dann eben nicht
  }
  await thread?.edit({ name: dotName(thread.name, 'done'), locked: true, archived: true, reason: `Ticket ${t.num} geschlossen` });
  return null;
}

/** Antwort aus dem Team-Panel: der Bot schreibt im Namen des Teammitglieds in den Thread. */
export async function reply(client, id, member, text) {
  noteActivity(member); // Antwort im Team-Panel zählt wie eine Nachricht in Discord
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist geschlossen.';
  if (!mayWrite(t, member)) return writeHint(t);
  const thread = await threadOf(client, id);
  if (!thread) return 'Der Ticket-Thread existiert nicht mehr.';
  // @benutzername oder @Anzeigename (ohne Leerzeichen) wird zur echten Erwähnung, damit die Person einen Ping bekommt
  text = text.replace(/(^|[^\w<@])@([\w.]{2,32})(?![\w.])/g, (all, pre, name) => {
    const n = name.toLowerCase();
    const m = thread.guild.members.cache.find((x) => !x.user.bot && (x.user.username.toLowerCase() === n || x.displayName.toLowerCase() === n));
    return m ? `${pre}<@${m.id}>` : all;
  });
  // Als Karte wie die übrigen Bot-Nachrichten. Erwähnt wird nur, wer im Text als <@id> steht (nie @everyone oder Rollen).
  const users = [...new Set([...text.matchAll(/<@!?(\d{17,20})>/g)].map((x) => x[1]))].slice(0, 20);
  if (t.type !== 'beta') await noteTeamReply(thread.guild, id);
  await thread.send(card({ sections: [`**${member.displayName}** · ${t.type === 'beta' ? 'Ayvo Beta-Team' : 'Ayvo Support'}
${withEmojis(text)}`], mentions: { users } }));
  notifyOwner(thread, t, member.displayName, text).catch(console.error);
  return null;
}

// ---------- Auslastung beim Öffnen: wie viel los ist und wie lange eine erste Antwort meist dauert ----------
const mins = (ms) => { const m = Math.max(1, Math.round(ms / 60_000)); return m >= 90 ? `${Math.round(m / 60)} Stunden` : `${m} Minuten`; };
export function waitText(active) {
  const all = Object.values(state.tickets).filter((x) => !['apply', 'beta'].includes(x.type));
  const open = all.filter((x) => !x.closedAt).length;
  // Median der letzten 20 ersten Antworten aus dem Team (Discord oder Panel); erst ab drei Werten
  const times = all.filter((x) => x.firstReplyAt).sort((a, b) => b.createdAt - a.createdAt).slice(0, 20).map((x) => x.firstReplyAt - (x.teamAt ?? x.createdAt)).sort((a, b) => a - b);
  const typical = times.length >= 3 ? times[Math.floor(times.length / 2)] : null;
  return `**Auslastung:** ${open} ${open === 1 ? 'offenes Ticket' : 'offene Tickets'}, ${active} aus dem Team gerade aktiv.` +
    (typical ? ` Eine erste Antwort kommt meist nach etwa ${mins(typical)}.` : '') + (active ? '' : ' Gerade ist niemand aktiv, es kann etwas länger dauern.');
}

// ---------- /close [grund] und /close-request [grund] im Ticket-Thread ----------
export async function closeCommand(i) {
  const t = state.tickets[i.channelId];
  if (!t) return i.reply(ephemeral(`${em('info')} Diesen Befehl kannst du nur in einem Ticket-Thread nutzen.`));
  if (t.closedAt) return i.reply(ephemeral(`${em('info')} Dieses Ticket ist bereits geschlossen.`));
  const reason = i.options.getString('grund')?.trim() || null;
  if (i.commandName === 'close') {
    if (i.user.id !== t.user && !runs(i.member, t)) return i.reply(ephemeral(`${em('schloss')} Nur der Ersteller oder das Support-Team kann das Ticket schließen.`));
    await i.reply(ephemeral(`${em('schloss')} Ticket wird geschlossen.`)); // vorher antworten: danach ist der Thread archiviert
    return close(i.client, i.channelId, i.member, reason);
  }
  if (!runs(i.member, t)) return i.reply(ephemeral(`${em('schloss')} Das kann nur das Support-Team.`));
  return i.reply(closeRequestCard(t, i.member.displayName, reason));
}

/** Frage an die Person, ob das Ticket zu kann (Buttons Ja/Nein). Auch für die KI, wenn die Person schließen möchte. */
export function closeRequestCard(t, byName, reason) {
  return card({
    sections: [`### ${em('schloss')} Kann das Ticket geschlossen werden?
<@${t.user}>, **${byName}** möchte dieses Ticket schließen.` +
      `${reason ? `
**Grund:** ${reason}` : ''}
Ist dein Anliegen erledigt?`],
    rows: [new ActionRowBuilder().addComponents(
      button('ticket:close', 'Ja, schließen', 'erfolg', ButtonStyle.Primary),
      button('ticket:keep', 'Nein, offen lassen', 'fehler'),
    )],
    mentions: { users: [t.user] },
  });
}

/** Team-Panel: dieselbe Frage wie /close-request in den Ticket-Thread schicken. */
export async function closeRequest(client, id, member) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  const thread = await threadOf(client, id);
  if (!thread) return 'Der Ticket-Thread ist nicht erreichbar.';
  await thread.send(closeRequestCard(t, member.displayName, null));
  return null;
}

/** "Nein, offen lassen" unter /close-request. */
export async function keepTicket(i) {
  const t = state.tickets[i.channelId];
  if (t && i.user.id !== t.user && !isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Das entscheidet die Person, die das Ticket eröffnet hat.`));
  return i.update(card({ sections: [`### ${em('info')} Ticket bleibt offen
**${i.member.displayName}** hat noch ein Anliegen. Schreib einfach hier weiter.`] }));
}

// ---------- Discord-Buttons im Ticket-Thread ----------
export async function claimTicket(i) {
  if (!isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Nur das Support-Team kann Tickets übernehmen.`));
  await i.deferUpdate();
  const err = await claim(i.client, i.channelId, i.member);
  if (err) await i.followUp(ephemeral(`${em('info')} ${err}`));
}

// ---------- Slash-Befehle im Ticket-Thread: /claim, /unclaim, /call ----------
/** /add: jemanden zusätzlich in den privaten Ticket-Thread holen, z.B. einen Freund des Erstellers oder jemanden aus dem Team. */
export async function addUser(client, id, actor, targetId) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  if (!mayWrite(t, actor)) return writeHint(t); // sonst holt man sich einfach selbst dazu
  const member = await actor.guild.members.fetch(targetId).catch(() => null);
  if (!member) return 'Diese Person ist nicht auf dem Server.';
  if (member.user.bot) return 'Bots kann man nicht hinzufügen.';
  const thread = await client.channels.fetch(id);
  if (thread.members.cache.has(member.id) && mayWrite(t, member)) return `${member.displayName} ist schon im Ticket.`;
  await thread.members.add(member.id);
  noteAdded(t, [member.id]);
  await thread.send(card({ sections: [`${em('community')} <@${member.id}> wurde von <@${actor.id}> zum Ticket hinzugefügt.`], mentions: { users: [member.id] } }));
  return null;
}

const TICKET_COMMANDS = {
  claim: [claim, 'Du hast das Ticket übernommen.'],
  unclaim: [unclaim, 'Das Ticket ist wieder frei.'],
  call: [callRole, 'Gerufen. Die Personen sind jetzt im Ticket.'],
  zuweisen: [assign, 'Zugewiesen.'],
  add: [addUser, 'Hinzugefügt.'],
};
export async function ticketCommand(i) {
  if (!state.tickets[i.channelId]) return i.reply(ephemeral(`${em('info')} Diesen Befehl kannst du nur in einem Ticket-Thread nutzen.`));
  if (!isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Das kann nur das Support-Team.`));
  const [fn, done] = TICKET_COMMANDS[i.commandName];
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const err = await fn(i.client, i.channelId, i.member, i.options.getString('rolle') ?? i.options.getUser('user')?.id);
  return i.editReply(err ? `${em('info')} ${err}` : `${em('erfolg')} ${done}`);
}

export async function closeTicket(i) {
  const t = state.tickets[i.channelId];
  if (t && i.user.id !== t.user && !runs(i.member, t)) {
    return i.reply(ephemeral(`${em('schloss')} Nur der Ersteller oder das Support-Team kann das Ticket schließen.`));
  }
  await i.deferUpdate();
  const err = await close(i.client, i.channelId, i.member);
  if (err) await i.followUp(ephemeral(err));
}

// ---------- DM bei neuer Antwort ----------
// Wer in den letzten 20 Minuten nicht im eigenen Ticket geschrieben hat, bekommt bei einer Antwort eine DM.
// Höchstens eine DM pro Ticket alle 20 Minuten. Nur im Speicher: nach einem Neustart gilt die Person als abwesend.
const AWAY_MS = 20 * 60_000;
const ownerSeen = new Map(); // Ticket-ID -> Zeitpunkt der letzten Nachricht der Person
const dmSent = new Map(); // Ticket-ID -> Zeitpunkt der letzten DM
/** Letzte Nachricht der Person im Ticket (für Benachrichtigungen der Desktop-App), nur seit dem letzten Neustart. */
export const ownerLastAt = (id) => ownerSeen.get(id) ?? 0;

/** Bei jeder Nachricht in einem Ticket: Person schreibt -> merken; Team schreibt (Discord) -> evtl. DM. */
export async function onTicketActivity(msg) {
  const t = state.tickets[msg.channelId];
  if (!t || t.closedAt || msg.system || msg.author.bot) return; // Bot-Nachrichten: Panel-Antworten melden sich selbst über reply()
  if (msg.author.id === t.user) return void ownerSeen.set(msg.channelId, Date.now());
  await notifyOwner(msg.channel, t, msg.member?.displayName ?? msg.author.username, msg.content);
}

export async function notifyOwner(thread, t, from, content = '') {
  if (t.web) { // Online-Support: jede Antwort als Mail, ohne Pause
    const text = String(content).trim() || '(Anhang oder Bild: Das Team hat eine Datei geschickt. Bitte frag in deiner Antwort nach, wir senden sie dir dann zu.)';
    return mailReply(t, from, text).catch(() => thread.send({ content: 'Die Mail an den Kunden konnte nicht gesendet werden. Bitte versuche es gleich noch einmal oder melde das dem Management.' }).catch(() => {}));
  }
  const now = Date.now();
  if (now - (ownerSeen.get(thread.id) ?? t.createdAt ?? 0) < AWAY_MS || now - (dmSent.get(thread.id) ?? 0) < AWAY_MS) return;
  dmSent.set(thread.id, now);
  const user = await thread.client.users.fetch(t.user).catch(() => null);
  const preview = String(content).replace(/\s+/g, ' ').trim();
  await user?.send(card({
    sections: [`### ${em('ticket')} Neue Nachricht in deinem Ticket #${t.num}\n**${from}** hat in „${t.subject ?? 'Ticket'}“ geantwortet.` +
      (preview ? `\n>>> ${preview.length > 300 ? `${preview.slice(0, 300)} …` : preview}` : '')],
    rows: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Zum Ticket').setURL(thread.url))],
  })).catch(() => {}); // DMs geschlossen: nichts zu tun
}
