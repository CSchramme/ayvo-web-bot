'use strict';
// Ayvo AI (Browser): Anmeldung mit Discord, Chats, Tageslimit. Alles Weitere macht src/ayvoai.js.
const $ = (s) => document.querySelector(s);
const S = { chatId: null, busy: false, ready: true };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
async function call(path, body) {
  const r = await fetch(`/api/aichat/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Fehler'), { status: r.status });
  return j;
}
const fmt = (n) => new Intl.NumberFormat('de-DE').format(n);
function meter(u, limit) {
  $('#meter').hidden = !limit; $('#meter').max = limit || 1; $('#meter').value = Math.min(u, limit || 1);
  $('#meter-text').textContent = limit ? `${fmt(u)} von ${fmt(limit)} Token heute` : `${fmt(u)} Token heute, ohne Limit`;
}
function add(role, text, image) {
  $('#log .ai-empty')?.remove();
  const m = el('div', `ai-msg ${role}`); m.append(el('p', '', text));
  if (image) { const i = el('img'); i.src = image; i.alt = 'Von Ayvo AI erzeugtes Bild'; m.append(i); }
  $('#log').append(m); $('#log').scrollTop = $('#log').scrollHeight;
  return m;
}
function empty() {
  const d = el('div', 'ai-empty'); d.append(el('strong', '', 'Wobei kann ich helfen?'), el('span', '', 'Schreiben, Ideen, Fragen zu Ayvo oder ein Bild. Frag einfach los.'));
  $('#log').replaceChildren(d); $('#title').textContent = 'Neuer Chat';
}
async function loadChats() {
  const list = await call('chats'), ul = $('#chats');
  ul.replaceChildren(...list.map((c) => {
    const li = el('li'); if (c.id === S.chatId) li.setAttribute('aria-current', 'true');
    const open = el('button', '', c.title); open.type = 'button'; open.addEventListener('click', () => openChat(c.id));
    const del = el('button', 'del', '×'); del.type = 'button'; del.setAttribute('aria-label', `Chat „${c.title}“ löschen`);
    del.addEventListener('click', async () => { if (!confirm('Diesen Chat löschen?')) return; await call('delete', { id: c.id }); if (S.chatId === c.id) newChat(); loadChats(); });
    li.append(open, del); return li;
  }));
}
async function openChat(id) {
  const c = await call(`chat/${id}`); S.chatId = id; $('#log').replaceChildren(); $('#title').textContent = c.title;
  for (const m of c.msgs) add(m.role === 'user' ? 'user' : 'bot', m.content);
  $('#side').classList.remove('open'); $('#menu').setAttribute('aria-expanded', 'false'); loadChats();
}
function newChat() { S.chatId = null; empty(); $('#side').classList.remove('open'); $('#input').focus(); loadChats(); }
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
  meter(me.used, me.limit); S.ready = me.chat;
  if (!me.chat) { $('#notice').hidden = false; $('#notice').textContent = 'Ayvo AI ist gerade nicht eingerichtet. Bitte versuch es später noch einmal.'; }
  empty(); loadChats();
}
$('#new').addEventListener('click', newChat);
$('#menu').addEventListener('click', () => { const o = $('#side').classList.toggle('open'); $('#menu').setAttribute('aria-expanded', String(o)); });
const input = $('#input');
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#form').requestSubmit(); } });
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; });
$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim(); if (!text || S.busy) return;
  S.busy = true; $('#send').disabled = true; input.value = ''; input.style.height = 'auto';
  add('user', text); const wait = add('bot wait', 'Ayvo AI denkt nach …');
  try {
    const r = await call('send', { chatId: S.chatId, text, mode: $('#mode').value === 'image' ? 'image' : 'chat', model: $('#mode').value });
    wait.remove(); add('bot', r.content, r.image); meter(r.used, r.limit);
    if (!S.chatId) { S.chatId = r.chatId; $('#title').textContent = r.title; } loadChats();
  } catch (err) { wait.remove(); add('bot err', err.message); } finally { S.busy = false; $('#send').disabled = false; input.focus(); }
});
init();
