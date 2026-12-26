// Systemmails (Bestellbestätigung u.a.) von einer Noreply-Adresse. Ohne NOREPLY_PASS bleibt das aus, nichts schlägt dadurch fehl.
// Versand über den SMTP-Server der Webmail (MAIL_SMTP_HOST), Postfach z.B. noreply@ayvo-home.eu beim Mail-Anbieter anlegen.
import nodemailer from 'nodemailer';

const USER = process.env.NOREPLY_USER || (process.env.DOMAIN ? `noreply@${process.env.DOMAIN}` : '');
const PASS = process.env.NOREPLY_PASS || '';
const HOST = process.env.MAIL_SMTP_HOST || process.env.MAIL_IMAP_HOST || '';
const PORT = Number(process.env.MAIL_SMTP_PORT || 465);
export const mailEnabled = () => !!(USER && PASS && HOST);

/** Vorübergehend: Mail-Server nicht erreichbar oder Antwort 4xx. Falsches Passwort und 5xx sind endgültig. */
export const temporary = (err) => err.code !== 'EAUTH' && (err.responseCode ? err.responseCode < 500
  : ['ECONNECTION', 'ESOCKET', 'ETIMEDOUT', 'EDNS', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENOTFOUND', 'EAI_AGAIN'].includes(err.code));

/**
 * Warteschlange: Kommt eine Mail wegen einer vorübergehenden Störung nicht raus, wird sie bis zu 48 Stunden lang erneut versucht
 * (nach 1, 2, 4 ... höchstens 30 Minuten). Solange etwas wartet, geht je Runde nur ein Versuch an den Server.
 */
// shortcut: nur im Speicher, ein Neustart des Bots leert sie. Auf Platte legen (verschlüsselt), wenn Mails einen Neustart überstehen müssen.
export function mailQueue(send, { max = 1000, ttl = 48 * 3_600_000, later = (fn, ms) => setTimeout(fn, ms).unref(), now = Date.now } = {}) {
  const waiting = []; // { mail, at }
  let fails = 0, timer = false; // timer: Runde geplant oder läuft gerade, nie zwei gleichzeitig
  const plan = () => { if (timer || !waiting.length) return; timer = true; later(() => drain().finally(() => { timer = false; plan(); }), Math.min(30, 2 ** Math.max(0, fails - 1)) * 60_000); };
  const keep = (item, err) => {
    if (waiting.length >= max) { console.error('[sysmail] Warteschlange voll, Mail verworfen'); return; }
    waiting.push(item); fails = Math.max(1, fails);
    console.error(`[sysmail] ${err.message}, ${waiting.length} Mail(s) warten auf den nächsten Versuch`);
    plan();
  };
  async function drain() {
    while (waiting.length) {
      const item = waiting[0];
      if (now() - item.at > ttl) { waiting.shift(); console.error('[sysmail] nach 48 Stunden aufgegeben'); continue; }
      try { await send(item.mail); waiting.shift(); fails = 0; console.log(`[sysmail] nachgeholt, noch ${waiting.length} in der Warteschlange`); } catch (err) {
        if (!temporary(err)) { waiting.shift(); console.error('[sysmail]', err.message); continue; }
        fails++; console.error(`[sysmail] ${err.message}, ${waiting.length} Mail(s) warten weiter`);
        break;
      }
    }
  }
  return { waiting, add: async (mail) => {
    const item = { mail, at: now() };
    if (waiting.length) return keep(item, new Error('Mail-Server noch gestört'));
    try { await send(mail); } catch (err) { if (temporary(err)) keep(item, err); else console.error('[sysmail]', err.message); }
  } };
}

let transport;
const smtp = () => (transport ??= nodemailer.createTransport({ host: HOST, port: PORT, secure: PORT === 465, auth: { user: USER, pass: PASS }, connectionTimeout: 15_000 }));
const queue = mailQueue((mail) => smtp().sendMail(mail));
/** Meldet sich beim Mail-Server an, ohne etwas zu senden. Gibt '' zurück, wenn der Versand geht, sonst den Grund für die Oberfläche. */
export async function mailProblem() {
  if (!mailEnabled()) return 'Der Mail-Versand ist nicht eingerichtet (NOREPLY_PASS).';
  try { await smtp().verify(); return ''; } catch (err) {
    console.error('[sysmail] Prüfung:', err.message);
    return err.code === 'EAUTH' ? 'Der Mail-Server lehnt die Anmeldung ab. Bitte das Passwort des Noreply-Postfachs prüfen.' : 'Der Mail-Server ist gerade nicht erreichbar. Es wurde nichts gesendet, versuch es später noch einmal.';
  }
}
/** Schickt sofort und wirft bei Fehlern. Für Codes: Sie gelten nur kurz, ein späterer Versuch aus der Warteschlange nützt nichts. */
export async function sendNow({ to, subject, text, html }) {
  if (!mailEnabled()) throw new Error('Mail-Versand nicht eingerichtet');
  await smtp().sendMail({ from: `Ayvo <${USER}>`, to, subject, text, ...(html ? { html } : {}), headers: { 'Auto-Submitted': 'auto-generated' } });
}
/** Schickt eine Textmail. Gibt nichts zurück und wirft nie: Fehler landen nur in der Konsole, bei Störungen wird es später erneut versucht. */
export function sendSystemMail({ to, subject, text, html, headers = {} }) {
  if (!mailEnabled()) return;
  queue.add({ from: `Ayvo <${USER}>`, to, subject, text, ...(html ? { html } : {}), headers: { 'Auto-Submitted': 'auto-generated', ...headers } });
}
