// Ayvo Shop (Server): Katalog, Bestellungen und Verwaltung. Preise rechnet immer der Server, der Browser schickt nur Auswahl und Mengen.
// Alles liegt in data/state.json unter state.shop (nicht im Repo). Es gibt keinen Zahlungsanbieter: nur Anfrage und Vorkasse.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { contactEmail } from './legal.js';
import { limited, seal, unseal } from './mail.js';
import { mailEnabled, sendSystemMail } from './sysmail.js';
import { save, state } from './ui.js';
import { canVault } from './vault.js';

state.shop ??= {};
const S = state.shop;
S.seq ??= 0; S.orders ??= {}; S.products ??= {}; S.mounts ??= {}; S.extras ??= {}; S.bank ??= {};
S.shipping ??= {};
// Mollie (Online-Zahlung). Schlüssel nur auf dem Server, nie an den Browser, nie ins Log. MOLLIE_API_URL nur für Tests mit einem Stub.
const MOLLIE_KEY = process.env.MOLLIE_API_KEY?.trim() || '';
const MOLLIE_API = process.env.MOLLIE_API_URL || 'https://api.mollie.com/v2';
export const mollieInfo = () => ({ key: !!MOLLIE_KEY, test: MOLLIE_KEY.startsWith('test_') });
S.shipping ??= {}; S.payments ??= { anfrage: true, vorkasse: true };

// Kundendaten liegen verschlüsselt (AES-256-GCM) in state.json. Schlüssel: SHOP_SECRET, sonst VAULT_SECRET oder MAIL_SECRET. Ohne Schlüssel keine Bestellungen.
const secret = process.env.SHOP_SECRET || process.env.VAULT_SECRET || process.env.MAIL_SECRET;
const KEY = secret ? createHash('sha256').update(secret).digest() : null;
const sealCustomer = (c) => seal(JSON.stringify(c), KEY);
const openCustomer = (c) => {
  if (typeof c !== 'string') return c; // älterer Eintrag im Klartext
  try { return JSON.parse(unseal(c, KEY)); } catch { return { name: '(nicht lesbar: Schlüssel geändert?)', email: '', phone: '', street: '', zip: '', city: '', country: '', note: '' }; }
};
if (KEY) { let moved = false; for (const o of Object.values(S.orders)) if (typeof o.customer !== 'string') { o.customer = sealCustomer(o.customer); moved = true; } if (moved) save(); }

/** Verwaltung: wer auch den Passwort-Tresor sieht (Founder, Co-Founder, Discord Manager, Management). */
export const canShopAdmin = canVault;

// ---------- Standardkatalog (Beispielwerte aus ayvohome/ayvo-shop, vorläufig). Änderungen der Verwaltung liegen als Überschreibung in state.shop ----------
export const FINISH = { weiss: { label: 'Kreideweiß', hex: '#ecebe6' }, graphit: { label: 'Graphit', hex: '#2b2c30' }, sand: { label: 'Sand', hex: '#d6c8b2' } };
const MOUNTS = { wand: { label: 'Wandmontage', text: 'Flache Wandplatte, das Display rastet ein und lässt sich jederzeit abnehmen.', price: 0 }, fuss: { label: 'Standfuß', text: 'Für Sideboard, Regal oder Küche. Das Display steckt auf und lässt sich abnehmen.', price: 49 }, ohne: { label: 'Ohne Halterung', text: 'Wenn du schon eine hast.', price: 0 } };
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
const SHIPPING = [
  { id: 'standard', label: 'Standardversand', text: 'Versand innerhalb Deutschlands. Der Liefertermin steht erst mit dem Verkaufsstart fest.', price: 4.9, freeFrom: 99, active: true },
  { id: 'abholung', label: 'Abholung nach Absprache', text: 'Wir sprechen Ort und Zeit mit dir ab. Kein Versand.', price: 0, freeFrom: null, active: true },
];
const PAYMENTS = [
  { id: 'anfrage', label: 'Unverbindliche Anfrage', text: 'Du zahlst jetzt nichts. Wir melden uns mit Lieferzeit und Zahlungsweg.' },
  { id: 'mollie', label: 'Online bezahlen (Mollie)', text: 'Du wirst zu Mollie weitergeleitet und bezahlst dort. Danach kommst du zurück in den Shop.' },
  { id: 'vorkasse', label: 'Vorkasse per Überweisung', text: 'Du bekommst nach der Bestellung die Bankdaten und überweist mit der Bestellnummer als Verwendungszweck.' },
];

const cents = (eur) => Math.round(Number(eur) * 100);
const num = (v, lo, hi) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 100) / 100 : null; };
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Katalog mit den Änderungen aus der Verwaltung. all: auch ausgeblendete Produkte. */
export function catalog(all = false) {
  const products = PRODUCTS.map((p) => {
    const o = S.products[p.id] ?? {};
    return { ...p, name: o.name ?? p.name, short: o.short ?? p.short, price: o.price ?? p.price, was: 'was' in o ? o.was : p.was, active: o.active !== false };
  }).filter((p) => all || p.active).map((p) => (p.was ? p : { ...p, was: undefined }));
  const mounts = Object.fromEntries(Object.entries(MOUNTS).map(([k, m]) => [k, { ...m, price: S.mounts[k] ?? m.price }]));
  const extras = Object.fromEntries(Object.entries(EXTRAS).map(([k, e]) => [k, { ...e, price: S.extras[k] ?? e.price }]));
  return { products, mounts, extras, finish: FINISH };
}
const shippingList = () => SHIPPING.map((s) => ({ ...s, ...(S.shipping[s.id] ?? {}) }));
const bankOk = () => !!(S.bank.iban && S.bank.holder);
const paymentList = () => [
  ...PAYMENTS.map((p) => ({ ...p, available: S.payments[p.id] !== false && (p.id !== 'vorkasse' || bankOk()) && (p.id !== 'mollie' || !!MOLLIE_KEY),
    reason: p.id === 'vorkasse' && !bankOk() ? 'Bankdaten fehlen noch' : p.id === 'mollie' && !MOLLIE_KEY ? 'Noch nicht eingerichtet' : '' })),
];

/** Was der Shop im Browser braucht. Bankdaten gehören nie dazu. */
export const publicCatalog = () => ({ ...catalog(), mail: mailEnabled(), shipping: shippingList().filter((s) => s.active), payments: paymentList() });

// ---------- Bestellung ----------
const EMAIL = /^[^\s@<>,;:"()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

/** Prüft Auswahl und Kundendaten, rechnet neu und legt die Bestellung an. Gibt [Status, Antwort] zurück. */
export function placeOrder(body, ip) {
  if (limited(`shop:${ip}`, 5, 15 * 60_000) || limited('shop:all', 120, 60 * 60_000)) return [429, { error: 'Zu viele Bestellungen in kurzer Zeit. Bitte versuche es später noch einmal.' }];
  const cat = catalog(), byId = Object.fromEntries(cat.products.map((p) => [p.id, p]));
  if (!Array.isArray(body?.items) || !body.items.length || body.items.length > 20) return [400, { error: 'Der Warenkorb ist leer oder zu groß.' }];
  const items = [];
  for (const it of body.items) {
    const p = byId[it?.id], c = it?.cfg ?? {};
    if (!p) return [400, { error: 'Ein Artikel ist nicht mehr im Angebot. Bitte lege den Warenkorb neu an.' }];
    const qty = Number(it.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) return [400, { error: 'Ungültige Menge.' }];
    if (!cat.finish[c.finish]) return [400, { error: 'Ungültige Ausführung.' }];
    const mount = p.mounts ? c.mount : null;
    if (p.mounts && !cat.mounts[mount]) return [400, { error: 'Ungültige Montage.' }];
    const ex = [...new Set(Array.isArray(c.extras) ? c.extras : [])];
    for (const e of ex) if (!(p.extras ?? []).includes(e) || (cat.extras[e].needs && cat.extras[e].needs !== mount)) return [400, { error: 'Ungültiges Extra.' }];
    const unit = cents(p.price) + (mount ? cents(cat.mounts[mount].price) : 0) + ex.reduce((s, e) => s + cents(cat.extras[e].price), 0);
    const cfgText = [cat.finish[c.finish].label, mount && cat.mounts[mount].label, ...ex.map((e) => cat.extras[e].label)].filter(Boolean).join(' · ');
    items.push({ id: p.id, name: p.name, qty, cfg: { finish: c.finish, mount, extras: ex }, cfgText, unit, line: unit * qty });
  }
  const itemsCents = items.reduce((s, i) => s + i.line, 0);
  const ship = shippingList().find((s) => s.id === body.shipping && s.active);
  if (!ship) return [400, { error: 'Bitte wähle eine Versandart.' }];
  const shipCents = ship.freeFrom != null && itemsCents >= cents(ship.freeFrom) ? 0 : cents(ship.price);
  const pay = paymentList().find((p) => p.id === body.payment);
  if (!pay?.available) return [400, { error: 'Diese Zahlungsart ist nicht verfügbar.' }];
  const c = body.customer ?? {};
  const customer = { name: txt(c.name, 80), email: txt(c.email, 120), phone: txt(c.phone, 30), street: txt(c.street, 100), zip: txt(c.zip, 10), city: txt(c.city, 60), country: 'Deutschland', note: txt(c.note, 300) };
  if (customer.name.length < 2) return [400, { error: 'Bitte gib deinen Namen an.' }];
  if (!EMAIL.test(customer.email)) return [400, { error: 'Bitte gib eine gültige E-Mail-Adresse an.' }];
  if (customer.street.length < 3 || !/^[0-9A-Za-z -]{4,10}$/.test(customer.zip) || customer.city.length < 2) return [400, { error: 'Bitte gib Straße, Postleitzahl und Ort an.' }];
  if (body.agree !== true) return [400, { error: 'Bitte bestätige AGB und Datenschutz.' }];

  if (!KEY) return [503, { error: 'Bestellungen sind gerade nicht möglich: Der Shop ist noch nicht fertig eingerichtet.' }];
  const number = `AY-${new Date().getFullYear()}-${String(++S.seq).padStart(4, '0')}`;
  const at = Date.now();
  S.orders[number] = { number, at, status: pay.id === 'mollie' ? 'offen' : 'neu', token: randomBytes(16).toString('hex'), note: '', customer: sealCustomer(customer), items, itemsCents, shipping: { id: ship.id, label: ship.label, cents: shipCents },
    totalCents: itemsCents + shipCents, payment: pay.id, history: [{ at, status: pay.id === 'mollie' ? 'offen' : 'neu', by: 'Shop' }] };
  save();
  const o = S.orders[number];
  if (pay.id !== 'mollie') orderMail(o, customer, `deine Vorbestellung ${number} ist bei uns eingegangen. Das ist noch keine Lieferzusage: Einen Liefertermin gibt es noch nicht, wir melden uns persönlich bei dir.`);
  return [200, { number, token: o.token, mailed: mailEnabled() && pay.id !== 'mollie', total: o.totalCents / 100, itemsTotal: itemsCents / 100, shippingCost: shipCents / 100, shipping: ship.label, payment: pay.id, paymentLabel: pay.label,
    items: items.map((i) => ({ name: i.name, qty: i.qty, cfgText: i.cfgText, line: i.line / 100 })), bank: pay.id === 'vorkasse' ? { ...S.bank, reference: number, amount: o.totalCents / 100 } : null }];
}

const eurTxt = (c) => `${(c / 100).toFixed(2).replace('.', ',')} €`;
function orderMail(o, customer, intro) {
  sendSystemMail({ to: customer.email, subject: `Deine Vorbestellung ${o.number} bei Ayvo`, text: [
    `Hallo ${customer.name},`, '', intro, '',
    ...o.items.map((i) => `${i.qty} x ${i.name} (${i.cfgText}): ${eurTxt(i.line)}`), `Versand (${o.shipping.label}): ${o.shipping.cents ? eurTxt(o.shipping.cents) : 'kostenlos'}`, `Gesamt: ${eurTxt(o.totalCents)}`, '',
    ...(o.payment === 'vorkasse' ? ['Bitte überweise den Betrag:', `Empfänger: ${S.bank.holder}`, `IBAN: ${S.bank.iban}`, ...(S.bank.bic ? [`BIC: ${S.bank.bic}`] : []), `Verwendungszweck: ${o.number}`, ''] : [o.payment === 'mollie' ? 'Bezahlt über Mollie.' : 'Du hast nichts bezahlt.', '']),
    `Diese Nachricht wurde automatisch gesendet, Antworten werden nicht gelesen. Fragen an: ${contactEmail() || 'das Ayvo-Team auf Discord'}`].join('\n') });
}

// ---------- Mollie: Zahlung anlegen, Status von Mollie holen. Nur refreshPayment darf eine Bestellung auf bezahlt setzen ----------
async function mollie(method, path, body) {
  const r = await fetch(`${MOLLIE_API}${path}`, { method, headers: { Authorization: `Bearer ${MOLLIE_KEY}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Mollie ${r.status}: ${String(out.detail ?? out.title ?? '').slice(0, 200)}`); // nie Schlüssel oder Antwort-Header loggen
  return out;
}
/** Legt bei Mollie eine Zahlung für die Bestellung an. shopUrl: Adresse des Shops (mit /shop, wenn er nicht auf eigener Subdomain läuft), apiBase: Ursprung für den Webhook. Gibt die Mollie-Kasse-URL zurück. */
export async function startMollie(nr, shopUrl, apiBase) {
  const o = S.orders[nr];
  if (!MOLLIE_KEY || !o || o.payment !== 'mollie' || ['bezahlt', 'versendet', 'storniert'].includes(o.status)) throw new Error('Zahlung nicht möglich.');
  const p = await mollie('POST', '/payments', {
    amount: { currency: 'EUR', value: (o.totalCents / 100).toFixed(2) }, description: `Ayvo Bestellung ${nr}`, locale: 'de_DE', metadata: { order: nr },
    redirectUrl: `${shopUrl}${shopUrl.includes('?') ? '&' : '?'}bestellung=${nr}&t=${o.token}`, ...(apiBase.startsWith('https://') ? { webhookUrl: `${apiBase}/api/shop/mollie-webhook` } : {}),
  });
  o.pay = { id: p.id, status: p.status, test: p.mode === 'test' || MOLLIE_KEY.startsWith('test_'), at: Date.now() };
  save();
  return p._links.checkout.href;
}
/** Lädt die Zahlung bei Mollie neu (der Webhook liefert nur die ID) und setzt Zahlungs- und Bestellstatus. */
export async function refreshPayment(o) {
  if (!MOLLIE_KEY || !o?.pay?.id) return o;
  const p = await mollie('GET', `/payments/${encodeURIComponent(o.pay.id)}`);
  if (p.status === o.pay.status) return o;
  o.pay.status = p.status;
  if (p.status === 'paid') {
    if (p.amount?.currency !== 'EUR' || p.amount?.value !== (o.totalCents / 100).toFixed(2)) { o.pay.status = 'amount-mismatch'; console.error(`[shop] Mollie-Betrag passt nicht zu ${o.number}`); }
    else if (o.status === 'offen') { o.status = 'bezahlt'; o.history.push({ at: Date.now(), status: 'bezahlt', by: 'Mollie' }); orderMail(o, openCustomer(o.customer), `wir haben deine Zahlung für die Vorbestellung ${o.number} erhalten. Das ist noch keine Lieferzusage: Einen Liefertermin gibt es noch nicht, wir melden uns persönlich bei dir.`); }
  }
  save();
  return o;
}
/** Zahlung per Webhook (nur die ID kommt von Mollie, der Status wird bei Mollie abgefragt). */
export async function mollieWebhook(id) {
  if (!/^tr_[A-Za-z0-9]{4,40}$/.test(id)) return;
  const o = Object.values(S.orders).find((x) => x.pay?.id === id);
  if (o) await refreshPayment(o).catch((e) => console.error('[shop]', e.message));
}
const tokenOk = (o, t) => { const a = Buffer.from(String(t ?? '')), b = Buffer.from(o?.token ?? ''); return !!o && a.length === b.length && timingSafeEqual(a, b); };
/** Status der eigenen Bestellung für die Rückkehrseite (Bestellnummer und Token aus dem Link). */
export async function orderStatus(nr, t) {
  const o = S.orders[nr];
  if (!tokenOk(o, t)) return [404, { error: 'Bestellung nicht gefunden.' }];
  if (o.pay?.status === 'open' || o.pay?.status === 'pending') await refreshPayment(o).catch((e) => console.error('[shop]', e.message));
  return [200, { number: o.number, total: o.totalCents / 100, payment: o.payment, status: o.status, pay: o.pay?.status ?? null }];
}
/** Neuer Zahlungsversuch für eine offene Bestellung. */
export function retryAllowed(nr, t) { const o = S.orders[nr]; return tokenOk(o, t) && o.status === 'offen'; }

// ---------- Verwaltung ----------
const STATUS = ['neu', 'offen', 'bezahlt', 'versendet', 'storniert'];
const ibanOk = (s) => { // Prüfsumme nach ISO 13616
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const n = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
  let r = 0;
  for (const d of n) r = (r * 10 + Number(d)) % 97;
  return r === 1;
};

function adminView() {
  const orders = Object.values(S.orders).sort((a, b) => b.at - a.at).map(({ token, ...o }) => ({ ...o, customer: openCustomer(o.customer) }));
  const live = orders.filter((o) => o.status !== 'storniert');
  const sum = (list) => list.reduce((s, o) => s + o.totalCents, 0) / 100;
  const byProduct = {};
  for (const o of live) for (const i of o.items) byProduct[i.name] = (byProduct[i.name] ?? 0) + i.qty;
  const day = new Date().setHours(0, 0, 0, 0);
  return {
    overview: {
      total: orders.length, fresh: orders.filter((o) => o.status === 'neu').length, today: orders.filter((o) => o.at >= day).length,
      byStatus: Object.fromEntries(STATUS.map((s) => [s, orders.filter((o) => o.status === s).length])),
      revenueOpen: sum(orders.filter((o) => ['neu', 'offen'].includes(o.status))), revenuePaid: sum(orders.filter((o) => ['bezahlt', 'versendet'].includes(o.status))),
      revenueAll: sum(live), products: Object.entries(byProduct).sort((a, b) => b[1] - a[1]).map(([name, qty]) => ({ name, qty })),
    },
    orders,
    catalog: catalog(true), defaults: { products: Object.fromEntries(PRODUCTS.map((p) => [p.id, { name: p.name, short: p.short, price: p.price, was: p.was ?? null }])) },
    shipping: shippingList(), payments: { anfrage: S.payments.anfrage !== false, vorkasse: S.payments.vorkasse !== false, mollie: S.payments.mollie !== false, bankOk: bankOk(), mollieKey: mollieInfo().key, mollieTest: mollieInfo().test }, bank: S.bank,
  };
}

/** Alle Anfragen unter /api/verwaltung. sub: Pfad danach ('' | 'order/<nr>' | 'products' | 'settings'). Gibt [Status, Antwort] zurück. */
export function adminApi(method, sub, body, me) {
  if (!canShopAdmin(me)) return [403, { error: 'Die Verwaltung ist nur für Founder, Discord Manager und Management.' }];
  if (method === 'GET' && !sub) return [200, { name: me.displayName ?? me.id, ...adminView() }];
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  const om = sub.match(/^order\/(AY-\d{4}-\d{4,})$/);
  if (om) {
    const o = S.orders[om[1]];
    if (!o) return [404, { error: 'Bestellung nicht gefunden.' }];
    if (body.status !== undefined) {
      if (!STATUS.includes(body.status)) return [400, { error: 'Ungültiger Status.' }];
      if (body.status !== o.status) { o.status = body.status; o.history.push({ at: Date.now(), status: body.status, by: me.displayName ?? me.id }); }
    }
    if (body.note !== undefined) o.note = String(body.note).slice(0, 1000);
    save();
    return [200, { ok: true }];
  }
  if (sub === 'products') {
    const cat = catalog(true);
    for (const [id, v] of Object.entries(body.products ?? {})) {
      if (!cat.products.some((p) => p.id === id)) continue;
      const price = num(v.price, 0, 100_000), was = v.was === '' || v.was == null ? null : num(v.was, 0, 100_000);
      const name = txt(v.name, 60), short = txt(v.short, 120);
      if (price == null || (v.was !== '' && v.was != null && was == null) || !name) return [400, { error: 'Name und Preis prüfen: Preise sind Zahlen von 0 bis 100000.' }];
      S.products[id] = { name, short, price, was, active: v.active !== false };
    }
    for (const [group, store, src] of [['mounts', S.mounts, MOUNTS], ['extras', S.extras, EXTRAS]]) {
      for (const [k, v] of Object.entries(body[group] ?? {})) {
        if (!src[k]) continue;
        const price = num(v, 0, 100_000);
        if (price == null) return [400, { error: 'Preise sind Zahlen von 0 bis 100000.' }];
        store[k] = price;
      }
    }
    save();
    return [200, { ok: true }];
  }
  if (sub === 'settings') {
    for (const v of body.shipping ?? []) {
      const base = SHIPPING.find((s) => s.id === v.id);
      if (!base) continue;
      const price = num(v.price, 0, 1000), freeFrom = v.freeFrom === '' || v.freeFrom == null ? null : num(v.freeFrom, 0, 100_000);
      const label = txt(v.label, 60);
      if (price == null || (v.freeFrom !== '' && v.freeFrom != null && freeFrom == null) || !label) return [400, { error: 'Versand prüfen: Bezeichnung und Preise als Zahlen.' }];
      S.shipping[v.id] = { label, text: txt(v.text, 200), price, freeFrom, active: v.active !== false };
    }
    if (body.shipping && !shippingList().some((s) => s.active)) return [400, { error: 'Mindestens eine Versandart muss aktiv bleiben.' }];
    if (body.payments) { S.payments.anfrage = body.payments.anfrage !== false; S.payments.vorkasse = body.payments.vorkasse !== false; S.payments.mollie = body.payments.mollie !== false; }
    if (body.bank) {
      const iban = String(body.bank.iban ?? '').replace(/\s+/g, '').toUpperCase(), holder = txt(body.bank.holder, 80);
      if ((iban || holder) && (!holder || !ibanOk(iban))) return [400, { error: 'Bankdaten prüfen: Kontoinhaber und eine gültige IBAN.' }];
      S.bank = iban ? { holder, iban, bic: txt(body.bank.bic, 11).toUpperCase(), bank: txt(body.bank.bank, 60) } : {};
    }
    save();
    return [200, { ok: true }];
  }
  return [404, { error: 'Nicht gefunden' }];
}

export { ibanOk };
