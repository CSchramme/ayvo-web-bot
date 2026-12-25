import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { decodeEncryptionKey, env } from './env';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
/** Vergleich in konstanter Zeit, auch bei verschiedener Länge */
export const safeEqual = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function randomId(len = 20) {
  let s = '';
  while (s.length < len) for (const b of randomBytes(len * 2)) if (b < 252 && s.length < len) s += ALPHA[b % 36];
  return s;
}

// Passwörter: scrypt mit eigenem Salz, Parameter stehen im Hash.
const N = 32768, R = 8, P = 1;
const derive = (pw: string, salt: Buffer, n: number, r: number, p: number, len: number) => new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, len, { N: n, r, p, maxmem: 256 * n * r }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${(await derive(pw, salt, N, R, P, 32)).toString('base64')}`;
}
let dummy: Promise<string> | undefined;
/** Rechnet auch ohne Konto gleich lang, damit die Dauer nichts verrät. */
export async function verifyPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  const hash = stored ?? (await (dummy ??= hashPassword(randomToken())));
  const [kind, n, r, p, salt, key] = hash.split('$');
  if (kind !== 'scrypt' || !salt || !key) return false;
  const want = Buffer.from(key, 'base64');
  const got = await derive(pw, Buffer.from(salt, 'base64'), Number(n), Number(r), Number(p), want.length);
  return timingSafeEqual(got, want) && stored != null;
}

// Geheimnisse in der Datenbank: AES-256-GCM. Der Zweck ist mitgesichert, ein Wert lässt sich nicht an andere Stelle kopieren.
export type Purpose = 'mollie' | 'webhook' | 'totp';
export function encrypt(plain: string, purpose: Purpose): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', decodeEncryptionKey(env().ENCRYPTION_KEY)!, iv);
  c.setAAD(Buffer.from(`ayvo:${purpose}`));
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${body.toString('base64url')}`;
}
export function decrypt(value: string, purpose: Purpose): string {
  const [v, iv, tag, body] = value.split('.');
  if (v !== 'v1' || !iv || !tag || body === undefined) throw new Error('Unbekanntes Format eines verschlüsselten Werts');
  const d = createDecipheriv('aes-256-gcm', decodeEncryptionKey(env().ENCRYPTION_KEY)!, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  d.setAAD(Buffer.from(`ayvo:${purpose}`));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
}
/** Fingerabdruck eines Schlüssels, ohne ENCRYPTION_KEY nicht nachrechenbar */
export const fingerprint = (key: string) => createHmac('sha256', decodeEncryptionKey(env().ENCRYPTION_KEY)!).update(`fp:${key}`).digest('hex');

// TOTP nach RFC 6238 (SHA-1, 6 Stellen, 30 Sekunden), wie es alle Authenticator-Apps können
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret() { let s = ''; for (const b of randomBytes(32)) s += B32[b & 31]; return s; }
function b32decode(s: string) {
  let bits = 0, val = 0; const out: number[] = [];
  for (const ch of s) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; val &= (1 << bits) - 1; } }
  return Buffer.from(out);
}
export function totpAt(secret: string, step: number) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', b32decode(secret)).update(msg).digest();
  const o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export const totpStep = (now = Date.now()) => Math.floor(now / 30000);
/** Liefert den Zeitschritt des passenden Codes oder null. Ein Schritt Abweichung ist erlaubt. */
export function verifyTotp(secret: string, code: string, after: number | null = null): number | null {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  let hit: number | null = null;
  for (const d of [-1, 0, 1]) { const s = totpStep() + d; if (safeEqual(totpAt(secret, s), c) && (after === null || s > after)) hit = s; }
  return hit;
}
export function signWebhook(secret: string, body: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}
