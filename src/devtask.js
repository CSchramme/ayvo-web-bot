// Testaufgabe für Developer-Bewerbungen: steht im Bewerbungs-Ticket, abgegeben wird per Button mit einem GitHub-Link.
// Die Abgabe landet bei der Bewerbung (Team-Panel, Online-Ansicht) und pingt Lead Developer im Ticket.
import { ActionRowBuilder, ButtonStyle, ModalBuilder, TextInputStyle } from 'discord.js';
import { DEV_TASK } from './config.js';
import { button, card, em, ephemeral, save, state } from './ui.js';

/** github.com/name/repo (auch ohne https, mit .git oder / am Ende) -> https://github.com/name/repo, sonst null. */
export function repoUrl(v) {
  const m = String(v ?? '').trim().match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/i);
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

export async function postDevTask(thread, a) {
  const due = Math.floor((a.at + DEV_TASK.days * 86_400_000) / 1000);
  await thread.send(card({
    sections: [`## ${em('einstellungen')} Testaufgabe: ${DEV_TASK.title}\n${DEV_TASK.text}`,
      `**Abgabe bis:** <t:${due}:D> (<t:${due}:R>). Abgeben mit dem Button unten. Bis zur Entscheidung kannst du den Link noch ändern.`],
    rows: [new ActionRowBuilder().addComponents(button(`devtask:open:${a.num}`, 'Testaufgabe abgeben', 'erfolg', ButtonStyle.Success))],
  }));
}

const own = (i, num) => {
  const a = state.applicationDocs[num];
  if (!a || a.userId !== i.user.id) return [null, `${em('schloss')} Abgeben kann nur, wer sich beworben hat.`];
  if (a.status !== 'offen') return [null, `${em('info')} Über die Bewerbung ist schon entschieden, eine Abgabe ist nicht mehr nötig.`];
  return [a, null];
};

export async function devTaskButton(i, num) {
  const [a, err] = own(i, num);
  if (err) return i.reply(ephemeral(err));
  return i.showModal(new ModalBuilder().setCustomId(`devtask:submit:${num}`).setTitle('Testaufgabe abgeben').addLabelComponents(
    (l) => l.setLabel('GitHub-Repository').setDescription('z.B. https://github.com/deinname/ayvo-testaufgabe')
      .setTextInputComponent((x) => {
        x.setCustomId('repo').setStyle(TextInputStyle.Short).setMaxLength(200);
        return a.task ? x.setValue(a.task.url) : x;
      }),
    (l) => l.setLabel('Anmerkungen').setDescription('Optional: was noch fehlt, wofür du KI genutzt hast')
      .setTextInputComponent((x) => x.setCustomId('note').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(800)),
  ));
}

export async function submitDevTask(i, num) {
  const [a, err] = own(i, num);
  if (err) return i.reply(ephemeral(err));
  const url = repoUrl(i.fields.getTextInputValue('repo'));
  if (!url) return i.reply(ephemeral(`${em('fehler')} Bitte den Link zu einem GitHub-Repository angeben, z.B. https://github.com/deinname/ayvo-testaufgabe`));
  const note = i.fields.getTextInputValue('note').trim();
  const again = !!a.task;
  a.task = { url, note, at: Date.now() };
  save();
  const lead = state.roles.devLead;
  return i.reply(card({
    sections: [`### ${em('erfolg')} Testaufgabe ${again ? 'neu ' : ''}abgegeben\n<@${i.user.id}>: ${url}` +
      (note ? `\n>>> ${note}` : '') + (lead ? `\n\n<@&${lead}> bitte ansehen.` : '')],
    mentions: { roles: lead ? [lead] : [] },
  }));
}
