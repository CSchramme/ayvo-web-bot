// Testaufgabe für Developer: steht im Ticket (automatisch bei Developer-Bewerbungen, sonst mit /testaufgabe),
// abgegeben wird per Button mit einem GitHub-Link. Die Abgabe pingt Lead Developer und steht bei der Bewerbung.
import { ActionRowBuilder, ButtonStyle, ModalBuilder, TextInputStyle } from 'discord.js';
import { DEV_TASK } from './config.js';
import { isDevLead } from './devboard.js';
import { devTaskPdf } from './pdf.js';
import { button, card, em, ephemeral, save, state } from './ui.js';

state.devTasks ??= {}; // Ticket-ID -> { user, at, url, note, submittedAt }

/** github.com/name/repo (auch ohne https, mit .git oder / am Ende) -> https://github.com/name/repo, sonst null. */
export function repoUrl(v) {
  const m = String(v ?? '').trim().match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/i);
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

/** Abgabe zu einem Ticket (für Team-Panel und Online-Ansicht), oder null. */
export const devTaskOf = (threadId) => {
  const t = state.devTasks[threadId];
  return t?.url ? { url: t.url, note: t.note } : null;
};

export async function postDevTask(thread, userId, at = Date.now()) {
  state.devTasks[thread.id] ??= { user: userId, at };
  save();
  const due = Math.floor((state.devTasks[thread.id].at + DEV_TASK.days * 86_400_000) / 1000);
  const name = thread.guild?.members.cache.get(userId)?.displayName ?? '';
  const pdf = await devTaskPdf({ name, due: due * 1000 }).catch((err) => { console.error('Testaufgabe-PDF:', err); return null; }); // ohne PDF trotzdem posten
  await thread.send(card({
    sections: [`## ${em('einstellungen')} Testaufgabe: ${DEV_TASK.title}\n<@${userId}>, das ist deine Testaufgabe.\n\n${DEV_TASK.text}`,
      `**Abgabe bis:** <t:${due}:D> (<t:${due}:R>). Abgeben mit dem Button unten. Solange das Ticket offen ist, kannst du den Link noch ändern.`],
    rows: [new ActionRowBuilder().addComponents(button(`devtask:open:${thread.id}`, 'Testaufgabe abgeben', 'erfolg', ButtonStyle.Success))],
    mentions: { users: [userId] },
    attachments: pdf ? [{ name: `Testaufgabe-${DEV_TASK.title}.pdf`, data: pdf }] : [],
  }));
}

/** /testaufgabe im Ticket: Lead Developer und Leitung geben der Person im Ticket die Testaufgabe. */
export async function devTaskCommand(i) {
  if (!isDevLead(i.member)) return i.reply(ephemeral(`${em('schloss')} Testaufgaben vergeben Lead Developer und die Leitung.`));
  const ticket = state.tickets[i.channelId];
  if (!ticket || ticket.closedAt) return i.reply(ephemeral(`${em('info')} Nur in einem offenen Ticket: Die Testaufgabe geht an die Person, die es eröffnet hat.`));
  if (state.devTasks[i.channelId]?.url) return i.reply(ephemeral(`${em('info')} In diesem Ticket ist schon eine Testaufgabe abgegeben: ${state.devTasks[i.channelId].url}`));
  await postDevTask(i.channel, ticket.user);
  return i.reply(ephemeral(`${em('erfolg')} Testaufgabe an <@${ticket.user}> gepostet.`));
}

const own = (i, threadId) => {
  const t = state.devTasks[threadId];
  if (!t || t.user !== i.user.id) return [null, `${em('schloss')} Abgeben kann nur, wer die Testaufgabe bekommen hat.`];
  if (!state.tickets[threadId] || state.tickets[threadId].closedAt) return [null, `${em('info')} Das Ticket ist geschlossen, eine Abgabe ist nicht mehr möglich.`];
  return [t, null];
};

export async function devTaskButton(i, threadId) {
  const [t, err] = own(i, threadId);
  if (err) return i.reply(ephemeral(err));
  return i.showModal(new ModalBuilder().setCustomId(`devtask:submit:${threadId}`).setTitle('Testaufgabe abgeben').addLabelComponents(
    (l) => l.setLabel('GitHub-Repository').setDescription('z.B. https://github.com/deinname/ayvo-testaufgabe')
      .setTextInputComponent((x) => {
        x.setCustomId('repo').setStyle(TextInputStyle.Short).setMaxLength(200);
        return t.url ? x.setValue(t.url) : x;
      }),
    (l) => l.setLabel('Anmerkungen').setDescription('Optional: was noch fehlt, wofür du KI genutzt hast')
      .setTextInputComponent((x) => x.setCustomId('note').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(800)),
  ));
}

export async function submitDevTask(i, threadId) {
  const [t, err] = own(i, threadId);
  if (err) return i.reply(ephemeral(err));
  const url = repoUrl(i.fields.getTextInputValue('repo'));
  if (!url) return i.reply(ephemeral(`${em('fehler')} Bitte den Link zu einem GitHub-Repository angeben, z.B. https://github.com/deinname/ayvo-testaufgabe`));
  const note = i.fields.getTextInputValue('note').trim();
  const again = !!t.url;
  Object.assign(t, { url, note, submittedAt: Date.now() });
  save();
  const lead = state.roles.devLead;
  return i.reply(card({
    sections: [`### ${em('erfolg')} Testaufgabe ${again ? 'neu ' : ''}abgegeben\n<@${i.user.id}>: ${url}` +
      (note ? `\n>>> ${note}` : '') + (lead ? `\n\n<@&${lead}> bitte ansehen.` : '')],
    mentions: { roles: lead ? [lead] : [] },
  }));
}
