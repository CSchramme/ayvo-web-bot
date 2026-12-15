// Rechtliches im Team-Panel: unterschriebene Verträge, Verschwiegenheitserklärungen usw. pro Person.
// Sehen und hochladen darf das nur, wer in LEGAL_IDS steht (config.js), sonst niemand, auch nicht Founder oder Administrator.
// Dateien liegen unter data/legal/<id>, Angaben dazu in state.legal. Zählt nicht zum Drive-Speicher.
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { LEGAL_IDS } from './config.js';
import { save, state } from './ui.js';

const DIR = new URL('../data/legal/', import.meta.url);
const MAX = 25 * 1024 ** 2; // 25 MB pro Dokument (Scans, PDFs)
export const LEGAL_KINDS = { nda: 'Verschwiegenheitserklärung', contract: 'Vertrag', parents: 'Einverständnis der Eltern', other: 'Sonstiges' };
state.legal ??= { docs: {} }; // id -> { user, name, kind, size, at, by }
state.legal.email ??= 'co-founder@ayvo-home.eu'; // Kontakt-E-Mail für Impressum, Datenschutz, AGB und die Beta-Geheimhaltung, im Team-Panel änderbar
if (state.legal.email === 'cschramme@outlook.de') state.legal.email = 'co-founder@ayvo-home.eu'; // früherer Standard wird ersetzt, eigene Eingaben bleiben

export const contactEmail = () => state.legal.email;
/** POST /api/legal/email: neue Kontakt-E-Mail. Streng geprüft, weil sie roh in die Seiten eingesetzt wird. */
export function setContactEmail(email) {
  const e = String(email ?? '').trim();
  if (e.length > 120 || !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(e)) return [400, { error: 'Bitte eine gültige E-Mail-Adresse angeben.' }];
  state.legal.email = e;
  save();
  return [200, { email: e }];
}

export const canLegal = (m) => LEGAL_IDS.includes(m.id);
const cleanName = (s) => String(s ?? '').replace(/[\\/\u0000-\u001f"]/g, '_').trim().slice(0, 200);
const docView = (id, d) => ({ id, user: d.user, name: d.name, kind: d.kind, size: d.size, at: d.at, by: d.by });

/** POST /api/legal/upload: Datei roh im Body; Name, Person und Art in den Headern X-File-Name, X-User, X-Kind. */
export async function legalUpload(req, me) {
  const name = cleanName(decodeURIComponent(String(req.headers['x-file-name'] ?? '')));
  const user = String(req.headers['x-user'] ?? '');
  const kind = String(req.headers['x-kind'] ?? '');
  const len = Number(req.headers['content-length']);
  if (!name || !/^\d{17,20}$/.test(user) || !LEGAL_KINDS[kind]) return [400, { error: 'Datei, Person oder Art fehlt.' }];
  if (!len) return [411, { error: 'Leere Datei.' }];
  if (len > MAX) return [413, { error: 'Ein Dokument darf höchstens 25 MB groß sein.' }];
  await mkdir(DIR, { recursive: true });
  const id = randomBytes(9).toString('hex');
  const tmp = new URL(`${id}.part`, DIR);
  let n = 0;
  const count = new Transform({ transform(chunk, _, cb) { n += chunk.length; cb(n > len ? new Error('größer als angegeben') : null, chunk); } });
  try {
    await pipeline(req, count, createWriteStream(tmp));
    if (n !== len) throw new Error('unvollständig');
  } catch {
    await rm(tmp, { force: true });
    return [400, { error: 'Upload abgebrochen. Bitte noch einmal versuchen.' }];
  }
  await rename(tmp, new URL(id, DIR));
  state.legal.docs[id] = { user, name, kind, size: n, at: Date.now(), by: me.displayName };
  save();
  return [200, docView(id, state.legal.docs[id])];
}

/** Herunterladen, immer als Anhang. */
export function sendLegal(res, headers, id) {
  const d = state.legal.docs[id];
  res.writeHead(200, {
    ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': d.size, 'Cache-Control': 'private, no-store',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(d.name)}`,
  });
  createReadStream(new URL(id, DIR)).on('error', () => res.destroy()).pipe(res);
}

/** /api/legal: GET Personen und Dokumente, POST <id>/delete. people: alle im Team. */
export async function legalApi(method, id, action, guild, people) {
  if (method === 'GET') {
    const docs = Object.entries(state.legal.docs).map(([k, d]) => docView(k, d)).sort((a, b) => b.at - a.at);
    // Team plus alle, für die schon etwas hinterlegt ist (auch wenn sie das Team verlassen haben)
    const ids = new Set([...people.map((m) => m.id), ...docs.map((d) => d.user)]);
    return [200, {
      kinds: LEGAL_KINDS, docs, email: state.legal.email,
      people: [...ids].map((uid) => {
        const m = guild.members.cache.get(uid);
        return { id: uid, name: m?.displayName ?? `ID ${uid}`, tag: m?.user.username ?? '', avatar: m?.displayAvatarURL({ size: 64 }) ?? null, role: m ? m.roles.highest.name : 'Nicht mehr auf dem Server' };
      }).sort((a, b) => a.name.localeCompare(b.name)),
    }];
  }
  if (method === 'POST' && action === 'delete' && state.legal.docs[id]) {
    await rm(new URL(id, DIR), { force: true });
    delete state.legal.docs[id];
    save();
    return [200, { ok: true }];
  }
  return [404, { error: 'Nicht gefunden.' }];
}
