// #vorschläge: Jede Nachricht wird zur Abstimmungskarte mit Dafür/Dagegen und eigenem Diskussions-Thread.
// Braucht den "Message Content Intent", sonst ist der Text leer und die Nachricht bleibt einfach stehen.
import {
  ActionRowBuilder, ButtonStyle, ContainerBuilder, MessageFlags, SeparatorSpacingSize, ThreadAutoArchiveDuration,
} from 'discord.js';
import { PermissionFlagsBits } from 'discord.js';
import { addTask, isDevLead } from './devboard.js';
import { suggestionTask } from './triage.js';
import { ACCENT, button, em, ephemeral, save, state, webUrl } from './ui.js';

state.suggestions ??= {}; // Nachrichten-ID der Karte -> { num, author, up: [userIds], down: [userIds], text, status, task }
const TALLY = 9001; // Komponenten-ID des Stimmen-Texts, damit beim Abstimmen nur er ersetzt wird
const STATUS_ID = 9002; // Komponenten-ID der Status-Zeile (Angenommen, Wird umgesetzt ...)
// Status, den Leitung und Management setzen. Angenommen und Wird umgesetzt legen einmalig eine Aufgabe im Entwickler-Dashboard an.
const STATUS = {
  accepted: ['Angenommen', 'erfolg', ButtonStyle.Success],
  planned: ['Wird umgesetzt', 'einstellungen', ButtonStyle.Primary],
  done: ['Umgesetzt', 'erfolg', ButtonStyle.Success],
  rejected: ['Abgelehnt', 'fehler', ButtonStyle.Danger],
  open: ['Offen', 'info', ButtonStyle.Secondary],
};
const canDecide = (m) => isDevLead(m) || m.permissions.has(PermissionFlagsBits.ManageGuild);
const statusLine = (s) => `${em(STATUS[s.status][1])} **Status: ${STATUS[s.status][0]}**${s.task ? ` · Aufgabe #${s.task} im Entwickler-Dashboard` : ''}`;
const IMAGE = /^image\//;

export function tally(s) {
  const up = s.up.length;
  const down = s.down.length;
  if (s.status) return `${em('status')} Abstimmung beendet: **${up}** ${up === 1 ? 'Stimme' : 'Stimmen'} dafür, **${down}** dagegen`;
  if (!up && !down) return `${em('info')} Noch keine Stimmen. Was hältst du davon?`;
  return `${em('status')} **${up}** dafür · **${down}** dagegen · **${Math.round((up / (up + down)) * 100)} %** Zustimmung`;
}
// Entschieden: statt Dafür/Dagegen steht das Ergebnis (Angenommen, Abgelehnt ...) als Knopf ohne Funktion da
const voteRow = (s) => (s.status ? new ActionRowBuilder().addComponents(
  button('idea:decided', STATUS[s.status][0], STATUS[s.status][1], STATUS[s.status][2]).setDisabled(true),
  button('idea:manage', 'Status', 'einstellungen'),
) : new ActionRowBuilder().addComponents(
  button('idea:up', `Dafür · ${s.up.length}`, 'dafuer', ButtonStyle.Success),
  button('idea:down', `Dagegen · ${s.down.length}`, 'dagegen', ButtonStyle.Danger),
  button('idea:manage', 'Status', 'einstellungen'), // nur Leitung und Management, prüft der Klick
));

/** Die Karte eines Vorschlags, immer im aktuellen Aufbau (auch zum Erneuern alter Karten). */
function suggestionCard(s, avatarUrl) {
  const c = new ContainerBuilder().setAccentColor(ACCENT)
    .addSectionComponents((sec) => sec
      .addTextDisplayComponents((t) => t.setContent(`### ${em('licht')} Vorschlag #${s.num}\nvon <@${s.author}>`))
      .setThumbnailAccessory((th) => th.setURL(avatarUrl)))
    .addSeparatorComponents((sep) => sep.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents((t) => t.setContent(s.text || '(kein Text)'))
    .addSeparatorComponents((sep) => sep.setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  if (s.status) c.addTextDisplayComponents((t) => t.setId(STATUS_ID).setContent(statusLine(s)));
  return c.addTextDisplayComponents((t) => t.setId(TALLY).setContent(tally(s))).addActionRowComponents(voteRow(s));
}

/** /server update: alle Vorschlagskarten auf den aktuellen Aufbau bringen (z.B. Status-Knopf) und liegengebliebene
 *  Nachrichten (Bot war offline) zu Karten machen. Rückgabe: { updated, converted, failed }. */
export async function refreshSuggestions(guild) {
  const out = { updated: 0, converted: 0, failed: 0 };
  const channel = guild.channels.cache.get(state.channels.ideas);
  if (!channel) return out;
  for (const [cardId, s] of Object.entries(state.suggestions)) {
    const card = await channel.messages.fetch(cardId).catch(() => null);
    if (!card) continue; // gelöscht: Daten bleiben, schaden nicht
    try {
      // Text alter Karten steht nur in der Karte: der erste Textblock nach dem Kopf, der nicht Stimmen oder Status ist
      s.text ??= card.components[0]?.toJSON().components.find((c, n) => n > 0 && c.type === 10 && ![TALLY, STATUS_ID].includes(c.id))?.content ?? '';
      const user = await guild.client.users.fetch(s.author).catch(() => null);
      const avatar = (user ?? guild.client.user).displayAvatarURL({ size: 128, extension: 'png' });
      await card.edit({ components: [suggestionCard(s, avatar)], allowedMentions: { parse: [] } });
      out.updated++;
    } catch (err) {
      console.error(`Vorschlag ${s.num}:`, err.message);
      out.failed++;
    }
  }
  save();
  // Liegengebliebene Nachrichten von Mitgliedern, älteste zuerst
  const loose = [...(await channel.messages.fetch({ limit: 100 }).catch(() => new Map())).values()]
    .filter((m) => !m.author.bot && !m.system && m.content.trim()).sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  for (const m of loose) await onSuggestion(m).then(() => out.converted++, (err) => { console.error(err); out.failed++; });
  return out;
}

/** Neue Nachricht in #vorschläge: als Karte neu posten, Original löschen, Thread zur Diskussion öffnen. */
export async function onSuggestion(msg) {
  if (msg.channel.isThread?.()) return; // Diskussion im Thread ist nie ein neuer Vorschlag
  const text = msg.content.trim();
  if (!text) return; // nur Bild oder kein Message Content Intent: nichts anfassen
  if (msg.reference?.messageId && (await toThread(msg, msg.reference.messageId))) return;
  const s = { num: (state.suggestionCount = (state.suggestionCount ?? 0) + 1), author: msg.author.id, up: [], down: [], text: text.slice(0, 3500) };
  const card = await msg.channel.send({ components: [suggestionCard(s, msg.author.displayAvatarURL({ size: 128, extension: 'png' }))], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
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

/** Antwort auf eine Vorschlagskarte im Kanal: gehört in den Thread des Vorschlags, nicht als neuer Vorschlag.
 *  Der Thread hat dieselbe ID wie die Karte. true = verschoben. */
async function toThread(msg, cardId) {
  if (!state.suggestions[cardId]) return false;
  const thread = await msg.channel.threads.fetch(cardId).catch(() => null);
  if (!thread) return false;
  const files = [...msg.attachments.values()].map((a) => a.url).slice(0, 10);
  const sent = await thread.send({ content: `<@${msg.author.id}>: ${msg.content}`.slice(0, 2000), files, allowedMentions: { parse: [] } }).catch(() => null);
  if (!sent) return false;
  await msg.delete().catch(() => {});
  return true;
}

/** Button Dafür/Dagegen. Nochmal klicken nimmt die Stimme zurück, die andere Seite wechselt sie. */
export async function voteSuggestion(i, dir) {
  const s = state.suggestions[i.message.id];
  if (!s) return i.reply(ephemeral(`${em('info')} Zu diesem Vorschlag gibt es keine Abstimmung mehr.`));
  if (s.status) return i.reply(ephemeral(`${em('info')} Über Vorschlag #${s.num} ist schon entschieden: ${STATUS[s.status][0]}.`));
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

/** Button Status: Leitung und Management wählen, wie es mit dem Vorschlag weitergeht. */
export async function manageSuggestion(i) {
  if (!state.suggestions[i.message.id]) return i.reply(ephemeral(`${em('info')} Zu diesem Vorschlag gibt es keine Daten mehr.`));
  if (!canDecide(i.member)) return i.reply(ephemeral(`${em('schloss')} Den Status setzen Leitung und Management.`));
  const s = state.suggestions[i.message.id];
  const rows = new ActionRowBuilder().addComponents(...Object.entries(STATUS).map(([k, [label, emoji, style]]) => button(`idea:set:${i.message.id}.${k}`, label, emoji, style)));
  const task = new ActionRowBuilder().addComponents(button(`idea:task:${i.message.id}`, s.task ? `Aufgabe #${s.task} gibt es schon` : 'Als Aufgabe hinzufügen', 'neu', ButtonStyle.Secondary).setDisabled(!!s.task));
  return i.reply({ ...ephemeral(`${em('einstellungen')} Wie geht es mit Vorschlag #${s.num} weiter? Angenommen und Wird umgesetzt legen automatisch eine Aufgabe an. „Als Aufgabe hinzufügen“ legt sie an, ohne den Status zu ändern. Die KI überarbeitet dafür Vorschlag und Diskussion im Thread.`), components: [rows, task] });
}

/** Aufgabe im Entwickler-Dashboard anlegen: die KI überarbeitet Vorschlag und Thread-Diskussion (nur Texte, keine Namen). */
async function makeTask(s, text, card, member) {
  const talk = card.thread ? [...(await card.thread.messages.fetch({ limit: 30 }).catch(() => new Map())).values()]
    .filter((m) => !m.author.bot && !m.system && m.content.trim()).reverse().map((m) => m.cleanContent.replace(/\s+/g, ' ').slice(0, 300)) : [];
  const ai = await suggestionTask(text, talk);
  s.task = addTask({
    title: ai?.title || `Vorschlag #${s.num}: ${text.replace(/\s+/g, ' ')}`.slice(0, 100),
    text: `${ai?.text || text}\n\nAus Vorschlag #${s.num}: ${card.url}`,
    priority: ai?.priority, area: ai?.area, checks: ai?.checks, by: member.id, byName: member.displayName,
  });
  save();
  return s.task;
}
const cardText = (s, json) => s.text ?? json.components.find((c, n) => n > 0 && c.type === 10 && ![TALLY, STATUS_ID].includes(c.id))?.content ?? '';

/** Knopf „Als Aufgabe hinzufügen“: ohne den Status zu ändern. */
export async function suggestionToTask(i, cardId) {
  const s = state.suggestions[cardId];
  if (!s) return i.update({ content: `${em('info')} Diesen Vorschlag gibt es nicht mehr.`, components: [] });
  if (!canDecide(i.member)) return i.update({ content: `${em('schloss')} Aufgaben aus Vorschlägen legen Leitung und Management an.`, components: [] });
  const link = webUrl('/panel/entwicklung');
  if (s.task) return i.update({ content: `${em('info')} Daraus gibt es schon Aufgabe #${s.task}.${link ? ` ${link}` : ''}`, components: [] });
  await i.update({ content: `${em('bald')} Die KI überarbeitet Vorschlag #${s.num} …`, components: [] });
  const card = await i.guild.channels.cache.get(state.channels.ideas)?.messages.fetch(cardId).catch(() => null);
  if (!card) return i.editReply({ content: `${em('fehler')} Die Karte des Vorschlags ist nicht mehr da.` });
  const n = await makeTask(s, cardText(s, card.components[0].toJSON()), card, i.member);
  await card.thread?.send({ content: `${em('erfolg')} Daraus wurde Aufgabe #${n} für die Entwicklung (von ${i.member.displayName}).`, allowedMentions: { parse: [] } }).catch(() => {});
  return i.editReply({ content: `${em('erfolg')} Aufgabe #${n} angelegt.${link ? ` ${link}` : ''}` });
}

/** Status setzen: Karte aktualisieren, bei Annahme einmalig Aufgabe anlegen und im Thread melden. */
export async function setSuggestionStatus(i, arg) {
  const [cardId, status] = String(arg).split('.');
  const s = state.suggestions[cardId];
  if (!s || !STATUS[status]) return i.update({ content: `${em('info')} Diesen Vorschlag gibt es nicht mehr.`, components: [] });
  if (!canDecide(i.member)) return i.update({ content: `${em('schloss')} Den Status setzen Leitung und Management.`, components: [] });
  await i.deferUpdate();
  const channel = i.guild.channels.cache.get(state.channels.ideas);
  const card = await channel?.messages.fetch(cardId).catch(() => null);
  if (!card) return i.editReply({ content: `${em('fehler')} Die Karte des Vorschlags ist nicht mehr da.`, components: [] });
  const json = card.components[0].toJSON();
  // Text des Vorschlags: gespeichert, bei älteren Karten aus der Karte gelesen
  const text = cardText(s, json);
  s.status = status === 'open' ? null : status;
  if (['accepted', 'planned'].includes(status) && !s.task) await makeTask(s, text, card, i.member);
  save();
  const parts = json.components.filter((c) => c.id !== STATUS_ID);
  if (s.status) parts.splice(parts.findIndex((c) => c.id === TALLY), 0, { type: 10, id: STATUS_ID, content: statusLine(s) });
  json.components = parts.map((c) => (c.type === 1 ? voteRow(s).toJSON() : c.id === TALLY ? { ...c, content: tally(s) } : c));
  await card.edit({ components: [json], allowedMentions: { parse: [] } });
  const link = webUrl('/panel/entwicklung');
  if (s.status) await card.thread?.send({ content: `${em(STATUS[status][1])} **${STATUS[status][0]}** (von ${i.member.displayName})${s.task && ['accepted', 'planned'].includes(status) ? `. Daraus wurde Aufgabe #${s.task} für die Entwicklung.` : ''}`, allowedMentions: { parse: [] } }).catch(() => {});
  return i.editReply({ content: `${em('erfolg')} Vorschlag #${s.num}: ${STATUS[status][0]}.${s.task ? ` Aufgabe #${s.task}${link ? `: ${link}` : ''}` : ''}`, components: [] });
}
