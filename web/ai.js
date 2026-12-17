'use strict';
// Ayvo AI (Browser): Anmeldung mit Discord, Chats, Tageslimit. Alles Weitere macht src/ayvoai.js.
const $ = (s) => document.querySelector(s);
const S = { chatId: null, busy: false, ready: true };
const input = $('#input');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
async function call(path, body) {
  const r = await fetch(`/api/aichat/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Fehler'), { status: r.status });
  return j;
}
const fmt = (n) => new Intl.NumberFormat('de-DE').format(n);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let shown = 0;
/** Zähler und Balken laufen weich zum neuen Wert. */
function meter(u, limit) {
  const m = $('#meter'), from = shown, t0 = performance.now();
  m.hidden = !limit; m.max = limit || 1;
  const text = (v) => { $('#meter-text').textContent = limit ? `${fmt(v)} von ${fmt(limit)} Token heute` : `${fmt(v)} Token heute, ohne Limit`; m.value = Math.min(v, limit || 1); };
  shown = u;
  if (calm || from === u) return text(u);
  const tick = (t) => { const k = Math.min(1, (t - t0) / 900), e = 1 - (1 - k) ** 3; text(Math.round(from + (u - from) * e)); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
const toEnd = () => { $('#log').scrollTo({ top: $('#log').scrollHeight, behavior: calm ? 'auto' : 'smooth' }); };
/** Antwort erscheint Wort für Wort, höchstens etwa drei Sekunden lang. */
function typeInto(m, p, text) {
  if (calm) { p.textContent = text; return Promise.resolve(); }
  const parts = text.match(/\s+|\S+/g) ?? [], step = Math.max(1, Math.ceil(parts.length / 90)); let i = 0;
  m.classList.add('typing');
  return new Promise((done) => {
    const go = () => { i = Math.min(parts.length, i + step); p.textContent = parts.slice(0, i).join(''); toEnd(); if (i < parts.length) setTimeout(go, 32); else { m.classList.remove('typing'); done(); } };
    go();
  });
}
function add(role, text, image, typed, steps) {
  $('#log .ai-empty')?.remove();
  const m = el('div', `ai-msg ${role}`), p = el('p', '', typed ? '' : text); m.append(p);
  if (role.includes('wait')) { p.textContent = ''; const d = el('span', 'ai-dots'); d.append(el('i'), el('i'), el('i')); d.setAttribute('role', 'status'); d.setAttribute('aria-label', 'Ayvo AI denkt nach'); p.append(d); }
  if (steps?.length) { const w = el('div', 'ai-steps'); steps.forEach((s, n) => { const c = el('span', s.ok ? 'ai-step' : 'ai-step bad', s.label); c.style.setProperty('--i', n); w.append(c); }); m.prepend(w); }
  if (image) { const i = el('img'); i.alt = 'Von Ayvo AI erzeugtes Bild'; i.addEventListener('load', toEnd); i.src = image; m.append(i); }
  $('#log').append(m); toEnd();
  return typed ? typeInto(m, p, text).then(() => m) : m;
}
const MODELS = [['ayvo-auto', 'Automatisch', 'Wählt selbst'], ['ayvo-impuls', 'Impuls', 'Einfach'], ['ayvo-fokus', 'Fokus', 'Mittel'], ['ayvo-atlas', 'Atlas', 'Stark'], ['image', 'Prisma', 'Bild erzeugen']];
const LEVELS = [['min', 'Minimal'], ['low', 'Niedrig'], ['mid', 'Mittel'], ['high', 'Hoch'], ['max', 'Maximal']];
const P = { model: 'ayvo-auto', level: 2, tools: false };
$('#tools').addEventListener('change', (e) => { P.tools = e.target.checked; syncPick(); });
const modelName = () => MODELS.find((m) => m[0] === P.model)[1];
function syncPick() {
  const img = P.model === 'image', range = $('#effort');
  range.style.setProperty('--p', `${P.level * 25}%`); range.setAttribute('aria-valuetext', LEVELS[P.level][1]);
  $('#pop-model').textContent = modelName(); $('#pop-effort').textContent = img ? `Qualität ${LEVELS[P.level][1]}` : LEVELS[P.level][1];
  $('#range-lo').textContent = img ? 'Schnell, günstig' : 'Kurz'; $('#range-hi').textContent = img ? 'Beste Qualität' : 'Gründlich';
  $('#model-label').textContent = img ? `Prisma · ${LEVELS[P.level][1]}` : `${modelName()} · ${LEVELS[P.level][1]}${P.tools ? ' · Werkzeuge' : ''}`;
  $('#tools').disabled = img;
  for (const b of $('#models').children) b.setAttribute('aria-checked', String(b.dataset.id === P.model));
}
for (const [id, name, sub] of MODELS) {
  const b = el('button', 'ai-opt'); b.type = 'button'; b.dataset.id = id; b.setAttribute('role', 'radio');
  b.append(el('span', '', name), el('small', '', sub)); b.addEventListener('click', () => { P.model = id; syncPick(); }); $('#models').append(b);
}
$('#effort').addEventListener('input', (e) => { P.level = Number(e.target.value); syncPick(); });
const pop = (open) => { $('#model-pop').hidden = !open; $('#model-btn').setAttribute('aria-expanded', String(open)); };
$('#model-btn').addEventListener('click', (e) => { e.stopPropagation(); pop($('#model-pop').hidden); });
document.addEventListener('click', (e) => { if (!e.target.closest('.ai-model')) pop(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { pop(false); $('#model-btn').focus(); } });
syncPick();
const IDEAS = ['Schreib eine freundliche Ankündigung für ein Update', 'Erkläre mir Home Assistant in drei Sätzen', 'Gib mir Ideen für einen Discord-Event', 'Verbessere diesen Text für mich'];
function empty() {
  const d = el('div', 'ai-empty'), chips = el('div', 'ai-chips');
  for (const t of IDEAS) { const b = el('button', '', t); b.type = 'button'; b.addEventListener('click', () => { input.value = t; input.dispatchEvent(new Event('input')); input.focus(); }); chips.append(b); }
  d.append(el('strong', '', 'Wobei kann ich helfen?'), el('span', '', 'Schreiben, Ideen, Fragen zu Ayvo oder ein Bild. Frag einfach los.'), chips);
  $('#log').replaceChildren(d); $('#title').textContent = 'Neuer Chat';
}
async function loadChats() {
  const list = await call('chats'), ul = $('#chats');
  ul.replaceChildren(...list.map((c, n) => {
    const li = el('li'); li.style.setProperty('--i', n); if (c.id === S.chatId) li.setAttribute('aria-current', 'true');
    const open = el('button', '', c.title); open.type = 'button'; open.addEventListener('click', () => openChat(c.id));
    const del = el('button', 'del', '×'); del.type = 'button'; del.setAttribute('aria-label', `Chat „${c.title}“ löschen`);
    del.addEventListener('click', async () => { if (!confirm('Diesen Chat löschen?')) return; await call('delete', { id: c.id }); li.classList.add('out'); await new Promise((r) => setTimeout(r, calm ? 0 : 340)); if (S.chatId === c.id) newChat(); else li.remove(); });
    li.append(open, del); return li;
  }));
}
async function openChat(id) {
  const c = await call(`chat/${id}`); S.chatId = id; $('#log').replaceChildren(); $('#title').textContent = c.title;
  for (const m of c.msgs) add(m.role === 'user' ? 'user' : 'bot', m.content);
  side(false); loadChats();
}
function newChat() { S.chatId = null; empty(); side(false); $('#input').focus(); loadChats(); }
async function init() {
  const q = new URLSearchParams(location.search);
  let me;
  try { me = await call('me'); } catch { me = { loggedIn: false }; }
  if (!me.loggedIn) {
    $('#v-login').hidden = false;
    if (q.get('fehler')) { const e = $('#login-err'); e.hidden = false; e.textContent = q.get('fehler') === 'server' ? 'Du bist nicht auf dem Ayvo-Discord-Server.' : 'Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.'; }
    return;
  }
  if (location.pathname !== '/') history.replaceState(null, '', '/');
  $('#v-app').hidden = false; $('#me-name').textContent = me.name; if (me.avatar) $('#me-av').src = me.avatar; else $('#me-av').hidden = true;
  meter(me.used, me.limit); S.ready = me.chat; $('#tools-row').hidden = !me.tools;
  if (!me.chat) { $('#notice').hidden = false; $('#notice').textContent = 'Ayvo AI ist gerade nicht eingerichtet. Bitte versuch es später noch einmal.'; }
  empty(); loadChats();
}
$('#new').addEventListener('click', newChat);
function side(open) { $('#side').classList.toggle('open', open); $('#scrim').hidden = !open; $('#menu').setAttribute('aria-expanded', String(open)); }
$('#menu').addEventListener('click', () => side(!$('#side').classList.contains('open')));
$('#scrim').addEventListener('click', () => side(false));
addEventListener('keydown', (e) => { if (e.key === 'Escape') side(false); });
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#form').requestSubmit(); } });
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; });
$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim(); if (!text || S.busy) return;
  S.busy = true; $('#send').disabled = true; $('#send').classList.add('loading'); input.value = ''; input.style.height = 'auto';
  add('user', text); const wait = add('bot wait', 'Ayvo AI denkt nach …');
  try {
    const r = await call('send', { chatId: S.chatId, text, mode: P.model === 'image' ? 'image' : 'chat', model: P.model, effort: LEVELS[P.level][0], tools: P.tools });
    wait.remove(); await add('bot', r.content, r.image, true, r.steps); meter(r.used, r.limit);
    if (!S.chatId) { S.chatId = r.chatId; $('#title').textContent = r.title; } loadChats();
  } catch (err) { wait.remove(); add('bot err', err.message); } finally { S.busy = false; $('#send').disabled = false; $('#send').classList.remove('loading'); input.focus(); }
});
init();
