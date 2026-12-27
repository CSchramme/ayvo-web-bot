// Anmeldung fürs Team mit E-Mail, Passwort und Code per Mail, zusätzlich zu Discord.
// Das Konto gehört immer zu einer Discord-ID: Die Rechte kommen weiter aus den Rollen und werden bei jeder Anfrage geprüft (web.js).
// Einrichten kann es nur, wer schon angemeldet ist. Passwörter liegen nur als scrypt-Hash vor, Codes nur im Speicher und nur als Prüfwert.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { limited } from './mail.js';
import { mailEnabled, sendNow, sendSystemMail } from './sysmail.js';
import { save, state } from './ui.js';

state.logins ??= {}; // discordId -> { email, hash, rev, at, last }
const L = state.logins;
const MIN = 60_000, TTL = 10 * MIN, TRIES = 5, MAX_PENDING = 5000;
const EMAIL = /^[^\s@<>,;:"()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
const fail = (status, error) => [status, { error }];
const sha = (v) => createHash('sha256').update(v).digest('hex');
const mailOf = (v) => String(v ?? '').trim().toLowerCase().slice(0, 254);
const byMail = (email) => Object.entries(L).find(([, a]) => a.email === email);

// ---------- Passwort ----------
const derive = promisify(scrypt), COST = { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${(await derive(pw.normalize('NFKC'), salt, 32, COST)).toString('base64')}`;
}
const DUMMY = `${randomBytes(16).toString('base64')}.${randomBytes(32).toString('base64')}`;
/** Rechnet auch ohne Konto gleich lange, sonst verrät die Dauer, welche Adressen es gibt. */
export async function checkPassword(pw, hash) {
  const [salt, want] = (hash ?? DUMMY).split('.').map((v) => Buffer.from(v, 'base64'));
  const got = await derive(String(pw ?? '').slice(0, 200).normalize('NFKC'), salt, 32, COST);
  return timingSafeEqual(got, want) && !!hash;
}
/** '' = in Ordnung, sonst der Grund. */
export function weak(pw, email = '') {
  if (typeof pw !== 'string' || pw.length < 12) return 'Das Passwort braucht mindestens 12 Zeichen.';
  if (pw.length > 200) return 'Das Passwort darf höchstens 200 Zeichen haben.';
  const low = pw.toLowerCase(), name = email.split('@')[0];
  if (new Set(low).size < 6 || /^(passwor[td]|ayvo|qwert[zy]|12345678)/.test(low) || (name.length > 3 && low.includes(name))) return 'Das Passwort ist zu leicht zu erraten. Nimm zum Beispiel vier zufällige Wörter.';
  return '';
}

// ---------- Codes ----------
const pending = new Map(); // Prüfwert des Tokens -> { kind, uid, code, exp, tries, ... }
function open(kind, uid, code, more = {}, now = Date.now()) {
  for (const [k, p] of pending) if (p.exp <= now || pending.size >= MAX_PENDING) pending.delete(k);
  const token = randomBytes(24).toString('hex');
  pending.set(sha(token), { kind, uid, code: code && sha(token + code), exp: now + TTL, tries: 0, ...more });
  return token;
}
/** Prüft einen Code. Gibt den Vorgang zurück oder eine fertige Fehlerantwort. Nach fünf falschen Versuchen ist er weg. */
function take(kind, token, code, now = Date.now()) {
  const id = sha(String(token ?? '')), p = pending.get(id);
  if (!p || p.kind !== kind || p.exp <= now) return { err: fail(410, 'Der Code ist abgelaufen. Fordere bitte einen neuen an.') };
  const ok = !!p.code && timingSafeEqual(Buffer.from(sha(token + String(code ?? '').replace(/\D/g, '').slice(0, 12))), Buffer.from(p.code));
  if (!ok) {
    if (++p.tries >= TRIES) { pending.delete(id); return { err: fail(410, 'Zu viele falsche Versuche. Fordere bitte einen neuen Code an.') }; }
    return { err: fail(400, 'Der Code stimmt nicht.') };
  }
  return { p, done: () => pending.delete(id) };
}
/** Vorgang zu einem Token ohne Code-Prüfung ansehen (für den letzten Schritt beim Einrichten). */
const peek = (kind, token, now = Date.now()) => { const p = pending.get(sha(String(token ?? ''))); return p && p.kind === kind && p.exp > now ? p : null; };
const dropPending = (token) => pending.delete(sha(String(token ?? '')));
const newCode = () => String(randomInt(1_000_000)).padStart(6, '0');
let deliver = sendNow; // im Selbsttest ausgetauscht
export const _setDeliver = (fn) => { deliver = fn ?? sendNow; };
const ready = () => deliver !== sendNow || mailEnabled();
const OFF = fail(503, 'Der Mail-Versand ist gerade nicht eingerichtet. Melde dich bitte mit Discord an.');
const MANY = fail(429, 'Zu viele Versuche. Warte bitte ein paar Minuten oder melde dich mit Discord an.');
async function mailCode(to, code, what) {
  try {
    await deliver({ to, subject: `Dein Ayvo-Code: ${code}`,
      text: `Hallo,\n\ndein Code ${what}: ${code}\n\nEr gilt 10 Minuten. Gib ihn niemandem weiter, auch nicht dem Ayvo-Team.\n\nDu hast das nicht angefordert? Dann gib den Code nicht ein und ändere dein Passwort.\n\nAyvo`,
      html: `<div style="font:16px/1.5 system-ui,sans-serif;color:#1d1d1f;max-width:440px"><p>Hallo,</p><p>dein Code ${what}:</p><p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:20px 0">${code}</p><p>Er gilt 10 Minuten. Gib ihn niemandem weiter, auch nicht dem Ayvo-Team.</p><p style="color:#6e6e73;font-size:14px">Du hast das nicht angefordert? Dann gib den Code nicht ein und ändere dein Passwort.</p><p>Ayvo</p></div>` });
    return true;
  } catch (err) { console.error('[konten] Code nicht gesendet:', err.message); return false; }
}
const note = (to, text) => sendSystemMail({ to, subject: 'Deine Ayvo-Anmeldung wurde geändert', text: `Hallo,\n\n${text}\n\nWarst du das nicht? Dann melde dich sofort beim Discord-Management.\n\nAyvo` });
const NOSEND = fail(502, 'Der Code konnte gerade nicht verschickt werden. Versuch es später noch einmal oder melde dich mit Discord an.');

// ---------- Anmelden ----------
/** Sitzungen aus dieser Anmeldung tragen rev. Neues Passwort oder Entfernen macht sie ungültig. */
export const revOk = (uid, rev) => L[uid]?.rev === rev;
export const revOf = (uid) => L[uid]?.rev;
/** Hat die Person ein Einmalpasswort offen, das sie noch ändern muss? */
export const mustChangeFor = (uid) => !!L[uid]?.mustChange;
/** Nach der Anmeldung mit Discord: Fehlt E-Mail und Passwort noch, fragt die Seite /konto danach. */
export const askSetup = (uid) => ready() && !L[uid];
/** Schritt 1: E-Mail und Passwort. Stimmen beide, geht ein Code raus. Gibt [Status, Antwort, Token] zurück. */
export async function login(b, ip) {
  if (!ready()) return OFF;
  const email = mailOf(b?.email);
  if (limited(`login:${ip}`, 20, 15 * MIN) || limited(`login:${sha(email)}`, 10, 15 * MIN)) return MANY;
  const hit = byMail(email);
  if (!(await checkPassword(b?.password, hit?.[1].hash))) return fail(401, 'E-Mail oder Passwort stimmt nicht.');
  if (limited(`code:${hit[0]}`, 6, 60 * MIN)) return MANY;
  const code = newCode();
  if (!(await mailCode(email, code, 'zum Anmelden'))) return NOSEND;
  return [200, { ok: true }, open('login', hit[0], code, { rev: hit[1].rev })];
}
/** Schritt 2: Code. Gibt { uid, rev } zurück oder { err }. */
export function loginCode(token, code) {
  const { p, err, done } = take('login', token, code);
  if (err) return { err };
  done();
  if (!revOk(p.uid, p.rev)) return { err: fail(410, 'Das Passwort wurde inzwischen geändert. Melde dich bitte neu an.') };
  L[p.uid].last = Date.now(); save();
  return { uid: p.uid, rev: p.rev };
}
/** Passwort vergessen: antwortet immer gleich, damit niemand herausfindet, welche Adressen es gibt. */
export function forgot(b, ip) {
  if (!ready()) return OFF;
  const email = mailOf(b?.email);
  if (!EMAIL.test(email)) return fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
  if (limited(`forgot:${ip}`, 8, 60 * MIN)) return MANY;
  const hit = byMail(email), send = hit && !limited(`code:${hit[0]}`, 6, 60 * MIN), code = send ? newCode() : '';
  if (send) mailCode(email, code, 'für ein neues Passwort'); // nicht abwarten, die Dauer würde das Konto verraten
  return [200, { ok: true }, open('reset', hit?.[0], code)];
}
export async function reset(token, b, ip) {
  if (limited(`reset:${ip}`, 30, 15 * MIN)) return { err: MANY };
  const { p, err, done } = take('reset', token, b?.code);
  if (err) return { err };
  const acc = L[p.uid];
  if (!acc) { done(); return { err: fail(410, 'Dieses Konto gibt es nicht mehr.') }; }
  const bad = weak(b?.password, acc.email); // Code bleibt gültig, das Passwort darf neu gewählt werden
  if (bad) return { err: fail(400, bad) };
  done();
  acc.hash = await hashPassword(b.password); acc.rev = randomBytes(8).toString('hex'); acc.last = Date.now(); delete acc.mustChange; save();
  note(acc.email, 'dein Passwort für die Ayvo-Panels wurde gerade neu gesetzt. Alle Geräte, die mit E-Mail angemeldet waren, sind abgemeldet.');
  return { uid: p.uid, rev: acc.rev };
}

// ---------- Einrichten (angemeldet) ----------
const view = (me) => { const a = L[me.id]; return { name: me.displayName, ready: ready(), email: a?.email ?? null, at: a?.at ?? null, last: a?.last ?? null, mustChange: !!a?.mustChange }; };
/** /api/konto: ansehen, einrichten, ändern, entfernen. Ändern und Entfernen brauchen das bisherige Passwort, eine offene Sitzung allein reicht nicht. */
export async function kontoApi(method, sub, b, me, token) {
  if (method === 'GET' && !sub) return [200, view(me)];
  if (method !== 'POST') return fail(405, 'Nicht erlaubt');
  const acc = L[me.id];
  if (sub === 'start') {
    if (!ready()) return fail(503, 'Der Mail-Versand ist nicht eingerichtet.');
    const email = mailOf(b?.email), bad = weak(b?.password, email);
    if (!EMAIL.test(email)) return fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
    if (bad) return fail(400, bad);
    if (limited(`konto:${me.id}`, 10, 15 * MIN)) return fail(429, 'Zu viele Versuche. Warte bitte ein paar Minuten.');
    if (acc && !(await checkPassword(b?.current, acc.hash))) return fail(403, 'Das bisherige Passwort stimmt nicht.');
    const hash = await hashPassword(b.password), code = newCode();
    if (!(await mailCode(email, code, 'zum Bestätigen deiner Adresse'))) return fail(502, 'Der Code konnte nicht verschickt werden. Prüf die Adresse oder versuch es später noch einmal.');
    return [200, { ok: true }, open('setup', me.id, code, { email, hash, rev: acc?.rev })];
  }
  if (sub === 'code') {
    const { p, err, done } = take('setup', token, b?.code);
    if (err) return err;
    if (p.uid !== me.id || p.rev !== acc?.rev) { done(); return fail(409, 'Bitte fang noch einmal von vorn an.'); }
    done();
    if (byMail(p.email) && byMail(p.email)[0] !== me.id) return fail(409, 'Diese Adresse gehört schon zu einem anderen Konto.');
    L[me.id] = { email: p.email, hash: p.hash, rev: randomBytes(8).toString('hex'), at: Date.now(), last: acc?.last ?? null }; save();
    if (acc) note(acc.email, `die Anmeldung mit E-Mail für die Ayvo-Panels wurde gerade geändert${acc.email === p.email ? '' : ', diese Adresse gilt dafür nicht mehr'}.`);
    return [200, view(me)];
  }
  if (sub === 'pflicht') { // Einmalpasswort beim ersten Anmelden durch ein eigenes ersetzen; die Adresse wurde beim Einrichten schon bestätigt
    if (!acc?.mustChange) return fail(400, 'Hier ist gerade kein Einmalpasswort zu ändern.');
    const bad = weak(b?.password, acc.email);
    if (bad) return fail(400, bad);
    if (await checkPassword(b?.password, acc.hash)) return fail(400, 'Bitte wähle ein anderes Passwort als das Einmalpasswort.');
    acc.hash = await hashPassword(b.password); acc.rev = randomBytes(8).toString('hex'); acc.last = Date.now(); delete acc.mustChange; save();
    note(acc.email, 'dein eigenes Passwort für die Ayvo-Panels ist jetzt gesetzt. Das Einmalpasswort gilt nicht mehr.');
    return [200, view(me)];
  }
  if (sub === 'entfernen') {
    if (!acc) return [200, view(me)];
    if (limited(`konto:${me.id}`, 10, 15 * MIN)) return fail(429, 'Zu viele Versuche. Warte bitte ein paar Minuten.');
    if (!(await checkPassword(b?.current, acc.hash))) return fail(403, 'Das bisherige Passwort stimmt nicht.');
    delete L[me.id]; save();
    note(acc.email, 'die Anmeldung mit E-Mail für die Ayvo-Panels wurde entfernt. Du meldest dich jetzt wieder mit Discord an.');
    return [200, view(me)];
  }
  return fail(404, 'Nicht gefunden');
}
// ---------- Zugang für andere einrichten (nur Founder und Discord Manager, Prüfung in web.js) ----------
// 1) start: Bestätigungscode an die Adresse der Zielperson. 2) code: den eingetroffenen Code eingeben. 3) setzen: Einmalpasswort vergeben, das die Person beim ersten Anmelden ändern muss.
export async function provisionApi(method, sub, b, me, guild, token) {
  if (method !== 'POST') return fail(405, 'Nicht erlaubt');
  if (!ready()) return fail(503, 'Der Mail-Versand ist nicht eingerichtet.');
  if (limited(`zugang:${me.id}`, 30, 15 * MIN)) return fail(429, 'Zu viele Versuche. Warte bitte ein paar Minuten.');
  if (sub === 'start') {
    const email = mailOf(b?.email), target = String(b?.userId ?? '');
    if (!/^\d{17,20}$/.test(target)) return fail(400, 'Bitte eine Person über ihre Discord-ID wählen.');
    if (!EMAIL.test(email)) return fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
    const m = await guild.members.fetch(target).catch(() => null);
    if (!m) return fail(404, 'Diese Person ist nicht auf dem Server.');
    const other = byMail(email);
    if (other && other[0] !== target) return fail(409, 'Diese Adresse gehört schon zu einem anderen Konto.');
    const code = newCode();
    if (!(await mailCode(email, code, 'zum Bestätigen der Adresse'))) return fail(502, 'Der Code konnte nicht verschickt werden. Prüf die Adresse.');
    return [200, { ok: true, name: m.displayName }, open('zugang', target, code, { email, by: me.id })];
  }
  if (sub === 'code') {
    const r = take('zugang', token, b?.code);
    if (r.err) return r.err;
    if (r.p.by !== me.id) { r.done(); return fail(409, 'Bitte fang noch einmal von vorn an.'); }
    r.p.ok = true; // bestätigt; der Token bleibt für den letzten Schritt gültig
    return [200, { ok: true, email: r.p.email }, token];
  }
  if (sub === 'setzen') {
    const p = peek('zugang', token);
    if (!p || p.by !== me.id || !p.ok) return fail(409, 'Bitte bestätige zuerst den Code.');
    const pw = String(b?.password ?? ''), bad = weak(pw, p.email);
    if (bad) return fail(400, bad);
    const m = await guild.members.fetch(p.uid).catch(() => null);
    if (!m) { dropPending(token); return fail(404, 'Diese Person ist nicht mehr auf dem Server.'); }
    const other = byMail(p.email);
    if (other && other[0] !== p.uid) { dropPending(token); return fail(409, 'Diese Adresse gehört schon zu einem anderen Konto.'); }
    L[p.uid] = { email: p.email, hash: await hashPassword(pw), rev: randomBytes(8).toString('hex'), at: Date.now(), last: null, mustChange: true }; save();
    dropPending(token);
    note(p.email, 'für dich wurde eine Anmeldung mit E-Mail für die Ayvo-Panels eingerichtet. Melde dich mit dieser Adresse und dem Einmalpasswort an, das du erhalten hast. Beim ersten Anmelden musst du ein eigenes Passwort setzen.');
    return [200, { ok: true, name: m.displayName, email: p.email }];
  }
  return fail(404, 'Nicht gefunden');
}
/** Wer nicht mehr im Team ist: Adresse und Passwort löschen. Ist Discord nur gestört, bleibt alles stehen. */
export async function tidyLogins(guild, inTeam) {
  for (const uid of Object.keys(L)) {
    const m = await guild.members.fetch(uid).catch((e) => (e.code === 10007 || e.code === 10013 ? null : undefined));
    if (m === null || (m && !inTeam(m))) { delete L[uid]; save(); }
  }
}
