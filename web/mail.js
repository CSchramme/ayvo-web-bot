'use strict';
// Ayvo Webmail. Inhalte aus Mails werden nur als Text gesetzt, nie als HTML. Der HTML-Teil einer Mail läuft abgeschottet
// im iframe (/api/mail/html mit eigener CSP: keine Skripte, keine Bilder von außen).

// Linien-Icons (basieren auf Lucide, ISC-Lizenz). Feste Werte, keine Nutzerdaten.
const ICONS = {
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  send: '<path d="M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.63l-19 6.5a.5.5 0 0 0-.02.93l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  pen: '<path d="M12 20h9"/><path d="M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.85.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.85z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  reply: '<path d="M20 18v-2a4 4 0 0 0-4-4H4"/><path d="m9 17-5-5 5-5"/>',
  replyAll: '<path d="m12 17-5-5 5-5"/><path d="M22 18v-2a4 4 0 0 0-4-4H7"/><path d="m7 17-5-5 5-5"/>',
  forward: '<path d="m15 17 5-5-5-5"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>',
  clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  contacts: '<path d="M16 2v2M7 22v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2M8 2v2"/><circle cx="12" cy="11" r="3"/><rect x="3" y="4" width="18" height="18" rx="2"/>',
  edit: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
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
let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4000);
}
const empty = (ic, title, text) => h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, icon(ic)), h('strong', {}, title), h('p', {}, text));
async function api(path, body) {
  const res = await fetch(`/api/mail${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? 'Das hat nicht geklappt.');
  return out;
}
const qs = (o) => new URLSearchParams(o).toString();
const person = (a) => a.name || a.address;
const people = (list) => list.map(person).join(', ');
const full = (list) => list.map((a) => (a.name ? `${a.name} <${a.address}>` : a.address)).join(', ');
function when(ts, long = false) {
  const d = new Date(ts);
  if (long) return d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('de-DE', d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}
const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const S = { me: null, acc: null, box: 'inbox', page: 0, q: '', draft: null };
const BOXES = { inbox: 'Posteingang', sent: 'Gesendet', drafts: 'Entwürfe', spam: 'Spam', trash: 'Papierkorb', contacts: 'Kontakte', admin: 'Konten verwalten' };
const PANES = ['list', 'read', 'contacts', 'admin'];
const account = () => S.me.accounts.find((a) => a.id === S.acc);

// ---------- Ansichten ----------
function show(pane) {
  for (const p of PANES) $(`#pane-${p}`).hidden = p !== pane;
  $('#notice').hidden = true;
}
function notice(ic, title, text) {
  for (const p of PANES) $(`#pane-${p}`).hidden = true;
  $('#notice').hidden = false;
  $('#notice').replaceChildren(empty(ic, title, text));
}
function navOpen(open) {
  $('.shell').classList.toggle('nav-open', open);
  $('#nav-toggle').setAttribute('aria-expanded', String(open));
  $('#nav-toggle').setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
}
function pick(box) {
  S.box = box;
  S.page = 0;
  for (const b of document.querySelectorAll('.beta-nav .tab')) if (b.dataset.box === box) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  navOpen(false);
  return box === 'admin' ? admin() : box === 'contacts' ? contacts() : list();
}

async function list() {
  if (!S.acc) return;
  show('list');
  $('#list-info').textContent = 'Lädt …';
  $('#rows').replaceChildren(...[1, 2, 3, 4].map(() => h('li', { class: 'mail-row' }, h('div', { class: 'skeleton' }))));
  let d;
  try { d = await api(`/list?${qs({ acc: S.acc, box: S.box, page: S.page, q: S.q })}`); } catch (e) {
    $('#list-info').textContent = '';
    $('#rows').replaceChildren(h('li', {}, empty('lock', 'Postfach nicht erreichbar', e.message)));
    return;
  }
  if (d.unseen != null) $('#unseen').textContent = d.unseen ? String(d.unseen) : '';
  const from = S.page * 50 + 1;
  $('#list-info').textContent = (S.q ? `Suche „${S.q}“ in ${BOXES[S.box]}: ` : '') + (d.total ? `${from}–${from + d.items.length - 1} von ${d.total}` : '');
  $('#newer').disabled = S.page === 0;
  $('#older').disabled = !d.more;
  const outgoing = S.box === 'sent' || S.box === 'drafts';
  $('#rows').replaceChildren(...(d.items.length ? d.items.map((m) => h('li', {},
    h('button', { class: `mail-row${m.seen ? '' : ' unread'}`, type: 'button', onclick: () => open(m.uid) },
      h('span', { class: 'mail-who' }, outgoing ? (m.to.length ? `An: ${people(m.to)}` : '(kein Empfänger)') : people(m.from)),
      h('span', { class: 'mail-subject' }, m.subject || '(kein Betreff)'),
      h('span', { class: 'mail-date' }, when(m.date)))))
    : [h('li', {}, S.q ? empty('search', 'Nichts gefunden', 'Keine Mail passt zu deiner Suche.') : empty('inbox', `${BOXES[S.box]} ist leer`, 'Hier ist gerade nichts.'))]));
}

async function open(uid) {
  let m;
  try { m = await api(`/read?${qs({ acc: S.acc, box: S.box, uid })}`); } catch (e) { return toast(e.message); }
  if (S.box === 'drafts') return compose({ to: full(m.to), cc: full(m.cc), subject: m.subject, text: m.text, draftUid: uid });
  show('read');
  const src = `/api/mail/html?${qs({ acc: S.acc, box: S.box, uid })}`;
  $('#pane-read').replaceChildren(
    h('div', { class: 'mail-bar' },
      h('button', { class: 'btn btn-icon', type: 'button', title: 'Zurück', 'aria-label': 'Zurück', onclick: list }, icon('left')),
      h('div', { class: 'mail-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => reply(m, false) }, icon('reply'), 'Antworten'),
        h('button', { class: 'btn', type: 'button', onclick: () => reply(m, true) }, icon('replyAll'), 'Allen antworten'),
        h('button', { class: 'btn', type: 'button', onclick: () => forward(m) }, icon('forward'), 'Weiterleiten'),
        ...(S.box === 'inbox' ? [h('button', { class: 'btn', type: 'button', onclick: () => move(uid, 'spam') }, icon('ban'), 'Spam')] : S.box === 'spam' || S.box === 'trash' ? [h('button', { class: 'btn', type: 'button', onclick: () => move(uid, 'inbox') }, icon('inbox'), S.box === 'spam' ? 'Kein Spam' : 'Wiederherstellen')] : []),
        h('button', { class: 'btn btn-danger btn-icon', type: 'button', title: S.box === 'trash' ? 'Endgültig löschen' : 'Löschen', 'aria-label': 'Löschen', onclick: () => remove(uid) }, icon('trash')))),
    h('h1', { class: 'mail-title' }, m.subject || '(kein Betreff)'),
    h('div', { class: 'mail-meta' },
      h('p', {}, h('strong', {}, people(m.from)), ' ', h('span', { class: 'muted' }, m.from.map((a) => `<${a.address}>`).join(', '))),
      h('p', { class: 'muted small' }, `An: ${full(m.to)}`, m.cc.length ? ` · Cc: ${full(m.cc)}` : ''),
      h('p', { class: 'muted small' }, when(m.date, true))),
    m.html ? h('iframe', { class: 'mail-frame', src, sandbox: 'allow-popups allow-popups-to-escape-sandbox', title: 'Inhalt der Mail', referrerpolicy: 'no-referrer' })
      : h('div', { class: 'mail-text' }, m.text),
    m.attachments.length ? h('div', { class: 'mail-files' }, m.attachments.map((a) =>
      h('a', { class: 'btn', href: `/api/mail/file?${qs({ acc: S.acc, box: S.box, uid, i: a.i })}`, download: a.name }, icon('clip'), `${a.name} · ${size(a.size)}`))) : '');
  if (S.box === 'inbox') api(`/list?${qs({ acc: S.acc, box: 'inbox', page: 0 })}`).then((d) => { $('#unseen').textContent = d.unseen ? String(d.unseen) : ''; }).catch(() => {});
}

async function move(uid, to) {
  try { await api('/move', { acc: S.acc, box: S.box, uid, to }); } catch (e) { return toast(e.message); }
  toast(to === 'spam' ? 'Als Spam markiert.' : 'In den Posteingang verschoben.');
  list();
}

async function remove(uid) {
  if (S.box === 'trash' && !confirm('Diese Mail endgültig löschen? Das lässt sich nicht rückgängig machen.')) return;
  try { await api('/delete', { acc: S.acc, box: S.box, uid }); } catch (e) { return toast(e.message); }
  toast(S.box === 'trash' ? 'Endgültig gelöscht.' : 'In den Papierkorb verschoben.');
  list();
}

// ---------- Schreiben ----------
const quote = (m) => `\n\nAm ${when(m.date, true)} schrieb ${full(m.from)}:\n${m.text.split('\n').map((l) => `> ${l}`).join('\n')}`;
const prefixed = (p, s) => (new RegExp(`^${p}:`, 'i').test(s) ? s : `${p}: ${s}`);
function reply(m, all) {
  const mine = account().address;
  const to = S.box === 'sent' ? m.to : m.from;
  const cc = all ? [...m.to, ...m.cc].filter((a) => a.address.toLowerCase() !== mine && !to.some((t) => t.address === a.address)) : [];
  compose({ to: full(to), cc: full(cc), subject: prefixed('Re', m.subject), text: quote(m), inReplyTo: m.messageId, references: `${m.references} ${m.messageId}`.trim() });
}
function forward(m) {
  const head = `\n\n---------- Weitergeleitete Nachricht ----------\nVon: ${full(m.from)}\nDatum: ${when(m.date, true)}\nBetreff: ${m.subject}\nAn: ${full(m.to)}\n\n`;
  compose({ subject: prefixed('Fwd', m.subject), text: head + m.text + (m.attachments.length ? '\n\n(Anhänge werden nicht mitgeschickt.)' : '') });
}
function compose(p = {}) {
  S.draft = { inReplyTo: p.inReplyTo ?? '', references: p.references ?? '', draftUid: p.draftUid ?? null };
  $('#c-title').textContent = p.draftUid ? 'Entwurf' : p.inReplyTo ? 'Antwort' : 'Neue Nachricht';
  const a = account();
  $('#c-from').textContent = `Von: ${a.name ? `${a.name} <${a.address}>` : a.address}`;
  $('#c-to').value = p.to ?? '';
  $('#c-cc').value = p.cc ?? '';
  $('#c-bcc').value = '';
  $('#c-ccrow').hidden = $('#c-bccrow').hidden = !p.cc;
  $('#c-subject').value = p.subject ?? '';
  $('#c-text').value = p.text ?? '';
  $('#compose').hidden = false;
  (p.to ? $('#c-text') : $('#c-to')).focus();
  if (p.to) $('#c-text').setSelectionRange(0, 0);
}
const draftBody = () => ({ acc: S.acc, to: $('#c-to').value, cc: $('#c-cc').value, bcc: $('#c-bcc').value, subject: $('#c-subject').value,
  text: $('#c-text').value, ...S.draft });
async function send(e, draft = false) {
  e?.preventDefault();
  const btn = draft ? $('#c-draft') : $('#c-send');
  btn.disabled = true;
  try {
    const out = await api(draft ? '/draft' : '/send', draftBody());
    if (draft) { S.draft.draftUid = out.uid; toast('Entwurf gespeichert.'); } else {
      $('#compose').hidden = true;
      toast('Gesendet.');
      if (S.box === 'sent' || S.box === 'drafts') list();
    }
  } catch (err) { toast(err.message); } finally { btn.disabled = false; }
}

// ---------- Kontakte: wer im Team welche Adresse hat ----------
let C = [];
async function loadContacts() {
  C = (await api('/contacts')).people;
  $('#ct-addresses').replaceChildren(...[...new Map(C.flatMap((p) => p.addresses.map((a) => [a.address, `${a.name || p.name}`]))).entries()]
    .map(([address, label]) => h('option', { value: address }, label)));
}
async function contacts() {
  show('contacts');
  try { await loadContacts(); } catch (e) { return notice('lock', 'Kontakte nicht verfügbar', e.message); }
  $('#ct-filter').value = '';
  $('#ct-list').replaceChildren(...(C.length ? C.map((p) => h('article', { class: 'card mail-contact', 'data-q': [p.name, p.tag, p.role, ...p.addresses.map((a) => a.address)].join(' ').toLowerCase() },
    h('div', { class: 'mail-contact-head' }, h('img', { class: 'avatar', src: p.avatar, alt: '' }),
      h('div', {}, h('strong', {}, p.name, p.me ? ' (du)' : ''), h('p', { class: 'muted small' }, p.role ?? 'Team'))),
    p.addresses.map((a) => h('div', { class: 'mail-contact-addr' },
      h('span', {}, a.address, a.shared ? h('span', { class: 'muted small' }, ' · geteilt') : null),
      h('button', { class: 'btn btn-icon', type: 'button', title: `Mail an ${a.address}`, 'aria-label': `Mail an ${a.address} schreiben`, onclick: () => (S.acc ? compose({ to: a.address }) : toast('Dir ist noch kein Postfach zugewiesen.')) }, icon('pen'))))))
    : [empty('contacts', 'Noch keine Kontakte', 'Sobald Admins Mail-Adressen zuweisen, erscheint hier das Team mit seinen Adressen.')]));
}

// ---------- Konten verwalten (Admins) ----------
let A = null;
let editing = null;
async function admin() {
  show('admin');
  try { A = await api('/admin'); } catch (e) { return notice('lock', 'Kein Zugriff', e.message); }
  form(null);
  accounts();
}
function accounts() {
  const name = (id) => A.people.find((p) => p.id === id)?.name ?? `ID ${id}`;
  $('#acc-list').replaceChildren(
    ...(A.ready ? [] : [h('p', { class: 'alert' }, 'Noch nicht eingerichtet: MAIL_IMAP_HOST und MAIL_SECRET fehlen in der .env.')]),
    ...(A.accounts.length ? A.accounts.map((a) => h('article', { class: 'card beta-item mail-acc-card' },
      h('div', { class: 'beta-item-head' }, h('strong', {}, a.address), a.name && h('span', { class: 'muted small' }, a.name),
        h('div', { class: 'mail-actions' },
          h('button', { class: 'btn btn-icon', type: 'button', title: 'Bearbeiten', 'aria-label': `${a.address} bearbeiten`, onclick: () => form(a) }, icon('edit')),
          h('button', { class: 'btn btn-icon btn-danger', type: 'button', title: 'Entfernen', 'aria-label': `${a.address} entfernen`, onclick: () => drop(a) }, icon('trash')))),
      h('p', { class: 'muted small' }, a.owners.length ? `Zugewiesen an ${a.owners.map(name).join(', ')}` : 'Noch niemandem zugewiesen'),
      a.user !== a.address && h('p', { class: 'muted small' }, `Benutzername ${a.user}`)))
      : [empty('inbox', 'Noch keine Konten', 'Lege ein Postfach beim Mail-Anbieter an und trage es links ein.')]));
}
function form(a) {
  editing = a;
  $('#form-title').textContent = a ? `${a.address} bearbeiten` : 'Konto hinterlegen';
  $('#f-address').value = a?.address ?? '';
  $('#f-name').value = a?.name ?? '';
  $('#f-user').value = a && a.user !== a.address ? a.user : '';
  $('#f-pass').value = '';
  $('#f-pass-label').textContent = a ? 'Neues Passwort (leer lassen = unverändert)' : 'Passwort';
  $('#f-cancel').hidden = !a;
  $('#f-filter').value = '';
  const owners = new Set(a?.owners ?? []);
  $('#f-people').replaceChildren(...A.people.sort((x, y) => x.name.localeCompare(y.name)).map((p) =>
    h('label', { class: 'mail-person', 'data-q': `${p.name} ${p.tag}`.toLowerCase() },
      h('input', { type: 'checkbox', value: p.id, checked: owners.has(p.id) }),
      h('img', { class: 'avatar xs', src: p.avatar, alt: '' }), h('span', {}, p.name), h('span', { class: 'muted small' }, `@${p.tag}`))));
}
async function saveAccount(e) {
  e.preventDefault();
  $('#f-save').disabled = true;
  try {
    A = await api('/admin', { id: editing?.id, address: $('#f-address').value, name: $('#f-name').value, user: $('#f-user').value, pass: $('#f-pass').value,
      owners: [...document.querySelectorAll('#f-people input:checked')].map((i) => i.value) });
    toast('Gespeichert. Die Anmeldung beim Mail-Server hat geklappt.');
    form(null);
    accounts();
    await refreshMe();
  } catch (err) { toast(err.message); } finally { $('#f-save').disabled = false; }
}
async function drop(a) {
  if (!confirm(`${a.address} hier entfernen? Das Postfach beim Anbieter bleibt bestehen, nur die Zuweisung und das gespeicherte Passwort fallen weg.`)) return;
  try { A = await api('/admin/delete', { id: a.id }); } catch (e) { return toast(e.message); }
  form(null);
  accounts();
  await refreshMe();
}

// ---------- Start ----------
function sidebar() {
  const accs = S.me.accounts;
  if (!accs.some((a) => a.id === S.acc)) S.acc = accs.find((a) => a.id === localStorage.getItem('mail-acc'))?.id ?? accs[0]?.id ?? null;
  $('#acc-wrap').hidden = accs.length < 2;
  $('#acc').replaceChildren(...accs.map((a) => h('option', { value: a.id, selected: a.id === S.acc }, a.address)));
  $('#acc-label').textContent = account()?.address ?? 'Kein Postfach';
  $('#boxes').hidden = !S.acc;
  $('#compose-btn').hidden = !S.acc;
  $('#search').hidden = !S.acc;
}
async function refreshMe() {
  S.me = await api('');
  sidebar();
}

async function boot() {
  document.querySelectorAll('[data-icon]').forEach((el) => el.replaceWith(icon(el.dataset.icon)));
  const err = new URLSearchParams(location.search).get('fehler');
  if (err) history.replaceState(null, '', location.pathname);
  const res = await fetch('/api/mail');
  if (res.status === 401) {
    const msg = { login: 'Die Anmeldung hat nicht geklappt. Bitte versuche es erneut.', team: 'Die Webmail ist nur für das Ayvo-Team.' }[err];
    $('#login-error').textContent = msg ?? '';
    $('#login-error').hidden = !msg;
    $('#login').hidden = false;
    return;
  }
  S.me = await res.json();
  $('#app').hidden = false;
  $('#me-avatar').src = S.me.me.avatar;
  $('#me-name').textContent = S.me.me.name;
  $('#me-role').textContent = S.me.admin ? 'Mail-Admin' : 'Team';
  $('#admin-nav').hidden = !S.me.admin;
  sidebar();

  for (const b of document.querySelectorAll('.beta-nav .tab')) b.addEventListener('click', () => pick(b.dataset.box));
  $('#nav-toggle').addEventListener('click', () => navOpen($('#nav-toggle').getAttribute('aria-expanded') !== 'true'));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') navOpen(false); });
  $('.shell').addEventListener('click', (e) => { if (e.target === e.currentTarget) navOpen(false); });
  $('#logout').addEventListener('click', async () => { await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }); location.reload(); });
  $('#acc').addEventListener('change', () => { S.acc = $('#acc').value; localStorage.setItem('mail-acc', S.acc); $('#acc-label').textContent = account().address; $('#unseen').textContent = ''; pick('inbox'); });
  $('#search').addEventListener('submit', (e) => { e.preventDefault(); S.q = $('#q').value.trim(); S.page = 0; if (S.box === 'admin') pick('inbox'); else list(); });
  $('#q').addEventListener('search', () => { if (!$('#q').value && S.q) { S.q = ''; list(); } });
  $('#refresh').addEventListener('click', list);
  $('#newer').addEventListener('click', () => { S.page = Math.max(0, S.page - 1); list(); });
  $('#older').addEventListener('click', () => { S.page += 1; list(); });
  $('#compose-btn').addEventListener('click', () => compose());
  $('#c-close').addEventListener('click', () => { $('#compose').hidden = true; });
  $('#c-ccbtn').addEventListener('click', () => { $('#c-ccrow').hidden = $('#c-bccrow').hidden = false; $('#c-cc').focus(); });
  $('#compose').addEventListener('submit', (e) => send(e));
  $('#c-draft').addEventListener('click', () => send(null, true));
  $('#acc-form').addEventListener('submit', saveAccount);
  $('#f-cancel').addEventListener('click', () => form(null));
  $('#ct-filter').addEventListener('input', () => {
    const q = $('#ct-filter').value.trim().toLowerCase();
    for (const c of document.querySelectorAll('.mail-contact')) c.hidden = Boolean(q) && !c.dataset.q.includes(q);
  });
  $('#f-filter').addEventListener('input', () => {
    const q = $('#f-filter').value.trim().toLowerCase();
    for (const l of document.querySelectorAll('.mail-person')) l.hidden = Boolean(q) && !l.dataset.q.includes(q);
  });

  if (!S.me.ready) return S.me.admin ? pick('admin') : notice('lock', 'Noch nicht eingerichtet', 'Die Webmail ist noch nicht fertig eingerichtet. Bitte melde dich beim Discord Manager.');
  if (!S.acc) return S.me.admin ? pick('admin') : notice('inbox', 'Kein Postfach zugewiesen', 'Dir ist noch keine Mail-Adresse zugewiesen. Bitte melde dich beim Discord Manager.');
  loadContacts().catch(() => {}); // Vorschläge im Feld An
  // Aus der Glocke: ?acc=...&uid=... öffnet die neue Mail im Posteingang
  const link = new URLSearchParams(location.search);
  if (S.me.accounts.some((a) => a.id === link.get('acc')) && /^\d+$/.test(link.get('uid') ?? '')) {
    history.replaceState(null, '', location.pathname);
    S.acc = link.get('acc');
    sidebar();
    await pick('inbox');
    return open(Number(link.get('uid')));
  }
  pick('inbox');
}
boot();
