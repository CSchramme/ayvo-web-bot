// Verbindung zu Shop und Marketplace (ayvohome/ayvo-shop und ayvohome/ayvo-marketplace, eigene Container): Jede Anfrage ist mit einem Ed25519-Schlüssel unterschrieben.
// Der geheime Teil liegt nur in data/websites-schluessel.pem, die Seiten kennen nur den öffentlichen (AYVO_PANEL_KEY). Gegenstück: src/zentrale.js in beiden Repositories.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const SITES = {
  shop: { name: 'Der Shop', base: () => process.env.SHOP_INTERNAL_URL || 'http://shop:3000', prefix: '/api/team' },
  marketplace: { name: 'Der Marketplace', base: () => process.env.MARKETPLACE_INTERNAL_URL || 'http://ayvo-site-marketplace:3000', prefix: '/api/panel' },
};
const DIR = new URL('../data/', import.meta.url), FILE = new URL('websites-schluessel.pem', DIR);
let key;
function secret() {
  if (key) return key;
  if (!existsSync(FILE)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(FILE, generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  }
  return (key = createPrivateKey(readFileSync(FILE)));
}
export const publicKey = () => createPublicKey(secret()).export({ format: 'jwk' }).x;
/** Name im Protokoll der Seite: dort sind nur a-z, 0-9, Punkt, Strich und Unterstrich erlaubt, 3 bis 30 Zeichen. */
export const userOf = (m) => { const n = String(m.user?.username ?? '').toLowerCase().replace(/[^a-z0-9._-]/g, ''); return n.length >= 3 ? n.slice(0, 30) : `id${m.id}`; };

/** Kopfzeilen mit Unterschrift, gültig 60 Sekunden, einmal, nur für diese Adresse und diesen Inhalt. */
export function signed(site, method, path, body, user, { k = secret(), now = Date.now() } = {}) {
  const nonce = randomBytes(18).toString('base64url');
  const text = ['ayvo-panel-v1', site, method, path, now, nonce, user, createHash('sha256').update(body).digest('hex')].join('\n');
  return { 'Content-Type': 'application/json', 'x-ayvo-zeit': String(now), 'x-ayvo-nonce': nonce, 'x-ayvo-nutzer': user, 'x-ayvo-signatur': sign(null, Buffer.from(text), k).toString('base64url') };
}
/** Anfrage an die Schnittstelle einer Seite. data: Objekt (als JSON) oder Buffer (Datei). Wirft mit status und verständlichem Text. */
async function ask(site, m, method, path, data) {
  const { name, base, prefix } = SITES[site], p = prefix + path, body = Buffer.isBuffer(data) ? data : data === undefined ? '' : JSON.stringify(data);
  let r;
  try { r = await fetch(base().replace(/\/$/, '') + p, { method, headers: signed(site, method, p, body, userOf(m)), body: body.length ? body : undefined, redirect: 'error', signal: AbortSignal.timeout(15_000) }); } catch { throw Object.assign(new Error(`${name} antwortet gerade nicht.`), { status: 502, link: 'aus' }); }
  const out = await r.json().catch(() => null);
  if (r.ok && out) return out;
  if (r.status === 401) throw Object.assign(new Error(`${name} kennt den Schlüssel dieses Panels noch nicht.`), { status: 502, link: 'schluessel' });
  throw Object.assign(new Error(out?.error || `${name} hat die Anfrage abgelehnt.`), { status: r.status >= 400 && r.status < 500 ? r.status : 502 });
}
export const shop = (...a) => ask('shop', ...a);
export const market = (...a) => ask('marketplace', ...a);
