// Systemmails (Bestellbestätigung u.a.) von einer Noreply-Adresse. Ohne NOREPLY_PASS bleibt das aus, nichts schlägt dadurch fehl.
// Versand über den SMTP-Server der Webmail (MAIL_SMTP_HOST), Postfach z.B. noreply@ayvo-home.eu beim Mail-Anbieter anlegen.
import nodemailer from 'nodemailer';

const USER = process.env.NOREPLY_USER || (process.env.DOMAIN ? `noreply@${process.env.DOMAIN}` : '');
const PASS = process.env.NOREPLY_PASS || '';
const HOST = process.env.MAIL_SMTP_HOST || process.env.MAIL_IMAP_HOST || '';
const PORT = Number(process.env.MAIL_SMTP_PORT || 465);
export const mailEnabled = () => !!(USER && PASS && HOST);

let transport;
/** Schickt eine Textmail. Gibt nichts zurück und wirft nie: Fehler landen nur in der Konsole. */
export function sendSystemMail({ to, subject, text, html, headers = {} }) {
  if (!mailEnabled()) return;
  transport ??= nodemailer.createTransport({ host: HOST, port: PORT, secure: PORT === 465, auth: { user: USER, pass: PASS } });
  transport.sendMail({ from: `Ayvo <${USER}>`, to, subject, text, ...(html ? { html } : {}), headers: { 'Auto-Submitted': 'auto-generated', ...headers } })
    .catch((err) => console.error('[sysmail]', err.message));
}
