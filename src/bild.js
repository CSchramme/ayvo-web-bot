// Bilder, die der Bot selbst zeichnet (Wahlergebnis auf Discord). Schrift ist Figtree als fertige Umrisse, damit auf dem Server keine Schriftart installiert sein muss.
import { readFileSync } from 'node:fs';
import { asset } from './ui.js';

let schrift = null;
const S = () => (schrift ??= JSON.parse(readFileSync(asset('fonts/figtree-pfade.json'), 'utf8')));
const zeichen = (s) => [...String(s ?? '').normalize('NFKC')];
/** Nur, was die Schrift kennt: Emojis und Sonderzeichen in Discord-Namen fallen weg. */
export const lesbar = (s, sonst = 'Ohne Namen') => zeichen(s).filter((c) => S()[700][c]).join('').replace(/\s+/g, ' ').trim() || sonst;
export const breite = (s, px, w = 500) => zeichen(s).reduce((n, c) => n + (S()[w][c]?.[0] ?? 0), 0) * px / 1000;
export function kuerze(s, px, max, w = 500) {
  if (breite(s, px, w) <= max) return s;
  let t = zeichen(s);
  while (t.length && breite(`${t.join('')}…`, px, w) > max) t = t.slice(0, -1);
  return `${t.join('').trim()}…`;
}
/** Text als SVG-Umrisse. y ist die Grundlinie, anker: links, mitte oder rechts. */
export function schreibe(s, x, y, px, { w = 500, farbe = '#fff', anker = 'links' } = {}) {
  let pos = 0; const g = S()[w], teile = [];
  for (const c of zeichen(s)) { const q = g[c]; if (!q) continue; if (q[1]) teile.push(`<path transform="translate(${pos})" d="${q[1]}"/>`); pos += q[0]; }
  const k = px / 1000, links = anker === 'rechts' ? x - pos * k : anker === 'mitte' ? x - pos * k / 2 : x;
  return `<g fill="${farbe}" transform="translate(${links.toFixed(2)} ${y}) scale(${k} ${-k})">${teile.join('')}</g>`;
}
/** SVG -> PNG. Fehlt der Zeichner auf dem System, wirft es, und die Karte erscheint ohne Bild. */
export async function png(svg) { const { Resvg } = await import('@resvg/resvg-js'); return Buffer.from(new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng()); }
