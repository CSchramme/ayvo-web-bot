'use strict';
// Ayvo Shop (Browser): Katalog vom Server, Konfigurator mit 3D-Modell, Warenkorb (localStorage) und Kasse in vier Schritten.
// Preise rechnet am Ende immer der Server nach (src/shop.js). Hier steht nur die Vorschau.

const ICONS = {
  bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  move: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6M10 22h4"/>',
  thermo: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  blinds: '<path d="M3 3h18M5 3v18M19 3v18M5 8h14M5 13h14"/>',
  scene: '<path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/><circle cx="12" cy="12" r="4"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
};
const svgIcon = (n) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const fillIcons = (root) => root.querySelectorAll('[data-icon]').forEach((el) => { if (!el.firstChild) el.innerHTML = svgIcon(el.dataset.icon); el.classList.add('ico'); });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- Katalog: kommt vom Server (Verwaltung), siehe boot() ----------
let DEMO = false, MAIL = false, FINISH = {}, MOUNTS = {}, EXTRAS = {}, PRODUCTS = [], SHIP = [], PAY = [], byId = {};

const $ = (s, r = document) => r.querySelector(s);
const eur = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
const eur2 = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n);
const r2 = (n) => Math.round(n * 100) / 100;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Darstellung ohne 3D (gezeichnet): Ersatz, wenn WebGL oder das Modell fehlt ----------
let uid = 0;
const mix = (hex, to, t) => { const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); const b = [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16)); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`; };
const TILES = [['bulb', 'Licht', 1], ['thermo', 'Klima', 0], ['blinds', 'Beschattung', 0], ['scene', 'Szenen', 0], ['zap', 'Energie', 0], ['lock', 'Sicherheit', 0]];
function defs(id, hex) {
  return `<defs>
    <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mix(hex, '#ffffff', 0.38)}"/><stop offset=".48" stop-color="${hex}"/><stop offset="1" stop-color="${mix(hex, '#000000', 0.42)}"/></linearGradient>
    <linearGradient id="${id}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".4" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#fff" stop-opacity=".18"/></linearGradient>
    <radialGradient id="${id}s" cx=".15" cy="0" r="1.2"><stop offset="0" stop-color="#23272d"/><stop offset=".7" stop-color="#090a0c"/></radialGradient>
    <filter id="${id}f" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="14"/></filter>
  </defs>`;
}
function displayG(id, mount, extras = []) {
  const tiles = TILES.map(([ic, name, on], i) => {
    const x = 58 + (i % 3) * 104, y = 124 + Math.floor(i / 3) * 52;
    return `<g><rect x="${x}" y="${y}" width="96" height="44" rx="10" fill="rgba(255,255,255,${on ? 0.13 : 0.045})" stroke="rgba(255,255,255,${on ? 0.2 : 0.07})"/>
      <g transform="translate(${x + 10} ${y + 13}) scale(.75)" fill="none" stroke="${on ? '#fff' : '#8c929a'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[ic]}</g>
      <text x="${x + 34}" y="${y + 26}" fill="${on ? '#fff' : '#b6bbc2'}" font-size="10.5" font-weight="600">${name}</text></g>`;
  }).join('');
  let foot = '';
  if (mount === 'wand') foot = `<rect x="44" y="40" width="332" height="224" rx="26" fill="#000" opacity=".6" filter="url(#${id}f)"/>`;
  if (mount === 'fuss') foot = `<ellipse cx="210" cy="322" rx="110" ry="9" fill="#000" opacity=".55" filter="url(#${id}f)"/>
    <rect x="190" y="248" width="40" height="66" rx="8" fill="url(#${id}b)"/><rect x="130" y="306" width="160" height="14" rx="7" fill="url(#${id}b)"/><rect x="130" y="306" width="160" height="14" rx="7" fill="none" stroke="url(#${id}r)"/>`;
  if (extras.includes('kabel') && mount === 'wand') foot += `<rect x="199" y="250" width="22" height="62" rx="7" fill="url(#${id}b)"/><rect x="199.5" y="250.5" width="21" height="61" rx="6.5" fill="none" stroke="url(#${id}r)"/>`;
  return `${foot}<rect x="30" y="20" width="360" height="232" rx="26" fill="url(#${id}b)"/><rect x="30.5" y="20.5" width="359" height="231" rx="25.5" fill="none" stroke="url(#${id}r)"/>
    <rect x="46" y="36" width="328" height="200" rx="14" fill="url(#${id}s)" stroke="rgba(255,255,255,.08)"/>
    <text class="clk" x="62" y="88" fill="#eceef1" font-size="40" font-weight="300" letter-spacing="-1">21:40</text>
    <text x="64" y="108" fill="#8c929a" font-size="11">Zuhause</text>
    <rect x="262" y="58" width="48" height="22" rx="11" fill="#e6e8eb"/><text x="286" y="73" fill="#0b0c0e" font-size="10" font-weight="700" text-anchor="middle">Abend</text>
    <rect x="316" y="58" width="44" height="22" rx="11" fill="none" stroke="rgba(255,255,255,.14)"/><text x="338" y="73" fill="#8c929a" font-size="10" text-anchor="middle">Nacht</text>${tiles}`;
}
function wallG(id) {
  return `<rect x="84" y="128" width="252" height="86" rx="14" fill="#000" opacity=".5" filter="url(#${id}f)"/>
    <rect x="80" y="116" width="260" height="86" rx="14" fill="url(#${id}b)"/><rect x="80.5" y="116.5" width="259" height="85" rx="13.5" fill="none" stroke="url(#${id}r)"/>
    <rect x="104" y="150" width="212" height="8" rx="4" fill="#000" opacity=".28"/><rect x="104" y="150" width="212" height="8" rx="4" fill="none" stroke="rgba(255,255,255,.18)"/>
    <circle cx="106" cy="134" r="5" fill="#000" opacity=".35"/><circle cx="314" cy="134" r="5" fill="#000" opacity=".35"/><circle cx="106" cy="184" r="5" fill="#000" opacity=".35"/><circle cx="314" cy="184" r="5" fill="#000" opacity=".35"/>`;
}
function standG(id) { // Seitenansicht: schräge Stütze mit Ablage, flache Grundplatte
  return `<ellipse cx="210" cy="296" rx="130" ry="10" fill="#000" opacity=".55" filter="url(#${id}f)"/>
    <path d="M156 268 L206 268 L252 112 L206 112 Z" fill="url(#${id}b)" stroke="url(#${id}b)" stroke-width="16" stroke-linejoin="round"/>
    <rect x="196" y="96" width="92" height="18" rx="9" fill="url(#${id}b)"/><rect x="196.5" y="96.5" width="91" height="17" rx="8.5" fill="none" stroke="url(#${id}r)"/>
    <rect x="96" y="268" width="228" height="24" rx="12" fill="url(#${id}b)"/><rect x="96.5" y="268.5" width="227" height="23" rx="11.5" fill="none" stroke="url(#${id}r)"/>`;
}
function art(kind, fin, mount, label = '', extras = []) {
  const id = `a${++uid}`, hex = FINISH[fin].hex;
  let g;
  if (kind === 'display') g = displayG(id, mount, extras);
  else if (kind === 'wall') g = wallG(id);
  else if (kind === 'stand') g = standG(id);
  else g = `<g transform="translate(-15 153) scale(.36)">${wallG(id)}</g><g transform="translate(109 100) scale(.5)">${displayG(id, 'ohne')}</g><g transform="translate(270 108) scale(.4)">${standG(id)}</g>`;
  const tall = kind !== 'display' || mount === 'fuss' || (extras.includes('kabel') && mount === 'wand');
  return `<svg class="art" viewBox="0 0 420 ${tall ? 336 : 284}" role="img" aria-label="${esc(label)}" focusable="false">${defs(id, hex)}${g}</svg>`;
}
const tick = () => document.querySelectorAll('.clk').forEach((t) => { t.textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); });

// ---------- 3D-Modell: three.js liegt lokal (shop3d.js), wird erst geladen, wenn die Fläche fast sichtbar ist ----------
const canGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
let mod3d;
const load3d = () => (mod3d ??= canGL ? import('/shop3d.js').catch(() => null) : Promise.resolve(null));
const ALT = 'Interaktives 3D-Modell, Konzeptdarstellung. Mit den Knöpfen oder den Pfeiltasten die Ansicht wählen, Plus und Minus zoomen, Null setzt zurück.';
const VIEW_LABEL = { schraeg: 'Schräg', vorne: 'Vorne', seite: 'Seite', teile: 'Teile' };
const MODEL_LABEL = { display: 'Ayvo Display', wall: 'Ayvo Wandhalterung', stand: 'Ayvo Standfuß', set: 'Ayvo Display Set' };
/** Hängt ein 3D-Modell an host. getState() liefert { kind, cfg }. Bei Fehlern bleibt die gezeichnete Darstellung. */
function lazyModel(host, getState, onReady) {
  if (!canGL) return;
  const go = async () => {
    const m = await load3d();
    if (!m || !host.isConnected) return;
    const { kind, cfg } = getState();
    const box = document.createElement('div');
    box.className = 'model'; box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', `${MODEL_LABEL[kind]}: ${ALT}`);
    const views = document.createElement('div');
    views.className = 'model-views'; views.setAttribute('role', 'group'); views.setAttribute('aria-label', 'Ansicht wählen');
    const mark = (name) => views.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
    try {
      host._v = m.createViewer(box, { icons: ICONS, tiles: TILES, reduce, kind, cfg, onView: mark });
    } catch { return; } // kein WebGL: gezeichnete Darstellung bleibt
    views.innerHTML = host._v.views.map((n) => `<button type="button" data-view="${n}" aria-pressed="${n === host._v.current()}">${VIEW_LABEL[n]}</button>`).join('');
    views.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { host._v.setView(b.dataset.view); mark(b.dataset.view); } });
    box.append(views);
    host.replaceChildren(box); // erst jetzt ersetzen: davor sieht man die Zeichnung
    host.removeAttribute('role'); host.removeAttribute('aria-label'); // das Modell trägt jetzt die Beschriftung
    onReady?.();
  };
  if (!('IntersectionObserver' in window)) return go();
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '300px' });
  io.observe(host);
}

// ---------- Konfiguration und Preis ----------
const defaults = (p) => ({ finish: 'graphit', mount: p.mounts ? 'wand' : null, extras: [] });
function clean(p, c) { // ungültige Auswahl (z.B. aus altem localStorage) zurücksetzen
  const d = defaults(p), out = { finish: FINISH[c?.finish] ? c.finish : d.finish, mount: p.mounts ? (MOUNTS[c?.mount] ? c.mount : d.mount) : null, extras: [] };
  out.extras = (p.extras ?? []).filter((e) => EXTRAS[e] && Array.isArray(c?.extras) && c.extras.includes(e) && (!EXTRAS[e].needs || EXTRAS[e].needs === out.mount));
  return out;
}
const unit = (p, c) => r2(p.price + (c.mount ? MOUNTS[c.mount].price : 0) + c.extras.reduce((s, e) => s + EXTRAS[e].price, 0));
const describe = (p, c) => [FINISH[c.finish].label, c.mount && MOUNTS[c.mount].label, ...c.extras.map((e) => EXTRAS[e].label)].filter(Boolean).join(' · ');
const lineKey = (p, c) => [p.id, c.finish, c.mount, [...c.extras].sort().join('+')].join('|');

// ---------- Warenkorb ----------
const KEY = 'ayvo-shop-cart-v1', LAST = 'ayvo-shop-last-order';
let cart = [], lastOrder = null;
const readCart = (raw) => { try { return (JSON.parse(raw) ?? []).filter((l) => byId[l?.id] && Number.isInteger(l.qty) && l.qty > 0).map((l) => ({ id: l.id, qty: Math.min(l.qty, 20), cfg: clean(byId[l.id], l.cfg) })); } catch { return []; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch { /* privater Modus: Warenkorb gilt nur für diese Sitzung */ } };
const count = () => cart.reduce((s, l) => s + l.qty, 0);
const total = () => r2(cart.reduce((s, l) => s + unit(byId[l.id], l.cfg) * l.qty, 0));
const shipCost = (s) => (s.freeFrom != null && total() >= s.freeFrom ? 0 : s.price);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  try { t.hidePopover(); t.showPopover(); } catch { /* ohne Popover-Unterstützung bleibt der Hinweis unter dem Dialog */ } // nach oben holen, über offene Dialoge
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
}
function paintBadge() {
  const n = count(), b = $('#cart-count');
  b.hidden = !n; b.textContent = n;
  $('#open-cart').setAttribute('aria-label', n ? `Warenkorb öffnen, ${n} Artikel` : 'Warenkorb öffnen, leer');
}
function addToCart(id, cfg, qty = 1) {
  const p = byId[id], c = clean(p, cfg), k = lineKey(p, c), hit = cart.find((l) => lineKey(byId[l.id], l.cfg) === k);
  if (hit) hit.qty = Math.min(20, hit.qty + qty); else cart.push({ id, cfg: c, qty });
  lastOrder = null; try { sessionStorage.removeItem(LAST); } catch { /* egal */ }
  save(); paintBadge();
  const b = $('#cart-count'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  toast(`${p.name} liegt im Warenkorb.`);
}

// ---------- Produktkarten ----------
function paintGrid() {
  const list = PRODUCTS.filter((p) => p.id !== 'ayvo-display');
  $('#grid').innerHTML = list.map((p, i) => `
    <article class="pc reveal" data-id="${p.id}">
      <div class="pc-art">${art(p.art, 'weiss', p.mounts ? 'wand' : null, `Konzeptdarstellung: ${p.name}`)}<span class="idx" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span></div>
      <div class="pc-text">
        <p class="cat">${esc(p.cat)}${p.was ? '<span class="deal">Sparpreis</span>' : ''}</p>
        <h3>${esc(p.name)}</h3>
        <p class="short">${esc(p.short)}</p>
        <div class="pc-foot">
          <p class="price">${p.mounts ? '<small>ab</small> ' : ''}${eur(p.price)}${p.was ? `<s>${eur(p.was)}</s>` : ''}</p>
          <div class="pc-actions">
            <button class="btn" type="button" data-open="${p.id}">Details</button>
            <button class="btn btn-primary" type="button" data-add="${p.id}"><span class="ico">${svgIcon('plus')}</span>Hinzufügen</button>
          </div>
        </div>
      </div>
    </article>`).join('');
  if (!list.length) $('#produkte').hidden = true;
}

// ---------- Konfigurator: gleiche Bausteine auf der Seite (#konfigurator) und im Dialog ----------
const detail = $('#detail'), cartDlg = $('#cart');
function opt(group, value, label, text, price, extra = '') {
  return `<label class="opt ${extra}"><input type="${group === 'extras' ? 'checkbox' : 'radio'}" name="${group}" value="${value}"><span class="opt-in"><b>${esc(label)}</b><small>${esc(text ?? '')}</small></span><em>${price ? `+ ${eur(price)}` : 'inklusive'}</em></label>`;
}
function formHtml(p, head) {
  const sw = Object.entries(FINISH).map(([k, f]) => `<label class="sw"><input type="radio" name="finish" value="${k}"><span class="dot" data-hex="${f.hex}"></span><span class="sw-l">${f.label}</span></label>`).join('');
  return `${head ? `<p class="cat">${esc(p.cat)}</p><h2 id="d-title">${esc(p.name)}</h2><p class="d-text">${esc(p.text)}</p><ul class="ticks">${p.features.map((f) => `<li>${svgIcon('check')}${esc(f)}</li>`).join('')}</ul>` : ''}
    <fieldset><legend><span class="step">Ausführung</span><output class="c-fin"></output></legend><div class="swatches">${sw}</div></fieldset>
    ${p.mounts ? `<fieldset><legend><span class="step">Montage</span></legend><div class="opts">${Object.entries(MOUNTS).map(([k, m]) => opt('mount', k, m.label, m.text, m.price)).join('')}</div></fieldset>` : ''}
    ${p.extras ? `<fieldset><legend><span class="step">Extras</span><span class="muted">optional</span></legend><div class="opts">${p.extras.map((k) => opt('extras', k, EXTRAS[k].label, EXTRAS[k].text, EXTRAS[k].price, 'extra')).join('')}</div></fieldset>` : ''}
    <details class="box"><summary>Im Lieferumfang<span class="ico">${svgIcon('plus')}</span></summary><ul>${p.inBox.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></details>
    <div class="buy">
      <div class="qty" role="group" aria-label="Menge"><button type="button" data-q="-1" aria-label="Weniger">${svgIcon('minus')}</button><output class="c-qty" aria-live="polite">1</output><button type="button" data-q="1" aria-label="Mehr">${svgIcon('plus')}</button></div>
      <div class="buy-price"><span class="c-price price"></span><small class="muted">vorläufiger Preis</small></div>
      <button class="btn btn-primary btn-xl" type="submit"><span class="ico">${svgIcon('bag')}</span>In den Warenkorb</button>
    </div>`;
}
function mountConf(root, p) {
  root._v?.destroy(); root._v = null;
  root._st = { p, cfg: defaults(p), qty: 1 };
  root.querySelector('.c-form').innerHTML = formHtml(p, root === $('#detail-body'));
  root.querySelectorAll('.dot').forEach((d) => { d.style.background = d.dataset.hex; });
  const host = root.querySelector('.c-art');
  host.innerHTML = art(p.art, root._st.cfg.finish, root._st.cfg.mount, `Konzeptdarstellung: ${p.name}`, root._st.cfg.extras);
  const done = () => { root._v = host._v; };
  lazyModel(host, () => ({ kind: p.art, cfg: root._st.cfg }), done);
  syncConf(root);
}
function syncConf(root) {
  const { p, cfg, qty } = root._st, f = root.querySelector('.c-form');
  cfg.extras = cfg.extras.filter((e) => !EXTRAS[e].needs || EXTRAS[e].needs === cfg.mount);
  f.querySelectorAll('[name=finish]').forEach((r) => { r.checked = r.value === cfg.finish; });
  f.querySelectorAll('[name=mount]').forEach((r) => { r.checked = r.value === cfg.mount; });
  f.querySelectorAll('[name=extras]').forEach((r) => {
    const off = !!EXTRAS[r.value].needs && EXTRAS[r.value].needs !== cfg.mount;
    r.checked = cfg.extras.includes(r.value); r.disabled = off; r.closest('.opt').classList.toggle('off', off);
  });
  root.querySelector('.c-fin').textContent = FINISH[cfg.finish].label;
  const a = root.querySelector('.c-art');
  if (a._v) a._v.update(p.art, cfg); // 3D: Übergänge macht das Modell selbst
  else {
    a.innerHTML = art(p.art, cfg.finish, cfg.mount, `Konzeptdarstellung: ${p.name}, ${FINISH[cfg.finish].label}`, cfg.extras);
    if (!reduce) { a.classList.remove('swap'); void a.offsetWidth; a.classList.add('swap'); }
  }
  const price = root.querySelector('.c-price'), txt = eur(unit(p, cfg) * qty);
  if (price.textContent !== txt) { price.textContent = txt; if (!reduce) { price.classList.remove('flash'); void price.offsetWidth; price.classList.add('flash'); } }
  root.querySelector('.c-qty').textContent = qty;
  if (root.id === 'konfigurator') paintHero(cfg);
  tick();
}
function openDetail(id) {
  const body = $('#detail-body');
  body.innerHTML = `<button class="x sheet-x" type="button" data-close aria-label="Schließen">${svgIcon('x')}</button>
    <div class="sheet-art c-stage"><div class="c-art"></div><p class="muted small">Konzeptdarstellung, kein Produktfoto.</p></div><form class="sheet-form c-form" autocomplete="off"></form>`;
  mountConf(body, byId[id]);
  detail.showModal();
}

// ---------- Kasse: Warenkorb, dann Adresse, Versandart, Zahlungsart, Prüfen, Bestätigung ----------
const STEPS = ['Adresse', 'Versand', 'Zahlung', 'Prüfen'];
let view = 'cart';
const co = { step: 0, data: {}, shipping: null, payment: null, agree: false, error: '', busy: false };
const sumHtml = () => {
  const s = SHIP.find((x) => x.id === co.shipping), sc = s ? shipCost(s) : null;
  return `<dl class="tot"><div><dt>Zwischensumme</dt><dd>${eur2(total())}</dd></div>
    <div><dt>Versand</dt><dd>${s ? (sc ? eur2(sc) : 'kostenlos') : 'folgt im nächsten Schritt'}</dd></div>
    <div class="grand"><dt>Gesamt</dt><dd>${eur2(r2(total() + (sc ?? 0)))}</dd></div></dl>`;
};
function paintCart() {
  const body = $('#cart-body');
  if (view === 'checkout' && cart.length) return paintCheckout(body);
  if (view === 'done' && lastOrder) return paintDone(body, lastOrder);
  view = 'cart';
  $('#c-title').textContent = 'Warenkorb';
  if (!cart.length && lastOrder) { view = 'done'; return paintDone(body, lastOrder); }
  if (!cart.length) {
    body.innerHTML = `<div class="cart-empty"><span class="cart-empty-ico">${svgIcon('bag')}</span><h3>Noch nichts im Warenkorb.</h3><p class="muted">Wähle ein Display oder Zubehör und lege es hier ab.</p><button class="btn btn-primary" type="button" data-close data-goto="#konfigurator">Display konfigurieren</button></div>`;
    return;
  }
  body.innerHTML = `<ul class="lines">${cart.map((l, i) => { const p = byId[l.id]; return `
    <li class="line"><div class="line-art">${art(p.art, l.cfg.finish, l.cfg.mount, '')}</div>
      <div class="line-main"><b>${esc(p.name)}</b><small>${esc(describe(p, l.cfg))}</small>
        <div class="qty sm" role="group" aria-label="Menge für ${esc(p.name)}"><button type="button" data-lq="${i}:-1" aria-label="Weniger">${svgIcon('minus')}</button><output>${l.qty}</output><button type="button" data-lq="${i}:1" aria-label="Mehr">${svgIcon('plus')}</button></div></div>
      <div class="line-side"><span class="price">${eur(unit(p, l.cfg) * l.qty)}</span><button class="x sm" type="button" data-rm="${i}" aria-label="${esc(p.name)} entfernen">${svgIcon('trash')}</button></div></li>`; }).join('')}</ul>
    <div class="sum"><div class="sum-row"><span>Zwischensumme</span><b class="price" id="sum">${eur(total())}</b></div>
      <p class="muted small">Versand und Zahlungsart wählst du an der Kasse. Es ist eine Vorbestellung: einen Liefertermin gibt es noch nicht.</p>
      ${DEMO ? '<a class="btn btn-primary btn-xl wide" href="/warteliste">Auf die Warteliste</a><p class="muted small">Bestellen ist erst möglich, wenn Ayvo startet.</p>' : `<button class="btn btn-primary btn-xl wide" type="button" data-checkout><span class="ico">${svgIcon('arrow')}</span>Zur Kasse</button>`}</div>`;
}
const field = (id, label, attrs, v) => `<label class="f"><span>${label}</span><input id="${id}" name="${id}" value="${esc(v ?? '')}" ${attrs}></label>`;
function stepBar() {
  return `<ol class="stepbar" aria-label="Schritte der Kasse">${STEPS.map((s, i) => `<li${i === co.step ? ' aria-current="step"' : ''} class="${i < co.step ? 'done' : ''}"><span class="n" aria-hidden="true">${i < co.step ? svgIcon('check') : i + 1}</span><span class="t">${s}</span></li>`).join('')}</ol>`;
}
function paintCheckout(body) {
  $('#c-title').textContent = 'Kasse';
  const d = co.data, st = co.step;
  let main = '';
  if (st === 0) {
    main = `<form class="co" data-co="0" novalidate><h3 class="co-h" tabindex="-1">Wohin soll es gehen?</h3>
      ${field('name', 'Name', 'type="text" required minlength="2" maxlength="80" autocomplete="name"', d.name)}
      ${field('email', 'E-Mail', 'type="email" required maxlength="120" autocomplete="email" inputmode="email"', d.email)}
      ${field('street', 'Straße und Hausnummer', 'type="text" required minlength="3" maxlength="100" autocomplete="street-address"', d.street)}
      <div class="f-row">${field('zip', 'PLZ', 'type="text" required maxlength="10" autocomplete="postal-code" inputmode="numeric"', d.zip)}${field('city', 'Ort', 'type="text" required minlength="2" maxlength="60" autocomplete="address-level2"', d.city)}</div>
      ${field('phone', 'Telefon <em>optional</em>', 'type="tel" maxlength="30" autocomplete="tel"', d.phone)}
      ${field('note', 'Hinweis <em>optional</em>', 'type="text" maxlength="300"', d.note)}
      <p class="muted small">Versand nur innerhalb Deutschlands. Wir nutzen deine Angaben nur für diese Bestellung.</p>
      <p class="co-err" role="alert" id="co-err">${esc(co.error)}</p>
      <button class="btn btn-primary btn-xl wide" type="submit">Weiter zum Versand</button></form>`;
  } else if (st === 1) {
    main = `<form class="co" data-co="1"><h3 class="co-h" tabindex="-1">Versandart</h3><div class="opts">${SHIP.map((s) => `<label class="opt"><input type="radio" name="ship" value="${s.id}" ${co.shipping === s.id ? 'checked' : ''} required>
      <span class="opt-in"><b>${esc(s.label)}</b><small>${esc(s.text)}${s.freeFrom != null ? ` Kostenlos ab ${eur(s.freeFrom)}.` : ''}</small></span><em>${shipCost(s) ? eur2(shipCost(s)) : 'kostenlos'}</em></label>`).join('')}</div>
      <p class="co-err" role="alert" id="co-err">${esc(co.error)}</p>
      <div class="co-nav"><button class="btn btn-xl" type="button" data-prev>Zurück</button><button class="btn btn-primary btn-xl" type="submit">Weiter zur Zahlung</button></div></form>`;
  } else if (st === 2) {
    main = `<form class="co" data-co="2"><h3 class="co-h" tabindex="-1">Zahlungsart</h3><div class="opts">${PAY.map((p) => `<label class="opt${p.available ? '' : ' off'}"><input type="radio" name="pay" value="${p.id}" ${co.payment === p.id ? 'checked' : ''} ${p.available ? '' : 'disabled'}>
      <span class="opt-in"><b>${esc(p.label)}</b><small>${esc(p.available ? p.text : p.reason || p.text)}</small></span><em>${p.available ? '' : 'nicht verfügbar'}</em></label>`).join('')}</div>
      <p class="muted small">Im Shop werden keine Zahlungsdaten eingegeben. Bei Vorkasse bekommst du nach der Bestellung die Bankdaten.</p>
      <p class="co-err" role="alert" id="co-err">${esc(co.error)}</p>
      <div class="co-nav"><button class="btn btn-xl" type="button" data-prev>Zurück</button><button class="btn btn-primary btn-xl" type="submit">Weiter zur Übersicht</button></div></form>`;
  } else {
    const s = SHIP.find((x) => x.id === co.shipping), p = PAY.find((x) => x.id === co.payment);
    main = `<form class="co" data-co="3"><h3 class="co-h" tabindex="-1">Alles richtig?</h3>
      <ul class="rev-lines">${cart.map((l) => { const pr = byId[l.id]; return `<li><span>${l.qty} × ${esc(pr.name)}<small>${esc(describe(pr, l.cfg))}</small></span><b>${eur2(unit(pr, l.cfg) * l.qty)}</b></li>`; }).join('')}</ul>
      <dl class="rev"><div><dt>Lieferadresse<button type="button" class="link" data-edit="0">Ändern</button></dt><dd>${esc(d.name)}<br>${esc(d.street)}<br>${esc(d.zip)} ${esc(d.city)}, Deutschland<br>${esc(d.email)}${d.phone ? `<br>${esc(d.phone)}` : ''}${d.note ? `<br><i>${esc(d.note)}</i>` : ''}</dd></div>
      <div><dt>Versand<button type="button" class="link" data-edit="1">Ändern</button></dt><dd>${esc(s?.label)}</dd></div>
      <div><dt>Zahlung<button type="button" class="link" data-edit="2">Ändern</button></dt><dd>${esc(p?.label)}</dd></div></dl>
      ${sumHtml()}
      <p class="notice-s"><span class="ico">${svgIcon('info')}</span>Vorbestellung: Es gibt noch keinen Liefertermin und die Preise sind vorläufig. Wir melden uns persönlich bei dir.${MAIL ? ' Eine Eingangsbestätigung schicken wir dir per E-Mail.' : ''}</p>
      ${co.payment === 'mollie' ? '<p class="notice-s"><span class="ico">' + svgIcon('info') + '</span>Nach dem Klick wirst du zu Mollie weitergeleitet und bezahlst dort. Danach kommst du zurück in den Shop.</p>' : ''}
      <label class="agree"><input type="checkbox" id="agree" ${co.agree ? 'checked' : ''}><span>Ich habe die <a href="/agb" target="_blank" rel="noopener">AGB</a> und die <a href="/datenschutz" target="_blank" rel="noopener">Datenschutzhinweise</a> gelesen.</span></label>
      <p class="co-err" role="alert" id="co-err">${esc(co.error)}</p>
      <div class="co-nav"><button class="btn btn-xl" type="button" data-prev>Zurück</button><button class="btn btn-primary btn-xl" type="submit" ${co.busy ? 'disabled' : ''}>${co.busy ? 'Wird gesendet …' : co.payment === 'anfrage' ? 'Vorbestellung abschicken' : 'Zahlungspflichtig bestellen'}</button></div></form>`;
  }
  body.innerHTML = `${stepBar()}${main}${st < 3 ? `<div class="co-sum">${sumHtml()}</div>` : ''}`;
}
async function submitOrder() {
  co.busy = true; co.error = ''; paintCart();
  try {
    const items = cart.map((l) => ({ id: l.id, qty: l.qty, cfg: l.cfg }));
    const r = await fetch('/api/shop/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items, customer: co.data, shipping: co.shipping, payment: co.payment, agree: co.agree }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || 'Die Bestellung ging nicht durch.');
    cart = []; save(); paintBadge(); co.step = 0; co.agree = false; co.busy = false;
    if (out.checkoutUrl) { location.href = out.checkoutUrl; return; } // Online-Zahlung: weiter zu Mollie
    lastOrder = out; try { sessionStorage.setItem(LAST, JSON.stringify(out)); } catch { /* egal */ }
    view = 'done'; paintCart();
    $('#cart-body .done-h')?.focus();
  } catch (e) {
    co.busy = false; co.error = e.message || 'Keine Verbindung. Bitte versuche es noch einmal.'; paintCart();
    $('#co-err')?.scrollIntoView({ block: 'center' });
  }
}
const cp = (label, text) => `<div class="cp"><div><dt>${label}</dt><dd>${esc(text)}</dd></div><button class="x sm" type="button" data-cp="${esc(text)}" aria-label="${label} kopieren">${svgIcon('copy')}</button></div>`;
function paintDone(body, o) {
  $('#c-title').textContent = 'Bestätigung';
  const b = o.bank;
  if (o.payError) { // Mollie war nicht erreichbar: Bestellung steht offen, Zahlung lässt sich erneut starten
    body.innerHTML = `<div class="done"><span class="done-ico">${svgIcon('info')}</span><h3 class="done-h" tabindex="-1">Die Zahlung konnte nicht gestartet werden.</h3>
      <p class="muted">Deine Bestellung ${esc(o.number)} ist angelegt, aber noch nicht bezahlt.</p>${retryBtn(o.number, o.token)}<button class="btn btn-xl wide" type="button" data-close>Schließen</button></div>`;
    return;
  }
  body.innerHTML = `<div class="done"><span class="done-ico">${svgIcon('check')}</span><h3 class="done-h" tabindex="-1">Deine Vorbestellung ist eingegangen.</h3>
    <p class="muted">Bestellnummer</p><div class="ordno"><b>${esc(o.number)}</b><button class="x sm" type="button" data-cp="${esc(o.number)}" aria-label="Bestellnummer kopieren">${svgIcon('copy')}</button></div>
    ${b ? `<section class="bank"><h4>Bitte überweise ${eur2(o.total)}</h4><dl>${cp('Empfänger', b.holder)}${cp('IBAN', b.iban.replace(/(.{4})(?=.)/g, '$1 '))}${b.bic ? cp('BIC', b.bic) : ''}${b.bank ? `<div class="cp"><div><dt>Bank</dt><dd>${esc(b.bank)}</dd></div></div>` : ''}${cp('Betrag', eur2(b.amount))}${cp('Verwendungszweck', b.reference)}</dl>
      <p class="muted small">Gib die Bestellnummer als Verwendungszweck an, damit wir die Zahlung zuordnen können. Die Ware wird erst nach Verkaufsstart geliefert.</p></section>`
      : '<p class="muted">Du hast nichts bezahlt. Wir melden uns mit Lieferzeit und Zahlungsweg bei dir.</p>'}
    <ul class="rev-lines">${o.items.map((i) => `<li><span>${i.qty} × ${esc(i.name)}<small>${esc(i.cfgText)}</small></span><b>${eur2(i.line)}</b></li>`).join('')}</ul>
    <dl class="tot"><div><dt>Zwischensumme</dt><dd>${eur2(o.itemsTotal)}</dd></div><div><dt>Versand (${esc(o.shipping)})</dt><dd>${o.shippingCost ? eur2(o.shippingCost) : 'kostenlos'}</dd></div><div class="grand"><dt>Gesamt</dt><dd>${eur2(o.total)}</dd></div></dl>
    <p class="muted small">${o.mailed ? 'Wir haben dir eine Eingangsbestätigung per E-Mail geschickt (schau auch im Spam-Ordner nach). ' : 'Eine automatische Bestätigung per E-Mail gibt es nicht. '}Notiere dir die Bestellnummer, wir melden uns persönlich.</p>
    <button class="btn btn-xl wide" type="button" data-close>Zurück zum Shop</button></div>`;
}

const retryBtn = (nr, t) => `<button class="btn btn-primary btn-xl wide" type="button" data-retry="${esc(nr)}" data-t="${esc(t)}">Erneut bezahlen</button>`;
// Rückkehr von Mollie: Status der eigenen Bestellung abfragen (der Server fragt bei Mollie nach, der Browser setzt nie etwas auf bezahlt)
async function showReturn(nr, t, tries = 0) {
  $('#c-title').textContent = 'Zahlung';
  const body = $('#cart-body');
  let st = null;
  try { const r = await fetch(`/api/shop/order-status?nr=${encodeURIComponent(nr)}&t=${encodeURIComponent(t)}`); st = r.ok ? await r.json() : null; } catch { /* Netz: weiter versuchen */ }
  if (!cartDlg.open || view !== 'return') return;
  const paid = st && ['bezahlt', 'versendet'].includes(st.status), bad = st && ['failed', 'canceled', 'expired'].includes(st.pay), wait = !paid && !bad;
  if (!st && tries > 3) { body.innerHTML = '<div class="done"><h3 class="done-h" tabindex="-1">Bestellung nicht gefunden.</h3><p class="muted">Der Link ist nicht mehr gültig.</p><button class="btn btn-xl wide" type="button" data-close>Schließen</button></div>'; return; }
  body.innerHTML = `<div class="done"><span class="done-ico">${svgIcon(paid ? 'check' : bad ? 'info' : 'info')}</span>
    <h3 class="done-h" tabindex="-1">${paid ? 'Zahlung erhalten. Danke!' : bad ? 'Zahlung nicht abgeschlossen.' : 'Zahlung wird geprüft …'}</h3>
    <p class="muted">Bestellnummer</p><div class="ordno"><b>${esc(nr)}</b><button class="x sm" type="button" data-cp="${esc(nr)}" aria-label="Bestellnummer kopieren">${svgIcon('copy')}</button></div>
    <p class="muted">${paid ? 'Deine Vorbestellung ist bezahlt. Es gibt noch keinen Liefertermin, wir melden uns persönlich bei dir.' : bad ? 'Die Zahlung wurde abgebrochen oder ist fehlgeschlagen. Du hast nichts bezahlt. Du kannst es noch einmal versuchen.' : 'Wir warten auf die Bestätigung von Mollie. Das dauert meist nur wenige Sekunden.'}</p>
    ${bad ? retryBtn(nr, t) : ''}<button class="btn btn-xl wide" type="button" data-close>${paid ? 'Zurück zum Shop' : 'Schließen'}</button></div>`;
  if (wait && tries < 20) setTimeout(() => showReturn(nr, t, tries + 1), 3000);
}

// ---------- Ereignisse ----------
function openCart(v = 'cart') { view = v; paintCart(); if (!cartDlg.open) cartDlg.showModal(); }
function closeDlg(d) {
  d.classList.add('out');
  const end = () => { d.classList.remove('out'); d.close(); if (d === detail) { const r = $('#detail-body'); r._v?.destroy(); r._v = null; } };
  reduce ? end() : setTimeout(end, 180);
}
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a, dialog');
  if (!t) return;
  if (t.matches('dialog')) return e.target === t ? closeDlg(t) : undefined; // nur Klick auf den Hintergrund
  if (t.dataset.open) return openDetail(t.dataset.open);
  if (t.dataset.add) { const p = byId[t.dataset.add]; addToCart(p.id, defaults(p)); return; }
  if (t.id === 'open-cart') return openCart(view === 'checkout' && cart.length ? 'checkout' : 'cart');
  if (t.dataset.close !== undefined) { closeDlg(t.closest('dialog')); if (t.dataset.goto) setTimeout(() => $(t.dataset.goto)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }), 220); return; }
  if (t.dataset.q) { const st = t.closest('[data-conf]')._st; st.qty = Math.max(1, Math.min(20, st.qty + Number(t.dataset.q))); return syncConf(t.closest('[data-conf]')); }
  if (t.dataset.lq) { const [i, d] = t.dataset.lq.split(':').map(Number); cart[i].qty = Math.max(1, Math.min(20, cart[i].qty + d)); save(); paintBadge(); paintCart(); return $(`[data-lq="${i}:${d}"]`)?.focus(); }
  if (t.dataset.rm) { cart.splice(Number(t.dataset.rm), 1); save(); paintBadge(); paintCart(); return $('#cart-body button, #cart-body a')?.focus(); }
  if (t.dataset.checkout !== undefined) { view = 'checkout'; co.step = 0; co.error = ''; paintCart(); return $('.co-h')?.focus(); }
  if (t.dataset.prev !== undefined) { co.step = Math.max(0, co.step - 1); co.error = ''; paintCart(); return $('.co-h')?.focus(); }
  if (t.dataset.edit) { co.step = Number(t.dataset.edit); co.error = ''; paintCart(); return $('.co-h')?.focus(); }
  if (t.dataset.retry) {
    t.disabled = true;
    try { const r = await fetch('/api/shop/order/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nr: t.dataset.retry, t: t.dataset.t }) }); const out = await r.json(); if (!r.ok) throw new Error(out.error); location.href = out.checkoutUrl; } catch (err) { t.disabled = false; toast(err.message || 'Das hat nicht geklappt.'); }
    return;
  }
  if (t.dataset.cp !== undefined) {
    try { await navigator.clipboard.writeText(t.dataset.cp); } catch { const ta = document.createElement('textarea'); ta.value = t.dataset.cp; document.body.append(ta); ta.select(); document.execCommand?.('copy'); ta.remove(); }
    toast('Kopiert.');
  }
});
document.addEventListener('submit', (e) => {
  const co$ = e.target.closest('form[data-co]');
  if (co$) { // ein Schritt der Kasse
    e.preventDefault();
    const st = Number(co$.dataset.co);
    if (st === 0) {
      if (!co$.checkValidity()) { co.error = 'Bitte fülle alle Pflichtfelder aus: Name, E-Mail, Straße, PLZ und Ort.'; for (const k of ['name', 'email', 'street', 'zip', 'city', 'phone', 'note']) co.data[k] = co$.elements[k].value.trim(); paintCart(); return $('#co-err')?.scrollIntoView({ block: 'center' }); }
      for (const k of ['name', 'email', 'street', 'zip', 'city', 'phone', 'note']) co.data[k] = co$.elements[k].value.trim();
    }
    if (st === 1) { const v = co$.elements.ship.value; if (!v) { co.error = 'Bitte wähle eine Versandart.'; return paintCart(); } co.shipping = v; }
    if (st === 2) { const v = co$.elements.pay.value; if (!v) { co.error = 'Bitte wähle eine Zahlungsart.'; return paintCart(); } co.payment = v; }
    if (st === 3) { co.agree = co$.elements.agree.checked; if (!co.agree) { co.error = 'Bitte bestätige AGB und Datenschutz.'; return paintCart(); } return submitOrder(); }
    co.step = st + 1; co.error = ''; paintCart(); $('.co-h')?.focus();
    return;
  }
  const root = e.target.closest('.c-form')?.closest('[data-conf]');
  if (!root) return;
  e.preventDefault();
  const { p, cfg, qty } = root._st;
  addToCart(p.id, cfg, qty);
  if (root === $('#detail-body')) { closeDlg(detail); setTimeout(() => openCart(), reduce ? 0 : 200); } else openCart();
});
document.addEventListener('change', (e) => {
  const i = e.target;
  if (i.id === 'agree') { co.agree = i.checked; return; }
  const root = i.closest('.c-form')?.closest('[data-conf]');
  if (!root) return;
  const { cfg } = root._st;
  if (i.name === 'finish') cfg.finish = i.value;
  if (i.name === 'mount') cfg.mount = i.value;
  if (i.name === 'extras') cfg.extras = i.checked ? [...new Set([...cfg.extras, i.value])] : cfg.extras.filter((x) => x !== i.value);
  syncConf(root);
});
[detail, cartDlg].forEach((d) => d.addEventListener('cancel', (e) => { e.preventDefault(); closeDlg(d); }));
window.addEventListener('storage', (e) => { if (e.key === KEY) { cart = readCart(e.newValue); paintBadge(); if (cartDlg.open) paintCart(); } });

// ---------- Start ----------
function paintHero(cfg) {
  const el = $('#hero-art'), pick = $('#hero-finish');
  if (el._v) el._v.update('display', cfg);
  else el.innerHTML = art('display', cfg.finish, cfg.mount, `Konzeptdarstellung des Ayvo Displays in ${FINISH[cfg.finish].label}`, cfg.extras);
  pick.querySelectorAll('input').forEach((r) => { r.checked = r.value === cfg.finish; });
}
function initHero() {
  const pick = $('#hero-finish'), el = $('#hero-art'), stage = $('#stage');
  pick.innerHTML = Object.entries(FINISH).map(([k, f]) => `<label class="sw"><input type="radio" name="hf" value="${k}"><span class="dot" data-hex="${f.hex}"></span><span class="sw-l">${f.label}</span></label>`).join('');
  pick.querySelectorAll('.dot').forEach((d) => { d.style.background = d.dataset.hex; });
  pick.addEventListener('change', (e) => { const root = $('#konfigurator'); root._st.cfg.finish = e.target.value; syncConf(root); });
  if (!reduce && matchMedia('(hover: hover)').matches) stage.addEventListener('pointermove', (e) => { // gezeichnete Darstellung: leichtes Mitdrehen mit dem Zeiger
    if (el._v) return;
    const r = stage.getBoundingClientRect();
    el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * -10}deg`); el.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - 0.5) * 6}deg`);
  });
  stage.addEventListener('pointerleave', () => { el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg'); });
  lazyModel(el, () => ({ kind: 'display', cfg: $('#konfigurator')._st.cfg }));
}
async function boot() {
  $('#year').textContent = new Date().getFullYear();
  let cat;
  try {
    const r = await fetch('/api/shop/catalog');
    cat = await r.json();
    if (!r.ok || !Array.isArray(cat.products)) throw new Error();
  } catch {
    $('#grid').innerHTML = '<p class="muted center-msg">Der Katalog lässt sich gerade nicht laden. Bitte lade die Seite später noch einmal.</p>';
    $('#konfigurator').hidden = true; $('#open-cart').hidden = true;
    return;
  }
  document.documentElement.classList.add('js');
  ({ finish: FINISH, mounts: MOUNTS, extras: EXTRAS } = cat);
  DEMO = !!cat.demo;
  if (DEMO) document.body.prepend(Object.assign(document.createElement('div'), { className: 'demo-bar', role: 'note', innerHTML: '<span><strong>Demo.</strong> Ayvo ist noch nicht erhältlich. Design, Preise und Angebot sind vorläufig, Bestellungen sind noch nicht möglich.</span> <a href="/warteliste">Auf die Warteliste</a>' }));
  MAIL = !!cat.mail; PRODUCTS = cat.products; SHIP = cat.shipping; PAY = cat.payments; byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
  try { lastOrder = JSON.parse(sessionStorage.getItem(LAST)); } catch { lastOrder = null; }
  cart = readCart(localStorage.getItem(KEY));
  const main = byId['ayvo-display'];
  if (main) {
    $('#hero-price').textContent = `Ab ${eur(main.price)}. Unverbindlich vorbestellen.`;
    initHero(); mountConf($('#konfigurator'), main);
  } else { $('#display').hidden = true; $('#konfigurator').hidden = true; }
  const q = new URLSearchParams(location.search);
  if (q.get('bestellung') && q.get('t')) { // Rückkehr von Mollie
    history.replaceState(null, '', location.pathname);
    view = 'return'; if (!cartDlg.open) cartDlg.showModal(); showReturn(q.get('bestellung'), q.get('t'));
  }
  paintGrid(); fillIcons(document); paintBadge(); tick(); setInterval(tick, 30_000);
  // Karten beim Scrollen einblenden; ohne Bewegungswunsch sofort sichtbar
  const io = 'IntersectionObserver' in window && !reduce ? new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
  document.querySelectorAll('.reveal, .steps li, .faq-list details').forEach((n) => (io ? io.observe(n) : n.classList.add('in')));
}
boot();
