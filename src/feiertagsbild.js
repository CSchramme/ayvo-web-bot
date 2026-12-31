// Bilder zu den Feiertagsgrüßen (feiertage.js): das Ayvo-Geistchen, passend verkleidet. Flache Pastellfarben auf Schwarz wie in der App, das Team bekommt dieselbe Szene auf Farbe.
import { breite, png, schreibe } from './bild.js';

const W = 1200, H = 600;
const P = { gelb: '#f5d67a', rosa: '#f6b8cf', blau: '#a7cbfa', gruen: '#a6e3b5', lila: '#c4b5f7', orange: '#f7b186', rot: '#ee8d86', weiss: '#fff', tinte: '#0b0b0c', karte: '#161617' };
const rund = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
const strich = (d, f, b = 10) => `<path d="${d}" fill="none" stroke="${f}" stroke-width="${b}" stroke-linecap="round" stroke-linejoin="round"/>`;
const flaeche = (d, f, mehr = '') => `<path d="${d}" fill="${f}" ${mehr}/>`;
const stern = (x, y, r, f, zacken = 5, innen = 0.46) => { const p = Array.from({ length: zacken * 2 }, (_, i) => { const a = Math.PI * i / zacken - Math.PI / 2, q = i % 2 ? r * innen : r; return `${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}`; }); return `<path d="M${p.join('L')}Z" fill="${f}" stroke="${f}" stroke-width="${(r * 0.16).toFixed(1)}" stroke-linejoin="round"/>`; };
/** Feuerwerk aus Strichen, jeder zweite kürzer */
const funken = (x, y, r, f, n = 12, b = 9) => Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n - Math.PI / 2, i0 = r * 0.42, i1 = i % 2 ? r * 0.72 : r; return strich(`M${(x + i0 * Math.cos(a)).toFixed(1)} ${(y + i0 * Math.sin(a)).toFixed(1)}L${(x + i1 * Math.cos(a)).toFixed(1)} ${(y + i1 * Math.sin(a)).toFixed(1)}`, f, b); }).join('');
const punkte = (liste) => liste.map(([x, y, r, f]) => rund(x, y, r, f)).join('');

// Das Geistchen aus dem Logo (assets/site/geist.svg, Feld 930 x 830), hier in seinen eigenen Maßen. froh: lachende Augen
const GEIST = 'M148 520 C113 297 277 103 478 103 C672 103 829 268 813 479 C811 510 795 543 816 561 C841 583 864 556 883 545 C922 523 961 554 951 598 C931 687 847 755 759 765 C722 769 710 776 686 809 C636 879 581 901 522 901 C398 901 396 772 284 811 C192 843 88 788 67 704 C49 633 79 563 148 520Z';
const geist = (froh, farbe = P.weiss) => flaeche(GEIST, farbe) + (froh ? strich('M340 482c14-62 92-62 106 0M522 482c14-62 92-62 106 0', P.tinte, 34) : `<rect x="348" y="350" width="91" height="224" rx="45.5" fill="${P.tinte}"/><rect x="530" y="350" width="91" height="224" rx="45.5" fill="${P.tinte}"/>`);
/** Szene in Geist-Maßen, rechts im Bild */
const buehne = (inhalt, x = 690, y = 92, s = 0.5) => `<g transform="translate(${x} ${y}) scale(${s})">${inhalt}</g>`;
const muetze = (f, rand = P.weiss) => flaeche('M214 262C250 60 470-70 700-10c110 30 170 110 180 210-60-50-120-60-170-40 40 40 60 80 62 122z', f) + rund(884, 226, 58, rand) + `<rect x="170" y="212" width="640" height="112" rx="56" fill="${rand}"/>`;

const SZENEN = {
  neujahr: (t) => [funken(1072, 118, 88, t ? P.weiss : P.gelb) + funken(712, 118, 62, t ? P.tinte : P.rosa, 10, 8) + funken(1128, 318, 44, t ? P.tinte : P.blau, 8, 7) + punkte([[640, 236, 8, t ? P.weiss : P.gruen], [806, 58, 8, P.lila], [1150, 226, 8, P.rosa], [664, 420, 7, P.gelb]]),
    buehne(geist(true) + flaeche('M330 170 486-190 640 170C540 214 430 214 330 170z', P.lila) + strich('M392 54 590 40M356 128 622 118', P.gelb, 26) + funken(486, -196, 74, P.gelb, 8, 20), 700, 190, 0.43)],
  ostern: () => [punkte([[660, 150, 9, P.gelb], [1130, 120, 9, P.rosa], [1140, 300, 8, P.gruen]]),
    buehne(flaeche('M300 190C190 20 190-190 280-210c100-20 150 190 140 370zM560 160C560-30 640-220 730-190c90 30 60 240-60 380z', P.weiss) + flaeche('M318 130c-60-110-60-230-30-240s74 120 74 220zM604 110c10-110 60-220 92-206s0 160-62 236z', P.rosa) + geist(true), 716, 176, 0.43)
    + ei(690, 500, P.gelb, P.orange, -14) + ei(1066, 506, P.blau, P.weiss, 12) + ei(1136, 520, P.gruen, P.gelb, 20, 0.8)],
  einheit: () => [punkte([[668, 180, 8, P.gelb], [1142, 420, 8, P.rot]]),
    buehne(geist(true), 652, 196, 0.42) + `<rect x="1068" y="34" width="14" height="470" rx="7" fill="#d4d7dc"/>` + ['#2c2c2e', P.rot, P.gelb].map((f, i) => flaeche(`M1068 ${44 + i * 44}c-46-24-92 24-138 0s-46-8-46-8v44s0-16 46 8 92-24 138 0z`, f)).join('')],
  halloween: () => [rund(1064, 146, 88, P.gelb) + strich('M650 150q18-26 36 0q18-26 36 0M1090 330q14-20 28 0q14-20 28 0', P.lila, 9),
    buehne(flaeche('M120 236C330 170 640 170 850 236c-10 60-710 60-730 0z', P.lila) + geist(false) + flaeche('M100 226C260 300 700 300 868 226 780 190 690 180 690 180L560-150c-20-50-70-50-100-10L278 178S190 190 100 226z', P.lila) + strich('M290 166C400 210 580 210 684 166', P.orange, 38), 676, 176, 0.44)
    + kuerbis(1056, 474)],
  nikolaus: () => [punkte([[664, 130, 8, P.weiss], [742, 78, 6, P.weiss], [1120, 96, 9, P.weiss], [1150, 260, 6, P.weiss], [640, 330, 7, P.weiss], [900, 52, 6, P.weiss]]),
    buehne(geist(true) + muetze(P.rot), 644, 164, 0.42) + `<g transform="translate(1092 384) scale(.76)">${stiefel(0, 0)}</g>`],
  weihnachten: () => [punkte([[650, 120, 7, P.weiss], [1150, 80, 8, P.weiss], [900, 46, 6, P.weiss], [626, 300, 6, P.weiss], [1158, 300, 6, P.weiss]]),
    `<g transform="translate(1058 122) scale(.88)">${tanne(0, 0)}</g>` + buehne(geist(true) + muetze(P.rot), 640, 176, 0.42) + geschenk(976, 452, P.blau, P.weiss) + geschenk(1092, 478, P.rosa, P.gelb, 0.78)],
};
function ei(x, y, f, muster, dreh, s = 1) { return `<g transform="translate(${x} ${y}) rotate(${dreh}) scale(${s})"><path d="M0-62c34 0 50 46 50 72 0 32-22 50-50 50s-50-18-50-50c0-26 16-72 50-72z" fill="${f}"/>${strich('M-40-6l16-14 16 14 16-14 16 14 16-14', muster, 9)}${punkte([[-22, 26, 7, muster], [2, 34, 7, muster], [26, 26, 7, muster]])}</g>`; }
function kuerbis(x, y) { return `<path d="M${x} ${y - 62}c4-24 14-34 30-38" fill="none" stroke="${P.gruen}" stroke-width="15" stroke-linecap="round"/>` + `<ellipse cx="${x - 40}" cy="${y}" rx="46" ry="60" fill="${P.orange}"/><ellipse cx="${x + 40}" cy="${y}" rx="46" ry="60" fill="${P.orange}"/><ellipse cx="${x}" cy="${y}" rx="48" ry="66" fill="#fbc7a4"/>` + flaeche(`M${x - 44} ${y - 8}l14-24 14 24zM${x + 16} ${y - 8}l14-24 14 24zM${x - 46} ${y + 12}h92c-8 30-30 40-46 40s-38-10-46-40z`, P.tinte); }
function stiefel(x, y) { return flaeche(`M${x - 46} ${y}h92v104c0 14 10 20 34 26 30 8 38 24 38 48H${x - 46}z`, P.rot) + `<rect x="${x - 60}" y="${y - 16}" width="120" height="46" rx="23" fill="${P.weiss}"/>` + strich(`M${x - 18} ${y - 20}v-44a22 22 0 0 1 44 0`, P.gruen, 15) + rund(x - 34, y - 34, 20, P.orange) + `<rect x="${x - 46}" y="${y + 160}" width="164" height="20" rx="10" fill="${P.weiss}"/>`; }
function tanne(x, y) { return `<rect x="${x - 17}" y="${y + 330}" width="34" height="60" rx="8" fill="${P.orange}"/>` + [[0, 150, 78], [84, 260, 108], [176, 344, 136]].map(([a, b, w]) => `<path d="M${x} ${y + a}L${x + w} ${y + b}H${x - w}Z" fill="${P.gruen}" stroke="${P.gruen}" stroke-width="22" stroke-linejoin="round"/>`).join('') + stern(x, y - 14, 36, P.gelb) + punkte([[x - 24, y + 112, 11, P.rot], [x + 34, y + 196, 11, P.gelb], [x - 48, y + 222, 11, P.blau], [x + 60, y + 306, 11, P.rot], [x + 2, y + 300, 11, P.lila]]); }
function geschenk(x, y, f, band, s = 1) { return `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-52" y="-20" width="104" height="84" rx="12" fill="${f}"/><rect x="-60" y="-36" width="120" height="32" rx="10" fill="${f}"/><rect x="-10" y="-36" width="20" height="100" fill="${band}"/>${strich('M0-38c-40-36-54 2 0 0c54 2 40-36 0 0', band, 10)}</g>`; }

/** key: Szene, zeilen: Überschrift (höchstens drei kurze Zeilen), unter: kleine Zeile darunter */
export function feiertagsSvg(key, { zeilen, unter, team = false }) {
  const bg = team ? { neujahr: P.blau, ostern: P.lila, einheit: P.lila, halloween: P.blau, nikolaus: P.blau, weihnachten: P.orange }[key] : '#000', schrift = team ? P.tinte : '#fff', leise = team ? '#2c2c2e' : '#a1a1a6';
  let px = 92; while (Math.max(...zeilen.map((z) => breite(z, px, 700))) > 540) px -= 2;
  const hoehe = zeilen.length * px * 1.04, y0 = 318 - hoehe / 2 + px * 0.78;
  const text = zeilen.map((z, i) => schreibe(z, 72, y0 + i * px * 1.04, px, { w: 700, farbe: schrift })).join('') + schreibe(unter, 74, y0 + (zeilen.length - 1) * px * 1.04 + 60, 30, { farbe: leise });
  const marke = `<g transform="translate(72 62) scale(.056)">${flaeche(GEIST, schrift)}<rect x="348" y="350" width="91" height="224" rx="45.5" fill="${bg}"/><rect x="530" y="350" width="91" height="224" rx="45.5" fill="${bg}"/></g>` + schreibe(team ? 'Ayvo Team' : 'Ayvo', 138, 104, 34, { w: 700, farbe: schrift });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${bg}"/>${SZENEN[key](team).join('')}${marke}${text}</svg>`;
}
export const feiertagsBild = async (key, daten) => png(feiertagsSvg(key, daten));
