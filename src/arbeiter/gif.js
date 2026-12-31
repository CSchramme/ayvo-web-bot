// Macht aus SVG-Bildern ein animiertes GIF. Läuft als eigener Thread (arbeiter.js). Die Bilder sind flach gefärbt, deshalb reicht eine gemeinsame Palette mit 255 Farben.
import { parentPort, workerData } from 'node:worker_threads';
import { Resvg } from '@resvg/resvg-js';

const { svgs, takt, breit } = workerData, LEER = 255;
const pixel = (svg) => { const b = new Resvg(svg, { font: { loadSystemFonts: false }, fitTo: { mode: 'width', value: breit } }).render(), p = b.pixels, px = new Uint32Array(p.length / 4); for (let i = 0, j = 0; j < px.length; i += 4, j++) px[j] = p[i] << 16 | p[i + 1] << 8 | p[i + 2]; return { w: b.width, h: b.height, px }; };

/** Häufigste Farben zuerst, fast gleiche nur einmal */
function palette(bilder) {
  const zahl = new Map(); for (const { px } of bilder) for (let i = 0; i < px.length;) { const f = px[i], a = i; while (i < px.length && px[i] === f) i++; zahl.set(f, (zahl.get(f) ?? 0) + i - a); } // gleiche Farbe am Stück nur einmal nachschlagen
  const farben = [], nah = (a, b, d) => Math.abs((a >> 16) - (b >> 16)) + Math.abs((a >> 8 & 255) - (b >> 8 & 255)) + Math.abs((a & 255) - (b & 255)) < d;
  const liste = [...zahl].sort((a, b) => b[1] - a[1]).map(([f]) => f);
  for (const d of [18, 10]) for (const f of liste) { if (farben.length >= LEER) break; if (!farben.some((x) => nah(x, f, d))) farben.push(f); }
  const merke = new Map(farben.map((f, i) => [f, i]));
  return { farben, nummer: (f) => { let n = merke.get(f); if (n === undefined) { let best = Infinity; farben.forEach((x, i) => { const r = (x >> 16) - (f >> 16), g = (x >> 8 & 255) - (f >> 8 & 255), b = (x & 255) - (f & 255), a = r * r + g * g + b * b; if (a < best) { best = a; n = i; } }); merke.set(f, n); } return n; } };
}

/** LZW wie im GIF-Format, 8 Bit je Bildpunkt */
function lzw(punkte) {
  const aus = [8]; let block = [], rest = 0, bits = 0, breite = 9, naechster = 258, tabelle = new Map();
  const byte = (b) => { block.push(b); if (block.length === 255) { aus.push(255, ...block); block = []; } };
  const code = (c) => { rest |= c << bits; bits += breite; while (bits >= 8) { byte(rest & 255); rest >>>= 8; bits -= 8; } };
  code(256); let vor = punkte[0];
  for (let i = 1; i < punkte.length; i++) {
    const k = vor << 8 | punkte[i], da = tabelle.get(k);
    if (da !== undefined) { vor = da; continue; }
    code(vor);
    if (naechster === 4096) { code(256); tabelle = new Map(); naechster = 258; breite = 9; } else { tabelle.set(k, naechster++); if (naechster > (1 << breite) && breite < 12) breite++; }
    vor = punkte[i];
  }
  code(vor); code(257); if (bits) byte(rest & 255);
  if (block.length) aus.push(block.length, ...block);
  aus.push(0); return Buffer.from(aus);
}

const bilder = svgs.map(pixel), { w, h } = bilder[0], { farben, nummer } = palette(bilder), zwei = (n) => [n & 255, n >> 8];
const teile = [Buffer.from('GIF89a'), Buffer.from([...zwei(w), ...zwei(h), 0xF7, 0, 0]), Buffer.from(Array.from({ length: 256 }, (_, i) => farben[i] ?? 0).flatMap((f) => [f >> 16, f >> 8 & 255, f & 255])), Buffer.from([0x21, 0xFF, 11]), Buffer.from('NETSCAPE2.0'), Buffer.from([3, 1, 0, 0, 0])];
let vorher = null;
for (const { px } of bilder) {
  const jetzt = new Uint8Array(px.length); for (let i = 0; i < px.length;) { const f = px[i], n = nummer(f), a = i; while (i < px.length && px[i] === f) i++; jetzt.fill(n, a, i); }
  let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1;
  if (vorher) { // nur den Ausschnitt speichern, der sich ändert, Unverändertes darin bleibt durchsichtig
    x0 = w; y0 = h; x1 = y1 = 0;
    for (let i = 0, y = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (jetzt[i] !== vorher[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    if (x0 > x1) x0 = x1 = y0 = y1 = 0;
  }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, aus = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y + y0) * w + x + x0; aus[y * bw + x] = vorher && jetzt[i] === vorher[i] ? LEER : jetzt[i]; }
  teile.push(Buffer.from([0x21, 0xF9, 4, vorher ? 5 : 4, ...zwei(takt), LEER, 0, 0x2C, ...zwei(x0), ...zwei(y0), ...zwei(bw), ...zwei(bh), 0]), lzw(aus));
  vorher = jetzt;
}
teile.push(Buffer.from([0x3B]));
parentPort.postMessage({ gif: Buffer.concat(teile) });
