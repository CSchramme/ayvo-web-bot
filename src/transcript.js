// Ticket-Verlauf: Text aus Discord-Nachrichten holen und als eigenständige HTML-Datei (Transkript) bauen.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Collection, cleanContent } from 'discord.js';
import { TICKET_TYPES } from './config.js';
import { state } from './ui.js';

// Discord-Markup als reinen Text aufbereiten (Panel setzt ihn nur als Text, das Transkript escaped ihn).
// Eigene Emojis bleiben als <:name:id> stehen, Panel und Transkript zeigen sie als Bild.
const texts = (components = []) => components.flatMap((c) => [c.content, ...texts(c.components)]).filter(Boolean);
// cleanContent würde Emojis zu :name: machen, darum nur die Stücke dazwischen säubern
export const plain = (m) => m.saved ?? [m.content, ...texts(m.components)].filter(Boolean).join('\n\n')
  .split(/(<a?:\w+:\d+>)/).map((part, i) => (i % 2 ? part : cleanContent(part, m.channel))).join('')
  .replace(/<@[!&]?\d+>/g, '@Nutzer')
  .replace(/<t:(\d+)(:\w)?>/g, (_, s) => new Date(s * 1000).toLocaleString('de-DE'))
  .replace(/^(#{1,3}|-#|>>>|>) ?/gm, '')
  .replace(/\*\*/g, '')
  .trim();

/** Alle Nachrichten eines Threads, älteste zuerst (Discord liefert höchstens 100 pro Abruf). */
export async function allMessages(thread, max = 5000) {
  const out = [];
  let before;
  while (out.length < max) {
    const batch = await thread.messages.fetch({ limit: 100, before });
    out.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.lastKey();
  }
  return out.reverse().filter((m) => !m.system);
}

// ---------- Verlauf gelöschter Tickets: data/transkripte/<Ticket-ID>.json ----------
const DIR = new URL('../data/transkripte/', import.meta.url);
const fileOf = (id) => new URL(`${String(id).replace(/\D/g, '')}.json`, DIR);
/** Verlauf sichern, bevor der Thread gelöscht wird. Anhänge löscht Discord mit, darum bleibt nur ihr Name im Text. */
export function saveMessages(id, msgs) {
  const list = msgs.map((m) => ({
    id: m.id, at: m.createdTimestamp, name: m.member?.displayName ?? m.author.displayName ?? m.author.username, bot: !!m.author.bot, avatar: m.author.displayAvatarURL({ size: 64 }),
    text: [plain(m), ...[...m.attachments.values()].map((a) => `(Anhang „${a.name}“ wurde mit dem Ticket gelöscht)`)].filter(Boolean).join('\n'),
  }));
  mkdirSync(DIR, { recursive: true });
  const file = fileURLToPath(fileOf(id));
  writeFileSync(`${file}.part`, JSON.stringify(list));
  renameSync(`${file}.part`, file); // erst ganz geschrieben zählt
}
/** Nachrichten eines Tickets: aus dem Thread oder, wenn er gelöscht ist, aus dem gesicherten Verlauf (gleicher Aufbau wie bei Discord).
 *  Wurde das Ticket mit /reopen in einem neuen Thread fortgesetzt (t.alt), steht der frühere Verlauf davor. */
export async function ticketMessages(thread, id, max) {
  return [...(state.tickets[id]?.alt ?? []).flatMap(savedMessages), ...(thread ? await allMessages(thread, max) : savedMessages(id))];
}
function savedMessages(id) {
  let list;
  try { list = JSON.parse(readFileSync(fileOf(id), 'utf8')); } catch { return []; }
  return list.map((m) => ({
    id: m.id, createdTimestamp: m.at, saved: m.text, attachments: new Collection(),
    member: { displayName: m.name }, author: { bot: m.bot, displayName: m.name, username: m.name, displayAvatarURL: () => m.avatar },
  }));
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (ms) => (ms ? new Date(ms).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' }) : '–');
const safeUrl = (u) => (/^https:\/\//.test(u) ? u : '#');
// Läuft auf bereits escaptem Text: &lt;:name:id&gt; -> Bild vom Discord-CDN
const emojis = (html) => html.replace(/&lt;(a?):(\w+):(\d+)&gt;/g, (_, a, n, id) =>
  `<img class="emoji" src="https://cdn.discordapp.com/emojis/${id}.${a ? 'gif' : 'png'}" alt=":${n}:" title=":${n}:">`);

/** Transkript als HTML-Text. t = state.tickets[id], msgs = allMessages(thread). */
export function transcriptHtml(t, msgs) {
  const rows = [
    ['Kategorie', TICKET_TYPES[t.type]?.label ?? t.type],
    ['Erstellt von', `${t.userName ?? 'Unbekannt'}${t.userTag ? ` (@${t.userTag})` : ''}`],
    ['Eröffnet', when(t.createdAt)],
    ['Bearbeiter', t.claimedByName ?? '–'],
    ['Geschlossen', t.closedAt ? `${when(t.closedAt)} von ${t.closedByName ?? 'Unbekannt'}` : 'noch offen'],
    ['Nachrichten', msgs.length],
  ];
  const message = (m) => {
    const name = m.member?.displayName ?? m.author.displayName ?? m.author.username;
    const files = [...m.attachments.values()].map((a) => `<li><a href="${esc(safeUrl(a.url))}">${esc(a.name)}</a></li>`).join('');
    return `<article class="msg${m.author.bot ? ' bot' : ''}">
  <div class="av" aria-hidden="true">${esc([...name][0]?.toUpperCase() ?? '?')}</div>
  <div class="body"><div class="who"><b>${esc(name)}</b>${m.author.bot ? '<span class="tag">Bot</span>' : ''}<time>${esc(when(m.createdTimestamp))}</time></div>
  ${plain(m) ? `<p>${emojis(esc(plain(m)))}</p>` : ''}${files ? `<ul class="files">${files}</ul>` : ''}</div>
</article>`;
  };
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ticket #${esc(t.num)} · Ayvo Support</title>
<style>
  :root { color-scheme: dark; --bg:#0b0d12; --card:#141821; --line:#232938; --text:#e8ebf2; --muted:#8a93a6; --accent:#7aa2ff; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 860px; margin: 0 auto; padding: 40px 20px 64px; }
  .kicker { color: var(--muted); font-size: 13px; letter-spacing: .08em; text-transform: uppercase; margin: 0; }
  h1 { margin: 6px 0 20px; font-size: 26px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 20px; margin: 0 0 18px; padding: 16px 18px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; }
  dt { color: var(--muted); } dd { margin: 0; }
  .details { white-space: pre-wrap; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; margin: 0 0 28px; }
  .msg { display: flex; gap: 12px; padding: 14px 0; border-top: 1px solid var(--line); }
  .av { flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: #1f2636; color: var(--accent); font-weight: 700; }
  .bot .av { background: #1b2a4a; }
  .body { min-width: 0; flex: 1; }
  .who { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .tag { font-size: 11px; padding: 1px 6px; border-radius: 6px; background: #1b2a4a; color: var(--accent); }
  time { color: var(--muted); font-size: 12px; }
  .body p { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .emoji { width: 1.375em; height: 1.375em; vertical-align: -0.3em; object-fit: contain; }
  .files { margin: 6px 0 0; padding-left: 18px; } a { color: var(--accent); }
  footer { margin-top: 32px; color: var(--muted); font-size: 12px; }
</style></head>
<body><main>
<p class="kicker">Ayvo Support · Ticket #${esc(t.num)}</p>
<h1>${esc(t.subject || 'Ohne Betreff')}</h1>
<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
${t.details ? `<div class="details">${esc(t.details)}</div>` : ''}
${msgs.map(message).join('\n')}
<footer>Erstellt am ${esc(when(Date.now()))}. Links zu Anhängen zeigen auf Discord und laufen nach einiger Zeit ab.</footer>
</main></body></html>
`;
}

export const transcriptName = (t) => `Transkript-Ticket-${t.num}.html`;
