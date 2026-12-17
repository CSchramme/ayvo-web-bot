// Ayvo AI auf ai.<domain>: eigener Chat für Server-Mitglieder und Team, mit Verlauf und Tageslimit je Person.
// Die Modelle und Anbieter kommen aus dem KI-Hub (aihub.js), die Limits stellt das Management in der Verwaltung ein.
import { randomBytes } from 'node:crypto';
import { aiLimits, aiReady, ayvoChat, ayvoImage } from './aihub.js';
import { chatWithTools } from './aitools.js';
import { limited } from './mail.js';
import { save, state } from './ui.js';

state.aiChats ??= {}; // userId -> [{ id, title, at, msgs: [{ role, content }] }]
state.aiUse ??= {}; // userId -> { day, tokens }
const MAX_CHATS = 30, MAX_MSGS = 60;
const IMAGE_COST = { min: 1000, low: 1000, mid: 2000, high: 3000, max: 3000 }; // Token je Bild, höhere Qualität kostet mehr
const today = () => new Date().toISOString().slice(0, 10);
const use = (id) => { const u = (state.aiUse[id] ??= { day: today(), tokens: 0 }); if (u.day !== today()) { u.day = today(); u.tokens = 0; } return u; };
const total = () => { const u = (state.aiUse._all ??= { day: today(), tokens: 0 }); if (u.day !== today()) { u.day = today(); u.tokens = 0; } return u; };
const limitOf = (team) => (team ? aiLimits().team : aiLimits().member);
const fail = (code, error) => [code, { error }];

export function aiMe(m, team) {
  const limit = limitOf(team);
  return { loggedIn: true, name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }), team, tools: team, limit, used: use(m.id).tokens, ...aiReady() };
}

/** Anfragen der Seite. m = angemeldetes Server-Mitglied. Gibt [Status, Antwort] zurück. */
export async function aiApi(method, sub, body, m, team, ctx = {}) {
  const chats = (state.aiChats[m.id] ??= []);
  if (sub === 'me' && method === 'GET') return [200, aiMe(m, team)];
  if (sub === 'chats' && method === 'GET') return [200, chats.map(({ id, title, at }) => ({ id, title, at })).sort((a, b) => b.at - a.at)];
  const one = /^chat\/([a-f0-9]{12})$/.exec(sub);
  if (one && method === 'GET') { const c = chats.find((x) => x.id === one[1]); return c ? [200, c] : fail(404, 'Diesen Chat gibt es nicht.'); }
  if (sub === 'delete' && method === 'POST') { const i = chats.findIndex((x) => x.id === body.id); if (i >= 0) { chats.splice(i, 1); save(); } return [200, { ok: true }]; }
  if (sub !== 'send' || method !== 'POST') return fail(404, 'Nicht gefunden');

  const text = String(body.text ?? '').trim().slice(0, 8000);
  if (!text) return fail(400, 'Schreib erst eine Nachricht.');
  if (limited(`aichat:${m.id}`, 20, 60_000)) return fail(429, 'Zu viele Anfragen, bitte kurz warten.');
  const u = use(m.id), limit = limitOf(team), image = body.mode === 'image';
  if (limit && u.tokens >= limit) return fail(429, 'Dein Tageslimit ist erreicht. Morgen geht es weiter.');
  const all = total(), cap = aiLimits().total;
  if (cap && all.tokens >= cap) return fail(429, 'Ayvo AI hat heute sein Gesamtbudget aufgebraucht. Morgen geht es weiter.');
  let chat = body.chatId ? chats.find((x) => x.id === body.chatId) : null;
  if (body.chatId && !chat) return fail(404, 'Diesen Chat gibt es nicht.');
  if (!chat) { chat = { id: randomBytes(6).toString('hex'), title: text.slice(0, 48), at: Date.now(), msgs: [] }; chats.unshift(chat); chats.splice(MAX_CHATS); }
  if (chat.msgs.length >= MAX_MSGS) return fail(400, 'Dieser Chat ist voll. Starte einen neuen.');
  try {
    let reply;
    if (image) { const cost = IMAGE_COST[body.effort] ?? 2000; const r = await ayvoImage({ prompt: text, effort: body.effort }); u.tokens += cost; all.tokens += cost; reply = { content: 'Hier ist dein Bild.', image: r.image }; } else {
      const ask = { model: body.model, effort: body.effort, messages: [...chat.msgs, { role: 'user', content: text }] };
      const r = body.tools && team ? await chatWithTools(ask, ctx) : await ayvoChat(ask); // Werkzeuge nur fürs Team, Mitglieder bekommen sie nie
      u.tokens += r.tokens; all.tokens += r.tokens; reply = { content: r.text, steps: r.steps };
    }
    chat.msgs.push({ role: 'user', content: text }, { role: 'assistant', content: reply.content }); // Bilder werden nicht gespeichert
    chat.at = Date.now();
    save();
    return [200, { chatId: chat.id, title: chat.title, ...reply, used: u.tokens, limit }];
  } catch (err) {
    if (!chat.msgs.length) chats.splice(chats.indexOf(chat), 1);
    return fail(err.status && err.status < 600 ? err.status : 502, err.status ? err.message : 'Ayvo AI ist gerade nicht erreichbar.');
  }
}
