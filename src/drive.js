// Drive im Team-Panel, aufgebaut wie Google Drive: jede Person hat eine eigene Ablage mit Ordnern.
// Speicher pro Person: Standard DRIVE_DEFAULT_GB (sonst 5 GB), im Bereich Verwaltung > Speicher einstellbar.
// Dateien liegen auf dem Bot-Server unter data/drive/<id>, Dateien und Ordner dazu in state.drive.
// Freigeben macht einen dauerhaften Link /d/<token>, der ohne Anmeldung lädt, bis die Freigabe aufgehoben oder die Datei gelöscht wird.
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, statfs, writeFile } from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PermissionFlagsBits } from 'discord.js';
import { OWNER_ID, MANAGER_ID } from './config.js';
import { save, state } from './ui.js';

export const DIR = new URL('../data/drive/', import.meta.url);
const GB = 1024 ** 3;
export const DEFAULT_GB = Number(process.env.DRIVE_DEFAULT_GB) || 5;
export const MAX_FILE = 2 * GB; // eine Datei höchstens 2 GB
// Der Drive wird abgeschafft: nur noch ansehen, herunterladen, freigeben und löschen. DRIVE_WRITE=1 in der .env erlaubt das Schreiben wieder.
export const driveLocked = () => process.env.DRIVE_WRITE !== '1';
const LOCKED = [403, { error: 'Der Drive nimmt nichts Neues mehr an. Herunterladen, freigeben und löschen geht weiter.' }];
const MAX_TEXT = 1024 ** 2; // im Editor höchstens 1 MB, größere Dateien nur herunterladen
// files: id -> { owner, name, size, at, share, folder }; folders: id -> { owner, name, parent, at }; quota: userId -> GB
state.drive ??= { files: {}, quota: {} };
state.drive.folders ??= {};

export const canDriveAdmin = (m) => [OWNER_ID, MANAGER_ID].includes(m.id) || m.permissions.has(PermissionFlagsBits.ManageGuild);
export const usedBy = (uid) => Object.values(state.drive.files).filter((f) => f.owner === uid).reduce((s, f) => s + f.size, 0);
export const quotaOf = (uid) => (state.drive.quota[uid] ?? DEFAULT_GB) * GB;
const fileView = (id, f, base) => ({ id, name: f.name, size: f.size, at: f.at, folder: f.folder ?? null, share: f.share ? `${base}/d/${f.share}` : null });
const gbText = (bytes) => `${(bytes / GB).toFixed(bytes < GB ? 2 : 1).replace('.', ',')} GB`;
const cleanName = (s) => String(s ?? '').replace(/[\\/\u0000-\u001f"]/g, '_').trim().slice(0, 200);
export const newId = () => randomBytes(9).toString('hex');
// Ordner der Person (null = oberste Ebene der Ablage)
const ownFolder = (uid, id) => id == null || id === '' ? null : state.drive.folders[id]?.owner === uid ? id : undefined;

/** POST /api/drive/upload: Datei roh im Body, Name im Header X-File-Name (URL-kodiert), Ziel-Ordner in X-Folder. */
export async function driveUpload(req, me, base) {
  if (driveLocked()) return LOCKED;
  const name = cleanName(decodeURIComponent(String(req.headers['x-file-name'] ?? '')));
  const folder = ownFolder(me.id, req.headers['x-folder']);
  const len = Number(req.headers['content-length']);
  if (!name) return [400, { error: 'Dateiname fehlt.' }];
  if (folder === undefined) return [404, { error: 'Ordner nicht gefunden.' }];
  if (!len) return [411, { error: 'Leere Datei oder Größe unbekannt.' }];
  const total = Number(req.headers['x-total']) || 0;
  if (total) return chunkUpload(req, me, base, name, folder, len, total);
  if (len > MAX_FILE) return [413, { error: 'Eine Datei darf höchstens 2 GB groß sein.' }];
  // shortcut: zwei gleichzeitige Uploads können zusammen etwas über das Limit gehen; bei Bedarf Platz vorher reservieren
  const free = quotaOf(me.id) - usedBy(me.id);
  if (len > free) return [413, { error: `Nicht genug Platz: noch ${gbText(Math.max(0, free))} frei.` }];
  const id = newId();
  if (!(await storeBody(req, id, len))) return [400, { error: 'Upload abgebrochen. Bitte noch einmal versuchen.' }];
  state.drive.files[id] = { owner: me.id, name, size: len, at: Date.now(), share: null, folder };
  save();
  return [200, fileView(id, state.drive.files[id], base)];
}

// Große Dateien in Stücken: Der nginx des Hosters vor dem Bot nimmt nur Anfragen bis etwa 60 MB an (darüber Fehler 413).
// X-Total = Gesamtgröße, X-Offset = bisher angekommen; das erste Stück legt den Upload an, die weiteren nennen ihn in X-Upload.
const UPLOADS = new Map(); // id -> { owner, name, folder, total, got, at }, nur im Speicher: ein Neustart bricht laufende Uploads ab
const dropUpload = (id) => { UPLOADS.delete(id); return rm(new URL(`${id}.part`, DIR), { force: true }).catch(() => {}); };
async function chunkUpload(req, me, base, name, folder, len, total) {
  for (const [k, u] of UPLOADS) if (Date.now() - u.at > 3_600_000) dropUpload(k); // liegen gebliebene Stücke nach einer Stunde weg
  let id = String(req.headers['x-upload'] ?? '');
  let u = UPLOADS.get(id);
  if (!id) {
    if (total > MAX_FILE) return [413, { error: 'Eine Datei darf höchstens 2 GB groß sein.' }];
    const free = quotaOf(me.id) - usedBy(me.id);
    if (total > free) return [413, { error: `Nicht genug Platz: noch ${gbText(Math.max(0, free))} frei.` }];
    id = newId();
    u = { owner: me.id, name, folder, total, got: 0, at: Date.now() };
    UPLOADS.set(id, u);
  } else if (!u || u.owner !== me.id) return [404, { error: 'Upload nicht gefunden. Bitte noch einmal hochladen.' }];
  if (Number(req.headers['x-offset']) !== u.got || u.got + len > u.total) {
    await dropUpload(id);
    return [409, { error: 'Upload durcheinandergeraten. Bitte noch einmal hochladen.' }];
  }
  if (!(await storeBody(req, id, len, true))) {
    await dropUpload(id);
    return [400, { error: 'Upload abgebrochen. Bitte noch einmal versuchen.' }];
  }
  u.got += len;
  u.at = Date.now();
  if (u.got < u.total) return [200, { upload: id, got: u.got }];
  UPLOADS.delete(id);
  await rename(new URL(`${id}.part`, DIR), new URL(id, DIR));
  state.drive.files[id] = { owner: me.id, name: u.name, size: u.total, at: Date.now(), share: null, folder: u.folder };
  save();
  return [200, fileView(id, state.drive.files[id], base)];
}

/** Body roh nach data/drive/<id> schreiben, über .part: ein Abbruch hinterlässt keine halbe Datei. false = abgebrochen.
 *  part: an <id>.part anhängen und dort lassen (Upload in Stücken), sonst am Ende umbenennen. */
export async function storeBody(req, id, len, part = false, dir = DIR) {
  await mkdir(dir, { recursive: true });
  const tmp = new URL(`${id}.part`, dir);
  let n = 0;
  const count = new Transform({ transform(chunk, _, cb) { n += chunk.length; cb(n > len ? new Error('größer als angegeben') : null, chunk); } });
  try {
    await pipeline(req, count, createWriteStream(tmp, { flags: part ? 'a' : 'w' }));
    if (n !== len) throw new Error('unvollständig');
  } catch {
    await rm(tmp, { force: true });
    return false;
  }
  if (!part) await rename(tmp, new URL(id, dir));
  return true;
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
// Nur die eigenen Dateien. Auch Verwaltung sieht keine fremden Dateien, sie vergibt nur Speicher.
export const canFile = (me, id) => state.drive.files[id]?.owner === me.id;

// Alle Ordner unterhalb von id (mit id selbst)
function subtree(id) {
  const out = [id];
  for (let i = 0; i < out.length; i++) out.push(...Object.keys(state.drive.folders).filter((k) => state.drive.folders[k].parent === out[i]));
  return out;
}
async function removeFile(id) {
  await rm(new URL(id, DIR), { force: true });
  delete state.drive.files[id];
}

/** /api/drive …: [Status, Antwort]. */
export async function driveApi(method, id, action, body, me, base) {
  const D = state.drive;
  if (method === 'GET' && action === 'text') {
    // Datei-Editor: nur eigene Textdateien (UTF-8, ohne Nullbytes) bis 1 MB
    const f = D.files[id]?.owner === me.id ? D.files[id] : null;
    if (!f) return [404, { error: 'Datei nicht gefunden.' }];
    if (f.size > MAX_TEXT) return [400, { error: 'Zu groß für den Editor (höchstens 1 MB). Bitte herunterladen.' }];
    let text;
    try {
      const buf = f.size ? await readFile(new URL(id, DIR)) : Buffer.alloc(0);
      if (buf.includes(0)) throw new Error('binär');
      text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      return [400, { error: 'Das ist keine Textdatei und lässt sich nur herunterladen.' }];
    }
    return [200, { name: f.name, text, at: f.at }];
  }
  if (method === 'GET') {
    const files = Object.entries(D.files).filter(([, f]) => f.owner === me.id).map(([fid, f]) => fileView(fid, f, base));
    const folders = Object.entries(D.folders).filter(([, f]) => f.owner === me.id).map(([fid, f]) => ({ id: fid, name: f.name, parent: f.parent, at: f.at }));
    return [200, { used: usedBy(me.id), quota: quotaOf(me.id), locked: driveLocked(), files, folders }];
  }
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  if (driveLocked() && !['share', 'delete'].includes(action)) return LOCKED;

  if (action === 'folder') {
    const name = cleanName(body.name);
    const parent = ownFolder(me.id, body.parent);
    if (!name) return [400, { error: 'Bitte einen Namen eingeben.' }];
    if (parent === undefined) return [404, { error: 'Ordner nicht gefunden.' }];
    if (Object.values(D.folders).filter((f) => f.owner === me.id).length >= 1000) return [400, { error: 'Höchstens 1000 Ordner.' }];
    const fid = newId();
    D.folders[fid] = { owner: me.id, name, parent, at: Date.now() };
    save();
    return [200, { id: fid }];
  }

  if (action === 'newfile') {
    // Neue, leere Textdatei, die das Panel gleich im Editor öffnet
    const name = cleanName(body.name);
    const parent = ownFolder(me.id, body.folder);
    if (!name) return [400, { error: 'Bitte einen Namen eingeben.' }];
    if (parent === undefined) return [404, { error: 'Ordner nicht gefunden.' }];
    await mkdir(DIR, { recursive: true });
    const fid = newId();
    await writeFile(new URL(fid, DIR), '');
    D.files[fid] = { owner: me.id, name, size: 0, at: Date.now(), share: null, folder: parent };
    save();
    return [200, fileView(fid, D.files[fid], base)];
  }

  const file = D.files[id]?.owner === me.id ? D.files[id] : null;
  const folder = D.folders[id]?.owner === me.id ? D.folders[id] : null;
  if (!file && !folder) return [404, { error: 'Nicht gefunden.' }];
  const item = file ?? folder;

  if (action === 'rename') {
    const name = cleanName(body.name);
    if (!name) return [400, { error: 'Bitte einen Namen eingeben.' }];
    item.name = name;
    if (file) file.at = Date.now();
    save();
    return [200, { ok: true }];
  }
  if (action === 'move') {
    const to = ownFolder(me.id, body.folder);
    if (to === undefined) return [404, { error: 'Ziel-Ordner nicht gefunden.' }];
    if (folder && to && subtree(id).includes(to)) return [400, { error: 'Ein Ordner kann nicht in sich selbst verschoben werden.' }];
    if (file) file.folder = to; else folder.parent = to;
    save();
    return [200, { ok: true }];
  }
  if (action === 'save') {
    if (!file) return [400, { error: 'Speichern geht nur bei Dateien.' }];
    const buf = Buffer.from(String(body.text ?? ''), 'utf8');
    if (buf.length > MAX_TEXT) return [413, { error: 'Zu groß für den Editor (höchstens 1 MB).' }];
    // Wurde die Datei seit dem Öffnen geändert (anderer Tab, neu hochgeladen)? Dann nicht überschreiben.
    if (body.at && body.at !== file.at) return [409, { error: 'Die Datei wurde inzwischen geändert. Bitte neu öffnen.' }];
    if (buf.length - file.size > quotaOf(me.id) - usedBy(me.id)) return [413, { error: 'Nicht genug Platz im Drive.' }];
    const tmp = new URL(`${id}.part`, DIR);
    await writeFile(tmp, buf);
    await rename(tmp, new URL(id, DIR));
    file.size = buf.length;
    file.at = Date.now();
    save();
    return [200, { at: file.at, size: file.size }];
  }
  if (action === 'share') {
    if (!file) return [400, { error: 'Freigeben geht nur bei Dateien.' }];
    file.share = body.on === true ? (file.share ?? randomBytes(16).toString('base64url')) : null;
    save();
    return [200, fileView(id, file, base)];
  }
  if (action === 'delete') {
    if (file) await removeFile(id);
    else {
      // Ordner samt Inhalt löschen
      const ids = subtree(id);
      for (const [fid, f] of Object.entries(D.files)) if (ids.includes(f.folder)) await removeFile(fid);
      for (const fid of ids) delete D.folders[fid];
    }
    save();
    return [200, { ok: true }];
  }
  return [404, { error: 'Nicht gefunden' }];
}

/** /api/storage: Speicher-Verwaltung (Bereich Verwaltung). people: alle im Team. */
export async function storageApi(method, body, guild, me, people) {
  if (!canDriveAdmin(me)) return [403, { error: 'Speicher verwalten nur Founder, Discord Manager und wer „Server verwalten“ hat.' }];
  if (method === 'GET') {
    const disk = await statfs(new URL('..', DIR)).catch(() => null);
    const ids = new Set([...people.map((m) => m.id), ...Object.keys(state.drive.quota), ...Object.values(state.drive.files).map((f) => f.owner)]);
    return [200, {
      defaultGb: DEFAULT_GB, locked: driveLocked(),
      used: Object.values(state.drive.files).reduce((s, f) => s + f.size, 0),
      diskFree: disk ? disk.bavail * disk.bsize : null,
      list: [...ids].map((uid) => {
        const m = guild.members.cache.get(uid);
        return { id: uid, name: m?.displayName ?? `ID ${uid}`, tag: m?.user.username ?? '', used: usedBy(uid), gb: state.drive.quota[uid] ?? null,
          files: Object.values(state.drive.files).filter((f) => f.owner === uid).length };
      }).sort((a, b) => b.used - a.used || a.name.localeCompare(b.name)),
    }];
  }
  if (method !== 'POST') return [405, { error: 'Nicht erlaubt' }];
  const gb = body.gb === null || body.gb === '' ? null : Number(body.gb);
  if (!/^\d{17,20}$/.test(String(body.userId)) || (gb !== null && !(gb >= 0 && gb <= 1000))) return [400, { error: 'Ungültige Angaben (0 bis 1000 GB).' }];
  if (gb === null) delete state.drive.quota[body.userId]; else state.drive.quota[body.userId] = gb;
  save();
  return [200, { ok: true }];
}
