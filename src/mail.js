// Webmail (mail.ayvo-home.eu): Die Postfächer liegen beim Mail-Anbieter (MAIL_IMAP_HOST/MAIL_SMTP_HOST), der Bot ist nur die Oberfläche.
// Admins (Founder, Discord Manager, Discord-Administratoren) hinterlegen Adresse und Passwort und weisen Konten Teammitgliedern zu.
// Jede Person sieht nur die Postfächer, die ihr zugewiesen sind, Admins sehen fremde Post nicht. Passwörter liegen mit MAIL_SECRET
// verschlüsselt in state.json und verlassen den Server nie.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { PermissionFlagsBits } from 'discord.js';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { MANAGER_ID, OWNER_ID } from './config.js';
import { teamRole } from './teamdata.js';
import { save, state } from './ui.js';

state.mail ??= { accounts: {} }; // id -> { address, name, user, pass: verschlüsselt, owners: [discordId], at }

const IMAP = { host: process.env.MAIL_IMAP_HOST, port: Number(process.env.MAIL_IMAP_PORT || 993) };
const SMTP = { host: process.env.MAIL_SMTP_HOST || IMAP.host, port: Number(process.env.MAIL_SMTP_PORT || 465) };
const KEY = process.env.MAIL_SECRET ? createHash('sha256').update(process.env.MAIL_SECRET).digest() : null;
const ready = () => Boolean(IMAP.host && KEY);
const NOT_READY = [503, { error: 'Die Webmail ist noch nicht eingerichtet (MAIL_IMAP_HOST und MAIL_SECRET in der .env).' }];

// ---------- Passwörter: AES-256-GCM ----------
export function seal(text, key = KEY) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}
export function unseal(sealed, key = KEY) {
  const [iv, tag, data] = sealed.split('.').map((b) => Buffer.from(b, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

// ---------- Rechte und Grenzen ----------
export const canMailAdmin = (m) => [OWNER_ID, MANAGER_ID].includes(m.id) || m.permissions.has(PermissionFlagsBits.Administrator);
/** Sieht den Reiter Mail im Panel: hat ein Postfach oder verwaltet die Konten. */
export const canMail = (m) => canMailAdmin(m) || mine(m).length > 0;
const mine = (m) => Object.entries(state.mail.accounts).filter(([, a]) => a.owners.includes(m.id));
const own = (m, id) => { const a = state.mail.accounts[id]; return a?.owners.includes(m.id) ? a : null; };

const hits = new Map(); // Schlüssel -> Zeitpunkte, nur im Speicher
/** true, wenn key in den letzten ms schon max-mal dran war (zählt den Aufruf mit). */
export function limited(key, max, ms, now = Date.now()) {
  const list = (hits.get(key) ?? []).filter((t) => now - t < ms);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}

const ADDRESS = /^[^\s@<>,;:"()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
/** "a@b.de, Name <c@d.de>" -> ['a@b.de', 'c@d.de'] oder null, wenn eine Adresse ungültig ist. */
export function addresses(raw) {
  const list = String(raw ?? '').split(/[,;]/).map((s) => s.trim()).filter(Boolean).map((s) => s.match(/<([^>]+)>$/)?.[1] ?? s);
  return list.every((a) => ADDRESS.test(a)) ? list : null;
}

// ---------- IMAP ----------
const BOXES = { inbox: ['\\Inbox', /^inbox$/i, 'INBOX'], sent: ['\\Sent', /^(inbox[./])?(sent|gesendet)/i, 'Sent'],
  drafts: ['\\Drafts', /^(inbox[./])?(drafts?|entw)/i, 'Drafts'], trash: ['\\Trash', /^(inbox[./])?(trash|papierkorb|deleted)/i, 'Trash'],
  spam: ['\\Junk', /^(inbox[./])?(junk|spam)/i, 'Junk'] };

// shortcut: eine neue IMAP-Verbindung pro Anfrage (je etwa 0,5 s). Verbindungen halten, wenn das spürbar bremst.
async function imap(acc, fn) {
  const client = new ImapFlow({ host: IMAP.host, port: IMAP.port, secure: IMAP.port === 993, auth: { user: acc.user, pass: unseal(acc.pass) }, logger: false });
  await client.connect();
  try { return await fn(client); } finally { await client.logout().catch(() => client.close()); }
}
/** Pfad des Ordners (Gesendet, Entwürfe ...) beim Anbieter, notfalls neu angelegt. */
async function boxPath(client, box) {
  const [flag, name, fallback] = BOXES[box];
  const list = await client.list();
  const found = list.find((f) => f.specialUse === flag) ?? list.find((f) => name.test(f.path));
  if (found) return found.path;
  await client.mailboxCreate(fallback).catch(() => {}); // imapflow ergänzt den Namespace (z.B. INBOX.) selbst
  return fallback;
}
const who = (list) => (list ?? []).map((a) => ({ name: a.name ?? '', address: a.address ?? '' }));

async function listBox(acc, box, page, q) {
  return imap(acc, async (client) => {
    const path = await boxPath(client, box);
    const lock = await client.getMailboxLock(path);
    let out;
    try {
      const PAGE = 50;
      const uids = ((await client.search(q ? { or: [{ subject: q }, { from: q }, { to: q }, { body: q }] } : { all: true }, { uid: true })) || []).sort((a, b) => a - b);
      const slice = uids.slice(Math.max(0, uids.length - PAGE * (page + 1)), uids.length - PAGE * page);
      const items = [];
      if (slice.length) {
        for await (const m of client.fetch(slice, { uid: true, envelope: true, flags: true, internalDate: true }, { uid: true })) {
          items.push({ uid: m.uid, subject: m.envelope.subject ?? '', from: who(m.envelope.from), to: who(m.envelope.to),
            date: +(m.envelope.date ?? m.internalDate), seen: m.flags.has('\\Seen') });
        }
      }
      out = { items: items.sort((a, b) => b.uid - a.uid), total: uids.length, more: uids.length > PAGE * (page + 1) };
    } finally { lock.release(); }
    if (box === 'inbox') out.unseen = (await client.status(path, { unseen: true })).unseen;
    return out;
  });
}
async function parsed(client, box, uid, seen = false) {
  const path = await boxPath(client, box);
  const lock = await client.getMailboxLock(path);
  try {
    const m = await client.fetchOne(uid, { source: true }, { uid: true });
    if (!m) return null;
    if (seen) await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
    return simpleParser(m.source);
  } finally { lock.release(); }
}
const readMail = (acc, box, uid) => imap(acc, async (client) => {
  const p = await parsed(client, box, uid, true);
  return p && { uid, subject: p.subject ?? '', from: who(p.from?.value), to: who(p.to?.value), cc: who(p.cc?.value), date: +(p.date ?? 0),
    text: p.text ?? '', html: Boolean(p.html), messageId: p.messageId ?? '', references: [p.references ?? []].flat().join(' '),
    attachments: p.attachments.map((a, i) => ({ i, name: a.filename ?? `Anhang-${i + 1}`, size: a.size })) };
});

/** Fertige Nachricht (Envelope + Rohtext) für SMTP und für die Kopie in Gesendet/Entwürfe. */
async function compose(acc, b) {
  const msg = { from: { name: acc.name, address: acc.address }, to: b.to, cc: b.cc || undefined, bcc: b.bcc || undefined,
    subject: b.subject, text: b.text, inReplyTo: b.inReplyTo || undefined, references: b.references || undefined };
  const mail = new MailComposer(msg).compile();
  return { envelope: mail.getEnvelope(), raw: await mail.build() };
}

// ---------- Schnittstelle ----------
/** GET: query als Objekt, POST: JSON-Body. sub ist der Pfad nach /api/mail. team: Teammitglieder für die Zuweisung. */
export async function mailApi(method, sub, b, me, team = []) {
  if (limited(`api:${me.id}`, 120, 60_000)) return [429, { error: 'Zu viele Anfragen. Bitte kurz warten.' }];
  const admin = canMailAdmin(me);
  if (method === 'GET' && sub === '') {
    return [200, { me: { name: me.displayName, avatar: me.displayAvatarURL({ size: 64 }) }, admin, ready: ready(),
      accounts: mine(me).map(([id, a]) => ({ id, address: a.address, name: a.name })) }];
  }
  if (method === 'GET' && sub === '/contacts') { // wie bei Teams: wer im Team welche Adresse hat
    const byId = new Map(team.map((t) => [t.id, t]));
    const people = new Map();
    for (const a of Object.values(state.mail.accounts)) {
      for (const id of a.owners) {
        const t = byId.get(id);
        if (!t) continue;
        if (!people.has(id)) people.set(id, { id, name: t.displayName, tag: t.user.username, avatar: t.displayAvatarURL({ size: 64 }), role: teamRole(t), me: id === me.id, addresses: [] });
        people.get(id).addresses.push({ address: a.address, name: a.name, shared: a.owners.length > 1 });
      }
    }
    return [200, { people: [...people.values()].sort((x, y) => x.name.localeCompare(y.name)) }];
  }
  if (sub.startsWith('/admin')) return admin ? adminApi(method, sub, b, team) : [403, { error: 'Mail-Konten verwalten nur Founder, Discord Manager und Admins.' }];
  if (!ready()) return NOT_READY;
  const acc = own(me, String(b.acc ?? ''));
  if (!acc) return [404, { error: 'Dieses Postfach ist dir nicht zugewiesen.' }];
  const box = BOXES[b.box] ? b.box : 'inbox';
  const uid = Number(b.uid);
  try {
    if (method === 'GET' && sub === '/list') return [200, await listBox(acc, box, Math.max(0, Math.min(1000, Number(b.page) || 0)), String(b.q ?? '').trim().slice(0, 100))];
    if (method === 'GET' && sub === '/read') {
      if (!Number.isInteger(uid) || uid < 1) return [400, { error: 'Ungültige Nachricht.' }];
      const m = await readMail(acc, box, uid);
      return m ? [200, m] : [404, { error: 'Diese Nachricht gibt es nicht mehr.' }];
    }
    if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
    if (sub === '/move') { // Als Spam melden (Posteingang -> Spam) oder „Kein Spam“ (zurück in den Posteingang)
      if (!Number.isInteger(uid) || uid < 1) return [400, { error: 'Ungültige Nachricht.' }];
      const to = b.to === 'spam' ? 'spam' : 'inbox';
      if (to === box) return [400, { error: 'Die Mail liegt schon dort.' }];
      await imap(acc, async (client) => {
        const [path, dest] = [await boxPath(client, box), await boxPath(client, to)];
        const lock = await client.getMailboxLock(path);
        try { await client.messageMove(uid, dest, { uid: true }); } finally { lock.release(); }
      });
      return [200, { ok: true }];
    }
    if (sub === '/delete') { // aus dem Papierkorb endgültig, sonst in den Papierkorb
      if (!Number.isInteger(uid) || uid < 1) return [400, { error: 'Ungültige Nachricht.' }];
      await imap(acc, async (client) => {
        const [path, trash] = [await boxPath(client, box), await boxPath(client, 'trash')];
        const lock = await client.getMailboxLock(path);
        try { await (path === trash ? client.messageDelete(uid, { uid: true }) : client.messageMove(uid, trash, { uid: true })); } finally { lock.release(); }
      });
      return [200, { ok: true }];
    }
    if (sub === '/send' || sub === '/draft') {
      const draft = sub === '/draft';
      const [to, cc, bcc] = [b.to, b.cc, b.bcc].map(addresses);
      if (!to || !cc || !bcc) return [400, { error: 'Eine Empfänger-Adresse ist ungültig.' }];
      if (!draft && !to.length) return [400, { error: 'Bitte mindestens einen Empfänger angeben.' }];
      if (to.length + cc.length + bcc.length > 20) return [400, { error: 'Höchstens 20 Empfänger pro Nachricht.' }];
      const subject = String(b.subject ?? '').slice(0, 300);
      const body = String(b.text ?? '').slice(0, 500_000);
      if (!draft && limited(`send:${me.id}`, 30, 3_600_000)) return [429, { error: 'Du hast in der letzten Stunde schon 30 Mails geschickt. Bitte später weiter.' }];
      const mail = await compose(acc, { to: to.join(', '), cc: cc.join(', '), bcc: bcc.join(', '), subject, text: body,
        inReplyTo: /^<[^<>\s]+>$/.test(b.inReplyTo ?? '') ? b.inReplyTo : '', references: String(b.references ?? '').slice(0, 2000) });
      if (!draft) {
        await nodemailer.createTransport({ host: SMTP.host, port: SMTP.port, secure: SMTP.port === 465, auth: { user: acc.user, pass: unseal(acc.pass) }, logger: false })
          .sendMail({ envelope: mail.envelope, raw: mail.raw });
      }
      // Kopie in Gesendet bzw. Entwürfe (der Anbieter legt sie nicht selbst ab), alter Entwurf fällt weg
      const out = await imap(acc, async (client) => {
        const saved = await client.append(await boxPath(client, draft ? 'drafts' : 'sent'), mail.raw, draft ? ['\\Seen', '\\Draft'] : ['\\Seen']);
        const old = Number(b.draftUid);
        if (Number.isInteger(old) && old > 0) {
          const lock = await client.getMailboxLock(await boxPath(client, 'drafts'));
          try { await client.messageDelete(old, { uid: true }); } finally { lock.release(); }
        }
        return saved;
      });
      return [200, { ok: true, uid: draft ? out?.uid ?? null : undefined }];
    }
    return [404, { error: 'Nicht gefunden' }];
  } catch (err) { return failed(err); }
}

/** Fehler des Mail-Servers ohne Zugangsdaten melden und loggen. */
function failed(err) {
  console.error(`Mail: ${err.code ?? ''} ${err.responseText ?? err.response ?? err.message}`.slice(0, 300));
  if (err.authenticationFailed || err.code === 'EAUTH') return [502, { error: 'Der Mail-Server lehnt die Anmeldung ab. Passwort beim Admin prüfen lassen.' }];
  return [502, { error: 'Der Mail-Server antwortet gerade nicht. Bitte später erneut versuchen.' }];
}

async function adminApi(method, sub, b, team) {
  const view = () => [200, { ready: ready(), host: IMAP.host ?? null,
    accounts: Object.entries(state.mail.accounts).map(([id, a]) => ({ id, address: a.address, name: a.name, user: a.user, owners: a.owners }))
      .sort((x, y) => x.address.localeCompare(y.address)),
    people: team.map((m) => ({ id: m.id, name: m.displayName, tag: m.user.username, avatar: m.displayAvatarURL({ size: 64 }) })) }];
  if (method === 'GET' && sub === '/admin') return view();
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  if (sub === '/admin/delete') { // nur hier entfernen, das Postfach beim Anbieter bleibt
    if (!state.mail.accounts[b.id]) return [404, { error: 'Konto nicht gefunden.' }];
    delete state.mail.accounts[b.id];
    save();
    return view();
  }
  if (sub !== '/admin') return [404, { error: 'Nicht gefunden' }];
  if (!ready()) return NOT_READY;
  const old = b.id ? state.mail.accounts[b.id] : null;
  if (b.id && !old) return [404, { error: 'Konto nicht gefunden.' }];
  const address = String(b.address ?? '').trim().toLowerCase();
  if (!ADDRESS.test(address)) return [400, { error: 'Bitte eine gültige Adresse wie vorname@ayvo-home.eu angeben.' }];
  if (Object.entries(state.mail.accounts).some(([id, a]) => a.address === address && id !== b.id)) return [400, { error: 'Diese Adresse ist schon angelegt.' }];
  const owners = [...new Set((Array.isArray(b.owners) ? b.owners : []).map(String))];
  if (owners.length > 20 || owners.some((id) => !/^\d{17,20}$/.test(id))) return [400, { error: 'Ungültige Zuweisung.' }];
  const pass = String(b.pass ?? '');
  if (!old && !pass) return [400, { error: 'Bitte das Passwort des Postfachs angeben.' }];
  if (pass.length > 200) return [400, { error: 'Passwort zu lang.' }];
  const acc = { address, name: String(b.name ?? '').trim().slice(0, 80), user: String(b.user ?? '').trim().slice(0, 120) || address,
    pass: pass ? seal(pass) : old.pass, owners, at: old?.at ?? Date.now() };
  // Neue Zugangsdaten erst prüfen, dann speichern
  if (!old || pass || acc.user !== old.user) {
    try { await imap(acc, async () => {}); } catch (err) { return failed(err); }
  }
  state.mail.accounts[b.id || randomBytes(6).toString('hex')] = acc;
  save();
  return view();
}

// ---------- Pause bei Störungen ----------
// Weist der Mail-Server uns ab, fragt der Bot immer seltener nach (2, 4, 8 ... höchstens 30 Minuten). Ständiges Anklopfen und falsche
// Passwörter im Minutentakt führen beim Anbieter sonst zu einer Sperre. Schlüssel: 'server' (nicht erreichbar) oder das Konto (Passwort falsch).
const pauses = new Map(); // Schlüssel -> { n, until }
export const paused = (key, now = Date.now()) => (pauses.get(key)?.until ?? 0) > now;
export function pause(key, now = Date.now()) {
  const n = Math.min(5, (pauses.get(key)?.n ?? 0) + 1);
  pauses.set(key, { n, until: now + Math.min(30, 2 ** n) * 60_000 - 5_000 });
}
export const resume = (key) => pauses.delete(key);

// ---------- Neue Mails für die Benachrichtigungen ----------
// shortcut: Feed nur im Speicher und Abruf jede Minute; nach einem Neustart meldet er nur, was danach ankommt. IMAP IDLE, wenn es schneller gehen soll.
const FEED = []; // { key, at, owners, title, body, q }
const lastUid = {}; // Konto -> höchste bekannte UID im Posteingang
/** Neue Mails seit dem letzten Abruf merken (beim ersten Abruf je Konto nur den Stand). */
export async function pollMail(accounts = state.mail.accounts, open = imap, now = Date.now()) {
  if (paused('server', now)) return;
  for (const [id, acc] of Object.entries(accounts)) {
    if (paused(id, now)) continue;
    try {
      await open(acc, async (client) => {
        const lock = await client.getMailboxLock('INBOX', { readOnly: true });
        try {
          const next = client.mailbox.uidNext;
          if (lastUid[id] == null || next - 1 < lastUid[id]) { lastUid[id] = next - 1; return; }
          if (next - 1 === lastUid[id]) return;
          for await (const m of client.fetch(`${lastUid[id] + 1}:*`, { uid: true, envelope: true, flags: true }, { uid: true })) {
            if (m.uid <= lastUid[id] || m.flags.has('\\Seen')) continue; // n:* liefert immer mindestens die letzte Mail
            const from = m.envelope.from?.[0];
            FEED.push({ key: `m${id}:${m.uid}`, at: now, owners: acc.owners, title: `Neue Mail an ${acc.address}`,
              body: `${from?.name || from?.address || 'Unbekannt'}: ${m.envelope.subject || '(kein Betreff)'}`, q: `acc=${id}&uid=${m.uid}` });
          }
          lastUid[id] = next - 1;
        } finally { lock.release(); }
      });
      resume('server'); resume(id);
    } catch (err) {
      failed(err);
      if (err.authenticationFailed) pause(id, now);
      else if (['ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'ENOTFOUND', 'CONNECT_TIMEOUT'].includes(err.code)) { pause('server', now); break; } // die anderen Konten scheitern genauso
    }
  }
  FEED.splice(0, Math.max(0, FEED.length - 300));
}
/** Neue Mails in den Postfächern dieser Person seit since (ms). */
export const mailFeed = (m, since) => FEED.filter((i) => i.at > since && i.owners.includes(m.id) && state.mail.accounts[i.key.slice(1, i.key.indexOf(':'))]?.owners.includes(m.id));
export function watchMail() {
  if (!ready()) return;
  const tick = () => pollMail().catch(() => {}).finally(() => setTimeout(tick, 60_000).unref()); // nie zwei Abrufe gleichzeitig
  tick();
}

/** Rohe Antworten: HTML-Teil einer Mail (abgeschottet im iframe) und Anhänge (immer als Download). */
export async function mailRaw(res, headers, me, kind, q) {
  if (limited(`api:${me.id}`, 120, 60_000)) { res.writeHead(429, headers); return res.end(); }
  const acc = ready() && own(me, String(q.get('acc') ?? ''));
  const uid = Number(q.get('uid'));
  if (!acc || !Number.isInteger(uid) || uid < 1) { res.writeHead(404, headers); return res.end(); }
  let p;
  try { p = await imap(acc, (client) => parsed(client, BOXES[q.get('box')] ? q.get('box') : 'inbox', uid)); } catch (err) {
    failed(err);
    res.writeHead(502, headers);
    return res.end();
  }
  if (kind === 'html') {
    // Keine Skripte, keine Formulare, keine Bilder von außen (Tracking-Pixel), Links öffnen in einem neuen Tab
    res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; frame-ancestors 'self'" });
    return res.end(`<!doctype html><meta charset="utf-8"><base target="_blank"><style>body{font:14px/1.5 system-ui,sans-serif;margin:0;padding:4px;background:#fff;color:#111;word-wrap:break-word}</style>${p?.html || ''}`);
  }
  const a = p?.attachments[Number(q.get('i'))];
  if (!a) { res.writeHead(404, headers); return res.end(); }
  res.writeHead(200, { ...headers, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.filename ?? 'Anhang')}` });
  return res.end(a.content);
}
