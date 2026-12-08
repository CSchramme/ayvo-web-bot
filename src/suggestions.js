// #vorschläge: Jede Nachricht wird zur Abstimmungskarte mit Dafür/Dagegen und eigenem Diskussions-Thread.
// Braucht den "Message Content Intent", sonst ist der Text leer und die Nachricht bleibt einfach stehen.
import {
  ActionRowBuilder, ButtonStyle, ContainerBuilder, MessageFlags, SeparatorSpacingSize, ThreadAutoArchiveDuration,
} from 'discord.js';
import { ACCENT, button, em, ephemeral, save, state } from './ui.js';

state.suggestions ??= {}; // Nachrichten-ID der Karte -> { num, author, up: [userIds], down: [userIds] }
const TALLY = 9001; // Komponenten-ID des Stimmen-Texts, damit beim Abstimmen nur er ersetzt wird
const IMAGE = /^image\//;

export function tally(s) {
  const up = s.up.length;
  const down = s.down.length;
  if (!up && !down) return `${em('info')} Noch keine Stimmen. Was hältst du davon?`;
  return `${em('status')} **${up}** dafür · **${down}** dagegen · **${Math.round((up / (up + down)) * 100)} %** Zustimmung`;
}
const voteRow = (s) => new ActionRowBuilder().addComponents(
  button('idea:up', `Dafür · ${s.up.length}`, 'dafuer', ButtonStyle.Success),
  button('idea:down', `Dagegen · ${s.down.length}`, 'dagegen', ButtonStyle.Danger),
);

/** Neue Nachricht in #vorschläge: als Karte neu posten, Original löschen, Thread zur Diskussion öffnen. */
export async function onSuggestion(msg) {
  const text = msg.content.trim();
  if (!text) return; // nur Bild oder kein Message Content Intent: nichts anfassen
  const s = { num: (state.suggestionCount = (state.suggestionCount ?? 0) + 1), author: msg.author.id, up: [], down: [] };
  const c = new ContainerBuilder().setAccentColor(ACCENT)
    .addSectionComponents((sec) => sec
      .addTextDisplayComponents((t) => t.setContent(`### ${em('licht')} Vorschlag #${s.num}\nvon <@${msg.author.id}>`))
      .setThumbnailAccessory((th) => th.setURL(msg.author.displayAvatarURL({ size: 128, extension: 'png' }))))
    .addSeparatorComponents((sep) => sep.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setContent(text.slice(0, 3500)))
    .addSeparatorComponents((sep) => sep.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setId(TALLY).setContent(tally(s)))
    .addActionRowComponents(voteRow(s));
  const card = await msg.channel.send({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
  state.suggestions[card.id] = s;
  save();

  // Bilder gehören in den Thread: Die Karte wird beim Abstimmen neu geschrieben, Anhänge dort wären riskant.
  const images = [...msg.attachments.values()].filter((a) => IMAGE.test(a.contentType ?? '')).map((a) => a.url);
  const thread = await card.startThread({
    name: `Vorschlag #${s.num}: ${text.replace(/\s+/g, ' ')}`.slice(0, 100),
    autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
  }).catch((err) => { console.error(err); return null; });
  if (thread && images.length) {
    await thread.send({ content: `Bilder zum Vorschlag von <@${msg.author.id}>`, files: images.slice(0, 10), allowedMentions: { parse: [] } }).catch(console.error);
  }
  await msg.delete().catch(() => {}); // erst jetzt: ging oben etwas schief, bleibt das Original stehen
}

/** Button Dafür/Dagegen. Nochmal klicken nimmt die Stimme zurück, die andere Seite wechselt sie. */
export async function voteSuggestion(i, dir) {
  const s = state.suggestions[i.message.id];
  if (!s) return i.reply(ephemeral(`${em('info')} Zu diesem Vorschlag gibt es keine Abstimmung mehr.`));
  const mine = dir === 'up' ? s.up : s.down;
  const had = mine.includes(i.user.id);
  s.up = s.up.filter((id) => id !== i.user.id);
  s.down = s.down.filter((id) => id !== i.user.id);
  if (!had) (dir === 'up' ? s.up : s.down).push(i.user.id);
  save();
  const json = i.message.components[0].toJSON();
  json.components = json.components.map((c) => (c.id === TALLY ? { ...c, content: tally(s) } : c.type === 1 ? voteRow(s).toJSON() : c));
  await i.update({ components: [json], allowedMentions: { parse: [] } });
}
