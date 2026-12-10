'use strict';
// Ayvo Beta-Portal. Inhalte von Nutzern werden nur als Text gesetzt, nie als HTML.

// Linien-Icons (basieren auf Lucide, ISC-Lizenz). Feste Werte, keine Nutzerdaten.
const ICONS = {
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  send: '<path d="M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.63l-19 6.5a.5.5 0 0 0-.02.93l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  bug: '<path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6zM12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
  idea: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"/>',
  tag: '<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.4 2.4 0 0 0 3.42 0l6.58-6.58a2.4 2.4 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
};
const $ = (s) => document.querySelector(s);
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) k === 'onclick' ? el.addEventListener('click', v) : el.setAttribute(k, v);
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}
const date = (ts) => new Date(ts).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4000);
}
const empty = (ic, title, text) => h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, icon(ic)), h('strong', {}, title), h('p', {}, text));
const STATUS_CLS = { new: 'status-open', confirmed: 'status-claimed', doing: 'status-claimed', fixed: 'status-closed', rejected: 'status-closed' };

let D = null;
async function load() {
  const res = await fetch('/api/beta');
  if (res.status === 401) return false;
  D = await res.json();
  if (!res.ok) {
    $('#pane-report').hidden = true;
    $('#sidebar').hidden = true;
    $('.page-head').hidden = true;
    $('#denied').hidden = false;
    $('#denied').replaceChildren(empty('lock', 'Nur für Beta-Tester', D.error));
    return true;
  }
  $('#me-avatar').src = D.me.avatar;
  $('#me-name').textContent = D.me.name;
  $('#me-role').textContent = D.me.team ? 'Entwicklung' : 'Beta-Tester';
  render();
  return true;
}

function report(r, mine) {
  return h('article', { class: 'card beta-item' },
    h('div', { class: 'beta-item-head' },
      h('span', { class: 't-num' }, `#${r.num}`),
      mine && h('span', { class: 'dev-tag' }, D.kinds[r.kind]),
      h('strong', {}, r.title),
      h('span', { class: `status ${STATUS_CLS[r.status]}` }, D.statuses[r.status])),
    mine && h('p', { class: 'beta-text' }, r.text),
    h('p', { class: 'muted small' }, [r.version && `Version ${r.version}`, r.device, mine ? `gemeldet am ${date(r.at)}` : `zuletzt geändert am ${date(r.updatedAt)}`].filter(Boolean).join(' · ')),
    r.note && h('p', { class: 'beta-note' }, h('strong', {}, 'Antwort der Entwicklung: '), r.note));
}

function versionCard(v) {
  const parts = [['new', 'Neu'], ['improved', 'Verbessert'], ['fixed', 'Behoben'], ['removed', 'Entfernt']]
    .map(([k, label]) => [label, String(v.fields?.[k] ?? '').split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean)]).filter(([, l]) => l.length);
  return h('article', { class: 'card beta-item' },
    h('div', { class: 'beta-item-head' }, h('strong', {}, `Ayvo ${v.version}`), h('span', { class: 'muted small' }, date(v.at)),
      v.url && h('a', { class: 'btn btn-icon', href: v.url, target: '_blank', rel: 'noopener noreferrer', title: 'In Discord öffnen', 'aria-label': 'In Discord öffnen' }, icon('external'))),
    parts.map(([label, lines]) => h('div', { class: 'beta-changes' }, h('h4', {}, label), h('ul', {}, lines.map((l) => h('li', {}, l.replace(/<a?:\w+:\d+>|:\w+:/g, '').trim()))))));
}

function render() {
  const n = (x) => (x ? String(x) : '');
  $('#mine-count').textContent = n(D.mine.length);
  $('#known-count').textContent = n(D.known.length);
  const v = D.versions[0];
  $('#latest').replaceChildren(v ? h('div', {}, h('p', { class: 'beta-version' }, `Ayvo ${v.version}`), h('p', { class: 'muted small' }, `veröffentlicht am ${date(v.at)}`),
    h('button', { class: 'btn', type: 'button', onclick: () => pane('versions') }, icon('tag'), 'Was ist neu?')) : h('p', { class: 'muted small' }, 'Noch keine Beta-Version im Portal.'));
  $('#pane-mine').replaceChildren(...(D.mine.length ? D.mine.map((r) => report(r, true)) : [empty('inbox', 'Noch keine Meldungen', 'Was du meldest, erscheint hier mit dem Stand der Bearbeitung.')]));
  $('#pane-known').replaceChildren(h('p', { class: 'muted beta-lead' }, 'Diese Fehler kennt die Entwicklung schon. Du musst sie nicht noch einmal melden.'),
    ...(D.known.length ? D.known.map((r) => report(r, false)) : [empty('bug', 'Keine bekannten Fehler', 'Gerade ist nichts offen. Neue Fehler gerne melden.')]));
  $('#pane-versions').replaceChildren(...(D.versions.length ? D.versions.map(versionCard) : [empty('tag', 'Noch keine Versionen', 'Beta-Updates aus #beta-infos erscheinen hier.')]));
}

const PANES = { report: ['Melden', 'Fehler oder Idee an die Entwicklung schicken'], mine: ['Meine Meldungen', 'Was du gemeldet hast und wie weit es ist'],
  known: ['Bekannte Fehler', 'Das kennt die Entwicklung schon'], versions: ['Versionen', 'Was in den Beta-Versionen neu ist'] };
function navOpen(open) {
  $('.shell').classList.toggle('nav-open', open);
  $('#nav-toggle').setAttribute('aria-expanded', String(open));
  $('#nav-toggle').setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
}
function pane(name) {
  for (const b of document.querySelectorAll('.beta-nav .tab')) b.toggleAttribute('aria-current', b.dataset.pane === name);
  [$('#page-title').textContent, $('#page-sub').textContent] = PANES[name];
  navOpen(false);
  for (const p of ['report', 'mine', 'known', 'versions']) $(`#pane-${p}`).hidden = p !== name;
  history.replaceState(null, '', name === 'report' ? location.pathname : `#${name}`);
}

async function send(e) {
  e.preventDefault();
  const btn = $('#r-send');
  btn.disabled = true;
  try {
    const res = await fetch('/api/beta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      kind: document.querySelector('[name="kind"]:checked').value, title: $('#r-title').value, text: $('#r-text').value, version: $('#r-version').value, device: $('#r-device').value }) });
    const out = await res.json();
    if (!res.ok) return toast(out.error ?? 'Das hat nicht geklappt.');
    toast(`Danke! Meldung #${out.num} ist angekommen.`);
    $('#r-title').value = '';
    $('#r-text').value = '';
    await load();
    pane('mine');
  } catch { toast('Keine Verbindung. Bitte später erneut versuchen.'); } finally { btn.disabled = false; }
}

async function boot() {
  document.querySelectorAll('[data-icon]').forEach((el) => el.replaceWith(icon(el.dataset.icon)));
  const err = new URLSearchParams(location.search).get('fehler');
  if (err) history.replaceState(null, '', location.pathname + location.hash);
  if (!(await load())) {
    const msg = { login: 'Die Anmeldung hat nicht geklappt. Bitte versuche es erneut.', server: 'Du bist nicht auf dem Ayvo-Discord-Server.' }[err];
    $('#login-error').textContent = msg ?? '';
    $('#login-error').hidden = !msg;
    $('#login').hidden = false;
    return;
  }
  $('#app').hidden = false;
  for (const b of document.querySelectorAll('.beta-nav .tab')) b.addEventListener('click', () => pane(b.dataset.pane));
  // Handy: Seitenleiste als Menü hinter dem Hamburger-Knopf, wie im Team-Panel
  $('#nav-toggle').addEventListener('click', () => navOpen($('#nav-toggle').getAttribute('aria-expanded') !== 'true'));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') navOpen(false); });
  $('.shell').addEventListener('click', (e) => { if (e.target === e.currentTarget) navOpen(false); });
  $('#report').addEventListener('submit', send);
  $('#logout').addEventListener('click', async () => { await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }); location.reload(); });
  const start = location.hash.slice(1);
  if (['mine', 'known', 'versions'].includes(start)) pane(start);
}
boot();
