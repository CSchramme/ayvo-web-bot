// Ticket-System über private Threads im #support-Kanal.
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, MessageFlags, ModalBuilder, PermissionFlagsBits,
  TextInputStyle, ThreadAutoArchiveDuration,
} from 'discord.js';
import { TICKET_PING, TICKET_TYPES } from './config.js';
import { button, card, em, ephemeral, save, state, teamPing } from './ui.js';

// Staff = darf Threads in #support verwalten (Support, Moderator, Developer, Management, Discord Manager, Owner).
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

// Formular abgeschickt -> privater Thread
export async function createTicket(i, type) {
  const t = TICKET_TYPES[type];
  if (!t) return;
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const open = await openTicketOf(i.client, i.user.id); // zweites Formular parallel abgeschickt
  if (open) return i.editReply(`${em('info')} Du hast bereits ein offenes Ticket: ${open}`);

  const subject = i.fields.getTextInputValue('subject');
  const details = i.fields.getTextInputValue('details');
  const num = String(++state.ticketCount).padStart(4, '0');
  save();

  const support = i.guild.channels.cache.get(state.channels.support);
  const thread = await support.threads.create({
    name: `${num} · ${t.label} · ${i.user.username}`.slice(0, 100),
    type: ChannelType.PrivateThread,
    invitable: false,
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
    reason: `Ticket ${num} von ${i.user.tag}`,
  });
  await thread.members.add(i.user.id);
  state.tickets[thread.id] = {
    num, type, subject, details, createdAt: Date.now(),
    user: i.user.id, userName: i.member.displayName, userTag: i.user.username, userAvatar: i.user.displayAvatarURL({ size: 64 }),
  };
  save();

  const ping = teamPing(TICKET_PING);
  await thread.send(card({
    sections: [
      `## ${em('ticket')} Ticket #${num}\n` +
      `Hallo <@${i.user.id}>, danke für deine Anfrage. Das Team (${ping.text}) meldet sich hier so schnell wie möglich.\n\n` +
      `**Kategorie:** ${em(t.emoji)} ${t.label}\n**Betreff:** ${subject}`,
      `>>> ${details}`,
    ],
    footer: 'Schließe das Ticket, sobald dein Anliegen geklärt ist. Teile hier keine Passwörter.',
    rows: [new ActionRowBuilder().addComponents(
      button('ticket:claim', 'Übernehmen', 'support'),
      button('ticket:close', 'Ticket schließen', 'schloss', ButtonStyle.Danger),
    )],
    mentions: { users: [i.user.id], roles: ping.ids },
  }));

  const panel = process.env.DISCORD_CLIENT_SECRET && process.env.PUBLIC_URL;
  log(i.guild, card({
    sections: [`### ${em('ticket')} Ticket #${num} eröffnet\n**Von:** <@${i.user.id}> (${i.user.tag})\n**Kategorie:** ${t.label}\n**Betreff:** ${subject}\n**Thread:** ${thread}`],
    rows: panel ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link)
      .setLabel('Im Team-Panel öffnen').setURL(`${panel.replace(/\/$/, '')}/#ticket=${thread.id}`))] : [],
  }));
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

export async function close(client, id, member) {
  const t = state.tickets[id];
  if (!t || t.closedAt) return 'Dieses Ticket ist bereits geschlossen.';
  Object.assign(t, { closedAt: Date.now(), closedBy: member.id, closedByName: member.displayName });
  save();
  const thread = await threadOf(client, id);
  await thread?.send(card({
    sections: [`### ${em('schloss')} Ticket geschlossen
Geschlossen von <@${member.id}>. Danke, dass du dich an den Ayvo Support gewandt hast. ` +
      `Neue Fragen? Öffne jederzeit ein neues Ticket in <#${state.channels.support}>.`],
  }));
  log(member.guild, card({ sections: [`### ${em('schloss')} Ticket #${t.num} geschlossen
von <@${member.id}> · <#${id}>`] }));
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
${text}`, allowedMentions: { parse: [] } });
  return null;
}

// ---------- Discord-Buttons im Ticket-Thread ----------
export async function claimTicket(i) {
  if (!isStaff(i.member)) return i.reply(ephemeral(`${em('schloss')} Nur das Support-Team kann Tickets übernehmen.`));
  await i.deferUpdate();
  const err = await claim(i.client, i.channelId, i.member);
  if (err) await i.followUp(ephemeral(`${em('info')} ${err}`));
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
