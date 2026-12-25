// Ayvo AI auf ai.<domain>: eigener Chat für Server-Mitglieder und Team, mit Verlauf und Tageslimit je Person.
// Die Modelle und Anbieter kommen aus dem KI-Hub (aihub.js), die Limits stellt das Management in der Verwaltung ein.
import { randomBytes } from 'node:crypto';
import { aiLimits, aiReady, ayvoChat, ayvoImage } from './aihub.js';
import { chatWithTools } from './aitools.js';
import { limited } from './mail.js';
import { save, state } from './ui.js';

state.aiChats ??= {}; // userId -> [{ id, title, at, msgs: [{ role, content }] }]
state.aiUse ??= {}; // userId -> { day, tokens }
for (const id of Object.keys(state.aiChats)) state.aiChats[id] = state.aiChats[id].filter((c) => c.msgs.length); // beim Neustart abgebrochene erste Fragen
const MAX_CHATS = 30, MAX_MSGS = 60, MAX_RUNNING = 4; // so viele Antworten kann eine Person gleichzeitig laufen lassen
const IMAGE_COST = { min: 1000, low: 1000, mid: 2000, high: 3000, max: 3000 }; // Token je Bild, höhere Qualität kostet mehr
const today = () => new Date().toISOString().slice(0, 10);
const use = (id) => { const u = (state.aiUse[id] ??= { day: today(), tokens: 0 }); if (u.day !== today()) { u.day = today(); u.tokens = 0; } return u; };
const total = () => { const u = (state.aiUse._all ??= { day: today(), tokens: 0 }); if (u.day !== today()) { u.day = today(); u.tokens = 0; } return u; };
const limitOf = (team) => (team ? aiLimits().team : aiLimits().member);
const resetAt = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); }; // Zähler laufen nach UTC-Tag
const fail = (code, error, extra = {}) => [code, { error, ...extra }];
// Gleichzeitige Anfragen: Jede reserviert vorab, was sie höchstens verbraucht. Sonst würden alle denselben Rest sehen und zusammen das Limit sprengen.
const running = new Map(); // userId -> Map(chatId -> { text, held })
let wake = []; // wartet, bis eine Reservierung frei wird
const held = (id, except) => { let mine = 0, all = 0; for (const [uid, jobs] of running) for (const j of jobs.values()) if (j !== except) { all += j.held; if (uid === id) mine += j.held; } return { mine, all }; };
const freed = () => { const w = wake; wake = []; for (const f of w) f(); };
/** Verbrauch buchen: bei der Person nie über das Limit hinaus (genau dort ist Schluss), beim Gesamtbudget der echte Wert. */
const spend = (u, all, n, limit) => { u.tokens = limit ? Math.min(limit, u.tokens + n) : u.tokens + n; all.tokens += n; };

export function aiMe(m, team) {
  const limit = limitOf(team);
  return { loggedIn: true, name: m.displayName, avatar: m.displayAvatarURL({ size: 64 }), team, tools: team, resetAt: resetAt(), limit, used: use(m.id).tokens, ...aiReady() };
}

/** Anfragen der Seite. m = angemeldetes Server-Mitglied. Gibt [Status, Antwort] zurück. */
export async function aiApi(method, sub, body, m, team, ctx = {}) {
  const chats = (state.aiChats[m.id] ??= []);
  if (sub === 'me' && method === 'GET') return [200, aiMe(m, team)];
  if (sub === 'chats' && method === 'GET') return [200, chats.map(({ id, title, at }) => ({ id, title, at, running: !!running.get(m.id)?.has(id) })).sort((a, b) => b.at - a.at)];
  const one = /^chat\/([a-f0-9]{12})$/.exec(sub);
  if (one && method === 'GET') { const c = chats.find((x) => x.id === one[1]); return c ? [200, { ...c, pending: running.get(m.id)?.get(c.id)?.text ?? null }] : fail(404, 'Diesen Chat gibt es nicht.'); }
  if (sub === 'delete' && method === 'POST') { const i = chats.findIndex((x) => x.id === body.id); if (i >= 0) { chats.splice(i, 1); save(); } return [200, { ok: true }]; }
  if (sub !== 'send' || method !== 'POST') return fail(404, 'Nicht gefunden');

  const text = String(body.text ?? '').trim().slice(0, 8000);
  if (!text) return fail(400, 'Schreib erst eine Nachricht.');
  if (limited(`aichat:${m.id}`, 20, 60_000)) return fail(429, 'Zu viele Anfragen, bitte kurz warten.');
  const u = use(m.id), limit = limitOf(team), image = body.mode === 'image';
  if (limit && u.tokens >= limit) return fail(429, 'Dein Tageslimit ist erreicht.', { limitReached: true, resetAt: resetAt() });
  const all = total(), cap = aiLimits().total;
  if (cap && all.tokens >= cap) return fail(429, 'Ayvo AI hat heute sein Gesamtbudget aufgebraucht.', { limitReached: true, resetAt: resetAt() });
  let chat = body.chatId ? chats.find((x) => x.id === body.chatId) : null;
  if (body.chatId && !chat) return fail(404, 'Diesen Chat gibt es nicht.');
  const jobs = running.get(m.id) ?? new Map();
  if (chat && jobs.has(chat.id)) return fail(409, 'In diesem Chat läuft noch eine Antwort. In einem neuen Chat kannst du sofort weiterfragen.');
  if (jobs.size >= MAX_RUNNING) return fail(429, `Es laufen schon ${MAX_RUNNING} Antworten für dich. Sobald eine fertig ist, geht es weiter.`);
  if (chat?.msgs.length >= MAX_MSGS) return fail(400, 'Dieser Chat ist voll. Starte einen neuen.');
  if (!chat) { // die Seite darf die Kennung vorgeben, damit sie den Chat schon während der Antwort zuordnen kann
    const id = /^[a-f0-9]{12}$/.test(body.newId ?? '') && !chats.some((x) => x.id === body.newId) ? body.newId : randomBytes(6).toString('hex');
    chat = { id, title: text.slice(0, 48), at: Date.now(), msgs: [] }; chats.unshift(chat);
    for (let i = chats.length - 1; chats.length > MAX_CHATS && i > 0; i--) if (!jobs.has(chats[i].id)) chats.splice(i, 1);
  }
  const job = { text, held: 0 };
  jobs.set(chat.id, job); running.set(m.id, jobs);
  const free = (withHeld = true) => { const h = withHeld ? held(m.id, job) : { mine: 0, all: 0 }; return Math.min(limit ? limit - use(m.id).tokens - h.mine : Infinity, cap ? cap - total().tokens - h.all : Infinity); };
  const lease = { free, set: (n) => { const less = n < job.held; job.held = n; if (less) freed(); } };
  const t0 = Date.now();
  try {
    // Der Verlauf wird bei jeder Frage mitgeschickt und zählt mit: erst prüfen, ob der Rest reicht, und die Antwort darauf begrenzen
    const inTok = Math.ceil((chat.msgs.reduce((n, x) => n + x.content.length, 0) + text.length + 500) / 4), cost = IMAGE_COST[body.effort] ?? 2000;
    const need = image ? cost : inTok + 16;
    // Reicht der Rest nur deshalb nicht, weil andere Antworten gerade etwas reserviert haben, kurz warten statt ablehnen
    while (free() < (image ? cost : inTok + 300) && free() < free(false) && Date.now() - t0 < 60_000) await new Promise((r) => { const k = setTimeout(r, 60_000 - (Date.now() - t0)); wake.push(() => { clearTimeout(k); r(); }); });
    const left = free();
    if (left < need) throw Object.assign(new Error(image ? 'Dein Rest an Token reicht für dieses Bild nicht mehr.' : left > 0 && chat.msgs.length ? 'Dein Rest an Token reicht für diesen langen Chat nicht mehr. Starte einen neuen Chat oder warte bis morgen.' : 'Dein Tageslimit ist fast aufgebraucht. Morgen geht es weiter.'), { status: 429 });
    const maxOut = Number.isFinite(left) ? Math.max(16, Math.min(2000, left - inTok)) : 0;
    job.held = image ? cost : inTok + (maxOut || 2000);
    const book = (n) => spend(use(m.id), total(), n, limit);
    let reply;
    if (image) { const r = await ayvoImage({ prompt: text, effort: body.effort }); book(cost); reply = { content: 'Hier ist dein Bild.', image: r.image, model: 'ayvo-prisma', tokens: cost }; } else {
      const ask = { model: body.model, effort: body.effort, messages: [...chat.msgs, { role: 'user', content: text }] };
      let r;
      if (body.tools && team) { let done = 0; r = await chatWithTools(ask, ctx, { free: () => free() + done, set: (n) => lease.set(n - done) }, (n) => { done += n; book(n); job.held = Math.max(0, job.held - n); }); } // Werkzeuge nur fürs Team, Mitglieder bekommen sie nie
      else { r = await ayvoChat(ask, '', maxOut); book(r.tokens); }
      reply = { content: r.text, steps: r.steps, model: r.model, tokens: r.tokens };
    }
    reply.ms = Date.now() - t0;
    chat.msgs.push({ role: 'user', content: text }, { role: 'assistant', content: reply.content, ms: reply.ms, model: reply.model, tokens: reply.tokens }); // Bilder werden nicht gespeichert
    chat.at = Date.now();
    save();
    return [200, { chatId: chat.id, title: chat.title, ...reply, count: chat.msgs.length, used: use(m.id).tokens, limit, resetAt: resetAt() }];
  } catch (err) {
    if (!chat.msgs.length && chats.includes(chat)) chats.splice(chats.indexOf(chat), 1);
    return fail(err.status && err.status < 600 ? err.status : 502, err.status ? err.message : 'Ayvo AI ist gerade nicht erreichbar.');
  } finally {
    jobs.delete(chat.id); if (!jobs.size) running.delete(m.id);
    freed();
  }
}
