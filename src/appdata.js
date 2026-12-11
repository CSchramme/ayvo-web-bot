// Live-Daten der Ayvo-App und Geräteverwaltung.
// Die App und die Geräte melden sich mit APP_API_KEY (.env) über /api/app/... (siehe README, Abschnitt App-Schnittstelle).
// Das Team sieht im Panel unter „App“: Live-Nutzer, Versionen, Abstürze, KI-Antworten, Sicherheitschecks und alle Geräte.
// Es werden keine personenbezogenen Daten gespeichert: Installationen haben eine zufällige ID der App, Geräte nur ihre Seriennummer.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { save, state } from './ui.js';

state.app ??= {};
const A = state.app;
A.live ??= {};     // Installations-ID -> { at, version, platform }
A.days ??= {};     // 'JJJJ-MM-TT' -> { crash, error, ai, aiErr, security, securityFail }
A.events ??= [];   // letzte Abstürze, Fehler und fehlgeschlagene Sicherheitschecks
A.security ??= null; // letzter Sicherheitscheck { at, ok, message, version }
A.devices ??= {};  // Seriennummer -> { serial, model, version, firstSeen, lastSeen, warrantyUntil, note, commands: [...] }

const LIVE_MS = 5 * 60_000; // Heartbeat jünger als 5 Minuten = live
const KEEP_DAYS = 60;
const MAX_EVENTS = 200;
export const WARRANTY_MONTHS = 24;
export const COMMANDS = { restart: 'Neustart', update: 'Software-Update', reset: 'Auf Werkseinstellungen zurücksetzen' };
const PLATFORMS = ['ios', 'android', 'web', 'windows', 'mac', 'linux', 'other'];
const EVENT_TYPES = ['crash', 'error', 'ai', 'security'];

const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const okId = (s, re) => typeof s === 'string' && re.test(s);
const SERIAL = /^[A-Za-z0-9-]{4,40}$/;
const VERSION = /^[0-9A-Za-z.+-]{1,24}$/;

/** Prüft den Schlüssel der App (Authorization: Bearer ...). Ohne APP_API_KEY ist die Schnittstelle aus. */
export function appAuth(req) {
  const key = process.env.APP_API_KEY?.trim();
  if (!key) return [503, { error: 'App-Schnittstelle nicht eingerichtet (APP_API_KEY fehlt).' }];
  const got = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(key);
  return got.length === want.length && timingSafeEqual(got, want) ? null : [401, { error: 'Falscher Schlüssel.' }];
}

function prune() {
  const now = Date.now();
  for (const [id, x] of Object.entries(A.live)) if (now - x.at > 24 * 3600e3) delete A.live[id]; // nur für „heute aktiv“
  const cut = day(now - KEEP_DAYS * 86400e3);
  for (const d of Object.keys(A.days)) if (d < cut) delete A.days[d];
  if (A.events.length > MAX_EVENTS) A.events.splice(0, A.events.length - MAX_EVENTS);
}
// Lebenszeichen und Events kommen bei vielen App-Nutzern mehrmals pro Sekunde. save() schreibt den ganzen Zustand neu
// und hält dabei den Bot an, darum hier höchstens einmal pro Minute. Bei einem Absturz fehlt schlimmstenfalls eine Minute Statistik.
let saveTimer = null;
const saveLater = () => { saveTimer ??= setTimeout(() => { saveTimer = null; prune(); save(); }, 60_000).unref(); };
const count = (k, n = 1) => { const d = (A.days[day()] ??= {}); d[k] = (d[k] ?? 0) + n; };
const device = (serial) => A.devices[serial.toUpperCase()];

/** Anfragen der App bzw. der Geräte. path ohne /api/app. Rückgabe [Status, Antwort]. */
export function appApi(method, path, b = {}) {
  if (method === 'POST' && path === '/heartbeat') {
    if (!okId(b.install, /^[A-Za-z0-9-]{8,64}$/)) return [400, { error: 'install fehlt oder ungültig.' }];
    A.live[b.install] = { at: Date.now(), version: okId(b.version, VERSION) ? b.version : '?', platform: PLATFORMS.includes(b.platform) ? b.platform : 'other' };
    saveLater();
    return [200, { ok: true }];
  }
  if (method === 'POST' && path === '/event') {
    if (!EVENT_TYPES.includes(b.type)) return [400, { error: `type muss ${EVENT_TYPES.join(', ')} sein.` }];
    const version = okId(b.version, VERSION) ? b.version : '?';
    const failed = b.ok === false;
    if (b.type === 'crash') count('crash');
    if (b.type === 'error') count('error');
    if (b.type === 'ai') { count('ai'); if (failed) count('aiErr'); }
    if (b.type === 'security') { count('security'); if (failed) count('securityFail'); A.security = { at: Date.now(), ok: !failed, message: clip(b.message, 300), version }; }
    if (b.type === 'crash' || b.type === 'error' || failed) A.events.push({ at: Date.now(), type: b.type, version, message: clip(b.message, 300) });
    if (A.events.length > MAX_EVENTS * 2) prune(); // Liste nicht bis zum nächsten Speichern unbegrenzt wachsen lassen
    saveLater();
    return [200, { ok: true }];
  }
  // Gerät meldet sich an (bei der Einrichtung) und danach regelmäßig mit seiner Software-Version
  if (method === 'POST' && path === '/device') {
    if (!okId(b.serial, SERIAL)) return [400, { error: 'serial fehlt oder ungültig (4 bis 40 Zeichen, Buchstaben, Ziffern, Bindestrich).' }];
    const serial = b.serial.toUpperCase();
    const now = Date.now();
    const d = (A.devices[serial] ??= { serial, model: '', version: '', firstSeen: now, warrantyUntil: addMonths(now, WARRANTY_MONTHS), note: '', commands: [] });
    Object.assign(d, { lastSeen: now, model: clip(b.model, 60) || d.model, version: okId(b.version, VERSION) ? b.version : d.version });
    save();
    return [200, { ok: true, pending: d.commands.filter((c) => c.status === 'pending').length }];
  }
  // Gerät holt offene Befehle ab und meldet danach das Ergebnis
  const cm = path.match(/^\/device\/([A-Za-z0-9-]{4,40})\/commands(?:\/([0-9a-f]{12}))?$/);
  if (cm) {
    const d = device(cm[1]);
    if (!d) return [404, { error: 'Gerät unbekannt. Zuerst POST /api/app/device.' }];
    d.lastSeen = Date.now();
    if (method === 'GET' && !cm[2]) {
      const list = d.commands.filter((c) => c.status === 'pending');
      for (const c of list) Object.assign(c, { status: 'sent', sentAt: Date.now() });
      save();
      return [200, { commands: list.map((c) => ({ id: c.id, type: c.type, version: c.version ?? null })) }];
    }
    if (method === 'POST' && cm[2]) {
      const c = d.commands.find((x) => x.id === cm[2]);
      if (!c) return [404, { error: 'Befehl unbekannt.' }];
      Object.assign(c, { status: b.ok === false ? 'failed' : 'done', doneAt: Date.now(), result: clip(b.message, 300) });
      if (b.ok !== false && c.type === 'update' && okId(b.version, VERSION)) d.version = b.version;
      save();
      return [200, { ok: true }];
    }
  }
  return [404, { error: 'Unbekannte Anfrage.' }];
}

function addMonths(t, n) { const d = new Date(t); d.setMonth(d.getMonth() + n); return d.getTime(); }

/** Übersicht fürs Panel. */
export function appStatus() {
  const now = Date.now();
  const all = Object.values(A.live);
  const live = all.filter((x) => now - x.at < LIVE_MS);
  const tally = (list, key) => { const m = new Map(); for (const x of list) m.set(x[key], (m.get(x[key]) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const days = [];
  for (let i = 13; i >= 0; i--) { const d = day(now - i * 86400e3); days.push({ day: d, ...A.days[d] }); }
  const sum = (k, n) => days.slice(-n).reduce((s, d) => s + (d[k] ?? 0), 0);
  return {
    configured: !!process.env.APP_API_KEY?.trim(),
    live: live.length, today: all.length,
    versions: tally(live.length ? live : all, 'version'), platforms: tally(live.length ? live : all, 'platform'),
    newest: all.map((x) => x.version).filter((v) => v !== '?').sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0] ?? null,
    last24: { crash: sum('crash', 1), error: sum('error', 1), ai: sum('ai', 1), aiErr: sum('aiErr', 1) },
    days, security: A.security,
    events: A.events.slice(-30).reverse(),
    devices: Object.keys(A.devices).length,
  };
}

const devView = (d) => ({ ...d, online: Date.now() - (d.lastSeen ?? 0) < 10 * 60_000, commands: d.commands.slice(-20).reverse() });

/** Geräte fürs Panel: Suche nach Seriennummer, Modell oder Version. */
export function deviceList(q = '') {
  const s = String(q).trim().toUpperCase();
  const list = Object.values(A.devices).filter((d) => !s || d.serial.includes(s) || d.model.toUpperCase().includes(s) || d.version.toUpperCase().includes(s))
    .sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0));
  return { total: Object.keys(A.devices).length, commands: COMMANDS, devices: list.slice(0, 100).map(devView) };
}

/** Aktionen im Panel. canCommand: darf Befehle an Geräte schicken. */
export function deviceAction(b, me, canCommand) {
  const serial = String(b.serial ?? '').trim().toUpperCase();
  if (b.action === 'add') {
    if (!SERIAL.test(serial)) return [400, { error: 'Seriennummer: 4 bis 40 Zeichen, Buchstaben, Ziffern und Bindestrich.' }];
    if (A.devices[serial]) return [409, { error: 'Dieses Gerät gibt es schon.' }];
    const now = Date.now();
    A.devices[serial] = { serial, model: clip(b.model, 60), version: okId(b.version, VERSION) ? b.version : '', firstSeen: now, lastSeen: null,
      warrantyUntil: addMonths(now, WARRANTY_MONTHS), note: '', commands: [], addedBy: me.displayName };
    save();
    return [200, devView(A.devices[serial])];
  }
  const d = A.devices[serial];
  if (!d) return [404, { error: 'Gerät nicht gefunden.' }];
  if (b.action === 'edit') {
    if (b.warrantyUntil !== undefined) {
      const t = Date.parse(b.warrantyUntil);
      if (Number.isNaN(t)) return [400, { error: 'Ungültiges Garantie-Datum.' }];
      d.warrantyUntil = t;
    }
    if (b.note !== undefined) d.note = clip(b.note, 500);
    if (b.model !== undefined) d.model = clip(b.model, 60);
    save();
    return [200, devView(d)];
  }
  if (b.action === 'command') {
    if (!canCommand) return [403, { error: 'Befehle an Geräte schicken nur Lead Developer und die Leitung.' }];
    if (!COMMANDS[b.type]) return [400, { error: 'Unbekannter Befehl.' }];
    if (b.type === 'update' && b.version && !okId(b.version, VERSION)) return [400, { error: 'Ungültige Version.' }];
    if (d.commands.some((c) => c.type === b.type && c.status === 'pending')) return [409, { error: 'Dieser Befehl wartet schon auf das Gerät.' }];
    d.commands.push({ id: randomBytes(6).toString('hex'), type: b.type, version: b.type === 'update' ? (b.version || null) : undefined, status: 'pending', at: Date.now(), by: me.displayName });
    if (d.commands.length > 50) d.commands.splice(0, d.commands.length - 50);
    save();
    return [200, devView(d)];
  }
  if (b.action === 'cancel') {
    const c = d.commands.find((x) => x.id === b.id && x.status === 'pending');
    if (!canCommand || !c) return [400, { error: 'Nur wartende Befehle lassen sich zurückziehen.' }];
    c.status = 'cancelled';
    save();
    return [200, devView(d)];
  }
  return [400, { error: 'Unbekannte Aktion.' }];
}
