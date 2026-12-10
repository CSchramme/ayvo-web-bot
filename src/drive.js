// Drive im Team-Panel: jede Person hat eigenen Speicher (Standard DRIVE_DEFAULT_GB, sonst 5 GB, pro Person einstellbar).
// Dateien liegen auf dem Bot-Server unter data/drive/<id>, die Angaben dazu in state.drive.
// Freigeben macht einen dauerhaften Link /d/<token>, der ohne Anmeldung lädt, bis die Freigabe aufgehoben oder die Datei gelöscht wird.
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { OWNER_ID, MANAGER_ID } from './config.js';
import { save, state } from './ui.js';

const DIR = new URL('../data/drive/', import.meta.url);
const GB = 1024 ** 3;
export const DEFAULT_GB = Number(process.env.DRIVE_DEFAULT_GB) || 5;
const MAX_FILE = 2 * GB; // eine Datei höchstens 2 GB
state.drive ??= { files: {}, quota: {} }; // files: id -> { owner, name, size, type, at, share }; quota: userId -> GB

export const canDriveAdmin = (m) => [OWNER_ID, MANAGER_ID].includes(m.id);
const usedBy = (uid) => Object.values(state.drive.files).filter((f) => f.owner === uid).reduce((s, f) => s + f.size, 0);
const quotaOf = (uid) => (state.drive.quota[uid] ?? DEFAULT_GB) * GB;
const fileView = (id, f, base) => ({ id, name: f.name, size: f.size, at: f.at, share: f.share ? `${base}/d/${f.share}` : null });
const gbText = (bytes) => `${(bytes / GB).toFixed(bytes < GB ? 2 : 1).replace('.', ',')} GB`;

/** POST /api/drive/upload: Datei roh im Body, Name im Header X-File-Name (URL-kodiert). */
export async function driveUpload(req, me, base) {
  const name = decodeURIComponent(String(req.headers['x-file-name'] ?? '')).replace(/[\\/\u0000-\u001f"]/g, '_').trim().slice(0, 200);
  const len = Number(req.headers['content-length']);
  if (!name) return [400, { error: 'Dateiname fehlt.' }];
  if (!len) return [411, { error: 'Leere Datei oder Größe unbekannt.' }];
  if (len > MAX_FILE) return [413, { error: 'Eine Datei darf höchstens 2 GB groß sein.' }];
  // shortcut: zwei gleichzeitige Uploads können zusammen etwas über das Limit gehen; bei Bedarf Platz vorher reservieren
  const free = quotaOf(me.id) - usedBy(me.id);
  if (len > free) return [413, { error: `Nicht genug Platz: noch ${gbText(Math.max(0, free))} frei.` }];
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
  state.drive.files[id] = { owner: me.id, name, size: n, at: Date.now(), share: null };
  save();
  return [200, fileView(id, state.drive.files[id], base)];
}

/** Datei als Download senden (immer als Anhang, nie im Browser geöffnet: so kann eine hochgeladene HTML-Datei nichts ausführen). */
export function sendFile(res, headers, id) {
  const f = state.drive.files[id];
  res.writeHead(200, {
    ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': f.size, 'Cache-Control': 'private, no-store',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
  });
  createReadStream(new URL(id, DIR)).on('error', () => res.destroy()).pipe(res);
}
export const sharedFile = (token) => Object.keys(state.drive.files).find((id) => state.drive.files[id].share === token) ?? null;
export const canFile = (me, id) => !!state.drive.files[id] && (state.drive.files[id].owner === me.id || canDriveAdmin(me));

/** /api/drive …: [Status, Antwort]. people: Mitgliederliste (nur für die Speicher-Verwaltung). */
export async function driveApi(method, id, action, body, guild, me, base, people) {
  const admin = canDriveAdmin(me);
  if (method === 'GET') {
    const mine = Object.entries(state.drive.files).filter(([, f]) => f.owner === me.id).sort((a, b) => b[1].at - a[1].at);
    const out = { used: usedBy(me.id), quota: quotaOf(me.id), defaultGb: DEFAULT_GB, files: mine.map(([fid, f]) => fileView(fid, f, base)), admin };
    if (admin) {
      const ids = new Set([...Object.keys(state.drive.quota), ...Object.values(state.drive.files).map((f) => f.owner)]);
      out.people = people.map((m) => ({ id: m.id, name: m.displayName, tag: m.user.username }));
      out.quotas = [...ids].map((uid) => ({ id: uid, name: guild.members.cache.get(uid)?.displayName ?? `ID ${uid}`, used: usedBy(uid), gb: state.drive.quota[uid] ?? null }));
    }
    return [200, out];
  }
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  if (action === 'quota') {
    if (!admin) return [403, { error: 'Speicher vergeben nur Founder und Discord Manager.' }];
    const gb = body.gb === null || body.gb === '' ? null : Number(body.gb);
    if (!/^\d{17,20}$/.test(String(body.userId)) || (gb !== null && !(gb >= 0 && gb <= 1000))) return [400, { error: 'Ungültige Angaben (0 bis 1000 GB).' }];
    if (gb === null) delete state.drive.quota[body.userId]; else state.drive.quota[body.userId] = gb;
    save();
    return [200, { ok: true }];
  }
  if (!canFile(me, id)) return [404, { error: 'Datei nicht gefunden.' }];
  const f = state.drive.files[id];
  if (action === 'share') {
    f.share = body.on === true ? (f.share ?? randomBytes(16).toString('base64url')) : null;
    save();
    return [200, fileView(id, f, base)];
  }
  if (action === 'delete') {
    await rm(new URL(id, DIR), { force: true });
    delete state.drive.files[id];
    save();
    return [200, { ok: true }];
  }
  return [404, { error: 'Nicht gefunden' }];
}
