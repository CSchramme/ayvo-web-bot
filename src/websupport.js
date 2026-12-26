// Online-Support: Kunden schreiben über die Website (/support), das Team antwortet im Discord-Ticket, jede Antwort geht als Mail an den Kunden.
// Antwortet der Kunde auf die Mail, holt der Bot die Antwort aus dem Support-Postfach (IMAP) und legt sie ins Ticket. Der Kunde braucht kein Discord.
// Postfach: SUPPORT_USER (Standard support@<DOMAIN>) und SUPPORT_PASS in der .env, Server wie die Webmail (MAIL_IMAP_HOST, MAIL_SMTP_HOST).
import { createHash, randomBytes } from 'node:crypto';
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';
import { limited, pause, paused, resume, seal, unseal } from './mail.js';
import { plainBody, render } from './mailhtml.js';
import { card, save, state } from './ui.js';

const USER = process.env.SUPPORT_USER || (process.env.DOMAIN ? `support@${process.env.DOMAIN}` : '');
const PASS = process.env.SUPPORT_PASS || '';
const IMAP = { host: process.env.MAIL_IMAP_HOST, port: Number(process.env.MAIL_IMAP_PORT || 993) };
const SMTP = { host: process.env.MAIL_SMTP_HOST || IMAP.host, port: Number(process.env.MAIL_SMTP_PORT || 465) };
const secret = process.env.SHOP_SECRET || process.env.VAULT_SECRET || process.env.MAIL_SECRET;
const KEY = secret ? createHash('sha256').update(secret).digest() : null;
export const supportMailEnabled = () => !!(USER && PASS && IMAP.host && KEY);

const EMAIL = /^[^\s@<>,;:"()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
const CATEGORIES = { general: 'Allgemeine Frage', tech: 'Technischer Support', bug: 'Fehler melden', shop: 'Shop und Bestellung' };
export const WEB_CATEGORIES = CATEGORIES;
const site = () => { const u = (process.env.PUBLIC_URL || '').replace(/\/$/, ''); try { const h = new URL(u).hostname; return /^team\./.test(h) ? `https://${h.slice(5)}` : u; } catch { return u; } };
const addr = (t) => { try { return unseal(t.web.e, KEY); } catch { return ''; } };

let transport;
const smtp = () => (transport ??= nodemailer.createTransport({ host: SMTP.host, port: SMTP.port, secure: SMTP.port === 465, auth: { user: USER, pass: PASS } }));

/** Mail an den Kunden. Antworten gehen an das Support-Postfach zurück. Gibt die Message-ID zurück oder wirft. */
async function mailTo(t, { subject, text, bodyHtml, title, preheader, last = false }) {
  const to = addr(t);
  if (!to) throw new Error('keine Adresse');
  const messageId = `<${randomBytes(12).toString('hex')}@${USER.split('@')[1]}>`;
  const refs = (t.web.ids ?? []).slice(-10);
  await smtp().sendMail({
    from: `Ayvo Support <${USER}>`, to, replyTo: USER, messageId,
    subject: `${subject} [#${t.num}]`,
    text: `${text}\n\n--\nAyvo Support · Ticket #${t.num}${last ? '' : '\nDu kannst direkt auf diese Mail antworten.'}`,
    html: render({ title, bodyHtml: bodyHtml ?? plainBody(text), preheader: preheader ?? text.replace(/\s+/g, ' ').slice(0, 110), site: site(),
      reason: `Ayvo Support · Ticket #${t.num}${last ? '' : '. Antworte einfach auf diese Mail.'}` }),
    ...(refs.length ? { inReplyTo: refs.at(-1), references: refs } : {}),
    headers: { 'Auto-Submitted': 'no', 'X-Ayvo-Ticket': t.num },
  });
  t.web.ids = [...refs, messageId]; save();
  return messageId;
}

/** Antwort des Teams an den Kunden (aus Discord oder Team-Panel). Interne Notizen beginnen mit //. Wirft nie. */
export async function mailReply(t, from, content) {
  const text = String(content ?? '').trim();
  if (!text || text.startsWith('//') || !supportMailEnabled()) return;
  const shown = text.replace(/<@!?\d{17,20}>/g, '@Team').replace(/<a?:\w+:\d+>/g, '').slice(0, 6000);
  try { await mailTo(t, { subject: `Re: ${t.subject}`, title: `Antwort von ${from}`, text: shown }); } catch (err) { console.error('[websupport] Antwortmail:', err.message); throw err; }
}

/** Ticket wurde geschlossen: kurze Mail an den Kunden. */
export async function mailClosed(t) {
  if (!supportMailEnabled()) return;
  try { await mailTo(t, { subject: `Erledigt: ${t.subject}`, title: 'Dein Anliegen ist abgeschlossen', last: true, text: `Wir haben dein Anliegen „${t.subject}“ abgeschlossen. Danke, dass du dich gemeldet hast.\n\nHast du noch eine Frage, schreib uns gern über ${site()}/support.` }); } catch (err) { console.error('[websupport] Abschlussmail:', err.message); }
}

/** Formular von der Website: prüft, legt das Ticket an und schickt die Eingangsbestätigung. Gibt [Status, Antwort] zurück. */
export async function submit(body, ip, guild, openWebThread) {
  if (body?.website) return [200, { ok: true }]; // Köderfeld
  if (!supportMailEnabled()) return [503, { error: 'Der Online-Support ist gerade nicht erreichbar. Du erreichst uns auf unserem Discord-Server.' }];
  const name = String(body?.name ?? '').trim().replace(/\s+/g, ' '), email = String(body?.email ?? '').trim().toLowerCase();
  const subject = String(body?.subject ?? '').trim().replace(/\s+/g, ' '), message = String(body?.message ?? '').trim(), cat = body?.category;
  if (name.length < 1 || name.length > 60) return [400, { error: 'Bitte gib deinen Namen an.' }];
  if (!EMAIL.test(email) || email.length > 160) return [400, { error: 'Diese E-Mail-Adresse sieht nicht richtig aus.' }];
  if (!CATEGORIES[cat]) return [400, { error: 'Bitte wähle eine Kategorie.' }];
  if (subject.length < 3 || subject.length > 120) return [400, { error: 'Der Betreff braucht 3 bis 120 Zeichen.' }];
  if (message.length < 10 || message.length > 4000) return [400, { error: 'Deine Nachricht braucht 10 bis 4000 Zeichen.' }];
  if (body?.consent !== true) return [400, { error: 'Bitte stimme der Verarbeitung deiner Angaben zu.' }];
  if (limited(`sup:${ip}`, 4, 60 * 60_000) || limited(`sup:${email}`, 4, 60 * 60_000) || limited('sup:all', 80, 60 * 60_000)) return [429, { error: 'Zu viele Anfragen. Bitte versuche es später noch einmal.' }];
  let ticket;
  try { ticket = await openWebThread(guild, { name, email: seal(email, KEY), category: cat, label: CATEGORIES[cat], subject, message }); } catch (err) { console.error('[websupport] Ticket:', err); return [500, { error: 'Das hat nicht geklappt. Bitte versuche es noch einmal.' }]; }
  mailTo(ticket, { subject: `Dein Anliegen ist angekommen: ${subject}`, title: 'Wir haben deine Nachricht', preheader: `Ticket #${ticket.num}`,
    text: `Hallo ${name},\n\ndanke für deine Nachricht. Sie ist als Ticket #${ticket.num} bei uns angekommen. Wir antworten dir hier per E-Mail, du kannst einfach auf die Mails antworten.\n\nDein Anliegen:\n${message.slice(0, 1500)}` })
    .catch((err) => console.error('[websupport] Eingangsbestätigung:', err.message));
  return [200, { ok: true, number: ticket.num }];
}

// ---------- Antworten des Kunden per Mail ----------
const AUTO = /^(bulk|junk|list|auto_reply)$/i;
export const clean = (text) => {
  const out = [];
  for (const line of String(text ?? '').replace(/\r/g, '').split('\n')) {
    if (/^(Am .+ schrieb|On .+ wrote|-{3,}\s*(Original|Ursprüngliche)|Von:|From:|Gesendet:|Sent:)/i.test(line.trim())) break; // ab hier beginnt das Zitat
    if (line.startsWith('>')) continue;
    out.push(line);
  }
  return out.join('\n').trim();
};

async function handle(client, parsed) {
  const from = parsed.from?.value?.[0]?.address?.toLowerCase() ?? '';
  if (!from || from === USER.toLowerCase()) return;
  const auto = String(parsed.headers.get('auto-submitted') ?? 'no').trim().toLowerCase();
  if (auto !== 'no' || AUTO.test(String(parsed.headers.get('precedence') ?? ''))) return; // Abwesenheitsnotizen und Co. beantworten wir nicht
  const tag = /\[#(\d{3,6})\]/.exec(parsed.subject ?? '');
  const refs = [parsed.inReplyTo, ...(parsed.references ?? [])].filter(Boolean);
  const hit = Object.entries(state.tickets).find(([, t]) => t.web && ((tag && t.num === tag[1]) || refs.some((r) => t.web.ids?.includes(r))));
  if (!hit) return;
  const [threadId, t] = hit;
  const byRef = refs.some((r) => t.web.ids?.includes(r));
  if (!byRef && from !== addr(t).toLowerCase()) return; // nur mit passender Absenderadresse oder echter Antwort auf unsere Mail
  const text = clean(parsed.text).slice(0, 3500);
  if (!text) return;
  if (t.closedAt) { // Ticket ist zu: der Kunde wird auf das Formular hingewiesen, im Ticket landet nichts
    if (!t.web.closedNote || Date.now() - t.web.closedNote > 86_400_000) { t.web.closedNote = Date.now(); save(); await mailTo(t, { subject: `Re: ${t.subject}`, title: 'Dieses Anliegen ist abgeschlossen', last: true, text: `Dein Ticket #${t.num} ist abgeschlossen. Für eine neue Frage nutze bitte ${site()}/support, dann kümmern wir uns gern.` }).catch(() => {}); }
    return;
  }
  const thread = await client.channels.fetch(threadId).catch(() => null);
  if (!thread) return;
  const files = (parsed.attachments ?? []).map((a) => a.filename).filter(Boolean).slice(0, 5);
  await thread.send(card({
    sections: [`**${t.userName}** · per E-Mail\n${text}${files.length ? `\n-# Anhänge (nicht übernommen): ${files.join(', ')}` : ''}`],
    mentions: { users: t.claimedBy ? [t.claimedBy] : [] },
  }));
  if (t.claimedBy) await thread.send({ content: `<@${t.claimedBy}> neue Antwort des Kunden`, allowedMentions: { users: [t.claimedBy] } }).catch(() => {});
}

let polling = false;
/** Neue Mails aus dem Support-Postfach ins passende Ticket holen. Läuft alle 60 Sekunden, nie doppelt. */
export async function pollInbox(client) {
  if (polling || !supportMailEnabled() || paused('server') || paused('support')) return;
  polling = true;
  const imap = new ImapFlow({ host: IMAP.host, port: IMAP.port, secure: IMAP.port === 993, auth: { user: USER, pass: PASS }, logger: false });
  try {
    await imap.connect();
    resume('server'); resume('support');
    const lock = await imap.getMailboxLock('INBOX');
    try {
      const uids = await imap.search({ seen: false }, { uid: true });
      for (const uid of uids.slice(0, 30)) {
        try {
          const msg = await imap.fetchOne(uid, { source: true }, { uid: true });
          await handle(client, await simpleParser(msg.source));
        } catch (err) { console.error('[websupport] Mail:', err.message); }
        await imap.messageFlagsAdd(uid, ['\\Seen'], { uid: true }).catch(() => {}); // auch bei Fehler als gelesen, sonst hängt dieselbe Mail jede Minute
      }
    } finally { lock.release(); }
  } catch (err) { console.error('[websupport] Postfach:', err.message); pause(err.authenticationFailed ? 'support' : 'server'); } finally { await imap.logout().catch(() => imap.close()); polling = false; }
}
export function startInbox(client) {
  if (!supportMailEnabled()) { console.log('Online-Support per Mail: aus, SUPPORT_PASS (und MAIL_IMAP_HOST) fehlt in der .env'); return; }
  console.log(`Online-Support per Mail: an (${USER})`);
  setInterval(() => pollInbox(client), 60_000).unref();
  setTimeout(() => pollInbox(client), 10_000).unref();
}
