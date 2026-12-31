// Prüft den Wechsel von Server-Logo und Banner (src/serverbild.js) und die bewegten Bilder mit einem erfundenen Server. Läuft in check.js mit und auch einzeln: node scripts/check-serverbild.js
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { bewegt, logoSvg } from '../src/feiertagsbild.js';
import { berlinMs } from '../src/feiertage.js';
import { abgleich, jetzt } from '../src/serverbild.js';
import { state } from '../src/ui.js';

const was = (...t) => jetzt(berlinMs(...t))?.zeilen.join(' ') ?? null, TAG = 86_400_000;
assert.deepEqual([was(2026, 11, 30, 23, 59), was(2026, 12, 1, 0), was(2026, 12, 31, 5, 59)], [null, 'Frohe Weihnachten', 'Frohe Weihnachten']);
assert.deepEqual([was(2026, 12, 31, 6), was(2026, 12, 31, 23, 59), was(2027, 1, 1, 0), was(2027, 1, 1, 21, 59), was(2027, 1, 1, 22)], ['Guten Rutsch', 'Guten Rutsch', 'Frohes neues Jahr 2027', 'Frohes neues Jahr 2027', null]);
assert.deepEqual([was(2027, 3, 22, 23, 59), was(2027, 3, 23, 0), was(2027, 4, 1, 23, 59), was(2027, 4, 2, 0)], [null, 'Frohe Ostern', 'Frohe Ostern', null], 'drei Tage vor Karfreitag bis drei Tage nach Ostermontag, auch über die Zeitumstellung');
assert.deepEqual([was(2027, 10, 21, 23, 59), was(2027, 11, 3, 23, 59), was(2027, 11, 4, 0)], [null, 'Happy Halloween', null]);

const vorher = state.serverbild, log = console.log, err = console.error; delete state.serverbild; console.log = console.error = () => {};
const png = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG-alt')]), gif = Buffer.from('GIF89a-alt'); let holt = 0, geht = true;
const hole = async (url) => { holt++; const b = url.includes('.gif') ? gif : png; return { ok: geht, status: geht ? 200 : 404, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const mach = (features, icon, banner = null) => { const g = { id: '1', features, icon, banner, gesetzt: [], nein: null, edit: async (d) => { const [art, wert] = Object.entries(d)[0]; if (g.nein?.(art, wert)) throw new Error('abgelehnt'); g.gesetzt.push([art, wert]); g[art] = wert && `${wert.startsWith('data:image/gif') ? 'a_' : ''}h${g.gesetzt.length}`; return g; } }; return g; };
const art = (g) => g.gesetzt.map(([a, w]) => `${a}:${w ? w.slice(11, 14) : w}`), silvester = berlinMs(2026, 12, 31, 20), neu = berlinMs(2027, 1, 1, 0), vorbei = berlinMs(2027, 1, 1, 22);
const alt = (b) => `data:image/${b === gif ? 'gif' : 'png'};base64,${b.toString('base64')}`, da = (n) => existsSync(new URL(`../data/serverbild/${n}`, import.meta.url));

// Ohne Boost: nur das Logo, als Standbild, danach genau das alte Bild
let g = mach([], 'alt');
await Promise.all([abgleich(g, silvester, hole), abgleich(g, silvester, hole)]); await abgleich(g, neu, hole);
assert.deepEqual(art(g), ['icon:png']); assert.ok(da('icon.png')); assert.equal(holt, 1);
await abgleich(g, vorbei, hole); assert.equal(g.gesetzt[1][1], alt(png)); assert.ok(!da('icon.png') && !state.serverbild.icon);
await abgleich(g, vorbei + TAG, hole); assert.equal(g.gesetzt.length, 2, 'ohne Fest passiert nichts');

// Mit vollem Boost: beides bewegt, der Banner wechselt um Mitternacht, das Logo bleibt
delete state.serverbild; g = mach(['ANIMATED_ICON', 'BANNER', 'ANIMATED_BANNER'], 'a_alt');
await abgleich(g, silvester, hole); await abgleich(g, neu, hole); assert.deepEqual(art(g), ['icon:gif', 'banner:gif', 'banner:gif']);
// Discord nimmt das alte bewegte Logo nicht mehr an: dann das Standbild. Vorher gab es keinen Banner: also wieder keiner
g.nein = (a, w) => a === 'icon' && w === alt(gif); await abgleich(g, vorbei, hole); assert.deepEqual(g.gesetzt.slice(3), [['icon', alt(png)], ['banner', null]]);

// Weihnachten geht direkt in Silvester über: gesichert bleibt das Bild von vorher
delete state.serverbild; g = mach([], 'alt'); holt = 0; await abgleich(g, berlinMs(2026, 12, 31, 5, 59), hole); await abgleich(g, berlinMs(2026, 12, 31, 6), hole); await abgleich(g, vorbei, hole);
assert.deepEqual([art(g), holt, g.gesetzt[2][1]], [['icon:png', 'icon:png', 'icon:png'], 1, alt(png)]); assert.notEqual(g.gesetzt[0][1], g.gesetzt[1][1]);

// Von Hand geändert: bleibt für dieses Fest so und wird danach nicht zurückgesetzt
delete state.serverbild; g = mach([], 'alt'); await abgleich(g, silvester, hole); g.icon = 'vonHand'; await abgleich(g, silvester + 1000, hole); await abgleich(g, neu, hole); await abgleich(g, vorbei, hole);
assert.equal(g.icon, 'vonHand'); await abgleich(g, berlinMs(2027, 3, 27, 12), hole); assert.equal(g.gesetzt.length, 2, 'zum nächsten Fest wechselt es wieder');

// Neustart mitten im Wechsel: das eigene Fest-Logo wird nie als vorheriges Bild gesichert
for (const schon of [true, false]) {
  delete state.serverbild; g = mach([], 'alt'); await abgleich(g, silvester, hole); const unser = g.icon; holt = 0;
  Object.assign(state.serverbild.icon, { offen: true }); if (!schon) g.icon = 'alt';
  await abgleich(g, silvester + 1000, hole); assert.equal(holt, schon ? 0 : 1); assert.equal(g.icon === unser, schon); await abgleich(g, vorbei, hole); assert.equal(g.gesetzt.at(-1)[1], alt(png));
}
// Altes Logo nicht sicherbar oder Discord lehnt ab: nichts wird ausgetauscht, neuer Versuch erst nach einer Pause
delete state.serverbild; g = mach([], 'alt'); geht = false; await abgleich(g, vorbei - TAG, hole); assert.equal(g.gesetzt.length, 0); geht = true; assert.ok(!state.serverbild.icon);
await abgleich(g, vorbei - TAG + 60_000, hole); assert.equal(g.gesetzt.length, 0); g.nein = () => true; await abgleich(g, vorbei - TAG + 31 * 60_000, hole); assert.ok(!state.serverbild.icon); g.nein = null;
await abgleich(g, vorbei - TAG + 62 * 60_000, hole); assert.deepEqual(art(g), ['icon:png']);
console.log = log; console.error = err; if (vorher) state.serverbild = vorher; else delete state.serverbild;

// Aufbau des GIFs: Kopf, Größe, Endlosschleife, 36 Bilder, sauberes Ende
const b = await bewegt(logoSvg('weihnachten'), 128); let i = 13 + 768, zahl = 0, schleife = false;
assert.equal(b.subarray(0, 6).toString(), 'GIF89a'); assert.deepEqual([b.readUInt16LE(6), b.readUInt16LE(8)], [128, 128]);
const bloecke = () => { while (b[i]) i += b[i] + 1; i++; };
while (b[i] !== 0x3B) { if (b[i] === 0x21) { schleife ||= b.subarray(i + 3, i + 14).toString() === 'NETSCAPE2.0'; i += 2; bloecke(); } else { assert.equal(b[i], 0x2C); zahl++; i += 11; bloecke(); } }
assert.deepEqual([zahl, schleife, i], [36, true, b.length - 1]);
console.log('OK: Server-Logo und Banner zu den Festen.');
