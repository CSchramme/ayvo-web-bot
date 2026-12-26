// Drive als WebDAV unter /dav/: Windows bindet das als Netzlaufwerk „AYVO Drive“ im Explorer ein (Installer in desktop/).
// Gleiche Daten und gleiches Speicherlimit wie der Drive im Panel; Ordner und Dateien werden über ihre Namen angesprochen.
// Was den Drive ändert, läuft über driveApi, damit Panel und Explorer dieselben Regeln haben.
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { DIR, MAX_FILE, driveApi, driveLocked, newId, quotaOf, storeBody, usedBy } from './drive.js';
import { save, state } from './ui.js';

const xml = (s) => String(s).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const same = (a, b) => a.toLowerCase() === b.toLowerCase(); // Windows unterscheidet Groß- und Kleinschreibung nicht

/** /dav/a/b -> ['a', 'b'], null bei kaputter Kodierung. */
export function segments(path) {
  try { return path.replace(/^\/dav\/?/, '').split('/').filter(Boolean).map(decodeURIComponent); } catch { return null; }
}

/** Eintrag zu einem Pfad: { kind: 'root'|'folder'|'file'|null, id, parent, name }; null = Ordner auf dem Weg fehlt. */
// shortcut: gleiche Namen im selben Ordner (im Panel möglich) zeigen auf den ersten Treffer; bei Bedarf beim Anlegen verhindern
export function resolve(uid, segs) {
  const D = state.drive;
  let parent = null;
  for (const [i, seg] of segs.entries()) {
    const fid = Object.keys(D.folders).find((k) => D.folders[k].owner === uid && D.folders[k].parent === parent && same(D.folders[k].name, seg));
    if (i === segs.length - 1) {
      if (fid) return { kind: 'folder', id: fid, parent, name: seg };
      const id = Object.keys(D.files).find((k) => D.files[k].owner === uid && (D.files[k].folder ?? null) === parent && same(D.files[k].name, seg));
      return { kind: id ? 'file' : null, id, parent, name: seg };
    }
    if (!fid) return null;
    parent = fid;
  }
  return { kind: 'root', id: null, parent: null, name: '' };
}

function entry(href, name, item, folder) {
  const date = new Date(item?.at ?? Date.now());
  return `<D:response><D:href>${xml(href)}</D:href><D:propstat><D:prop><D:displayname>${xml(name)}</D:displayname>`
    + `<D:resourcetype>${folder ? '<D:collection/>' : ''}</D:resourcetype>`
    + (folder ? '' : `<D:getcontentlength>${item.size}</D:getcontentlength><D:getcontenttype>application/octet-stream</D:getcontenttype>`)
    + `<D:getlastmodified>${date.toUTCString()}</D:getlastmodified><D:creationdate>${date.toISOString()}</D:creationdate>`
    + '</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>';
}

async function drain(req, max = 65_536) {
  let n = 0;
  for await (const chunk of req) if ((n += chunk.length) > max) break;
}

/** Eine WebDAV-Anfrage für die angemeldete Person beantworten. headers: Sicherheits-Header des Panels. */
export async function davHandle(req, res, me, path, headers, base) {
  const done = (status, extra = {}, body = '') => {
    res.writeHead(status, { ...headers, 'Cache-Control': 'no-store', ...extra });
    res.end(body);
  };
  const multi = (body) => done(207, { 'Content-Type': 'application/xml; charset=utf-8' },
    `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">${body}</D:multistatus>`);
  const D = state.drive;
  const segs = segments(path);
  const at = segs && resolve(me.id, segs);
  if (!segs) return done(400);
  // Nur lesen: LOCK ablehnen, damit Office und Windows die Datei gleich schreibgeschützt öffnen und nicht erst beim Speichern scheitern
  const locked = driveLocked();
  if (locked && ['PUT', 'MKCOL', 'MOVE', 'COPY', 'LOCK', 'PROPPATCH'].includes(req.method)) return done(403, { Connection: 'close' });
  const href = (s, folder) => `/dav/${s.map(encodeURIComponent).join('/')}${folder && s.length ? '/' : ''}`;

  switch (req.method) {
    case 'PROPFIND': {
      await drain(req);
      if (!at?.kind) return done(404);
      if (at.kind === 'file') return multi(entry(href(segs), at.name, D.files[at.id], false));
      // Wurzel: belegter und freier Platz, damit der Explorer die Speicheranzeige zeigt
      let out = at.kind === 'root'
        ? entry(href(segs, true), 'AYVO Drive', null, true).replace('</D:prop>', `<D:quota-used-bytes>${usedBy(me.id)}</D:quota-used-bytes><D:quota-available-bytes>${locked ? 0 : Math.max(0, quotaOf(me.id) - usedBy(me.id))}</D:quota-available-bytes></D:prop>`)
        : entry(href(segs, true), at.name, D.folders[at.id], true);
      if (req.headers.depth !== '0') {
        for (const f of Object.values(D.folders)) if (f.owner === me.id && f.parent === at.id) out += entry(href([...segs, f.name], true), f.name, f, true);
        for (const f of Object.values(D.files)) if (f.owner === me.id && (f.folder ?? null) === at.id) out += entry(href([...segs, f.name]), f.name, f, false);
      }
      return multi(out);
    }
    case 'GET':
    case 'HEAD': {
      if (at?.kind !== 'file') return done(at?.kind ? 405 : 404);
      const f = D.files[at.id];
      res.writeHead(200, { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': f.size, 'Cache-Control': 'private, no-store', 'Last-Modified': new Date(f.at).toUTCString() });
      if (req.method === 'HEAD') return res.end();
      return createReadStream(new URL(at.id, DIR)).on('error', () => res.destroy()).pipe(res);
    }
    case 'PUT': {
      // Windows legt neue Dateien oft erst leer an und schreibt dann den Inhalt: 0 Bytes sind erlaubt
      if (!at) return done(409);
      if (at.kind === 'root' || at.kind === 'folder') return done(405);
      const len = Number(req.headers['content-length']);
      if (!Number.isSafeInteger(len) || len < 0) return done(411);
      if (len > MAX_FILE) return done(413);
      const old = at.kind === 'file' ? D.files[at.id] : null;
      if (len - (old?.size ?? 0) > quotaOf(me.id) - usedBy(me.id)) return done(507);
      const id = old ? at.id : newId();
      if (!(await storeBody(req, id, len))) return done(400);
      if (old) Object.assign(old, { size: len, at: Date.now() });
      else D.files[id] = { owner: me.id, name: at.name, size: len, at: Date.now(), share: null, folder: at.parent };
      save();
      return done(old ? 204 : 201);
    }
    case 'MKCOL': {
      await drain(req);
      if (!at) return done(409);
      if (at.kind) return done(405);
      const [code] = await driveApi('POST', null, 'folder', { name: at.name, parent: at.parent }, me, base);
      return done(code === 200 ? 201 : code);
    }
    case 'DELETE': {
      if (!at?.kind) return done(404);
      if (at.kind === 'root') return done(403);
      await driveApi('POST', at.id, 'delete', {}, me, base);
      return done(204);
    }
    case 'MOVE':
    case 'COPY': {
      if (!at?.kind) return done(404);
      if (at.kind === 'root') return done(403);
      let dpath;
      try { dpath = new URL(String(req.headers.destination ?? ''), 'http://x').pathname; } catch { return done(400); }
      const dsegs = /^\/dav\//.test(dpath) ? segments(dpath) : null;
      const to = dsegs?.length ? resolve(me.id, dsegs) : null;
      if (!to) return done(409);
      const replaced = to.kind && to.id !== at.id;
      if (replaced && req.headers.overwrite === 'F') return done(412);
      if (req.method === 'COPY') {
        // shortcut: Ordner kopieren geht nur im Panel nicht und hier auch nicht; Explorer meldet dann einen Fehler
        if (at.kind !== 'file') return done(501);
        const src = D.files[at.id];
        if (src.size - (to.kind === 'file' ? D.files[to.id].size : 0) > quotaOf(me.id) - usedBy(me.id)) return done(507);
        if (replaced) await driveApi('POST', to.id, 'delete', {}, me, base);
        const id = newId();
        await copyFile(new URL(at.id, DIR), new URL(id, DIR));
        D.files[id] = { owner: me.id, name: to.name, size: src.size, at: Date.now(), share: null, folder: to.parent };
        save();
        return done(replaced ? 204 : 201);
      }
      if (replaced) await driveApi('POST', to.id, 'delete', {}, me, base);
      const item = at.kind === 'file' ? D.files[at.id] : D.folders[at.id];
      if ((at.kind === 'file' ? item.folder ?? null : item.parent) !== to.parent) {
        const [code, out] = await driveApi('POST', at.id, 'move', { folder: to.parent }, me, base);
        if (code !== 200) return done(code === 400 ? 409 : code, { 'Content-Type': 'text/plain; charset=utf-8' }, out.error);
      }
      if (item.name !== to.name) await driveApi('POST', at.id, 'rename', { name: to.name }, me, base);
      return done(replaced ? 204 : 201);
    }
    case 'LOCK': {
      // Nur zum Schein: Windows und Office wollen sperren, bevor sie schreiben. Es gibt nur eine Person je Ablage.
      await drain(req);
      const token = `opaquelocktoken:${randomBytes(16).toString('hex')}`;
      return done(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Lock-Token': `<${token}>` },
        `<?xml version="1.0" encoding="utf-8"?><D:prop xmlns:D="DAV:"><D:lockdiscovery><D:activelock><D:locktype><D:write/></D:locktype><D:lockscope><D:exclusive/></D:lockscope><D:depth>0</D:depth><D:timeout>Second-3600</D:timeout><D:locktoken><D:href>${token}</D:href></D:locktoken></D:activelock></D:lockdiscovery></D:prop>`);
    }
    case 'UNLOCK':
      return done(204);
    case 'PROPPATCH': {
      // Windows setzt nach dem Hochladen Dateizeiten; die werden nicht gespeichert, aber als erledigt gemeldet
      let body = '';
      for await (const chunk of req) if ((body += chunk).length > 65_536) break;
      const props = [...body.matchAll(/<(?:[\w-]+:)?(Win32\w+)[\s/>]/g)].map((m) => `<Z:${m[1]}/>`).join('');
      return multi(`<D:response xmlns:Z="urn:schemas-microsoft-com:"><D:href>${xml(href(segs))}</D:href><D:propstat><D:prop>${props}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`);
    }
    default:
      return done(405, { Allow: DAV_METHODS });
  }
}
export const DAV_METHODS = 'OPTIONS, PROPFIND, PROPPATCH, GET, HEAD, PUT, DELETE, MKCOL, MOVE, COPY, LOCK, UNLOCK';
