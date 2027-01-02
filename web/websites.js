'use strict';
// Panel für alle Ayvo-Websites. Rechte prüft der Server bei jeder Anfrage (src/websites.js), hier wird nur ausgeblendet.
const ICONS = {
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', back: '<path d="M19 12H5M12 19l-7-7 7-7"/>', plus: '<path d="M12 5v14M5 12h14"/>', open: '<path d="M7 17 17 7M8 7h9v9"/>',
  overview: '<rect x="3" y="3" width="7" height="8" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="15" width="7" height="6" rx="2"/>',
  orders: '<path d="M6 7h12l1 12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  products: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  messages: '<path d="M21 12a8 8 0 0 1-8 8H4l1.8-3.2A8 8 0 1 1 21 12z"/>',
  discounts: '<path d="M20 12a2 2 0 0 1 0-4V6a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v2a2 2 0 0 1 0 4v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1z"/><path d="m9 15 6-6M9.5 9.5h.01M14.5 14.5h.01"/>',
  shop: '<path d="M12 3v9"/><path d="M6.6 6.6a8 8 0 1 0 10.8 0"/>',
  texts: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  waitlist: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  support: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="m5.7 5.7 3.8 3.8M14.5 14.5l3.8 3.8M18.3 5.7l-3.8 3.8M9.5 14.5l-3.8 3.8"/>',
  legal: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  site: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  addons: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/><path d="M17.25 3.5v7M13.75 7h7"/>',
  access: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l3 3M14 9l2 2"/>',
  log: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3.5 2"/>',
};
ICONS.market = ICONS.site;
ICONS.partner = '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>';
ICONS.status = '<path d="M3 12h4l3 8 4-16 3 8h4"/>';
ICONS.hints = '<path d="M3 11v2a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1z"/><path d="M18.5 9a4 4 0 0 1 0 6"/>';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ico = (n) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const eur = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n ?? 0);
const num = (n) => Number(n ?? 0).toLocaleString('de-DE');
const when = (t) => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dec = (n) => (n == null ? '' : String(n).replace('.', ','));
const toNum = (v) => { const t = String(v).trim().replace(',', '.'); return t === '' ? null : Number(t); };

const AREA = { // Reihenfolge und Gruppen wie in der Seitenleiste
  orders: ['Shop', 'Bestellungen', 'Was gekauft wurde und wo es gerade steht'], products: ['Shop', 'Produkte', 'Namen, Preise und Bestand'], messages: ['Shop', 'Nachrichten', 'Aus dem Kontaktformular im Shop'], discounts: ['Shop', 'Rabattcodes', 'Codes für die Kasse'], shop: ['Shop', 'Shop-Status', 'Offen, geschlossen oder Wartung'],
  texts: ['Website', 'Texte und Seiten', 'Text antippen, ändern, speichern'], waitlist: ['Website', 'Warteliste', 'Einträge und Newsletter'], support: ['Website', 'Support', 'Anfragen über das Formular auf der Website'], legal: ['Website', 'Rechtstexte', 'Impressum, Datenschutz und AGB'], site: ['Website', 'Einstellungen', 'Kontakt, Ziel der Warteliste und Hinweisleiste'],
  addons: ['Marketplace', 'Add-ons', 'Was im Marketplace steht'], market: ['Marketplace', 'Einstellungen', 'Startseite und Wartung'],
  partner: ['Weitere Websites', 'Partner-Seite', 'Texte und Konditionen auf der Partner-Seite'], status: ['Weitere Websites', 'Status-Meldungen', 'Störungen und Wartung auf der Status-Seite'], hints: ['Weitere Websites', 'Hinweise', 'Eine kurze Nachricht auf einzelnen Websites'],
};
const DOT = { Shop: 'green', Website: 'orange', Marketplace: 'violet', 'Weitere Websites': 'blue' };
let me, cur = '', turn = 0;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3600); }
async function call(path, body) {
  let r;
  try { r = await fetch(`/api/websites/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); } catch { throw new Error('Keine Verbindung. Bitte versuch es noch einmal.'); }
  const out = await r.json().catch(() => ({}));
  if (r.status === 401 && me) location.reload();
  if (!r.ok) throw Object.assign(new Error(out.error || 'Das hat nicht geklappt.'), { status: r.status, link: out.link });
  return out;
}
const mayWrite = (a = cur) => me.areas[a] === 'write';
/** Knopf während der Anfrage sperren, Fehler dort zeigen, wo gearbeitet wird. */
async function busy(btn, fn, errAt) {
  if (btn.disabled) return;
  btn.disabled = true; if (errAt) errAt.textContent = '';
  try { return await fn(); } catch (e) { errAt ? (errAt.textContent = e.message) : toast(e.message); } finally { btn.disabled = false; }
}
const empty = (title, text, act = '') => `<div class="ws-empty"><strong>${title}</strong>${text}${act ? `<br>${act}` : ''}</div>`;
const field = (label, name, value, attr = '') => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" ${attr}></label>`;
const area = (label, name, value, attr = '') => `<label class="field"><span>${label}</span><textarea name="${name}" ${attr}>${esc(value)}</textarea></label>`;
const select = (label, name, value, opts) => `<label class="field"><span>${label}</span><select name="${name}">${Object.entries(opts).map(([k, v]) => `<option value="${k}" ${k === value ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
const sw = (title, text, name, on) => `<div class="ws-switch"><div><h2 id="l-${name}">${title}</h2><p>${text}</p></div><span class="tgl"><input type="checkbox" role="switch" name="${name}" aria-labelledby="l-${name}" ${on ? 'checked' : ''}></span></div>`;
const saveRow = (label = 'Speichern') => `<div class="vw-save"><button class="btn btn-primary" type="submit">${label}</button><span class="vw-err" role="alert"></span></div>`;
const face = (p) => (p.avatar ? `<img class="avatar sm" src="${esc(p.avatar)}" alt="">` : `<span class="avatar sm avatar-fallback" aria-hidden="true">${esc(p.name[0] ?? '?')}</span>`);
const lock = (root) => { if (!mayWrite()) for (const e of $$('input, textarea, select, button[type=submit]', root)) if (!e.matches('.ws-search')) e.disabled = true; };
/** Formular verbinden: send(f) liefert die Anfrage, danach neu zeichnen. */
function onSave(f, send, done) {
  f.addEventListener('submit', (e) => { e.preventDefault(); busy($('[type=submit]', f), async () => { const r = await send(f.elements); toast('Gespeichert.'); await done?.(r); }, $('.vw-err', f)); });
}

function dialog(html) {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog" novalidate>${html}</form>`;
  $('[data-close]', d)?.addEventListener('click', () => d.close());
  if (!d.open) d.showModal();
  return { d, f: $('form', d), close: () => d.close() };
}
/** Rückfrage für Schritte, die sich nicht zurücknehmen lassen. */
const ask = (title, text, yes, danger = true) => new Promise((ok) => {
  const { d, f } = dialog(`<h2 id="dlg-title">${title}</h2><p class="muted">${text}</p><div class="ws-foot"><button class="btn" type="button" data-close>Abbrechen</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="submit">${yes}</button></div>`);
  if (danger) $('.btn-danger', d).style.marginRight = '0';
  let sure = false;
  f.addEventListener('submit', () => { sure = true; });
  d.addEventListener('close', () => ok(sure), { once: true });
});

// ---------- Shop ----------
const OST = { neu: 'Neu', bestaetigt: 'Bestätigt', in_bearbeitung: 'In Bearbeitung', versandbereit: 'Versandbereit', versendet: 'Versendet', abgeschlossen: 'Abgeschlossen', storniert: 'Storniert' };
const PST = { keine_zahlung: 'Keine Zahlung', offen: 'Zahlung offen', bezahlt: 'Bezahlt', erstattet: 'Erstattet' };
const oCls = (s) => ({ neu: 'st-warn', versendet: 'st-info', abgeschlossen: 'st-on' })[s] ?? '';
const PANES = {
  async overview(el, arg, go) {
    const o = await go('overview'), a = o.areas, n = (area, label, value, hot) => (a[area] ? `<button class="ws-num${hot ? ' hot' : ''}" type="button" data-go="${area}"><span>${label}</span><b>${value}</b></button>` : '');
    const site = (name, line, url, body) => (body ? `<section class="ws-site" data-dot="${DOT[name]}"><div class="ws-who"><div><h2>${name}</h2><p>${line}</p></div>${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${name} ansehen${ico('open')}</a>` : ''}</div><div class="ws-nums">${body}</div></section>` : '');
    const s = o.shop ?? {};
    const link = (x, title, where) => (x?.error ? `<div class="ws-link"><strong>${title} ist ${x.link === 'schluessel' ? 'noch nicht verbunden' : 'nicht erreichbar'}</strong>${x.key ? `<p>Einmal auf dem Server einrichten: diese Zeile ${where} Der Schlüssel ist kein Geheimnis.</p><pre>AYVO_PANEL_KEY=${esc(x.key)}</pre><p><button class="btn" type="button" data-copy="AYVO_PANEL_KEY=${esc(x.key)}">Zeile kopieren</button></p>` : `<p>${esc(x.error)}</p>`}</div>` : '');
    const k = o.market ?? {};
    el.innerHTML = `<div class="ws-sites">${site('Shop', s.error ? 'Keine Verbindung' : s.maintenance ? 'Wartung ist an' : s.ordersOpen ? 'Nimmt Bestellungen an' : 'Bestellungen sind geschlossen', o.urls.shop, link(s, 'Der Shop', 'in <code>/opt/ayvo-shop/.env</code> eintragen und den Shop neu starten.') || (o.shop ? `${n('orders', 'Neue Bestellungen', num(s.newOrders), s.newOrders > 0)}${n('orders', 'Bestellwert gesamt', eur(s.volume))}${n('messages', 'Ungelesene Nachrichten', num(s.unread), s.unread > 0)}${n('products', 'Produkte im Shop', num(s.published))}${n('shop', 'Shop-Status', s.maintenance ? 'Wartung' : s.ordersOpen ? 'Offen' : 'Zu')}` + (a.discounts && !a.orders ? n('discounts', 'Rabattcodes', 'Ansehen') : '') : ''))}
      ${site('Website', 'ayvo-home.eu', o.urls.website, `${n('waitlist', `Warteliste, Ziel ${num(o.waitlist?.goal)}`, num(o.waitlist?.count))}${n('support', 'Offene Anfragen', num(o.support), o.support > 0)}${n('texts', 'Texte und Seiten', 'Ändern')}${n('legal', 'Rechtstexte', 'Ansehen')}${!a.waitlist && !a.support && !a.texts ? n('site', 'Einstellungen', 'Öffnen') : ''}`)}
      ${site('Marketplace', k.error ? 'Keine Verbindung' : k.wartung ? 'Wartung ist an' : 'Ist offen', o.urls.market, link(k, 'Der Marketplace', 'in <code>/opt/ayvo/sites/marketplace.env</code> eintragen und die Domain in der Server-Verwaltung aktualisieren.') || (o.market ? `${n('addons', 'Sichtbare Add-ons', num(k.live))}${n('addons', 'Entwürfe', num(k.entwurf))}${n('addons', 'Downloads', num(k.downloads))}${n('market', 'Marketplace', k.wartung ? 'Wartung' : 'Offen')}` : ''))}
      ${site('Weitere Websites', 'Partner, Status und Panels', null, `${n('partner', 'Partner-Seite', 'Ändern')}${n('status', 'Laufende Meldungen', num(o.status), o.status > 0)}${n('hints', 'Sichtbare Hinweise', num(o.hints))}`)}</div>
      ${o.log.length ? `<div class="vw-block"><h2>Zuletzt geändert</h2>${logList(o.log)}</div>` : ''}`;
  },
  async orders(el, arg, go) {
    if (arg) return order(el, arg, go);
    const { list } = await go('orders'); let st = '', q = '';
    if (!list.length) { el.innerHTML = empty('Noch keine Bestellungen', 'Sobald jemand im Shop bestellt, steht es hier.'); return; }
    const used = Object.keys(OST).filter((k) => list.some((o) => o.status === k));
    el.innerHTML = `<div class="ws-tools"><input class="ws-search" type="search" placeholder="Nummer, Name oder E-Mail" aria-label="Bestellungen durchsuchen"><div class="vw-filter" role="group" aria-label="Nach Stand filtern">${['', ...used].map((k) => `<button type="button" data-st="${k}" aria-pressed="${!k}">${OST[k] ?? 'Alle'}</button>`).join('')}</div></div><ul class="o-list"></ul>`;
    const draw = () => { const hit = list.filter((o) => (!st || o.status === st) && `${o.number} ${o.name} ${o.email}`.toLowerCase().includes(q)); $('.o-list', el).innerHTML = hit.map((o) => `<li><button class="o-row" type="button" data-go="orders" data-id="${esc(o.id)}"><span class="o-no">${esc(o.number)}</span><span class="o-sum">${eur(o.total)}</span><span class="o-who">${esc(o.name)}, ${when(o.createdAt)}</span><span class="o-meta"><span class="st ${oCls(o.status)}">${OST[o.status] ?? esc(o.status)}</span></span></button></li>`).join('') || '<li class="o-empty">Nichts gefunden.</li>'; };
    $('.ws-search', el).addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
    for (const b of $$('[data-st]', el)) b.addEventListener('click', () => { st = b.dataset.st; for (const x of $$('[data-st]', el)) x.setAttribute('aria-pressed', String(x === b)); draw(); });
    draw();
  },
  async products(el, arg, go) {
    const { list } = await go('products');
    const PS = { published: 'Im Shop', draft: 'Entwurf', archived: 'Archiviert' }, AV = { in_stock: 'Auf Lager', preorder: 'Vorbestellbar', out_of_stock: 'Ausverkauft', coming_soon: 'Bald verfügbar' };
    el.innerHTML = list.length ? `<ul class="ws-list">${list.map((p) => `<li><div class="ws-main"><strong>${esc(p.name)}</strong><span>${AV[p.availability] ?? ''}${p.stock == null ? '' : `, ${num(p.stock)} auf Lager`}</span></div><div class="ws-side"><b>${eur(p.price)}</b><span class="st ${p.status === 'published' ? 'st-on' : ''}">${PS[p.status]}</span><button class="btn" type="button" data-p="${esc(p.id)}" aria-label="${esc(p.name)} ${mayWrite() ? 'bearbeiten' : 'ansehen'}">${mayWrite() ? 'Bearbeiten' : 'Ansehen'}</button></div></li>`).join('')}</ul><p class="muted small">Bilder, Ausführungen und neue Produkte legst du im Team-Panel des Shops an.</p>` : empty('Noch keine Produkte', 'Neue Produkte legst du im Team-Panel des Shops an.');
    for (const b of $$('[data-p]', el)) b.addEventListener('click', () => {
      const p = list.find((x) => x.id === b.dataset.p);
      const { f, d } = dialog(`<h2 id="dlg-title">${esc(p.name)}</h2>${field('Name', 'name', p.name, 'maxlength="120"')}${field('Kurzbeschreibung', 'short', p.short, 'maxlength="200"')}${area('Beschreibung', 'description', p.description, 'rows="5" maxlength="8000"')}
        <div class="ws-two">${field('Preis in Euro', 'price', dec(p.price), 'inputmode="decimal"')}${field('Streichpreis in Euro', 'comparePrice', dec(p.comparePrice), 'inputmode="decimal" placeholder="keiner"')}${field('Bestand', 'stock', p.stock ?? '', 'inputmode="numeric" placeholder="wird nicht gezählt"')}${select('Verfügbarkeit', 'availability', p.availability, AV)}${select('Sichtbarkeit', 'status', p.status, PS)}</div>
        <span class="vw-err" role="alert"></span><div class="ws-foot"><button class="btn" type="button" data-close>Schließen</button><button class="btn btn-primary" type="submit">Speichern</button></div>`);
      lock(f);
      onSave(f, (v) => call(`products/${p.id}`, { name: v.name.value, short: v.short.value, description: v.description.value, price: toNum(v.price.value) ?? 0, comparePrice: toNum(v.comparePrice.value), stock: toNum(v.stock.value), availability: v.availability.value, status: v.status.value, updatedAt: p.updatedAt }), () => { d.close(); open('products'); });
    });
  },
  async messages(el, arg, go) {
    const { list } = await go('messages');
    el.innerHTML = list.length ? list.map((m) => `<article class="ws-card"><div class="ws-switch"><div><h2>${esc(m.name)}</h2><p>${esc(m.email)}, ${when(m.at)}</p></div>${m.read ? '' : '<span class="st st-warn">Neu</span>'}</div><p class="ws-msg">${esc(m.message)}</p><div class="ws-act"><a class="btn" href="mailto:${esc(encodeURIComponent(m.email).replace('%40', '@'))}?subject=${encodeURIComponent('Deine Nachricht an Ayvo')}">Per E-Mail antworten</a>${m.read || !mayWrite() ? '' : `<button class="btn" type="button" data-read="${esc(m.id)}">Als gelesen markieren</button>`}</div></article>`).join('') : empty('Keine Nachrichten', 'Schreibt jemand über das Kontaktformular im Shop, steht es hier.');
    for (const b of $$('[data-read]', el)) b.addEventListener('click', () => busy(b, async () => { await call(`messages/${b.dataset.read}/read`, {}); await open('messages'); }));
  },
  async discounts(el, arg, go) {
    const { list } = await go('discounts'), worth = (d) => (d.type === 'percent' ? `${dec(d.value)} %` : eur(d.value));
    const edit = (d) => {
      const x = d ?? { type: 'percent', active: true };
      const { f, d: box } = dialog(`<h2 id="dlg-title">${d ? `Code ${esc(d.code)}` : 'Neuer Rabattcode'}</h2>${field('Code', 'code', x.code, 'maxlength="30" autocapitalize="characters" autocomplete="off" spellcheck="false"')}<div class="ws-two">${select('Art', 'type', x.type, { percent: 'Prozent', amount: 'Fester Betrag in Euro' })}${field('Rabatt', 'value', dec(x.value), 'inputmode="decimal"')}${field('Ab Bestellwert in Euro', 'minOrder', dec(x.minOrder), 'inputmode="decimal" placeholder="egal"')}${field('Wie oft insgesamt', 'maxUses', x.maxUses ?? '', 'inputmode="numeric" placeholder="unbegrenzt"')}${field('Wie oft pro Kunde', 'maxPerCustomer', x.maxPerCustomer ?? '', 'inputmode="numeric" placeholder="unbegrenzt"')}${field('Gültig bis', 'expiresAt', x.expiresAt ?? '', 'type="date"')}</div>${field('Notiz fürs Team', 'note', x.note, 'maxlength="120"')}${sw('Aktiv', 'Nur aktive Codes gelten an der Kasse.', 'active', x.active)}
        <span class="vw-err" role="alert"></span><div class="ws-foot">${d ? '<button class="btn btn-danger" type="button" data-del>Löschen</button>' : ''}<button class="btn" type="button" data-close>Abbrechen</button><button class="btn btn-primary" type="submit">Speichern</button></div>`);
      onSave(f, (v) => call(d ? `discounts/${d.id}` : 'discounts', { code: v.code.value, type: v.type.value, value: toNum(v.value.value), minOrder: toNum(v.minOrder.value), maxUses: toNum(v.maxUses.value), maxPerCustomer: toNum(v.maxPerCustomer.value), startsAt: x.startsAt ?? null, expiresAt: v.expiresAt.value || null, note: v.note.value, active: v.active.checked }), () => { box.close(); open('discounts'); });
      $('[data-del]', f)?.addEventListener('click', async () => { box.close(); if (await ask(`Code ${esc(d.code)} löschen?`, 'Er gilt dann sofort nicht mehr. Bestellungen, die ihn schon benutzt haben, bleiben, wie sie sind.', 'Löschen')) { try { await call(`discounts/${d.id}/delete`, { code: d.code }); toast('Code gelöscht.'); open('discounts'); } catch (e) { toast(e.message); } } });
    };
    if (mayWrite()) act('Neuer Code', () => edit());
    el.innerHTML = list.length ? `<ul class="ws-list">${list.map((d, i) => `<li><div class="ws-main"><strong>${esc(d.code)}</strong><span>${num(d.used)} mal benutzt${d.maxUses ? ` von ${num(d.maxUses)}` : ''}${d.expiresAt ? `, gültig bis ${esc(d.expiresAt.split('-').reverse().join('.'))}` : ''}${d.note ? `, ${esc(d.note)}` : ''}</span></div><div class="ws-side"><b>${worth(d)}</b><span class="st ${d.active ? 'st-on' : ''}">${d.active ? 'Aktiv' : 'Aus'}</span>${mayWrite() ? `<button class="btn" type="button" data-i="${i}" aria-label="Code ${esc(d.code)} bearbeiten">Bearbeiten</button>` : ''}</div></li>`).join('')}</ul>` : empty('Noch keine Rabattcodes', 'Leg einen Code an, dann gilt er sofort an der Kasse im Shop.');
    for (const b of $$('[data-i]', el)) b.addEventListener('click', () => edit(list[b.dataset.i]));
  },
  async shop(el, arg, go) {
    const s = await go('shop'), m = s.maintenance ?? {}, a = s.announce ?? {};
    el.innerHTML = `<form class="ws-form" novalidate><div class="ws-card">${sw('Bestellungen annehmen', 'Aus heißt: Der Shop bleibt sichtbar, bestellen geht nicht.', 'ordersOpen', s.ordersOpen)}${area('Text, solange geschlossen ist', 'closedText', s.closedText, 'rows="2" maxlength="300"')}</div>
      <div class="ws-card">${sw('Wartung', 'Besucher sehen nur die Wartungsseite, das Team kommt weiter hinein.', 'mOn', m.enabled)}${area('Text auf der Wartungsseite', 'mText', m.text, 'rows="2" maxlength="300"')}${field('Voraussichtlich bis', 'mUntil', m.until, 'type="time"')}</div>
      <div class="ws-card">${sw('Aktionsleiste', 'Eine Zeile ganz oben im Shop.', 'aOn', a.enabled)}<div class="ws-two">${field('Text', 'aText', a.text, 'maxlength="160"')}${field('Link', 'aLink', a.link, 'maxlength="200" placeholder="/store oder https://"')}</div></div>${saveRow()}</form>`;
    const f = $('form', el); lock(f);
    onSave(f, (v) => call('shop', { ordersOpen: v.ordersOpen.checked, closedText: v.closedText.value, maintenance: { enabled: v.mOn.checked, text: v.mText.value, until: v.mUntil.value }, announce: { enabled: v.aOn.checked, text: v.aText.value, link: v.aLink.value } }));
  },
  texts: (el, arg, go) => pages('texts', el, arg, go),
  legal: (el, arg, go) => pages('legal', el, arg, go),
  partner: (el, arg, go) => pages('partner', el, arg, go),
  async status(el, arg, go) {
    const d = await go('status'), rw = mayWrite(), cls = { erledigt: 'st-on', geplant: 'st-info' };
    const edit = (n) => {
      const { f, d: box } = dialog(`<h2 id="dlg-title">${n ? 'Meldung fortführen' : 'Neue Meldung'}</h2>${field('Titel', 'titel', n?.titel, 'maxlength="120" placeholder="Zahlungen im Shop schlagen fehl"')}${select('Stand', 'stand', n?.stand ?? 'pruefung', d.stands)}${area(n ? 'Was hat sich getan?' : 'Was ist los?', 'text', '', 'rows="4" maxlength="600"')}
        <span class="vw-err" role="alert"></span><div class="ws-foot">${n ? '<button class="btn btn-danger" type="button" data-del>Löschen</button>' : ''}<button class="btn" type="button" data-close>Abbrechen</button><button class="btn btn-primary" type="submit">Veröffentlichen</button></div>`);
      onSave(f, (v) => call(n ? `status/${n.id}` : 'status', { titel: v.titel.value, stand: v.stand.value, text: v.text.value }), () => { box.close(); return open('status'); });
      $('[data-del]', f)?.addEventListener('click', async () => { box.close(); if (await ask('Meldung löschen?', `„${esc(n.titel)}“ verschwindet von der Status-Seite. Ist die Störung vorbei, setz den Stand besser auf „Erledigt“.`, 'Löschen')) { try { await call(`status/${n.id}/delete`, { titel: n.titel }); toast('Gelöscht.'); open('status'); } catch (e) { toast(e.message); } } });
    };
    if (rw) act('Neue Meldung', () => edit());
    el.innerHTML = `<p class="muted small">Eine Meldung steht nach ${d.fast ? 'etwa zwei' : 'höchstens zehn'} Minuten auf der Status-Seite und bleibt dort auch bei einem Ausfall des Servers sichtbar. Erledigte verschwinden nach drei Tagen. Ob ein Dienst läuft, misst die Seite selbst.</p>
      ${d.list.length ? d.list.map((n, i) => `<article class="ws-card"><div class="ws-switch"><div><h2>${esc(n.titel)}</h2><p>Zuletzt ${when(n.schritte.at(-1).zeit)}</p></div><span class="st ${cls[n.stand] ?? 'st-warn'}">${esc(d.stands[n.stand])}</span></div><ul class="hist">${[...n.schritte].reverse().map((s) => `<li>${esc(s.text)}<br><small>${when(s.zeit)}</small></li>`).join('')}</ul>${rw ? `<div class="ws-act"><button class="btn" type="button" data-i="${i}" aria-label="${esc(n.titel)} fortführen">Fortführen</button></div>` : ''}</article>`).join('') : empty('Keine Meldungen', 'Schreib eine, wenn etwas gestört ist oder eine Wartung ansteht.')}`;
    for (const b of $$('[data-i]', el)) b.addEventListener('click', () => edit(d.list[b.dataset.i]));
  },
  async hints(el, arg, go) {
    const { list } = await go('hints'), rw = mayWrite();
    const edit = (x) => {
      const { f, d: box } = dialog(`<h2 id="dlg-title">${x?.text ? `Hinweis auf ${x.name}` : 'Neuer Hinweis'}</h2>${field('Text', 'text', x?.text, 'maxlength="160" placeholder="Heute ab 20 Uhr kurze Wartung"')}${field('Link, wenn man mehr lesen soll', 'link', x?.link, 'maxlength="200" placeholder="https://"')}
        <fieldset class="ws-checks"><legend>Wo soll er stehen?</legend>${list.map((h) => `<label><input type="checkbox" name="s-${h.id}" ${h.id === x?.id ? 'checked' : ''}>${esc(h.name)}</label>`).join('')}</fieldset>
        <span class="vw-err" role="alert"></span><div class="ws-foot"><button class="btn" type="button" data-close>Abbrechen</button><button class="btn btn-primary" type="submit">Anzeigen</button></div>`);
      onSave(f, (v) => { if (!v.text.value.trim()) throw new Error('Schreib einen Text für den Hinweis.'); return call('hints', { text: v.text.value, link: v.link.value, sites: list.filter((h) => v[`s-${h.id}`].checked).map((h) => h.id) }); }, () => { box.close(); return open('hints'); });
    };
    if (rw) act('Neuer Hinweis', () => edit());
    el.innerHTML = `<p class="muted small">Besucher sehen den Hinweis beim nächsten Laden der Seite und können ihn in den Panels schließen. Shop, Website und Marketplace haben ihre eigene Leiste unter „Shop-Status“ und „Einstellungen“.</p><ul class="ws-list">${list.map((h, i) => `<li><div class="ws-main"><strong>${esc(h.name)}</strong><span>${h.text ? `${esc(h.text)}${h.link ? ` (${esc(h.link)})` : ''}` : 'Kein Hinweis'}</span></div><div class="ws-side">${h.text ? '<span class="st st-on">Sichtbar</span>' : ''}${rw ? `<button class="btn" type="button" data-i="${i}" aria-label="Hinweis auf ${esc(h.name)} ${h.text ? 'ändern' : 'setzen'}">${h.text ? 'Ändern' : 'Setzen'}</button>${h.text ? `<button class="btn" type="button" data-off="${h.id}" aria-label="Hinweis auf ${esc(h.name)} ausblenden">Ausblenden</button>` : ''}` : ''}</div></li>`).join('')}</ul>`;
    for (const b of $$('[data-i]', el)) b.addEventListener('click', () => edit(list[b.dataset.i]));
    for (const b of $$('[data-off]', el)) b.addEventListener('click', () => busy(b, async () => { await call('hints', { sites: [b.dataset.off], text: '' }); toast('Ausgeblendet.'); await open('hints'); }));
  },
  async waitlist(el, arg, go) {
    const w = await go('waitlist'), pct = Math.min(100, Math.round((w.count / w.goal) * 100)), max = Math.max(1, ...w.days.map((d) => d.n)), rw = mayWrite();
    el.innerHTML = `<div class="ws-card"><p class="muted small">Bestätigte Einträge</p><p class="wl-big"><strong>${num(w.count)}</strong><span>von ${num(w.goal)}</span></p><div class="wl-bar" role="img" aria-label="${pct} Prozent des Ziels"><i data-w="${pct}"></i></div>
      <div><p class="muted small">Neue Einträge, letzte 14 Tage</p><div class="wl-days">${w.days.map((d) => `<span title="${d.day.split('-').reverse().join('.')}: ${d.n}"><i data-h="${Math.max(3, Math.round((d.n / max) * 100))}"></i></span>`).join('')}</div></div>${rw ? '<div class="ws-act"><a class="btn" href="/api/websites/waitlist/csv">Liste als CSV herunterladen</a></div>' : ''}</div>
      ${w.pending ? `<div class="ws-card"><div class="ws-switch"><div><h2>${num(w.pending)} noch nicht bestätigt</h2><p>${w.resend ? `${num(w.resend)} davon können den Link jetzt noch einmal bekommen.` : 'Gerade ist niemand für eine zweite Mail fällig.'}</p></div>${rw ? `<button class="btn" type="button" id="w-re" ${w.mail && w.resend ? '' : 'disabled'}>Erneut senden</button>` : ''}</div></div>` : ''}
      ${rw ? `<form class="ws-card" novalidate><h2>Newsletter</h2><p class="muted small">Geht an alle ${num(w.count)} bestätigten Adressen, der Abmeldelink kommt von selbst dazu. <code># Überschrift</code>, <code>- Liste</code>, <code>**fett**</code> und <code>[Text](https://…)</code> gehen, <code>{vorname}</code> setzt den Vornamen ein.</p>${field('Betreff', 'subject', '', 'maxlength="140" autocomplete="off"')}${area('Text', 'text', '', 'rows="9" maxlength="8000"')}${field('Testadresse', 'test', '', 'type="email" autocomplete="off"')}<div class="vw-save"><button class="btn" type="button" data-n="preview">Vorschau</button><button class="btn" type="button" data-n="test">Test senden</button><button class="btn btn-primary" type="button" data-n="all" ${w.mail && w.count ? '' : 'disabled'}>An alle senden</button><span class="vw-err" role="alert"></span></div><iframe class="wl-prev" title="Vorschau der Mail" hidden></iframe></form>` : ''}
      <div class="ws-card"><h2>Zuletzt gesendet</h2>${w.sent.length ? w.sent.map((s) => `<p class="wl-sent"><strong>${esc(s.subject)}</strong><span>${num(s.n)} Empfänger, ${when(s.at)}${s.by ? `, ${esc(s.by)}` : ''}</span></p>`).join('') : '<p class="muted">Noch nichts gesendet.</p>'}</div>`;
    for (const i of $$('[data-w]', el)) i.style.width = `${i.dataset.w}%`; // per Skript, Inline-Styles blockiert die CSP
    for (const i of $$('[data-h]', el)) i.style.height = `${i.dataset.h}%`;
    $('#w-re')?.addEventListener('click', (e) => busy(e.target, async () => { const r = await call('waitlist/resend', {}); toast(`${num(r.sent)} Mails gehen raus.`); }));
    const f = $('form', el), err = f && $('.vw-err', f);
    for (const b of $$('[data-n]', el)) b.addEventListener('click', () => busy(b, async () => {
      const v = f.elements, body = { subject: v.subject.value, text: v.text.value }, frame = $('iframe', f);
      if (b.dataset.n === 'preview') { await call('waitlist/preview', body); frame.hidden = false; frame.src = `/api/websites/waitlist/preview?${Date.now()}`; return; }
      if (b.dataset.n === 'test') { if (!v.test.value.trim()) throw new Error('Trag zuerst eine Testadresse ein.'); await call('waitlist/send', { ...body, testTo: v.test.value }); toast('Testmail ist unterwegs.'); return; }
      if (await ask('An alle senden?', `„${esc(body.subject)}“ geht an ${num(w.count)} Adressen. Das lässt sich nicht zurückholen.`, 'Jetzt senden', false)) { const r = await call('waitlist/send', body); toast(`Geht an ${num(r.sent)} Adressen.`); await open('waitlist'); }
    }, err));
  },
  async support(el, arg, go) {
    if (arg) return ticket(el, arg, go);
    const { list } = await go('support');
    el.innerHTML = list.length ? `<ul class="o-list">${list.map((t) => `<li><button class="o-row" type="button" data-go="support" data-id="${t.id}"><span class="o-no">${esc(t.subject)}</span><span class="o-meta"><span class="st ${t.closedAt ? '' : t.by ? 'st-info' : 'st-warn'}">${t.closedAt ? 'Geschlossen' : t.by ? 'In Arbeit' : 'Offen'}</span></span><span class="o-who">#${esc(t.num)} von ${esc(t.name)}, ${when(t.at)}</span></button></li>`).join('')}</ul>` : empty('Keine Anfragen', 'Schreibt jemand über das Support-Formular der Website, steht es hier.');
  },
  async site(el, arg, go) {
    const s = await go('site'), n = s.notice;
    el.innerHTML = `<form class="ws-form" novalidate><div class="ws-card"><h2>Allgemein</h2><div class="ws-two">${field('Kontaktadresse in Impressum, Datenschutz und AGB', 'email', s.email, 'type="email" maxlength="120"')}${field('Ziel der Warteliste', 'goal', s.goal, 'inputmode="numeric"')}</div></div>
      <div class="ws-card">${sw('Hinweisleiste', 'Eine Zeile unter der Navigation, auf allen Seiten der Website.', 'on', n.on)}<div class="ws-two">${field('Text', 'text', n.text, 'maxlength="160"')}${field('Link', 'link', n.link, 'maxlength="200" placeholder="/warteliste oder https://"')}</div></div>${saveRow()}</form>`;
    const f = $('form', el); lock(f);
    onSave(f, (v) => call('site', { email: v.email.value.trim(), goal: Number(v.goal.value.replace(/\./g, '')), notice: { on: v.on.checked, text: v.text.value, link: v.link.value } }));
  },
  async addons(el, arg, go) {
    const d = await go('addons'), { list } = d, ST = { entwurf: 'Entwurf', live: 'Sichtbar', versteckt: 'Versteckt' };
    const same = (l) => Object.fromEntries(l.map((x) => [x, (x[0].toUpperCase() + x.slice(1)).replace('ue', 'ü')]));
    const edit = (a) => {
      const x = a ?? { rechte: [], kategorie: 'werkzeug', farbe: 'blau', symbol: 'puzzle', entwickler: 'Ayvo' };
      const { f, d: box } = dialog(`<h2 id="dlg-title">${a ? esc(a.name) : 'Neues Add-on'}</h2>${field('Name', 'name', x.name, 'maxlength="40"')}${field('Ein Satz dazu', 'kurz', x.kurz, 'maxlength="80"')}${area('Beschreibung', 'text', x.text, 'rows="5" maxlength="5000"')}<div class="ws-two">${field('Von wem', 'entwickler', x.entwickler, 'maxlength="40"')}${select('Kategorie', 'kategorie', x.kategorie, d.kategorien)}${select('Farbe', 'farbe', x.farbe, same(d.farben))}${select('Symbol', 'symbol', x.symbol, same(d.symbole))}</div>
        <fieldset class="ws-checks"><legend>Was das Add-on darf</legend>${Object.entries(d.rechte).map(([k, l]) => `<label><input type="checkbox" name="r-${k}" ${x.rechte.includes(k) ? 'checked' : ''}>${esc(l)}</label>`).join('')}</fieldset>
        ${a ? `${select('Sichtbarkeit', 'status', x.status, ST)}${sw('Empfohlen', 'Steht groß oben im Marketplace. Es kann nur eins geben.', 'empfohlen', x.empfohlen)}` : '<p class="muted small">Beginnt als Entwurf. Paket, Bild und Sichtbarkeit kommen im nächsten Schritt.</p>'}
        <span class="vw-err" role="alert"></span><div class="ws-foot">${a ? '<button class="btn btn-danger" type="button" data-del>Löschen</button>' : ''}<button class="btn" type="button" data-close>Abbrechen</button><button class="btn btn-primary" type="submit">Speichern</button></div>`);
      onSave(f, (v) => call(a ? `addons/${a.id}` : 'addons', { ...Object.fromEntries(['name', 'kurz', 'text', 'entwickler', 'kategorie', 'farbe', 'symbol'].map((k) => [k, v[k].value])), rechte: Object.keys(d.rechte).filter((k) => v[`r-${k}`].checked), ...(a && { status: v.status.value, empfohlen: v.empfohlen.checked }) }), () => { box.close(); open('addons'); });
      $('[data-del]', f)?.addEventListener('click', async () => { box.close(); if (await ask(`${esc(a.name)} löschen?`, 'Das Add-on verschwindet samt aller Pakete und Bilder aus dem Marketplace. Das lässt sich nicht zurücknehmen.', 'Löschen')) { try { await call(`addons/${a.id}/delete`, { name: a.name }); toast('Add-on gelöscht.'); open('addons'); } catch (e) { toast(e.message); } } });
    };
    const upload = (a) => {
      const v = a.versionen[0];
      const { f, d: box } = dialog(`<h2 id="dlg-title">${esc(a.name)}: Dateien</h2><p class="muted">${v ? `Aktuell ist Version ${esc(v.version)} vom ${when(v.am)}.` : 'Es gibt noch kein Paket.'}</p><div class="ws-two">${field('Paket (ZIP, bis 4 MB)', 'paket', '', 'type="file" accept=".zip"')}${field('Neue Version', 'version', '', `placeholder="${v ? 'höher als bisher' : '1.0'}" autocomplete="off"`)}</div>${area('Was ist neu?', 'neu', '', 'rows="2" maxlength="1000"')}${field('Bild (PNG, JPG oder WebP, bis 300 KB)', 'icon', '', 'type="file" accept="image/png,image/jpeg,image/webp"')}
        <span class="vw-err" role="alert"></span><div class="ws-foot"><button class="btn" type="button" data-close>Schließen</button><button class="btn btn-primary" type="submit">Hochladen</button></div>`);
      const b64 = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(new Error('Die Datei lässt sich nicht lesen.')); r.readAsDataURL(file); });
      f.addEventListener('submit', (e) => { e.preventDefault(); busy($('[type=submit]', f), async () => {
        const v = f.elements, zip = v.paket.files[0], pic = v.icon.files[0]; let r;
        if (!zip && !pic) throw new Error('Wähle ein Paket oder ein Bild.');
        if (zip?.size > 4 * 1024 * 1024) throw new Error('Das Paket ist größer als 4 MB.');
        if (pic?.size > 300_000) throw new Error('Das Bild ist größer als 300 KB.');
        if (zip) { r = await call(`addons/${a.id}/paket`, { name: a.name, version: v.version.value.trim(), neu: v.neu.value, data: await b64(zip) }); v.paket.value = ''; }
        if (pic) await call(`addons/${a.id}/icon`, { name: a.name, data: await b64(pic) });
        box.close(); await open('addons');
        if (r?.hints?.length) dialog(`<h2 id="dlg-title">Hochgeladen, bitte kurz ansehen</h2><p class="muted">Die Prüfung hat etwas gefunden, das du selbst ansehen solltest:</p><ul class="ws-hints">${r.hints.map((h) => `<li>${esc(typeof h === 'string' ? h : JSON.stringify(h))}</li>`).join('')}</ul><div class="ws-foot"><button class="btn btn-primary" type="submit">Verstanden</button></div>`); else toast('Hochgeladen.');
      }, $('.vw-err', f)); });
    };
    if (mayWrite()) act('Neues Add-on', () => edit());
    const demo = list.filter((a) => a.beispiel && !a.versionen.length);
    el.innerHTML = `${demo.length && mayWrite() ? `<div class="ws-ro ws-switch"><span>${num(demo.length)} Einträge sind Beispiele ohne Paket.</span><button class="btn" type="button" id="demo">Beispiele löschen</button></div>` : ''}${list.length ? `<ul class="ws-list">${list.map((a, i) => `<li><div class="ws-main"><strong>${esc(a.name)}</strong><span>${esc(d.kategorien[a.kategorie] ?? '')}, ${a.versionen[0] ? `Version ${esc(a.versionen[0].version)}, ${num(a.downloads)} mal geladen` : 'noch kein Paket'}</span></div><div class="ws-side">${a.empfohlen ? '<span class="st st-info">Empfohlen</span>' : ''}<span class="st ${a.status === 'live' ? 'st-on' : ''}">${ST[a.status] ?? esc(a.status)}</span>${mayWrite() ? `<button class="btn" type="button" data-up="${i}" aria-label="Dateien von ${esc(a.name)}">Dateien</button><button class="btn" type="button" data-i="${i}" aria-label="${esc(a.name)} bearbeiten">Bearbeiten</button>` : ''}</div></li>`).join('')}</ul>` : empty('Noch keine Add-ons', 'Leg das erste an. Es erscheint erst, wenn du es sichtbar schaltest.')}`;
    for (const b of $$('[data-i]', el)) b.addEventListener('click', () => edit(list[b.dataset.i]));
    for (const b of $$('[data-up]', el)) b.addEventListener('click', () => upload(list[b.dataset.up]));
    $('#demo')?.addEventListener('click', async () => { if (await ask('Beispiele löschen?', `${demo.map((a) => esc(a.name)).join(', ')}. Add-ons mit eigenem Paket bleiben.`, 'Löschen')) { try { await call('addons/beispiele', {}); toast('Beispiele gelöscht.'); open('addons'); } catch (e) { toast(e.message); } } });
  },
  async market(el, arg, go) {
    const m = await go('market');
    el.innerHTML = `<form class="ws-form" novalidate><div class="ws-card">${sw('Wartung', 'Besucher sehen nur einen Hinweis, Add-ons lassen sich nicht laden.', 'wartung', m.wartung)}</div><div class="ws-card"><h2>Startseite</h2>${field('Überschrift', 'titel', m.titel, 'maxlength="60" placeholder="Standard"')}${field('Text darunter', 'text', m.text, 'maxlength="200" placeholder="Standard"')}${field('Hinweis ganz oben', 'hinweis', m.hinweis, 'maxlength="160" placeholder="keiner"')}</div>${saveRow()}</form>`;
    const f = $('form', el); lock(f);
    onSave(f, (v) => call('market', { titel: v.titel.value, text: v.text.value, hinweis: v.hinweis.value, wartung: v.wartung.checked }));
  },
  async access(el, arg, go) {
    let d = await go('access');
    const draw = () => {
      const says = (p) => { const by = {}; for (const [k, v] of Object.entries(p.areas)) (by[d.areas[k].site] ??= []).push(d.areas[k].name + (v === 'read' ? ' (ansehen)' : '')); return Object.entries(by).map(([s, l]) => `${s}: ${l.join(', ')}`).join('. '); };
      el.innerHTML = `${d.list.length ? `<ul class="ws-list">${d.list.map((p, i) => `<li>${face(p)}<div class="ws-main"><strong>${esc(p.name)}</strong><span>${p.gone ? 'Nicht mehr auf dem Server, kommt nicht hinein. ' : ''}${esc(says(p))}</span></div><div class="ws-side"><button class="btn" type="button" data-i="${i}" aria-label="Zugriff von ${esc(p.name)} ändern">Ändern</button></div></li>`).join('')}</ul>` : empty('Noch niemand freigegeben', 'Gib jemandem genau die Bereiche, die er braucht. Die Person muss auf dem Ayvo-Discord sein.')}
        <div class="vw-block ws-card"><h2>Dürfen immer alles</h2><p class="muted small">Kommt von der Rolle im Discord.</p><div class="ws-faces">${d.admins.map((p) => `<span>${face(p)}${esc(p.name)}</span>`).join('')}</div></div>`;
      for (const b of $$('[data-i]', el)) b.addEventListener('click', () => rights(d.list[b.dataset.i]));
    };
    const rights = (p) => {
      const has = p.areas ?? {}, sites = [...new Set(Object.values(d.areas).map((a) => a.site))];
      const { f, d: box } = dialog(`<h2 id="dlg-title">Zugriff für ${esc(p.name)}</h2><div class="ws-rights">${sites.map((s) => `<fieldset data-dot="${DOT[s]}"><legend>${s}</legend>${Object.entries(d.areas).filter(([, a]) => a.site === s).map(([k, a]) => `<div class="ws-right"><div>${a.name}${a.hint ? `<small>${a.hint}</small>` : ''}</div><div class="ws-level" role="radiogroup" aria-label="${s}, ${a.name}">${[['', 'Nichts'], ['read', 'Ansehen'], ['write', 'Bearbeiten']].map(([v, l]) => `<label><input type="radio" name="${k}" value="${v}" ${(has[k] ?? '') === v ? 'checked' : ''}>${l}</label>`).join('')}</div></div>`).join('')}</fieldset>`).join('')}</div>
        <span class="vw-err" role="alert"></span><div class="ws-foot">${p.areas ? '<button class="btn btn-danger" type="button" data-del>Entziehen</button>' : ''}<button class="btn" type="button" data-close>Abbrechen</button><button class="btn btn-primary" type="submit">Speichern</button></div>`);
      const store = async (areas) => { d = await call('access', { id: p.id, areas }); box.close(); draw(); };
      onSave(f, (v) => { const areas = Object.fromEntries(Object.keys(d.areas).map((k) => [k, v[k].value]).filter(([, x]) => x)); if (!Object.keys(areas).length && !p.areas) throw new Error('Wähle mindestens einen Bereich.'); return store(areas); });
      $('[data-del]', f)?.addEventListener('click', (e) => busy(e.target, async () => { await store({}); toast(`${p.name} hat keinen Zugriff mehr.`); }, $('.vw-err', f)));
    };
    act('Person freigeben', () => {
      const { f } = dialog(`<h2 id="dlg-title">Wen willst du freigeben?</h2><label class="field"><span>Name auf dem Discord</span><input type="search" name="q" autocomplete="off"></label><ul class="ws-found"></ul><div class="ws-foot"><button class="btn" type="button" data-close>Abbrechen</button></div>`);
      const show = () => { const q = f.elements.q.value.trim().toLowerCase(), hit = d.people.filter((p) => `${p.name} ${p.tag} ${p.id}`.toLowerCase().includes(q)).slice(0, 30); $('.ws-found', f).innerHTML = hit.map((p) => `<li><button type="button" data-id="${p.id}">${face(p)}<span class="ws-main"><strong>${esc(p.name)}</strong><span>@${esc(p.tag)}</span></span></button></li>`).join('') || '<li class="muted">Niemand gefunden. Die Person muss auf dem Ayvo-Discord sein.</li>'; };
      f.addEventListener('submit', (e) => e.preventDefault()); f.elements.q.addEventListener('input', show); show(); f.elements.q.focus();
      $('.ws-found', f).addEventListener('click', (e) => { const id = e.target.closest('[data-id]')?.dataset.id; if (id) rights(d.list.find((x) => x.id === id) ?? d.people.find((x) => x.id === id)); });
    });
    draw();
  },
  async log(el, arg, go) { const { list } = await go('log'); el.innerHTML = list.length ? logList(list) : empty('Noch nichts passiert', 'Jede Änderung in diesem Panel steht hier, mit Name und Uhrzeit.'); },
};
const logList = (list) => `<ul class="ws-list">${list.map((l) => `<li><div class="ws-main"><strong>${esc(l.text)}</strong><span>${esc(l.by)}, ${when(l.at)}</span></div><span class="st">${l.area === 'access' ? 'Zugriff' : esc(AREA[l.area]?.[0] ?? '')}</span></li>`).join('')}</ul>`;

async function order(el, id, go) {
  const o = await go(`orders/${encodeURIComponent(id)}`), c = o.customer ?? {}, ad = o.shippingAddress ?? o.delivery?.address ?? o.billing ?? {}, rw = mayWrite();
  const line = (a) => [a.street, `${a.zip ?? ''} ${a.city ?? ''}`.trim(), a.country].filter(Boolean).map(esc).join('<br>');
  el.innerHTML = `<p><button class="btn" type="button" data-go="orders">${ico('back')}Alle Bestellungen</button></p><article class="card o-detail"><div class="o-head"><div><h2>${esc(o.number)}</h2><p class="muted small">${when(o.createdAt)}, ${esc(o.paymentLabel ?? '')}</p></div><span class="st ${oCls(o.status)}">${OST[o.status] ?? esc(o.status)}</span></div>
    ${rw ? `<form class="ws-form" novalidate><div class="ws-two">${select('Stand', 'status', o.status, OST)}${select('Zahlung', 'paymentStatus', o.paymentStatus, PST)}</div><p class="muted small">Bei „Versendet“, „Storniert“, „Bezahlt“ und „Erstattet“ schreibt der Shop dem Kunden automatisch, wenn das dort eingeschaltet ist.</p>${saveRow('Stand speichern')}</form>` : `<p>Zahlung: ${PST[o.paymentStatus] ?? ''}</p>`}
    <ul class="o-items">${(o.items ?? []).map((i) => `<li><span>${num(i.qty)} × ${esc(i.name)}<br><small>${(i.options ?? []).map((x) => esc(typeof x === 'string' ? x : x.label ?? x.option ?? '')).filter(Boolean).join(', ')}</small></span><b>${eur(i.total)}</b></li>`).join('')}</ul>
    <dl class="o-tot">${(o.reductions ?? []).map((r) => `<div><dt>${esc(r.label)}</dt><dd>−${eur(r.amount)}</dd></div>`).join('')}<div><dt>Versand</dt><dd>${eur(o.shipping)}</dd></div><div class="grand"><dt>Gesamt</dt><dd>${eur(o.total)}</dd></div></dl>
    <dl class="kv"><div><dt>Kunde</dt><dd>${esc(`${c.firstName ?? ''} ${c.lastName ?? ''}`.trim())}<br><a href="mailto:${esc(c.email)}">${esc(c.email)}</a>${c.phone ? `<br>${esc(c.phone)}` : ''}</dd></div><div><dt>Anschrift</dt><dd>${line(ad) || 'Keine angegeben'}</dd></div></dl>
    ${rw ? `<form class="ws-form" id="o-track" novalidate><div class="ws-two">${select('Versanddienst', 'carrier', o.tracking?.carrier ?? 'DHL', Object.fromEntries(['DHL', 'DPD', 'Hermes', 'GLS', 'UPS', 'Deutsche Post', 'Andere'].map((x) => [x, x])))}${field('Sendungsnummer', 'number', o.tracking?.number, 'maxlength="60" autocomplete="off"')}</div><div class="vw-save"><button class="btn" type="submit">Sendungsnummer speichern</button><span class="vw-err" role="alert"></span></div></form>` : ''}
    <div><h2>Notizen fürs Team</h2><ul class="hist">${(o.notes ?? []).map((n) => `<li>${esc(n.text)}<br><small>${esc(n.by)}, ${when(n.at)}</small></li>`).join('') || '<li>Noch keine.</li>'}</ul></div>
    ${rw ? `<form class="ws-form" id="o-note" novalidate>${area('Neue Notiz', 'text', '', 'rows="2" maxlength="1000"')}<div class="vw-save"><button class="btn" type="submit">Notiz speichern</button><span class="vw-err" role="alert"></span></div></form>` : ''}
    <div><h2>Verlauf</h2><ul class="hist">${(o.history ?? []).slice().reverse().map((h) => `<li>${when(h.at)}, ${esc(h.by)}: ${esc(h.change)}</li>`).join('') || '<li>Noch nichts.</li>'}</ul></div></article>`;
  const again = () => open('orders', id), [f] = $$('form', el);
  if (!rw) return;
  onSave(f, (v) => call(`orders/${encodeURIComponent(id)}`, { number: o.number, status: v.status.value, paymentStatus: v.paymentStatus.value }), again);
  onSave($('#o-track'), (v) => call(`orders/${encodeURIComponent(id)}/tracking`, { carrier: v.carrier.value, number: v.number.value }), again);
  onSave($('#o-note'), (v) => call(`orders/${encodeURIComponent(id)}/note`, { number: o.number, text: v.text.value }), again);
}
async function ticket(el, id, go) {
  const t = await go(`support/${encodeURIComponent(id)}`);
  el.innerHTML = `<p><button class="btn" type="button" data-go="support">${ico('back')}Alle Anfragen</button></p><article class="card o-detail"><div class="o-head"><div><h2>${esc(t.subject)}</h2><p class="muted small">#${esc(t.num)} von ${esc(t.name)}, ${when(t.at)}</p></div><span class="st ${t.closedAt ? '' : 'st-warn'}">${t.closedAt ? 'Geschlossen' : 'Offen'}</span></div>
    <div class="ws-talk"><div class="ws-msg"><small>${esc(t.name)}</small>${esc(t.details)}</div>${t.messages.map((m) => `<div class="ws-msg"><small>${esc(m.name)}, ${when(m.at)}</small>${esc(m.text)}</div>`).join('')}</div>
    ${mayWrite() && !t.closedAt ? `<form class="ws-form" novalidate>${area('Antwort, geht per E-Mail an den Kunden', 'text', '', 'rows="5" maxlength="3000"')}<div class="vw-save"><button class="btn btn-primary" type="submit">Antwort senden</button><button class="btn" type="button" id="t-close">Anfrage schließen</button><span class="vw-err" role="alert"></span></div></form>` : ''}</article>`;
  const f = $('form', el);
  if (!f) return;
  f.addEventListener('submit', (e) => { e.preventDefault(); busy($('[type=submit]', f), async () => { await call(`support/${encodeURIComponent(id)}/reply`, { text: f.elements.text.value }); toast('Antwort gesendet.'); await open('support', id); }, $('.vw-err', f)); });
  $('#t-close').addEventListener('click', async () => { if (await ask('Anfrage schließen?', `${esc(t.name)} bekommt eine Mail, dass das Anliegen abgeschlossen ist.`, 'Schließen', false)) { try { await call(`support/${encodeURIComponent(id)}/close`, {}); toast('Anfrage geschlossen.'); open('support', id); } catch (e) { toast(e.message); } } });
}
async function pages(kind, el, arg, go) {
  const d = await go(arg ? `${kind}/${arg}` : kind), rw = mayWrite(), url = d.pages.find((p) => p.id === d.page).url;
  el.innerHTML = `<div class="ws-tools">${d.pages.length < 2 ? '' : `<div class="vw-filter" role="group" aria-label="Seite wählen">${d.pages.map((p) => `<button type="button" data-go="${kind}" data-id="${p.id}" aria-pressed="${p.id === d.page}">${esc(p.name)}</button>`).join('')}</div>`}${/^https?:/.test(url) ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Seite ansehen${ico('open')}</a>` : ''}</div>
    <p class="muted small">${kind === 'legal' ? 'Rechtstexte vor größeren Änderungen prüfen lassen. ' : ''}<code>**fett**</code> und <code>[Text](https://…)</code> gehen in jedem Feld. Änderungen stehen nach höchstens einer Minute auf der Website.</p>
    <div class="ws-list">${d.blocks.map((b, i) => `<div class="ws-text ${/Über|titel/.test(b.kind) ? 'head' : ''}" data-i="${i}"><label for="b-${i}">${esc(b.kind)}</label><textarea id="b-${i}" rows="1" ${rw ? '' : 'readonly'}>${esc(b.text)}</textarea>${b.changed ? '<span class="st st-info">Geändert</span>' : '<span></span>'}<div class="ws-save" ${b.changed && rw ? '' : 'hidden'}><button class="btn btn-primary" type="button" data-b="save" hidden>Speichern</button><button class="btn" type="button" data-b="undo" hidden>Verwerfen</button>${b.changed ? '<button class="btn" type="button" data-b="reset">Original wiederherstellen</button>' : ''}<span class="vw-err" role="alert"></span></div></div>`).join('')}</div>`;
  const grow = (t) => { if (CSS.supports('field-sizing', 'content')) return; t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
  for (const row of $$('.ws-text', el)) {
    const b = d.blocks[row.dataset.i], t = $('textarea', row), box = $('.ws-save', row);
    grow(t);
    if (!rw) continue;
    const mark = () => { const ch = t.value !== b.text; box.hidden = !ch && !b.changed; $('[data-b=save]', row).hidden = $('[data-b=undo]', row).hidden = !ch; row.classList.toggle('dirty', ch); };
    t.addEventListener('input', () => { grow(t); mark(); });
    box.addEventListener('click', (e) => {
      const k = e.target.dataset.b;
      if (k === 'undo') { t.value = b.text; grow(t); mark(); t.focus(); }
      if (k === 'save' || k === 'reset') busy(e.target, async () => {
        const r = await call(`${kind}/${d.page}`, { key: b.key, text: k === 'reset' ? null : t.value });
        toast(k === 'reset' ? 'Original wiederhergestellt.' : 'Gespeichert.');
        // Nur diese Zeile übernehmen, damit andere angefangene Änderungen stehen bleiben
        Object.assign(b, r.blocks.find((x) => x.key === b.key)); t.value = b.text; grow(t);
        $('.st', row)?.remove(); $('[data-b=reset]', row)?.remove();
        const old = $(':scope > span', row); const chip = document.createElement('span'); if (b.changed) { chip.className = 'st st-info'; chip.textContent = 'Geändert'; $('[data-b=undo]', row).insertAdjacentHTML('afterend', '<button class="btn" type="button" data-b="reset">Original wiederherstellen</button>'); }
        old?.remove(); t.after(chip); mark();
      }, $('.vw-err', row));
    });
  }
}

// ---------- Rahmen ----------
const TOP = { overview: ['Übersicht', 'Alle Websites auf einen Blick'], access: ['Zugriff', 'Wer hier was sehen und ändern darf'], log: ['Protokoll', 'Wer hier was geändert hat'] };
function act(label, fn) { const b = document.createElement('button'); b.className = 'btn btn-primary'; b.type = 'button'; b.innerHTML = `${ico('plus')}${label}`; b.addEventListener('click', fn); $('#page-act').replaceChildren(b); }
const navOpen = (on) => { $('.shell').classList.toggle('nav-open', on); $('#nav-toggle').setAttribute('aria-expanded', String(on)); };
const allowed = (p) => p === 'overview' || (['access', 'log'].includes(p) ? me.admin : !!me.areas[p]);
const dirty = () => !!$('.ws-text.dirty');
async function open(p, id = '', { push = false, focus = false } = {}) {
  if (!allowed(p)) { p = 'overview'; id = ''; }
  const mine = ++turn, same = p === cur, el = $('#pane'), [title, sub] = TOP[p] ?? AREA[p].slice(1);
  cur = p; navOpen(false);
  if (push) history.pushState(null, '', `#${p}${id ? `/${id}` : ''}`);
  for (const b of $$('#nav .tab')) b.dataset.go === p ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  $('#page-title').textContent = title; $('#page-sub').textContent = sub; document.title = `${title} | Ayvo Panel`;
  $('#page-act').replaceChildren(); $('#ws-ro').hidden = !AREA[p] || mayWrite(p);
  if (!same || push) { el.innerHTML = '<p class="muted" role="status">Lädt …</p>'; if (push) scrollTo(0, 0); }
  if (focus) $('#page-title').focus({ preventScroll: true });
  // go: Antwort verwerfen, wenn inzwischen ein anderer Bereich offen ist
  const go = async (path) => { const r = await call(path); if (mine !== turn) throw Object.assign(new Error(), { stale: true }); return r; };
  try { await PANES[p](el, id, go); } catch (e) {
    if (e.stale || mine !== turn) return;
    el.innerHTML = empty(e.link ? 'Keine Verbindung' : 'Das ließ sich nicht laden', esc(e.message), `<button class="btn" type="button" id="again">Noch einmal versuchen</button>${e.link === 'schluessel' && me.admin ? ' <button class="btn" type="button" data-go="overview">So verbindest du ihn</button>' : ''}`);
    $('#again').addEventListener('click', () => open(p, id));
  }
}
const fromHash = () => { const [p, id] = location.hash.slice(1).split('/'); return open(PANES[p] ? p : 'overview', id && /^[\w-]{1,64}$/.test(id) ? id : ''); };
function nav() {
  const tab = (p, label) => `<button class="tab" type="button" data-go="${p}">${ico(p)}${label}</button>`;
  $('#nav').innerHTML = `<div class="nav-group">${tab('overview', 'Übersicht')}</div>${Object.keys(DOT).map((s) => { const l = Object.entries(AREA).filter(([k, a]) => a[0] === s && me.areas[k]); return l.length ? `<div class="nav-group" data-dot="${DOT[s]}"><p class="nav-label">${s}</p>${l.map(([k, a]) => tab(k, a[1])).join('')}</div>` : ''; }).join('')}${me.admin ? `<div class="nav-group"><p class="nav-label">Panel</p>${tab('access', 'Zugriff')}${tab('log', 'Protokoll')}</div>` : ''}`;
}
async function boot() {
  for (const el of $$('[data-icon]')) { el.innerHTML = ico(el.dataset.icon); el.classList.add('ico'); }
  const err = new URLSearchParams(location.search).get('fehler');
  if (err) history.replaceState(null, '', location.pathname + location.hash);
  const out = async () => { await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }).catch(() => {}); location.reload(); };
  $('#login-out').addEventListener('click', out); $('#logout').addEventListener('click', out);
  try { me = await call('me'); } catch (e) {
    const msg = e.status === 401 ? { login: 'Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.', server: 'Du bist nicht auf dem Ayvo-Discord. Tritt zuerst bei, dann kann dich die Leitung freigeben.' }[err] : e.message;
    $('#login').hidden = false; $('#login-error').textContent = msg ?? ''; $('#login-error').hidden = !msg;
    if (e.status === 403) { $('#login-btn').hidden = true; $('#login-out').hidden = false; }
    return;
  }
  $('#me-name').textContent = me.name; $('#me-role').textContent = me.role; $('#app').hidden = false;
  nav();
  document.addEventListener('click', async (e) => {
    const g = e.target.closest('[data-go]'), c = e.target.closest('[data-copy]');
    if (c) navigator.clipboard?.writeText(c.dataset.copy).then(() => toast('Kopiert.'), () => toast('Bitte von Hand kopieren.'));
    if (!g || (dirty() && !(await ask('Änderungen verwerfen?', 'Du hast Texte geändert, aber noch nicht gespeichert.', 'Verwerfen')))) return;
    open(g.dataset.go, g.dataset.id, { push: true, focus: true });
  });
  addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });
  addEventListener('popstate', fromHash);
  $('#nav-toggle').addEventListener('click', () => navOpen(!$('.shell').classList.contains('nav-open')));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') navOpen(false); });
  $('.shell').addEventListener('click', (e) => { if (e.target === e.currentTarget) navOpen(false); });
  fromHash();
}
boot();
