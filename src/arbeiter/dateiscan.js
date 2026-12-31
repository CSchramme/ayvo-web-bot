// Sucht in einer hochgeladenen Datei nach Passwörtern, Schlüsseln und Zugangsdaten. Läuft in einem eigenen Thread (arbeiter.js).
// Liest auch in ZIP-, TAR- und GZ-Archiven, mit festen Grenzen gegen aufgeblähte Archive. Funde verlassen diesen Thread nur geschwärzt.
import { open } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { parentPort, workerData } from 'node:worker_threads';
import { createGunzip, createInflateRaw } from 'node:zlib';
import { pruefeText, verdaechtigerName } from '../geheimnisse.js';

const MB = 1024 ** 2, GRENZE = { entpackt: 2048 * MB, proDatei: 64 * MB, dateien: 20_000, funde: 200 }, STUECK = 4 * MB, RAND = 4096;
const { url, name, groesse } = workerData;
const funde = [], hinweise = new Set(), stand = { dateien: 0, gelesen: 0, uebersprungen: 0 };
const schluessel = new Set();
function merke(list, datei, zeile0 = 0) {
  for (const f of list) {
    const k = `${datei}:${f.art}:${f.id}`; if (schluessel.has(k)) continue; schluessel.add(k);
    if (funde.length < GRENZE.funde) funde.push({ datei, art: f.art, sicher: f.sicher, zeile: f.zeile ? f.zeile + zeile0 : null, probe: f.probe, umfeld: f.umfeld });
    else hinweise.add('Mehr als 200 Funde, der Rest ist nicht aufgeführt.');
  }
}
const istText = (b) => { const s = b.subarray(0, 8192); let n = 0; for (const c of s) if (c === 0) return false; else if (c < 9 || (c > 13 && c < 32)) n++; return n < s.length * 0.1; };
/** Datenstrom stückweise prüfen. Binärdateien nur auf eindeutige Muster, dort stehen Schlüssel manchmal fest eingebaut. */
async function pruefeStrom(strom, datei, max = Infinity) {
  let rest = Buffer.alloc(0), zeile = 0, erst = true, text = true, n = 0;
  const werte = (b, ende) => {
    if (erst) { text = istText(b); erst = false; }
    const utf16 = b[0] === 0xff && b[1] === 0xfe, s = b.toString(text ? 'utf8' : utf16 ? 'utf16le' : 'latin1');
    merke(pruefeText(s, { nurSicher: !text && !utf16 }), datei, text ? zeile : 0);
    if (text) { const teil = ende ? b : b.subarray(0, Math.max(0, b.length - RAND)); for (const c of teil) if (c === 10) zeile++; }
  };
  const teile = []; let len = 0;
  for await (const c of strom) {
    n += c.length; stand.gelesen += c.length; if (n > max || stand.gelesen > GRENZE.entpackt + groesse) { hinweise.add('Das Archiv enthält mehr, als geprüft werden kann.'); strom.destroy?.(); break; }
    teile.push(c); len += c.length;
    if (len >= STUECK) { const b = Buffer.concat([rest, ...teile]); werte(b, false); rest = Buffer.from(b.subarray(Math.max(0, b.length - RAND))); teile.length = 0; len = 0; fortschritt(); }
  }
  const b = Buffer.concat([rest, ...teile]); if (b.length) werte(b, true);
  stand.dateien++;
}
let zuletzt = 0;
const fortschritt = () => { if (Date.now() - zuletzt > 500) { zuletzt = Date.now(); parentPort.postMessage({ unterwegs: { dateien: stand.dateien, gelesen: stand.gelesen } }); } };
const namePruefen = (n) => { const g = verdaechtigerName(n); if (g) merke([{ art: g, id: 'name', sicher: false, zeile: null, probe: '', umfeld: '' }], n); };

async function zip(fh) {
  const ende = Buffer.alloc(Math.min(65_557, groesse)); await fh.read(ende, 0, ende.length, groesse - ende.length);
  const i = ende.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (i < 0 || i + 22 > ende.length) return false;
  let anzahl = ende.readUInt16LE(i + 10), len = ende.readUInt32LE(i + 12), ab = ende.readUInt32LE(i + 16);
  if (anzahl === 0xffff || ab === 0xffffffff) { hinweise.add('Das ZIP nutzt ein Format für sehr große Archive, sein Inhalt wurde nicht geprüft.'); return true; }
  if (len > 64 * MB || ab + len > groesse) return false;
  const v = Buffer.alloc(len); await fh.read(v, 0, len, ab);
  for (let p = 0; anzahl-- > 0 && p + 46 <= v.length && v.readUInt32LE(p) === 0x02014b50;) {
    const flags = v.readUInt16LE(p + 8), art = v.readUInt16LE(p + 10), klein = v.readUInt32LE(p + 20), gross = v.readUInt32LE(p + 24), nl = v.readUInt16LE(p + 28), n = v.toString('utf8', p + 46, p + 46 + nl).slice(0, 300), kopf = v.readUInt32LE(p + 42);
    p += 46 + nl + v.readUInt16LE(p + 30) + v.readUInt16LE(p + 32);
    if (n.endsWith('/')) continue;
    if (stand.dateien >= GRENZE.dateien) { hinweise.add('Mehr als 20.000 Dateien im Archiv, der Rest ist nicht geprüft.'); break; }
    namePruefen(n);
    if (flags & 1) { hinweise.add('Teile des Archivs sind mit einem Passwort geschützt und nicht geprüft.'); stand.uebersprungen++; continue; }
    if (![0, 8].includes(art) || !klein) { if (klein) stand.uebersprungen++; continue; }
    if (gross > GRENZE.proDatei) { stand.uebersprungen++; hinweise.add('Dateien über 64 MB in Archiven werden nicht geprüft.'); continue; }
    const l = Buffer.alloc(30); await fh.read(l, 0, 30, kopf); if (l.readUInt32LE(0) !== 0x04034b50) { stand.uebersprungen++; continue; }
    const start = kopf + 30 + l.readUInt16LE(26) + l.readUInt16LE(28); if (start + klein > groesse) { stand.uebersprungen++; continue; }
    const roh = createReadStream(new URL(url), { start, end: start + klein - 1 });
    try { await pruefeStrom(art ? leite(roh, createInflateRaw()) : roh, n, GRENZE.proDatei); } catch { stand.uebersprungen++; }
    if (/\.(zip|jar|7z|rar|tgz|gz|tar)$/i.test(n)) hinweise.add('Im Archiv liegen weitere Archive, deren Inhalt nicht geprüft ist.');
    fortschritt();
  }
  return true;
}
const leite = (von, nach) => { von.on('error', (e) => nach.destroy(e)); return von.pipe(nach); };
/** TAR aus einem Datenstrom: 512-Byte-Köpfe, dann der Inhalt, auf 512 aufgefüllt. */
async function tar(strom) {
  let puffer = Buffer.alloc(0), offen = 0, rest = 0, datei = null, teile = [];
  for await (const c of strom) {
    puffer = puffer.length ? Buffer.concat([puffer, c]) : c;
    for (;;) {
      if (offen > 0) { // mitten in einer Datei
        const n = Math.min(offen, puffer.length), g = Math.min(n, rest);
        if (datei !== null && g) teile.push(Buffer.from(puffer.subarray(0, g)));
        if (datei === null) stand.gelesen += n;
        rest -= g; offen -= n; puffer = puffer.subarray(n);
        if (offen > 0) break;
        if (datei !== null) { await pruefeStrom(Readable.from([Buffer.concat(teile)]), datei); teile = []; datei = null; fortschritt(); }
        continue;
      }
      if (puffer.length < 512) break;
      const k = puffer.subarray(0, 512); puffer = puffer.subarray(512);
      if (k[0] === 0) continue;
      const feld = (von, bis) => k.toString('utf8', von, bis).replace(/\0.*$/s, ''), vorn = feld(345, 500), n = `${vorn ? `${vorn}/` : ''}${feld(0, 100)}`, g = parseInt(feld(124, 136).trim() || '0', 8);
      if (!Number.isFinite(g) || g < 0) throw new Error('beschädigtes Archiv');
      if (stand.dateien >= GRENZE.dateien) { hinweise.add('Mehr als 20.000 Dateien im Archiv, der Rest ist nicht geprüft.'); return; }
      offen = Math.ceil(g / 512) * 512; rest = g;
      if (![0, 48].includes(k[156]) || !g) continue; // Ordner, Verweise, Zusatzangaben
      namePruefen(n);
      if (g > GRENZE.proDatei) { stand.uebersprungen++; hinweise.add('Dateien über 64 MB in Archiven werden nicht geprüft.'); } else datei = n;
    }
    if (stand.gelesen > GRENZE.entpackt + groesse) { hinweise.add('Das Archiv enthält mehr, als geprüft werden kann.'); return; }
  }
}

try {
  const fh = await open(new URL(url)), k = Buffer.alloc(512); await fh.read(k, 0, 512, 0);
  namePruefen(name);
  const roh = () => createReadStream(new URL(url));
  const istTar = (b) => b.toString('latin1', 257, 262) === 'ustar';
  if (k.readUInt32LE(0) === 0x04034b50 || k.readUInt32LE(0) === 0x06054b50) { if (!await zip(fh)) hinweise.add('Das ZIP-Archiv ist beschädigt und ließ sich nicht prüfen.'); }
  else if (k[0] === 0x1f && k[1] === 0x8b) {
    const erst = await new Promise((ok) => { const g = leite(createReadStream(new URL(url), { end: 65_535 }), createGunzip()); g.once('data', (d) => { ok(d); g.destroy(); }); g.once('error', () => ok(Buffer.alloc(512))); });
    await (erst.length >= 262 && istTar(erst) ? tar(leite(roh(), createGunzip())) : pruefeStrom(leite(roh(), createGunzip()), name.replace(/\.gz$/i, ''), GRENZE.entpackt));
  } else if (istTar(k)) await tar(roh());
  else { await pruefeStrom(roh(), name); if (/^(7z\xbc\xaf|Rar!)/.test(k.toString('latin1', 0, 4))) hinweise.add('In 7z- und RAR-Archive kann die Prüfung nicht hineinsehen. Nimm lieber ZIP.'); }
  await fh.close();
  parentPort.postMessage({ funde, hinweise: [...hinweise], ...stand });
} catch (e) { parentPort.postMessage({ fehler: `Die Datei ließ sich nicht prüfen (${String(e.message).slice(0, 80)}).` }); }
