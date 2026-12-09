// Teambeschwerde: Mitglieder beschweren sich über ein Teammitglied. Nur Founder, Discord Manager und Management sehen sie
// (#team-beschwerden), nicht das betroffene Teammitglied. Antworten gehen per DM an die Person, die sich beschwert hat.
import {
  ActionRowBuilder, ButtonStyle, MessageFlags, ModalBuilder, PermissionFlagsBits, TextInputStyle,
} from 'discord.js';
import { isTeam, teamRole } from './teamdata.js';
import { button, card, em, ephemeral, save, state } from './ui.js';

state.complaints ??= {}; // Nummer -> { user, accused, text, proof, at, doneBy, doneAt }
state.complaintCount ??= 0;
const canHandle = (m) => m.permissions.has(PermissionFlagsBits.ManageRoles); // Founder, Discord Manager, Management

export const complaintModal = () => new ModalBuilder().setCustomId('complaint:submit').setTitle('Teambeschwerde').addLabelComponents(
  (l) => l.setLabel('Über wen?').setDescription('Das Teammitglied, um das es geht')
    .setUserSelectMenuComponent((s) => s.setCustomId('who').setMinValues(1).setMaxValues(1)),
  (l) => l.setLabel('Was ist passiert?').setDescription('Möglichst genau: wann, wo, was')
    .setTextInputComponent((x) => x.setCustomId('what').setStyle(TextInputStyle.Paragraph).setMinLength(20).setMaxLength(2000)),
  (l) => l.setLabel('Belege').setDescription('Optional: Nachrichten-Links, Ticket-Nummer, Datum')
    .setTextInputComponent((x) => x.setCustomId('proof').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500)),
);

function complaintCard(n) {
  const c = state.complaints[n];
  const quote = (s) => s.split('\n').map((l) => `> ${l}`).join('\n');
  return card({
    sections: [
      `### ${em('warnung')} Teambeschwerde #${n}\nVon <@${c.user}> · über <@${c.accused}> (${c.role ?? 'Team'}) · <t:${Math.floor(c.at / 1000)}:f>`,
      `${quote(c.text)}${c.proof ? `\n\n**Belege**\n${quote(c.proof)}` : ''}`,
    ],
    footer: c.doneAt ? `Erledigt von ${c.doneBy} · <t:${Math.floor(c.doneAt / 1000)}:R>` : 'Offen. Antworten gehen per DM an die Person, die sich beschwert hat.',
    rows: c.doneAt ? [] : [new ActionRowBuilder().addComponents(
      button(`complaint:answer:${n}`, 'Antworten', 'pfeil', ButtonStyle.Primary),
      button(`complaint:done:${n}`, 'Erledigt', 'erfolg'),
    )],
  });
}

export async function submitComplaint(i) {
  const picked = i.fields.getSelectedUsers('who')?.first();
  const accused = picked && await i.guild.members.fetch(picked.id).catch(() => null);
  if (!accused || !isTeam(accused)) return i.reply(ephemeral(`${em('info')} Das ist kein Teammitglied. Für Probleme mit anderen Mitgliedern öffne bitte ein Ticket.`));
  if (accused.id === i.user.id) return i.reply(ephemeral(`${em('info')} Über dich selbst kannst du dich nicht beschweren.`));
  const last = Object.values(state.complaints).filter((c) => c.user === i.user.id).at(-1);
  if (last && Date.now() - last.at < 10 * 60_000) return i.reply(ephemeral(`${em('info')} Du hast gerade erst eine Beschwerde geschickt. Bitte warte ein paar Minuten.`));
  const channel = i.guild.channels.cache.get(state.channels.complaints);
  if (!channel) return i.reply(ephemeral(`${em('fehler')} Beschwerden sind gerade nicht möglich. Bitte öffne ein Ticket.`));
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const n = ++state.complaintCount;
  state.complaints[n] = {
    user: i.user.id, accused: accused.id, role: teamRole(accused), at: Date.now(),
    text: i.fields.getTextInputValue('what').trim(), proof: i.fields.getTextInputValue('proof')?.trim() || null,
  };
  save();
  await channel.send(complaintCard(n));
  const dm = await i.user.send(card({
    sections: [`### ${em('erfolg')} Deine Teambeschwerde #${n} ist angekommen\nNur Founder, Discord Manager und Management sehen sie, nicht das betroffene Teammitglied. Die Antwort bekommst du hier per DM.`],
  })).then(() => true, () => false);
  return i.editReply(`${em('erfolg')} Danke, deine Beschwerde #${n} ist eingegangen. Nur Founder, Discord Manager und Management sehen sie.` +
    (dm ? ' Die Antwort kommt per DM.' : ' Bitte erlaube DMs von Servermitgliedern, sonst erreicht dich unsere Antwort nicht.'));
}

/** Buttons in #team-beschwerden: Antworten (Formular) und Erledigt. */
export async function complaintButton(i, action, n) {
  if (!canHandle(i.member)) return i.reply(ephemeral(`${em('schloss')} Nur Founder, Discord Manager und Management.`));
  if (!state.complaints[n]) return i.reply(ephemeral('Diese Beschwerde gibt es nicht mehr.'));
  if (action === 'answer') {
    return i.showModal(new ModalBuilder().setCustomId(`complaint:reply:${n}`).setTitle(`Antwort auf Beschwerde #${n}`).addLabelComponents(
      (l) => l.setLabel('Antwort').setDescription('Geht per DM an die Person, die sich beschwert hat')
        .setTextInputComponent((x) => x.setCustomId('text').setStyle(TextInputStyle.Paragraph).setMaxLength(1800)),
    ));
  }
  Object.assign(state.complaints[n], { doneBy: i.member.displayName, doneAt: Date.now() });
  save();
  return i.update(complaintCard(n));
}

export async function replyComplaint(i, n) {
  const c = state.complaints[n];
  if (!c || !canHandle(i.member)) return i.reply(ephemeral(`${em('schloss')} Nur Founder, Discord Manager und Management.`));
  const text = i.fields.getTextInputValue('text').trim();
  const user = await i.client.users.fetch(c.user).catch(() => null);
  const sent = user && await user.send(card({
    sections: [`### ${em('pfeil')} Antwort auf deine Teambeschwerde #${n}\n${text}`],
    footer: `${i.member.displayName} · Ayvo Management`,
  })).then(() => true, () => false);
  await i.reply({
    ...card({ sections: [`**Antwort von ${i.member.displayName}**${sent ? '' : ' (DM nicht zugestellt: DMs geschlossen)'}\n${text}`] }),
    allowedMentions: { parse: [] },
  });
}
