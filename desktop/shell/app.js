'use strict';
// AYVO-App: Titelleiste, Seitenleiste, Anmeldung und Benachrichtigungen. Inhalte von außen nur als Text (textContent).
const $ = (s) => document.querySelector(s);
const svg = (name) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.ICONS[name] ?? window.ICONS.layers}</svg>`;
  return t.content.firstChild;
};
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// Symbol je Bereich des Panels (data-view); unbekannte neue Bereiche bekommen ein neutrales Symbol
const VIEW_ICON = { support: 'ticket', apps: 'idcard', team: 'users', data: 'idcard', updates: 'megaphone', access: 'lock', messages: 'pencil', storage: 'hdd', legal: 'shield', giveaways: 'gift', dev: 'code', drive: 'folder', app: 'device', automod: 'shield', cases: 'layers', beta: 'flask' };
const KIND_ICON = { t: 'ticket', r: 'inbox', a: 'idcard', d: 'code', b: 'bug' };

let groups = [];
// Profilbild lädt nicht (offline, fremde Adresse): Ayvo-Zeichen statt kaputtem Bild
$('#me-avatar').addEventListener('error', (e) => { if (!e.target.classList.contains('fallback')) { e.target.classList.add('fallback'); e.target.src = 'mark.png'; } });
let current = null;

document.querySelectorAll('[data-icon]').forEach((e) => {
  const icon = svg(e.dataset.icon);
  if (e.tagName === 'SPAN') e.replaceWith(icon); else e.append(icon);
});

// ---------- Zustand ----------
ayvo.on('state', (state, data) => {
  document.body.dataset.state = state;
  if (state !== 'ready') document.body.classList.remove('loading');
  if (state === 'login') { $('#login').hidden = false; $('#login-wait').hidden = true; }
  if (state === 'ready' && data) {
    $('#me-name').textContent = data.name;
    if (data.avatar) $('#me-avatar').src = data.avatar;
  }
});

$('#login').addEventListener('click', async () => {
  $('#login').hidden = true;
  $('#login-wait').hidden = false;
  $('#login-error').hidden = true;
  const r = await ayvo.login();
  if (r?.error) {
    $('#login').hidden = false;
    $('#login-wait').hidden = true;
    $('#login-error').textContent = r.error;
    $('#login-error').hidden = false;
  }
});
$('#login-cancel').addEventListener('click', () => ayvo.cancelLogin());
$('#retry').addEventListener('click', () => ayvo.retry());

// ---------- Seitenleiste ----------
ayvo.on('panel', (p) => {
  groups = p.groups;
  if (p.me.name) $('#me-name').textContent = p.me.name;
  $('#me-role').textContent = p.me.role;
  if (p.me.avatar) $('#me-avatar').src = p.me.avatar;
  const nav = $('#nav');
  nav.replaceChildren(...groups.map((g) => {
    const box = el('div', 'group');
    if (g.label) box.append(el('p', 'group-label', g.label));
    for (const it of g.items) {
      const b = el('button', 'item');
      b.type = 'button';
      b.dataset.view = it.view;
      b.append(svg(VIEW_ICON[it.view]), el('span', '', it.name));
      b.addEventListener('click', () => ayvo.open(it.view));
      box.append(b);
    }
    return box;
  }));
  mark();
});

function mark() {
  document.querySelectorAll('.item').forEach((b) => (b.dataset.view === current ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  const g = groups.find((x) => x.items.some((i) => i.view === current));
  const it = g?.items.find((i) => i.view === current);
  $('#crumb-group').textContent = g?.label ?? '';
  $('#crumb-name').textContent = it?.name ?? '';
}

ayvo.on('nav', (s) => {
  current = s.view;
  $('#back').disabled = !s.back;
  $('#forward').disabled = !s.forward;
  mark();
});
ayvo.on('loading', (on) => document.body.classList.toggle('loading', on));
$('#back').addEventListener('click', () => ayvo.nav('back'));
$('#forward').addEventListener('click', () => ayvo.nav('forward'));
$('#reload').addEventListener('click', () => ayvo.nav('reload'));
$('#me').addEventListener('click', () => ayvo.menu());

let noticeTimer;
ayvo.on('notice', (text) => {
  $('#notice').textContent = text;
  $('#notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('#notice').hidden = true; }, 8000);
});

// ---------- Benachrichtigungen ----------
const ago = (at) => {
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  return new Date(at).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
};

let items = [];
function renderFeed() {
  $('#feed').replaceChildren(...items.map((i) => {
    const li = el('li', i.read ? '' : 'unread');
    const b = el('button');
    b.type = 'button';
    const kind = el('span', 'kind');
    kind.append(svg(KIND_ICON[i.key[0]] ?? 'bell'));
    b.append(kind, el('span', 'title', i.title), el('span', 'time', ago(i.at)), el('span', 'body', i.body));
    b.addEventListener('click', () => { ayvo.openItem(i.key); ayvo.drawer(false); });
    li.append(b);
    return li;
  }));
  $('#feed-empty').hidden = items.length > 0;
  $('#read-all').hidden = !items.some((i) => !i.read);
}
ayvo.on('feed', (list, unread) => {
  items = list;
  $('#badge').textContent = unread > 99 ? '99+' : String(unread);
  $('#badge').hidden = !unread;
  renderFeed();
});
ayvo.on('drawer', (on) => {
  $('#drawer').hidden = !on;
  $('#bell').setAttribute('aria-expanded', String(on));
  if (on) renderFeed(); // Zeiten aktualisieren
});
$('#bell').addEventListener('click', () => ayvo.drawer($('#drawer').hidden));
$('#drawer-close').addEventListener('click', () => ayvo.drawer(false));
$('#read-all').addEventListener('click', () => ayvo.readAll());
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#drawer').hidden) ayvo.drawer(false); });
