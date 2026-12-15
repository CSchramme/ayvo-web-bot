'use strict';
// Ayvo Shop: Katalog, Konfiguration, Warenkorb (localStorage) und Anfrage. Kein Bezahlvorgang.
// Produkte und Preise sind vorläufig (Vorbestellung); der Katalog liegt bewusst hier, solange es keinen Zahlungsanbieter gibt.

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
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/>',
  message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6M10 22h4"/>',
  thermo: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  blinds: '<path d="M3 3h18M5 3v18M19 3v18M5 8h14M5 13h14"/>',
  scene: '<path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/><circle cx="12" cy="12" r="4"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
};
const svgIcon = (n) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const fillIcons = (root) => root.querySelectorAll('[data-icon]').forEach((el) => { if (!el.firstChild) el.innerHTML = svgIcon(el.dataset.icon); el.classList.add('ico'); });

// ---------- Katalog ----------
const FINISH = { weiss: { label: 'Kreideweiß', hex: '#ecebe6' }, graphit: { label: 'Graphit', hex: '#2b2c30' }, sand: { label: 'Sand', hex: '#d6c8b2' } };
const MOUNTS = { wand: { label: 'Wandmontage', text: 'Mit flacher Wandhalterung.', price: 0 }, fuss: { label: 'Standfuß', text: 'Für Sideboard, Regal oder Küche.', price: 49 }, ohne: { label: 'Ohne Halterung', text: 'Wenn du schon eine hast.', price: 0 } };
const EXTRAS = { kabel: { label: 'Kabelabdeckung', text: 'Verdeckt das Kabel an der Wand. Nur mit Wandmontage.', price: 19, needs: 'wand' }, beratung: { label: 'Montage-Beratung', text: 'Wir melden uns und besprechen die Montage mit dir.', price: 0 } };
const PRODUCTS = [
  { id: 'ayvo-display', name: 'Ayvo Display', cat: 'Display', art: 'display', price: 399, mounts: true, extras: ['kabel', 'beratung'],
    short: 'Ein Bildschirm. Dein ganzes Zuhause.',
    text: 'Das Ayvo Display ist die zentrale Oberfläche für dein vernetztes Zuhause. Licht, Raumklima, Beschattung und Szenen liegen übersichtlich auf einem klaren Touchscreen. Die genauen technischen Daten ergänzen wir, sobald sie final sind.',
    features: ['Zentrale Übersicht für dein Zuhause', 'Kacheln für Licht, Raumklima, Beschattung und Szenen', 'An der Wand oder auf dem Standfuß', 'Ruhiges, zeitloses Design'],
    inBox: ['Ayvo Display', 'Gewählte Halterung'] },
  { id: 'ayvo-wandhalterung', name: 'Ayvo Wandhalterung', cat: 'Montage', art: 'wall', price: 39,
    short: 'Flach an der Wand. Fast unsichtbar.', text: 'Die Ayvo Wandhalterung hält dein Display flach an der Wand.',
    features: ['Flache Montage', 'Passend zum Ayvo Display'], inBox: ['Ayvo Wandhalterung'] },
  { id: 'ayvo-standfuss', name: 'Ayvo Standfuß', cat: 'Standfuß', art: 'stand', price: 59,
    short: 'Für Sideboard, Regal und Küche.', text: 'Mit dem Ayvo Standfuß steht dein Display sicher und im angenehmen Winkel.',
    features: ['Angenehmer Blickwinkel', 'Passend zum Ayvo Display'], inBox: ['Ayvo Standfuß'] },
  { id: 'ayvo-display-set', name: 'Ayvo Display Set', cat: 'Set', art: 'set', price: 469, was: 497,
    short: 'Display, Wandhalterung und Standfuß.', text: 'Das Set enthält das Ayvo Display, die Ayvo Wandhalterung und den Ayvo Standfuß. So kannst du jederzeit wechseln.',
    features: ['Display, Wandhalterung und Standfuß', 'Alles in derselben Ausführung'], inBox: ['Ayvo Display', 'Ayvo Wandhalterung', 'Ayvo Standfuß'] },
];
const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

const $ = (s, r = document) => r.querySelector(s);
const eur = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Darstellung (Konzept, gezeichnet) ----------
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
  return `<svg class="art" viewBox="0 0 420 ${tall ? 336 : 284}" role="img" aria-label="${label}" focusable="false">${defs(id, hex)}${g}</svg>`;
}
const tick = () => document.querySelectorAll('.clk').forEach((t) => { t.textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); });

// ---------- Konfiguration und Preis ----------
const defaults = (p) => ({ finish: 'weiss', mount: p.mounts ? 'wand' : null, extras: [] });
function clean(p, c) { // ungültige Auswahl (z.B. aus altem localStorage) zurücksetzen
  const d = defaults(p), out = { finish: FINISH[c?.finish] ? c.finish : d.finish, mount: p.mounts ? (MOUNTS[c?.mount] ? c.mount : d.mount) : null, extras: [] };
  out.extras = (p.extras ?? []).filter((e) => Array.isArray(c?.extras) && c.extras.includes(e) && (!EXTRAS[e].needs || EXTRAS[e].needs === out.mount));
  return out;
}
const unit = (p, c) => p.price + (c.mount ? MOUNTS[c.mount].price : 0) + c.extras.reduce((s, e) => s + EXTRAS[e].price, 0);
const describe = (p, c) => [FINISH[c.finish].label, c.mount && MOUNTS[c.mount].label, ...c.extras.map((e) => EXTRAS[e].label)].filter(Boolean).join(' · ');
const lineKey = (p, c) => [p.id, c.finish, c.mount, [...c.extras].sort().join('+')].join('|');

// ---------- Warenkorb ----------
const KEY = 'ayvo-shop-cart-v1';
let cart = [];
try {
  cart = (JSON.parse(localStorage.getItem(KEY)) ?? []).filter((l) => byId[l?.id] && Number.isInteger(l.qty) && l.qty > 0)
    .map((l) => ({ id: l.id, qty: Math.min(l.qty, 20), cfg: clean(byId[l.id], l.cfg) }));
} catch { cart = []; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch { /* privater Modus: Warenkorb gilt nur für diese Sitzung */ } };
const count = () => cart.reduce((s, l) => s + l.qty, 0);
const total = () => cart.reduce((s, l) => s + unit(byId[l.id], l.cfg) * l.qty, 0);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  try { t.hidePopover(); t.showPopover(); } catch { /* ohne Popover-Unterstützung bleibt der Hinweis unter dem Dialog */ } // nach oben holen, über offene Dialoge
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600);
}
function paintBadge() {
  const n = count(), b = $('#cart-count');
  b.hidden = !n; b.textContent = n;
  $('#open-cart').setAttribute('aria-label', n ? `Warenkorb öffnen, ${n} ${n === 1 ? 'Artikel' : 'Artikel'}` : 'Warenkorb öffnen, leer');
}
function addToCart(id, cfg, qty = 1) {
  const p = byId[id], c = clean(p, cfg), k = lineKey(p, c), hit = cart.find((l) => lineKey(byId[l.id], l.cfg) === k);
  if (hit) hit.qty = Math.min(20, hit.qty + qty); else cart.push({ id, cfg: c, qty });
  save(); paintBadge();
  const b = $('#cart-count'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  toast(`${p.name} liegt im Warenkorb.`);
}

// ---------- Produktkarten ----------
function paintGrid() {
  $('#grid').innerHTML = PRODUCTS.slice(1).map((p, i) => `
    <article class="pc reveal" data-id="${p.id}">
      <div class="pc-art">${art(p.art, 'weiss', p.mounts ? 'wand' : null, `Konzeptdarstellung: ${p.name}`)}<span class="idx" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span></div>
      <div class="pc-text">
        <p class="cat">${p.cat}${p.was ? '<span class="deal">Sparpreis</span>' : ''}</p>
        <h3>${p.name}</h3>
        <p class="short">${p.short}</p>
        <div class="pc-foot">
          <p class="price">${p.mounts ? '<small>ab</small> ' : ''}${eur(p.price)}${p.was ? `<s>${eur(p.was)}</s>` : ''}</p>
          <div class="pc-actions">
            <button class="btn" type="button" data-open="${p.id}">Details</button>
            <button class="btn btn-primary" type="button" data-add="${p.id}"><span class="ico">${svgIcon('plus')}</span>Hinzufügen</button>
          </div>
        </div>
      </div>
    </article>`).join('');
}

// ---------- Konfigurator: gleiche Bausteine auf der Seite (#konfigurator) und im Dialog ----------
const detail = $('#detail'), cartDlg = $('#cart');
function opt(group, value, label, text, price, extra = '') {
  return `<label class="opt ${extra}"><input type="${group === 'extras' ? 'checkbox' : 'radio'}" name="${group}" value="${value}"><span class="opt-in"><b>${label}</b><small>${text ?? ''}</small></span><em>${price ? `+ ${eur(price)}` : 'inklusive'}</em></label>`;
}
function formHtml(p, head) {
  const sw = Object.entries(FINISH).map(([k, f]) => `<label class="sw"><input type="radio" name="finish" value="${k}"><span class="dot" data-hex="${f.hex}"></span><span class="sw-l">${f.label}</span></label>`).join('');
  return `${head ? `<p class="cat">${p.cat}</p><h2 id="d-title">${p.name}</h2><p class="d-text">${p.text}</p><ul class="ticks">${p.features.map((f) => `<li>${svgIcon('check')}${f}</li>`).join('')}</ul>` : ''}
    <fieldset><legend><span class="step">Ausführung</span><output class="c-fin"></output></legend><div class="swatches">${sw}</div></fieldset>
    ${p.mounts ? `<fieldset><legend><span class="step">Montage</span></legend><div class="opts">${Object.entries(MOUNTS).map(([k, m]) => opt('mount', k, m.label, m.text, m.price)).join('')}</div></fieldset>` : ''}
    ${p.extras ? `<fieldset><legend><span class="step">Extras</span><span class="muted">optional</span></legend><div class="opts">${p.extras.map((k) => opt('extras', k, EXTRAS[k].label, EXTRAS[k].text, EXTRAS[k].price, 'extra')).join('')}</div></fieldset>` : ''}
    <details class="box"><summary>Im Lieferumfang<span class="ico">${svgIcon('plus')}</span></summary><ul>${p.inBox.map((b) => `<li>${b}</li>`).join('')}</ul></details>
    <div class="buy">
      <div class="qty" role="group" aria-label="Menge"><button type="button" data-q="-1" aria-label="Weniger">${svgIcon('minus')}</button><output class="c-qty" aria-live="polite">1</output><button type="button" data-q="1" aria-label="Mehr">${svgIcon('plus')}</button></div>
      <div class="buy-price"><span class="c-price price"></span><small class="muted">vorläufiger Preis, unverbindlich</small></div>
      <button class="btn btn-primary btn-xl" type="submit"><span class="ico">${svgIcon('bag')}</span>In den Warenkorb</button>
    </div>`;
}
function mountConf(root, p) {
  root._st = { p, cfg: defaults(p), qty: 1 };
  root.querySelector('.c-form').innerHTML = formHtml(p, root === $('#detail-body'));
  root.querySelectorAll('.dot').forEach((d) => { d.style.background = d.dataset.hex; });
  syncConf(root);
}
let swapT;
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
  a.innerHTML = art(p.art, cfg.finish, cfg.mount, `Konzeptdarstellung: ${p.name}, ${FINISH[cfg.finish].label}`, cfg.extras);
  if (!reduce) { a.classList.remove('swap'); void a.offsetWidth; a.classList.add('swap'); }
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

// ---------- Warenkorb-Ansicht und Anfrage ----------
let view = 'cart', invite;
async function loadInvite() {
  if (invite !== undefined) return invite;
  invite = null;
  try { invite = (await (await fetch('/api/public')).json()).invite || null; } catch { /* ohne Link: Hinweis im Text */ }
  return invite;
}
function requestText(name, note) {
  const lines = cart.map((l, i) => { const p = byId[l.id]; return `${i + 1}. ${l.qty} x ${p.name} (${describe(p, l.cfg)}), ${eur(unit(p, l.cfg) * l.qty)}`; });
  return ['Vorbestellung Ayvo Shop (unverbindliche Anfrage)', '', ...lines, '', `Summe laut Shop: ${eur(total())} (vorläufig)`, name ? `Name: ${name}` : '', note ? `Hinweis: ${note}` : '', '', 'Bitte um Antwort mit Lieferzeit, Versandkosten und Zahlungsweg.'].filter((l, i, a) => l || (a[i - 1] !== '' && i)).join('\n');
}
function paintCart() {
  const body = $('#cart-body');
  if (view === 'request' && cart.length) return paintRequest(body);
  view = 'cart';
  $('#c-title').textContent = 'Warenkorb';
  if (!cart.length) {
    body.innerHTML = `<div class="cart-empty"><span class="cart-empty-ico">${svgIcon('bag')}</span><h3>Noch nichts im Warenkorb.</h3><p class="muted">Wähle ein Display oder Zubehör und lege es hier ab.</p><button class="btn btn-primary" type="button" data-close data-goto="#produkte">Produkte ansehen</button></div>`;
    return;
  }
  body.innerHTML = `<ul class="lines">${cart.map((l, i) => { const p = byId[l.id]; return `
    <li class="line"><div class="line-art">${art(p.art, l.cfg.finish, l.cfg.mount, '')}</div>
      <div class="line-main"><b>${p.name}</b><small>${describe(p, l.cfg)}</small>
        <div class="qty sm" role="group" aria-label="Menge für ${p.name}"><button type="button" data-lq="${i}:-1" aria-label="Weniger">${svgIcon('minus')}</button><output>${l.qty}</output><button type="button" data-lq="${i}:1" aria-label="Mehr">${svgIcon('plus')}</button></div></div>
      <div class="line-side"><span class="price">${eur(unit(p, l.cfg) * l.qty)}</span><button class="x sm" type="button" data-rm="${i}" aria-label="${p.name} entfernen">${svgIcon('trash')}</button></div></li>`; }).join('')}</ul>
    <div class="sum"><div class="sum-row"><span>Zwischensumme</span><b class="price" id="sum">${eur(total())}</b></div>
      <p class="muted small">Versand und Zahlungsweg nennen wir dir mit unserer Antwort. Im Shop wird nichts bezahlt.</p>
      <button class="btn btn-primary btn-xl wide" type="button" data-request><span class="ico">${svgIcon('message')}</span>Anfrage vorbereiten</button></div>`;
}
async function paintRequest(body) {
  $('#c-title').textContent = 'Anfrage';
  body.innerHTML = `<button class="back" type="button" data-back>${svgIcon('back')}Zurück zum Warenkorb</button>
    <ol class="how"><li>Prüfe den Text und ergänze deinen Namen.</li><li>Kopiere ihn und öffne ein Ticket auf unserem Discord.</li><li>Füge den Text ein. Wir antworten dir dort.</li></ol>
    <label class="f"><span>Name <em>optional</em></span><input id="r-name" type="text" maxlength="60" autocomplete="name"></label>
    <label class="f"><span>Hinweis <em>optional</em></span><input id="r-note" type="text" maxlength="200"></label>
    <label class="f"><span>Dein Anfragetext</span><textarea id="r-text" rows="9" readonly></textarea></label>
    <div class="req-actions"><button class="btn btn-primary btn-xl" type="button" data-copy><span class="ico">${svgIcon('copy')}</span>Text kopieren</button><a class="btn btn-xl" id="r-discord" href="#" target="_blank" rel="noopener" hidden><span class="ico">${svgIcon('message')}</span>Discord öffnen</a></div>
    <p class="muted small">Die Anfrage verpflichtet dich zu nichts. Deine Angaben verlassen diesen Browser erst, wenn du den Text selbst abschickst.</p>`;
  const upd = () => { $('#r-text').value = requestText($('#r-name').value.trim(), $('#r-note').value.trim()); };
  $('#r-name').addEventListener('input', upd); $('#r-note').addEventListener('input', upd); upd();
  const url = await loadInvite();
  const a = $('#r-discord');
  if (a && url) { a.href = url; a.hidden = false; }
}

// ---------- Ereignisse ----------
function openCart(v = 'cart') { view = v; paintCart(); if (!cartDlg.open) cartDlg.showModal(); }
function closeDlg(d) { d.classList.add('out'); const end = () => { d.classList.remove('out'); d.close(); }; reduce ? end() : setTimeout(end, 180); }
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a, dialog');
  if (!t) return;
  if (t.matches('dialog')) return e.target === t ? closeDlg(t) : undefined; // nur Klick auf den Hintergrund
  if (t.dataset.open) return openDetail(t.dataset.open);
  if (t.dataset.add) { const p = byId[t.dataset.add]; addToCart(p.id, defaults(p)); return; }
  if (t.id === 'open-cart') return openCart();
  if (t.dataset.close !== undefined) { closeDlg(t.closest('dialog')); if (t.dataset.goto) setTimeout(() => $(t.dataset.goto)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }), 220); return; }
  if (t.dataset.q) { const st = t.closest('[data-conf]')._st; st.qty = Math.max(1, Math.min(20, st.qty + Number(t.dataset.q))); return syncConf(t.closest('[data-conf]')); }
  if (t.dataset.lq) { const [i, d] = t.dataset.lq.split(':').map(Number); cart[i].qty = Math.max(1, Math.min(20, cart[i].qty + d)); save(); paintBadge(); paintCart(); return $(`[data-lq="${i}:${d}"]`)?.focus(); }
  if (t.dataset.rm) { cart.splice(Number(t.dataset.rm), 1); save(); paintBadge(); paintCart(); return $('#cart-body button, #cart-body a')?.focus(); }
  if (t.dataset.request !== undefined) { view = 'request'; paintCart(); return $('#r-name')?.focus(); }
  if (t.dataset.back !== undefined) { view = 'cart'; return paintCart(); }
  if (t.dataset.copy !== undefined) {
    const ta = $('#r-text');
    try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); document.execCommand?.('copy'); }
    toast('Anfragetext kopiert. Jetzt im Discord-Ticket einfügen.');
  }
});
document.addEventListener('submit', (e) => {
  const root = e.target.closest('.c-form')?.closest('[data-conf]');
  if (!root) return;
  e.preventDefault();
  const { p, cfg, qty } = root._st;
  addToCart(p.id, cfg, qty);
  if (root === $('#detail-body')) { closeDlg(detail); setTimeout(() => openCart(), reduce ? 0 : 200); } else openCart();
});
document.addEventListener('change', (e) => {
  const i = e.target, root = i.closest('.c-form')?.closest('[data-conf]');
  if (!root) return;
  const { cfg } = root._st;
  if (i.name === 'finish') cfg.finish = i.value;
  if (i.name === 'mount') cfg.mount = i.value;
  if (i.name === 'extras') cfg.extras = i.checked ? [...new Set([...cfg.extras, i.value])] : cfg.extras.filter((x) => x !== i.value);
  syncConf(root);
});
[detail, cartDlg].forEach((d) => d.addEventListener('cancel', (e) => { e.preventDefault(); closeDlg(d); }));
window.addEventListener('storage', (e) => { if (e.key === KEY) { try { cart = JSON.parse(e.newValue) ?? []; } catch { cart = []; } paintBadge(); if (cartDlg.open) paintCart(); } });

// ---------- Start ----------
function paintHero(cfg) {
  const el = $('#hero-art'), pick = $('#hero-finish');
  el.innerHTML = art('display', cfg.finish, cfg.mount, `Konzeptdarstellung des Ayvo Displays in ${FINISH[cfg.finish].label}`, cfg.extras);
  pick.querySelectorAll('input').forEach((r) => { r.checked = r.value === cfg.finish; });
}
function initHero() {
  const pick = $('#hero-finish'), el = $('#hero-art'), stage = $('#stage');
  pick.innerHTML = Object.entries(FINISH).map(([k, f]) => `<label class="sw"><input type="radio" name="hf" value="${k}"><span class="dot" data-hex="${f.hex}"></span><span class="sw-l">${f.label}</span></label>`).join('');
  pick.querySelectorAll('.dot').forEach((d) => { d.style.background = d.dataset.hex; });
  pick.addEventListener('change', (e) => { const root = $('#konfigurator'); root._st.cfg.finish = e.target.value; syncConf(root); });
  if (!reduce && matchMedia('(hover: hover)').matches) stage.addEventListener('pointermove', (e) => { // leichtes Mitdrehen mit dem Zeiger
    const r = stage.getBoundingClientRect();
    el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * -10}deg`); el.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - 0.5) * 6}deg`);
  });
  stage.addEventListener('pointerleave', () => { el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg'); });
}
document.documentElement.classList.add('js');
paintGrid(); initHero(); mountConf($('#konfigurator'), PRODUCTS[0]); fillIcons(document); paintBadge(); tick(); setInterval(tick, 30_000);
$('#year').textContent = new Date().getFullYear();
// Karten beim Scrollen einblenden; ohne Bewegungswunsch sofort sichtbar
const io = 'IntersectionObserver' in window && !reduce ? new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
document.querySelectorAll('.reveal, .steps li, .faq-list details').forEach((n) => (io ? io.observe(n) : n.classList.add('in')));
