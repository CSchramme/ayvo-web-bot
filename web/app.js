'use strict';
// Ayvo Team-Panel. Alle Inhalte von Nutzern werden nur als Text gesetzt (textContent), nie als HTML.

// Linien-Icons (24er Raster, basieren auf Lucide, ISC-Lizenz). Feste Werte, keine Nutzerdaten.
const ICONS = {
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  claim: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  external: '<path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  send: '<path d="M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.63l-19 6.5a.5.5 0 0 0-.02.93l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
};
const STATUS = { open: 'Offen', claimed: 'In Bearbeitung', closed: 'Geschlossen' };
const FILTERS = [['open', 'Offen'], ['claimed', 'In Bearbeitung'], ['closed', 'Geschlossen'], ['all', 'Alle']];
const EMPTY = {
  open: ['Keine offenen Tickets', 'Alles erledigt. Neue Tickets erscheinen hier automatisch.'],
  claimed: ['Nichts in Bearbeitung', 'Übernommene Tickets erscheinen hier.'],
  closed: ['Noch keine geschlossenen Tickets', 'Der Verlauf geschlossener Tickets bleibt hier lesbar.'],
  all: ['Noch keine Tickets', 'Sobald jemand in #support ein Ticket eröffnet, erscheint es hier.'],
};
const S = { data: null, filter: 'open', query: '', selected: null, detail: null, timer: null };

// ---------- DOM-Helfer ----------
const $ = (sel) => document.querySelector(sel);
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false && kid !== '') el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
function icon(name, cls = 'icon') {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}
const avatar = (u, size = '') => (u.avatar
  ? h('img', { class: `avatar ${size}`, src: u.avatar, alt: '', loading: 'lazy' })
  : h('span', { class: `avatar avatar-fallback ${size}`, 'aria-hidden': 'true' }, (u.name || '?').slice(0, 1).toUpperCase()));
const chip = (status) => h('span', { class: `status status-${status}` }, STATUS[status]);
const empty = (ic, title, text) => h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, icon(ic)), h('strong', {}, title), h('p', {}, text));

// ---------- Zeit ----------
const rtf = new Intl.RelativeTimeFormat('de', { numeric: 'auto' });
function rel(ts) {
  if (!ts) return '–';
  const s = (ts - Date.now()) / 1000;
  for (const [unit, sec] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (Math.abs(s) >= sec) return rtf.format(Math.round(s / sec), unit);
  }
  return 'gerade eben';
}
const abs = (ts) => new Date(ts).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const time = (ts) => (ts ? h('time', { datetime: new Date(ts).toISOString(), title: abs(ts) }, rel(ts)) : h('span', {}, '–'));

// ---------- Server ----------
async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (res.status === 401) { showLogin(); throw new Error('Bitte erneut anmelden.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Unbekannter Fehler');
  return data;
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4500);
}

// ---------- Anmeldung ----------
function showLogin(err) {
  clearInterval(S.timer);
  clearInterval(S.live);
  $('#app').hidden = true;
  $('#login').hidden = false;
  const msg = {
    team: 'Dein Discord-Konto hat keine Team-Rolle auf dem Ayvo-Server.',
    login: 'Die Anmeldung hat nicht geklappt. Bitte versuche es erneut.',
  }[err];
  $('#login-error').textContent = msg ?? '';
  $('#login-error').hidden = !msg;
}

async function boot() {
  document.querySelectorAll('[data-icon]').forEach((el) => el.replaceWith(icon(el.dataset.icon)));
  const err = new URLSearchParams(location.search).get('fehler');
  // Link aus #ticket-log (/#ticket=<id>): über den Discord-Login hinweg merken
  const linked = location.hash.match(/^#ticket=(\d{17,20})$/)?.[1];
  if (linked) sessionStorage.setItem('ayvo-ticket', linked);
  history.replaceState(null, '', '/');
  let me;
  try { me = await api('/api/me'); } catch { return showLogin(err); }
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#me-avatar').src = me.avatar;
  $('#me-name').textContent = me.name;
  $('#me-role').textContent = me.role;
  $('#logout').addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
    showLogin();
  });
  $('#search').addEventListener('input', (e) => { S.query = e.target.value.trim().toLowerCase(); renderList(); });
  $('#tabs').append(...FILTERS.map(([key, label]) => h('button', {
    class: 'tab', role: 'tab', type: 'button', 'data-filter': key, 'aria-selected': String(S.filter === key),
    onclick: () => { S.filter = key; renderList(); },
  }, label, h('span', { class: 'tab-count' }, '0'))));
  renderDetailEmpty();
  await refresh();
  const open = sessionStorage.getItem('ayvo-ticket');
  sessionStorage.removeItem('ayvo-ticket');
  if (open) select(open);
  S.timer = setInterval(() => { if (!document.hidden) refresh(); }, 10_000);
  // Offenes Ticket öfter abgleichen, damit der Chat sich wie in Discord anfühlt
  S.live = setInterval(() => { if (!document.hidden && S.selected) loadDetail(S.selected); }, 4_000);
}

// ---------- Übersicht ----------
async function refresh() {
  try {
    S.data = await api('/api/overview');
  } catch (e) {
    return toast(e.message);
  }
  const { stats, voice } = S.data;
  $('#stat-open').textContent = stats.open;
  $('#stat-claimed').textContent = stats.claimed;
  $('#stat-closed').textContent = stats.closedToday;
  $('#stat-total').textContent = stats.total;
  renderVoice(voice);
  renderList();
  if (S.selected) loadDetail(S.selected);
}

function renderVoice(voice) {
  $('#voice-count').textContent = voice.waiting.length;
  const box = $('#voice-list');
  box.replaceChildren();
  for (const w of voice.waiting) {
    const r = rel(w.since);
    box.append(h('div', { class: 'caller' }, avatar(w), h('span', { class: 'caller-name' }, w.name),
      h('span', { class: 'muted' }, w.since && r.startsWith('vor ') ? `wartet seit ${r.slice(4)}` : 'gerade gekommen')));
  }
  for (const room of voice.rooms) {
    box.append(h('div', { class: 'room', title: room.members.join(', ') }, icon('mic'), room.name));
  }
  if (!box.childElementCount) box.append(h('p', { class: 'muted small' }, 'Niemand im Warteraum. Angenommene Gespräche erscheinen hier als Raum.'));
}

function renderList() {
  const all = S.data?.tickets ?? [];
  const count = (f) => (f === 'all' ? all.length : all.filter((t) => t.status === f).length);
  for (const tab of $('#tabs').children) {
    tab.setAttribute('aria-selected', String(tab.dataset.filter === S.filter));
    tab.lastChild.textContent = count(tab.dataset.filter);
  }
  const list = all.filter((t) => (S.filter === 'all' || t.status === S.filter)
    && (!S.query || [`#${t.num}`, t.subject, t.user.name, t.user.tag, t.type].join(' ').toLowerCase().includes(S.query)));
  const ul = $('#tickets');
  if (!list.length) {
    const [title, text] = S.query ? ['Keine Treffer', 'Für diese Suche gibt es keine Tickets.'] : EMPTY[S.filter];
    return ul.replaceChildren(h('li', {}, empty('ticket', title, text)));
  }
  ul.replaceChildren(...list.map((t) => h('li', {}, h('button', {
    class: 'ticket', type: 'button', 'aria-current': String(t.id === S.selected), onclick: () => select(t.id),
  },
  avatar(t.user),
  h('span', { class: 't-main' },
    h('span', { class: 't-top' }, h('span', { class: 't-num' }, `#${t.num}`), h('span', {}, t.type)),
    h('span', { class: 't-subject' }, t.subject || 'Ohne Betreff'),
    h('span', { class: 't-user' }, t.user.name)),
  h('span', { class: 't-side' }, chip(t.status), time(t.createdAt))))));
}

// ---------- Ticket-Detail ----------
function select(id) {
  S.selected = id;
  S.detail = null;
  $('#workspace').classList.add('has-selection');
  renderList();
  $('#detail').replaceChildren(h('div', { class: 'd-body' }, ...[60, 90, 75, 40].map(() => h('div', { class: 'skeleton' }))));
  loadDetail(id);
  if (matchMedia('(max-width: 900px)').matches) $('#workspace').scrollIntoView({ block: 'start' });
}
function deselect() {
  S.selected = null;
  S.detail = null;
  $('#workspace').classList.remove('has-selection');
  renderList();
  renderDetailEmpty();
}
function renderDetailEmpty() {
  $('#detail').replaceChildren(empty('ticket', 'Kein Ticket ausgewählt', 'Wähle links ein Ticket, um den Verlauf zu lesen und zu antworten.'));
}

async function loadDetail(id) {
  let d;
  try { d = await api(`/api/tickets/${id}`); } catch (e) { return toast(e.message); }
  if (S.selected !== id) return; // inzwischen anderes Ticket gewählt
  const full = !S.detail || S.detail.status !== d.status || S.detail.claimedByName !== d.claimedByName;
  S.detail = d;
  if (full) renderDetail(d);
  renderMessages(d, full);
}

function renderDetail(d) {
  $('#detail').replaceChildren(
    h('header', { class: 'd-head' },
      h('button', { class: 'icon-btn back', type: 'button', 'aria-label': 'Zurück zur Liste', onclick: deselect }, icon('back')),
      h('div', { class: 'd-title' },
        h('div', { class: 'd-kicker' }, `Ticket #${d.num}`, h('span', { class: 'sep' }), d.type),
        h('h2', {}, d.subject || 'Ohne Betreff'),
        h('div', { class: 'd-meta' },
          avatar(d.user, 'xs'), h('span', {}, d.user.name), d.user.tag && h('span', { class: 'muted' }, `@${d.user.tag}`),
          h('span', { class: 'dot-sep' }), h('span', { class: 'muted' }, 'eröffnet'), time(d.createdAt),
          h('span', { class: 'dot-sep' }), chip(d.status),
          d.claimedByName && h('span', { class: 'muted' }, `Bearbeiter: ${d.claimedByName}`))),
      h('div', { class: 'd-actions' },
        d.status === 'open' && h('button', { class: 'btn', type: 'button', onclick: (e) => act(d.id, 'claim', e.currentTarget) }, icon('claim'), 'Übernehmen'),
        d.status !== 'closed' && closeButton(d.id),
        h('a', { class: 'btn', href: d.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), 'In Discord'))),
    h('div', { class: 'd-body', id: 'messages' }),
    d.status === 'closed'
      ? h('div', { class: 'd-closed' }, icon('lock'), `Geschlossen ${rel(d.closedAt)} von ${d.closedByName ?? 'Unbekannt'}. Der Verlauf bleibt lesbar.`)
      : composer(d.id),
  );
}

function renderMessages(d, force) {
  const box = $('#messages');
  if (!box) return;
  const sig = `${d.messages.length}:${d.messages.at(-1)?.id}`;
  if (!force && box.dataset.sig === sig) return;
  const atBottom = force || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.dataset.sig = sig;
  box.replaceChildren(...(d.messages.length
    ? d.messages.map(message)
    : [h('article', { class: 'msg msg-system' }, avatar(d.user, 'sm'), h('div', { class: 'msg-body' },
      h('div', { class: 'msg-head' }, h('strong', {}, 'Anliegen')), h('p', { class: 'msg-text' }, d.details || 'Kein Verlauf verfügbar.')))]));
  if (atBottom) box.scrollTop = box.scrollHeight;
}

function message(m) {
  let name = m.author.name;
  let text = m.text;
  // Antworten aus dem Panel postet der Bot als "Name · Ayvo Support"
  const staff = m.author.bot && text.match(/^(.+) · Ayvo Support\n/);
  if (staff) { name = staff[1]; text = text.slice(staff[0].length); }
  const files = m.attachments.filter((a) => a.url.startsWith('https://'));
  return h('article', { class: `msg${m.author.bot && !staff ? ' msg-system' : ''}` },
    avatar(m.author, 'sm'),
    h('div', { class: 'msg-body' },
      h('div', { class: 'msg-head' }, h('strong', {}, name),
        m.author.bot && h('span', { class: `badge${staff ? ' badge-team' : ''}` }, staff ? 'Team' : 'Bot'), time(m.at)),
      text && h('p', { class: 'msg-text' }, text),
      !text && !m.author.bot && !files.length && h('p', { class: 'msg-text muted' },
        'Text nicht lesbar: Im Discord Developer Portal unter Bot den „Message Content Intent“ einschalten.'),
      files.length > 0 && h('div', { class: 'files' }, files.map((a) => (a.image
        ? h('a', { class: 'file-img', href: a.url, target: '_blank', rel: 'noopener noreferrer' }, h('img', { src: a.url, alt: a.name, loading: 'lazy' }))
        : h('a', { class: 'file', href: a.url, target: '_blank', rel: 'noopener noreferrer' }, icon('clip'), a.name))))));
}

function composer(id) {
  const ta = h('textarea', { rows: '1', maxlength: '1800', placeholder: 'Antwort an den Nutzer schreiben …', 'aria-label': 'Antwort' });
  const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('send'), 'Senden');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`; };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  });
  const form = h('form', {
    class: 'composer',
    onsubmit: async (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) return;
      btn.disabled = true;
      try {
        await api(`/api/tickets/${id}/reply`, { text });
        ta.value = '';
        grow();
        await loadDetail(id);
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
        ta.focus();
      }
    },
  }, h('div', { class: 'composer-box' }, ta, btn),
  h('p', { class: 'hint' }, 'Strg + Enter zum Senden. Der Bot postet die Antwort mit deinem Namen im Ticket-Thread.'));
  return form;
}

function closeButton(id) {
  const label = h('span', {}, 'Schließen');
  const b = h('button', { class: 'btn btn-danger', type: 'button' }, icon('lock'), label);
  let armed;
  b.addEventListener('click', () => {
    if (!armed) { // zweiter Klick bestätigt
      label.textContent = 'Wirklich schließen?';
      armed = setTimeout(() => { armed = null; label.textContent = 'Schließen'; }, 4000);
      return;
    }
    clearTimeout(armed);
    act(id, 'close', b);
  });
  return b;
}

async function act(id, action, button) {
  button.disabled = true;
  try {
    await api(`/api/tickets/${id}/${action}`, {});
    toast(action === 'claim' ? 'Ticket übernommen.' : 'Ticket geschlossen.');
    await refresh();
  } catch (e) {
    toast(e.message);
    button.disabled = false;
  }
}

boot();
