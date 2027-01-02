// Warteliste für Ayvo (Landingpage): Eintragen mit Bestätigungsmail (Double-Opt-In), Abmelden per Link, Zähler und Export fürs Team.
// Adressen liegen verschlüsselt in data/state.json (state.waitlist) und zusätzlich als Anhänge-Protokoll in data/warteliste.log,
// damit ein beschädigter Stand nie die Liste kostet. Ohne NOREPLY_PASS gibt es keine Mail: Einträge zählen dann sofort.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { limited, seal, unseal } from './mail.js';
import { mailEnabled, mailProblem, sendSystemMail } from './sysmail.js';
import { render } from './mailhtml.js';
import { save, state } from './ui.js';

const DIR = new URL('../data/', import.meta.url);

state.waitlist ??= {};
const W = state.waitlist;
W.entries ??= {};
const GOAL = Number(process.env.WAITLIST_GOAL) || 2000;
export const goal = () => W.goal || GOAL; // im Panel auf websites.<domain> änderbar
export function setGoal(n) { W.goal = n; save(); }

const secret = process.env.SHOP_SECRET || process.env.VAULT_SECRET || process.env.MAIL_SECRET;
const KEY = secret ? createHash('sha256').update(secret).digest() : null;
const EMAIL = /^[^\s@<>,;:"()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
const id = (email) => createHmac('sha256', KEY).update(email).digest('hex').slice(0, 32);
// Öffentliche Hauptadresse wie in web.js: team.<domain> -> <domain>
const base = () => { const u = (process.env.PUBLIC_URL || '').replace(/\/$/, ''); try { const h = new URL(u).hostname; return /^team\./.test(h) ? `https://${h.slice(5)}` : u; } catch { return u; } };

function log(line) { // Anhänge-Protokoll: nie überschrieben, nur ergänzt
  try { mkdirSync(DIR, { recursive: true }); appendFileSync(new URL('warteliste.log', DIR), `${JSON.stringify(line)}\n`); } catch (err) { console.error('[warteliste]', err.message); }
}
const open = (e) => { try { return unseal(e.e, KEY); } catch { return ''; } };
const nameOf = (e) => { try { return e.n ? unseal(e.n, KEY) : ''; } catch { return ''; } };

/** Bestätigungsmail (Double-Opt-In). again: zweiter Versand über die Verwaltung, mit einem Satz zum Grund. */
function confirmMail(to, name, tok, again = false) {
  const hi = `Hallo${name ? ` ${name}` : ''},\n\n${again ? 'unsere erste Mail ist vielleicht nicht bei dir angekommen, deshalb schicken wir dir den Link noch einmal. ' : ''}`;
  const who = `${again ? 'Jemand' : 'jemand'} hat diese Adresse auf die Warteliste von Ayvo gesetzt. Wenn du das warst, bestätige es mit`;
  const yes = `${base()}/warteliste/bestaetigen?t=${tok}`, no = `${base()}/warteliste/abmelden?t=${tok}`;
  return {
    to, subject: 'Bitte bestätige deinen Eintrag auf der Ayvo-Warteliste',
    text: `${hi}${who} diesem Link:\n\n${yes}\n\nDanach melden wir uns, wenn Ayvo startet, und gelegentlich mit Neuigkeiten (Newsletter). Wenn du es nicht warst, ignoriere diese Mail, dann passiert nichts. Austragen kannst du dich jederzeit hier:\n\n${no}\n\nAyvo`,
    html: render({ title: 'Fast geschafft.', site: base(), preheader: 'Bestätige deinen Eintrag mit einem Klick.',
      text: `${hi}${who} einem Klick.\n\n[Eintrag bestätigen](${yes})\n\nDanach melden wir uns, wenn Ayvo startet, und gelegentlich mit **Neuigkeiten** (Newsletter). Wenn du es nicht warst, ignoriere diese Mail, dann passiert nichts.`,
      reason: 'Du bekommst diese Mail, weil jemand diese Adresse auf die Ayvo-Warteliste gesetzt hat.', unsubscribe: no }),
  };
}

/** Trägt eine Adresse ein. Gibt [Status, Antwort] zurück. Dieselbe Adresse zweimal ist kein Fehler. */
export function join(body, ip, now = Date.now()) {
  if (body?.website) return [200, { status: 'pending' }]; // Köderfeld: Bots füllen es, Menschen sehen es nicht
  if (limited(`wl:${ip}`, 6, 60 * 60_000) || limited('wl:all', 600, 60 * 60_000)) return [429, { error: 'Zu viele Versuche. Bitte versuche es später noch einmal.' }];
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (email.length > 160 || !EMAIL.test(email)) return [400, { error: 'Diese E-Mail-Adresse sieht nicht richtig aus.' }];
  const name = String(body?.name ?? '').trim().replace(/\s+/g, ' ');
  if (name && !/^\p{L}[\p{L} '.-]{0,39}$/u.test(name)) return [400, { error: 'Bitte gib nur deinen Vornamen an (Buchstaben, höchstens 40 Zeichen).' }];
  if (body?.consent !== true) return [400, { error: 'Bitte stimme der Information per E-Mail zu.' }];
  if (!KEY) return [503, { error: 'Die Warteliste ist gerade nicht verfügbar.' }];
  const key = id(email);
  const old = W.entries[key];
  if (old?.ok) return [200, { status: 'already' }];
  const mail = mailEnabled();
  const entry = old ?? { e: seal(email, KEY), n: name ? seal(name, KEY) : '', at: now, tok: randomBytes(18).toString('hex'), ok: mail ? null : now, mail: 0 };
  if (old && name && !old.ok) entry.n = seal(name, KEY); // erneuter Versuch mit Vornamen ergänzt den Eintrag
  if (mail && now - entry.mail > 10 * 60_000) { // Bestätigungsmail, höchstens alle 10 Minuten je Adresse
    entry.mail = now;
    sendSystemMail(confirmMail(email, name, entry.tok));
  }
  W.entries[key] = entry;
  save();
  log({ t: now, k: key, e: entry.e, tok: entry.tok, ok: entry.ok });
  return [200, { status: mail ? 'pending' : 'ok' }];
}

const byToken = (t) => Object.entries(W.entries).find(([, e]) => e.tok === t && /^[0-9a-f]{36}$/.test(String(t)));

/** Bestätigungslink: gibt true zurück, wenn die Adresse jetzt oder schon vorher bestätigt war. */
export function confirm(token, now = Date.now()) {
  const hit = byToken(token);
  if (!hit) return false;
  if (!hit[1].ok) { hit[1].ok = now; save(); log({ t: now, k: hit[0], confirmed: true }); }
  return true;
}

/** Abmeldelink: löscht den Eintrag. */
export function leave(token, now = Date.now()) {
  const hit = byToken(token);
  if (!hit) return false;
  delete W.entries[hit[0]];
  save();
  log({ t: now, k: hit[0], left: true });
  return true;
}

const confirmed = () => Object.values(W.entries).filter((e) => e.ok);
/** Öffentlich: Zahl bestätigter Einträge und Ziel. */
export const publicCount = () => ({ count: confirmed().length, goal: goal() });

/** Team: Zahlen, letzte 14 Tage je Tag. */
export function adminStats(now = Date.now()) {
  const list = confirmed();
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(now - (13 - i) * 864e5); return { day: d.toISOString().slice(0, 10), n: 0 }; });
  for (const e of list) { const d = days.find((x) => x.day === new Date(e.ok).toISOString().slice(0, 10)); if (d) d.n++; }
  return { count: list.length, pending: Object.keys(W.entries).length - list.length, resend: due(now).length, goal: goal(), days, mail: mailEnabled(), sent: (W.sent ?? []).slice(-10).reverse() };
}

// Die Adressen kommen von außen: = + - @ am Anfang entschärfen, damit Excel daraus nie eine Formel macht
export const csvZelle = (v) => { const s = String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&"); return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** Export für die Verwaltung: nur bestätigte Adressen, neueste zuletzt. */
export function csv() {
  const rows = confirmed().sort((a, b) => a.ok - b.ok).map((e) => `${csvZelle(open(e))};${csvZelle(nameOf(e))};${new Date(e.ok).toISOString()}`);
  return `E-Mail;Vorname;Bestätigt am\n${rows.join('\n')}\n`;
}

// ---------- Newsletter: Team schreibt, Versand an alle bestätigten Adressen (Abmeldelink in jeder Mail) ----------
W.sent ??= [];
let sending = false;
const tokenOf = (e) => e.tok;
const footer = (e) => `\n\n--\nDu erhältst diese Mail, weil du dich auf die Ayvo-Warteliste eingetragen hast.\nAbmelden: ${base()}/warteliste/abmelden?t=${tokenOf(e)}\n`;

/** Newsletter als HTML-Mail: Betreff als große Überschrift, {vorname} wird eingesetzt (ohne Vornamen entfällt es samt Leerzeichen). */
const mailFor = (subject, text, first, unsubscribe) => render({
  title: subject, site: base(), preheader: text.replace(/[#*\[\]()\n]+/g, ' ').replace(/ ?\{vorname\}/gi, first ? ` ${first}` : '').trim().slice(0, 110),
  text: first ? text.replace(/\{vorname\}/gi, first) : text.replace(/ ?\{vorname\}/gi, ''),
  reason: 'Du bekommst diese Mail, weil du dich auf die Ayvo-Warteliste eingetragen hast.', unsubscribe,
});

/** Vorschau für die Verwaltung: so sieht die Mail aus, mit dem Vornamen „Max“. */
export const previewHtml = (subject, text) => mailFor(String(subject || 'Betreff').slice(0, 140), String(text ?? '').slice(0, 8000), 'Max', `${base()}/warteliste/abmelden`);

/** Newsletter senden. body: { subject, text, testTo? }. Mit testTo geht die Mail nur dorthin, sonst an alle bestätigten. Gibt [Status, Antwort] zurück. */
export function sendNewsletter(body, by = '') {
  if (!mailEnabled()) return [400, { error: 'Der Mail-Versand ist nicht eingerichtet (NOREPLY_PASS).' }];
  const subject = String(body?.subject ?? '').trim(), text = String(body?.text ?? '').trim();
  if (subject.length < 3 || subject.length > 140) return [400, { error: 'Bitte gib einen Betreff an (3 bis 140 Zeichen).' }];
  if (text.length < 20 || text.length > 8000) return [400, { error: 'Der Text ist zu kurz oder zu lang (20 bis 8000 Zeichen).' }];
  if (/[\r\n]/.test(subject)) return [400, { error: 'Der Betreff darf keinen Zeilenumbruch haben.' }];
  const test = String(body?.testTo ?? '').trim();
  if (test) {
    if (!EMAIL.test(test)) return [400, { error: 'Die Testadresse sieht nicht richtig aus.' }];
    sendSystemMail({ to: test, subject: `[Test] ${subject}`, text: `${text.replace(/ ?\{vorname\}/gi, ' Max')}\n\n--\n(Testmail: Hier steht in der echten Mail der Abmeldelink.)\n`, html: mailFor(subject, text, 'Max', `${base()}/warteliste/abmelden`) });
    return [200, { sent: 1, test: true }];
  }
  if (sending) return [409, { error: 'Es läuft schon ein Versand. Bitte warte, bis er fertig ist.' }];
  const list = Object.values(W.entries).filter((e) => e.ok);
  if (!list.length) return [400, { error: 'Es gibt noch keine bestätigten Adressen.' }];
  sending = true;
  const rec = { at: Date.now(), subject, n: list.length, by: String(by).slice(0, 60) };
  W.sent.push(rec); save();
  (async () => { // gemächlich, damit der Mail-Server nicht drosselt: etwa 3 Mails pro Sekunde
    try {
      for (const e of list) {
        const to = open(e);
        const first = nameOf(e); // {vorname} im Text: ohne Vornamen entfällt der Platzhalter samt Leerzeichen davor
        const personal = first ? text.replace(/\{vorname\}/gi, first) : text.replace(/ ?\{vorname\}/gi, '');
        if (to) sendSystemMail({ to, subject, text: personal + footer(e), html: mailFor(subject, text, first, `${base()}/warteliste/abmelden?t=${tokenOf(e)}`), headers: { 'List-Unsubscribe': `<${base()}/warteliste/abmelden?t=${tokenOf(e)}>` } });
        await new Promise((r) => setTimeout(r, 330));
      }
    } finally { sending = false; }
  })();
  return [200, { sent: list.length }];
}

// Bestätigungsmail erneut: frühestens eine Stunde nach der letzten Mail, höchstens zweimal je Adresse und dann mit einem Tag Abstand.
// Wer sich nicht eingetragen hat, soll nicht ständig Post bekommen.
const due = (now) => Object.entries(W.entries).filter(([, e]) => !e.ok && (e.re ?? 0) < 2 && now - e.mail > (e.re ? 24 : 1) * 3_600_000);
/** Schickt allen fälligen Unbestätigten die Bestätigungsmail noch einmal. Prüft vorher, ob der Mail-Server erreichbar ist. Gibt [Status, Antwort] zurück. */
export async function resendConfirm({ now = Date.now, send = sendSystemMail, problem = mailProblem, gap = 330 } = {}) {
  if (sending) return [409, { error: 'Es läuft schon ein Versand. Bitte warte, bis er fertig ist.' }];
  sending = true;
  let list = [];
  try {
    const why = await problem();
    if (why) return [503, { error: why }];
    list = due(now());
    if (!list.length) return [400, { error: 'Gerade ist niemand fällig.' }];
    (async () => {
      try {
        for (const [key, e] of list) {
          if (W.entries[key] !== e || e.ok) continue; // inzwischen bestätigt oder ausgetragen
          e.mail = now(); e.re = (e.re ?? 0) + 1; save();
          const to = open(e);
          if (to) send(confirmMail(to, nameOf(e), e.tok, true));
          await new Promise((r) => setTimeout(r, gap));
        }
      } catch (err) { console.error('[warteliste]', err.message); } finally { sending = false; }
    })();
    return [200, { sent: list.length }];
  } finally { if (!list.length) sending = false; }
}

/** Letzte Newsletter für die Verwaltung. */
export const history = () => W.sent.slice(-10).reverse();
