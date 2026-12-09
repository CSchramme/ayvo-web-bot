// Ticket-System über private Threads im #support-Kanal.
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, MessageFlags, ModalBuilder, PermissionFlagsBits,
  TextInputStyle, ThreadAutoArchiveDuration,
} from 'discord.js';
import { APPLY_PING, CALLS, TICKET_PING, TICKET_TYPES } from './config.js';
import { withEmojis } from './posts.js';
import { allMessages, transcriptHtml, transcriptName } from './transcript.js';
import { button, card, em, ephemeral, save, state, teamPing, webUrl } from './ui.js';

// Staff = darf Threads in #support verwalten (Support, Moderator, Developer, Management, Discord Manager, Founder).
// Ohne bekannten #support-Kanal (z.B. vor /setup) zählt das Server-weite Recht.
export function isStaff(member) {
  const support = member.guild.channels.cache.get(state.channels.support);
  return (support ? member.permissionsIn(support) : member.permissions).has(PermissionFlagsBits.ManageThreads);
}
const log = (guild, payload) => guild.channels.cache.get(state.channels.ticketLog)?.send(payload).catch(console.error);
const threadOf = (client, id) => client.channels.fetch(id).catch(() => null);

// state.tickets[threadId] bleibt nach dem Schließen als Verlauf für das Team-Panel erhalten (closedAt gesetzt).
// shortcut: alle Tickets liegen in data/state.json, bei vielen tausend Tickets auf eine Datenbank umstellen.

/** Offenes Ticket eines Users. Gelöschte/archivierte Threads werden als geschlossen markiert. */
async function openTicketOf(client, userId) {
  for (const [id, t] of Object.entries(state.tickets)) {
    if (t.user !== userId || t.closedAt) continue;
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
export async function openThread(guild, member, type, subject, details) {
  const t = TICKET_TYPES[type];
  const num = String(++state.ticketCount).padStart(4, '0');
  save();

  const support = guild.channels.cache.get(state.channels.support);
  const thread = await support.threads.create({
    name: `${num} · ${t.label} · ${member.user.username}`.slice(0, 100),
    type: ChannelType.PrivateThread,
    invitable: false,
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
    reason: `Ticket ${num} von ${member.user.tag}`,
  });
  await thread.members.add(member.id);
  state.tickets[thread.id] = {
    num, type, subject, details, createdAt: Date.now(),
    user: member.id, userName: member.displayName, userTag: member.user.username, userAvatar: member.user.displayAvatarURL({ size: 64 }),
  };
  save();

  const ping = teamPing(type === 'apply' ? APPLY_PING : TICKET_PING);
  await thread.send(card({
    sections: [
      `## ${em('ticket')} Ticket #${num}\n` +
      `Hallo <@${member.id}>, danke für deine Anfrage. Das Team (${ping.text}) meldet sich hier so schnell wie möglich.\n\n` +
      `**Kategorie:** ${em(t.emoji)} ${t.label}\n**Betreff:** ${subject}`,
      `>>> ${details}`,
    ],
    footer: 'Schließe das Ticket, sobald dein Anliegen geklärt ist. Teile hier keine Passwörter.',
    rows: [new ActionRowBuilder().addComponents(
      button('ticket:claim', 'Übernehmen', 'support'),
      button('ticket:close', 'Ticket schließen', 'schloss', ButtonStyle.Danger),
    )],
    mentions: { users: [member.id], roles: ping.ids },
  }));

  const panel = process.env.DISCORD_CLIENT_SECRET && process.env.PUBLIC_URL;
  log(guild, card({
    sections: [`### ${em('ticket')} Ticket #${num} eröffnet\n**Von:** <@${member.id}> (${member.user.tag})\n**Kategorie:** ${t.label}\n**Betreff:** ${subject}\n**Thread:** ${thread}`],
    rows: panel ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link)
      .setLabel('Im Team-Panel öffnen').setURL(`${panel.replace(/\/$/, '')}/panel#ticket=${thread.id}`))] : [],
  }));
  return thread;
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
  if (t.claimedBy) return `Bereits übernommen von ${t.claimedByName}.`;
  Object.assign(t, { claimedBy: member.id, claimedByName: member.displayName, claimedAt: Date.now() });
  save();
  const thread = await threadOf(client, id);
  await thread?.send({ content: `${em('support')} <@${member.id}> kümmert sich ab jetzt um dein Ticket.`, allowedMentions: { parse: [] } });
  log(member.guild, card({ sections: [`### ${em('support')} Ticket #${t.num} übernommen
von <@${member.id}> · <#${id}>`] }));
  return null;
}

/** Übernahme zurückgeben. Darf, wer das Ticket hat, oder das Management (Server verwalten). */
export async function unclaim(client, id, member) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  if (!t.claimedBy) return 'Das Ticket hat noch niemand übernommen.';
  if (t.claimedBy !== member.id && !member.permissions.has(PermissionFlagsBits.ManageGuild)) {
    return `Nur ${t.claimedByName} oder das Management kann das Ticket freigeben.`;
  }
  const before = t.claimedByName;
  delete t.claimedBy; delete t.claimedByName; delete t.claimedAt;
  save();
  const thread = await threadOf(client, id);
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
  save();
  for (const uid of ids) await thread.members.add(uid).catch(() => {}); // privater Thread: sonst sehen sie ihn nicht in ihrer Liste
  await thread.send({
    content: `${em('warnung')} ${ids.map((uid) => `<@${uid}>`).join(' ')}, ihr werdet als **${role.name}** in diesem Ticket gebraucht. Gerufen von **${member.displayName}**.`,
    allowedMentions: { users: ids },
  });
  log(member.guild, card({ sections: [`### ${em('warnung')} ${role.name} gerufen\nTicket #${t.num} · von <@${member.id}> · <#${id}>`] }));
  return null;
}

export async function close(client, id, member, reason = null) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  Object.assign(t, { closedAt: Date.now(), closedBy: member.id, closedByName: member.displayName, closeReason: reason });
  const why = reason ? `
**Grund:** ${reason}` : '';
  save();
  const thread = await threadOf(client, id);
  await thread?.send(card({
    sections: [`### ${em('schloss')} Ticket geschlossen
Geschlossen von <@${member.id}>.${why}
Danke, dass du dich an den Ayvo Support gewandt hast. ` +
      `Neue Fragen? Öffne jederzeit ein neues Ticket in <#${state.channels.support}>.`],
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
von <@${member.id}> · <#${id}>${why}${file ? '' : '\n-# Kein Transkript: Der Verlauf konnte nicht gelesen werden.'}`],
    attachments: file ? [file] : [],
  }));
  if (file) {
    client.users.send(t.user, card({
      sections: [`### ${em('schloss')} Dein Ticket #${t.num} wurde geschlossen${why}
Im Anhang findest du den kompletten Verlauf zum Nachlesen. Neue Fragen? Öffne jederzeit ein neues Ticket in <#${state.channels.support}>.`],
      attachments: [file],
      rows: view('Im Browser ansehen'),
    })).catch(() => {}); // DMs geschlossen: dann eben nicht
  }
  await thread?.edit({ locked: true, archived: true, reason: `Ticket ${t.num} geschlossen` });
  return null;
}

/** Antwort aus dem Team-Panel: der Bot schreibt im Namen des Teammitglieds in den Thread. */
export async function reply(client, id, member, text) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist geschlossen.';
  const thread = await threadOf(client, id);
  if (!thread) return 'Der Ticket-Thread existiert nicht mehr.';
  await thread.send({ content: `**${member.displayName}** · Ayvo Support
${withEmojis(text)}`, allowedMentions: { parse: [] } });
  return null;
}

// ---------- /close [grund] und /close-request [grund] im Ticket-Thread ----------
export async function closeCommand(i) {
  const t = state.tickets[i.channelId];
  if (!t) return i.reply(ephemeral(`${em('info')} Diesen Befehl kannst du nur in einem Ticket-Thread nutzen.`));
  if (t.closedAt) return i.reply(ephemeral(`${em('info')} Dieses Ticket ist bereits geschlossen.`));
  const reason = i.options.getString('grund')?.trim() || null;
  if (i.commandName === 'close') {
    if (i.user.id !== t.user && !isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Nur der Ersteller oder das Support-Team kann das Ticket schließen.`));
    await i.reply(ephemeral(`${em('schloss')} Ticket wird geschlossen.`)); // vorher antworten: danach ist der Thread archiviert
    return close(i.client, i.channelId, i.member, reason);
  }
  if (!isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Das kann nur das Support-Team.`));
  return i.reply(card({
    sections: [`### ${em('schloss')} Kann das Ticket geschlossen werden?
<@${t.user}>, **${i.member.displayName}** möchte dieses Ticket schließen.` +
      `${reason ? `
**Grund:** ${reason}` : ''}
Ist dein Anliegen erledigt?`],
    rows: [new ActionRowBuilder().addComponents(
      button('ticket:close', 'Ja, schließen', 'erfolg', ButtonStyle.Primary),
      button('ticket:keep', 'Nein, offen lassen', 'fehler'),
    )],
    mentions: { users: [t.user] },
  }));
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
const TICKET_COMMANDS = {
  claim: [claim, 'Du hast das Ticket übernommen.'],
  unclaim: [unclaim, 'Das Ticket ist wieder frei.'],
  call: [callRole, 'Gerufen. Die Personen sind jetzt im Ticket.'],
};
export async function ticketCommand(i) {
  if (!state.tickets[i.channelId]) return i.reply(ephemeral(`${em('info')} Diesen Befehl kannst du nur in einem Ticket-Thread nutzen.`));
  if (!isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Das kann nur das Support-Team.`));
  const [fn, done] = TICKET_COMMANDS[i.commandName];
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const err = await fn(i.client, i.channelId, i.member, i.options.getString('rolle'));
  return i.editReply(err ? `${em('info')} ${err}` : `${em('erfolg')} ${done}`);
}

export async function closeTicket(i) {
  const t = state.tickets[i.channelId];
  if (t && i.user.id !== t.user && !isStaff(i.member)) {
    return i.reply(ephemeral(`${em('schloss')} Nur der Ersteller oder das Support-Team kann das Ticket schließen.`));
  }
  await i.deferUpdate();
  const err = await close(i.client, i.channelId, i.member);
  if (err) await i.followUp(ephemeral(err));
}
