// Bilder zu den Festen: das Ayvo-Geistchen, passend verkleidet und bewegt, für die Grüße (feiertage.js) und für Logo und Banner des Servers (serverbild.js).
// Flache Pastellfarben wie in der App. Jede Szene ist eine Schleife: p läuft von 0 bis 1. p = 0 ist auch das Standbild, denn Discord zeigt bewegte Bilder oft nur beim Darüberfahren.
import { imArbeiter } from './arbeiter/arbeiter.js';
import { breite, png, schreibe } from './bild.js';

const W = 1200, H = 600, BILDER = 36, TAKT = 7; // 36 Bilder zu je 70 ms, eine Runde dauert 2,5 Sekunden
const P = { gelb: '#f5d67a', rosa: '#f6b8cf', blau: '#a7cbfa', gruen: '#a6e3b5', lila: '#c4b5f7', orange: '#f7b186', rot: '#ee8d86', weiss: '#fff', tinte: '#0b0b0c' };
const n1 = (x) => Number(x.toFixed(1)), welle = (p, versatz = 0) => Math.sin(2 * Math.PI * (p + versatz));
const rund = (x, y, r, f) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${f}"/>`;
const strich = (d, f, b = 10) => `<path d="${d}" fill="none" stroke="${f}" stroke-width="${n1(b)}" stroke-linecap="round" stroke-linejoin="round"/>`;
const flaeche = (d, f) => `<path d="${d}" fill="${f}"/>`;
const dreh = (inhalt, grad, x, y) => `<g transform="rotate(${grad.toFixed(2)} ${x} ${y})">${inhalt}</g>`;
const schieb = (inhalt, x, y, s = 1) => `<g transform="translate(${n1(x)} ${n1(y)}) scale(${s.toFixed(3)})">${inhalt}</g>`;
const stern = (r, f) => { const q = Array.from({ length: 10 }, (_, i) => { const a = Math.PI * i / 5 - Math.PI / 2, k = i % 2 ? r * 0.46 : r; return `${n1(k * Math.cos(a))} ${n1(k * Math.sin(a))}`; }); return `<path d="M${q.join('L')}Z" fill="${f}" stroke="${f}" stroke-width="${n1(r * 0.16)}" stroke-linejoin="round"/>`; };
/** Strahlen, jeder zweite kürzer. innen und aussen als Anteil von r */
const strahlen = (x, y, r, f, n, b, innen = 0.42, aussen = 1) => Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n - Math.PI / 2, k = i % 2 ? 0.72 : 1, i0 = r * innen * k, i1 = r * aussen * k; return i1 - i0 < 1 ? '' : strich(`M${n1(x + i0 * Math.cos(a))} ${n1(y + i0 * Math.sin(a))}L${n1(x + i1 * Math.cos(a))} ${n1(y + i1 * Math.sin(a))}`, f, b); }).join('');
/** Feuerwerk: Strahlen schießen heraus und verlöschen nach außen. versatz um 0.4 heißt: im Standbild voll zu sehen */
function rakete(p, x, y, r, f, n = 12, b = 9, versatz = 0.4) {
  const q = (p + versatz) % 1, weich = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
  return q > 0.92 ? '' : strahlen(x, y, r, f, n, Math.max(1.5, b * (q > 0.6 ? 1 - (q - 0.6) / 0.4 : 1)), weich((q - 0.24) / 0.9), weich(q / 0.42));
}
const punkte = (p, liste) => liste.map(([x, y, r, f], i) => rund(x, y, r * (1 + 0.28 * welle(p, i / liste.length)), f)).join('');
/** Schnee in Spalten [x, erste Höhe, Größe]. Jede Flocke sinkt in einer Runde genau bis zum Platz der nächsten, so läuft die Schleife ohne Sprung. */
const schnee = (p, spalten, hoehe, abstand) => spalten.map(([x, y0, r], s) => { let o = ''; for (let y = (y0 % abstand) - abstand; y < hoehe + abstand; y += abstand) o += rund(x + 9 * welle(p, s * 0.23), y + p * abstand, r, P.weiss); return o; }).join('');

// Das Geistchen aus dem Logo (assets/site/geist.svg, Feld 930 x 830), hier in seinen eigenen Maßen. froh: lachende Augen, sonst blinzelt es einmal je Runde
const GEIST = 'M148 520 C113 297 277 103 478 103 C672 103 829 268 813 479 C811 510 795 543 816 561 C841 583 864 556 883 545 C922 523 961 554 951 598 C931 687 847 755 759 765 C722 769 710 776 686 809 C636 879 581 901 522 901 C398 901 396 772 284 811 C192 843 88 788 67 704 C49 633 79 563 148 520Z';
const auge = (x, h) => `<rect x="${x}" y="${n1(462 - h / 2)}" width="91" height="${n1(h)}" rx="${n1(Math.min(45.5, h / 2))}" fill="${P.tinte}"/>`;
function geist(froh, p = 0) {
  const zu = Math.max(0, 1 - Math.abs(p - 0.62) / 0.055), h = 224 - 196 * zu;
  return flaeche(GEIST, P.weiss) + (froh ? strich('M340 482c14-62 92-62 106 0M522 482c14-62 92-62 106 0', P.tinte, 34) : auge(348, h) + auge(530, h));
}
/** Schwebt leicht auf und ab und neigt sich dabei */
const schwebe = (p, inhalt, x, y, s) => schieb(dreh(inhalt, 1.6 * welle(p, 0.25) - 1.6, 500, 500), x, y + 9 * welle(p), s);
const muetze = (p) => flaeche('M214 262C250 60 470-70 700-10c110 30 170 110 180 210L790 270z', P.rot) + dreh(rund(884, 226, 58, P.weiss), 5 * welle(p, 0.1), 790, 60) + `<rect x="170" y="212" width="640" height="112" rx="56" fill="${P.weiss}"/>`;
const KLEID = {
  neujahr: (froh, p) => geist(froh, p) + flaeche('M330 170 486-190 640 170C540 214 430 214 330 170z', P.lila) + strich('M392 54 590 40M356 128 622 118', P.gelb, 26) + dreh(strahlen(486, -196, 74 * (1 + 0.16 * welle(p * 2)), P.gelb, 8, 20), 90 * p, 486, -196),
  ostern: (froh, p) => dreh(flaeche('M300 190C190 20 190-190 280-210c100-20 150 190 140 370z', P.weiss) + flaeche('M318 130c-60-110-60-230-30-240s74 120 74 220z', P.rosa), 6 * welle(p), 370, 170)
    + dreh(flaeche('M560 160C560-30 640-220 730-190c90 30 60 240-60 380z', P.weiss) + flaeche('M604 110c10-110 60-220 92-206s0 160-62 236z', P.rosa), -6 * welle(p, 0.12) + 4, 610, 170) + geist(froh, p),
  halloween: (froh, p) => flaeche('M120 236C330 170 640 170 850 236c-10 60-710 60-730 0z', P.lila) + geist(froh, p) + dreh(flaeche('M100 226C260 300 700 300 868 226 780 190 690 180 690 180L560-150c-20-50-70-50-100-10L278 178S190 190 100 226z', P.lila) + strich('M290 166C400 210 580 210 684 166', P.orange, 38), 1.8 * welle(p, 0.4), 484, 230),
  weihnachten: (froh, p) => geist(froh, p) + muetze(p),
};

const ei = (x, y, f, muster, grad, s = 1) => `<g transform="translate(${x} ${y}) rotate(${grad.toFixed(2)} 0 60) scale(${s})"><path d="M0-62c34 0 50 46 50 72 0 32-22 50-50 50s-50-18-50-50c0-26 16-72 50-72z" fill="${f}"/>${strich('M-40-6l16-14 16 14 16-14 16 14 16-14', muster, 9)}${rund(-22, 26, 7, muster)}${rund(2, 34, 7, muster)}${rund(26, 26, 7, muster)}</g>`;
const kuerbis = (p, x, y) => dreh(strich(`M${x} ${y - 62}c4-24 14-34 30-38`, P.gruen, 15) + `<ellipse cx="${x - 40}" cy="${y}" rx="46" ry="60" fill="${P.orange}"/><ellipse cx="${x + 40}" cy="${y}" rx="46" ry="60" fill="${P.orange}"/><ellipse cx="${x}" cy="${y}" rx="48" ry="66" fill="#fbc7a4"/>` + flaeche(`M${x - 44} ${y - 8}l14-24 14 24zM${x + 16} ${y - 8}l14-24 14 24zM${x - 46} ${y + 12}h92c-8 30-30 40-46 40s-38-10-46-40z`, P.tinte), 5 * welle(p, 0.2), x, y + 62);
const fledermaus = (x, y, s, auf) => { const b = n1(18 * s), h = n1(-30 * s * auf); return strich(`M${n1(x - 36 * s)} ${n1(y)}q${b} ${h} ${2 * b} 0q${b} ${h} ${2 * b} 0`, P.lila, 9); };
const stiefel = strich('M-18-20v-44a22 22 0 0 1 44 0', P.gruen, 15) + rund(-34, -34, 20, P.orange) + flaeche('M-46 0h92v104c0 14 10 20 34 26 30 8 38 24 38 48H-46z', P.rot) + '<rect x="-60" y="-16" width="120" height="46" rx="23" fill="#fff"/><rect x="-46" y="160" width="164" height="20" rx="10" fill="#fff"/>';
const tanne = (p) => `<rect x="-17" y="330" width="34" height="60" rx="8" fill="${P.orange}"/>` + [[0, 150, 78], [84, 260, 108], [176, 344, 136]].map(([a, b, w]) => `<path d="M0 ${a}L${w} ${b}H${-w}Z" fill="${P.gruen}" stroke="${P.gruen}" stroke-width="22" stroke-linejoin="round"/>`).join('') + schieb(dreh(stern(36, P.gelb), 8 * welle(p), 0, 0), 0, -14, 1 + 0.12 * welle(p, 0.1))
  + [[-24, 112, P.rot], [34, 196, P.gelb], [-48, 222, P.blau], [60, 306, P.rot], [2, 300, P.lila]].map(([x, y, f], i) => rund(x, y, 11 + 5 * Math.max(0, welle(p, i / 5)), f)).join('');
const geschenk = (x, y, f, band, s = 1) => schieb(`<rect x="-52" y="-20" width="104" height="84" rx="12" fill="${f}"/><rect x="-60" y="-36" width="120" height="32" rx="10" fill="${f}"/><rect x="-10" y="-36" width="20" height="100" fill="${band}"/>${strich('M0-38c-40-36-54 2 0 0c54 2 40-36 0 0', band, 10)}`, x, y, s);
const huepf = (p, versatz) => -12 * Math.max(0, welle(p, versatz)); // hüpft in der ersten Hälfte, ruht in der zweiten
/** Fahne aus drei Streifen, weht vom Mast (x) nach links, am Mast hält sie still */
const fahne = (p, x, y, b, h) => ['#2c2c2e', P.rot, P.gelb].map((f, i) => { const kante = (dy) => Array.from({ length: 25 }, (_, k) => { const t = k / 24; return [n1(x - t * b), n1(y + dy + 13 * Math.min(1, t * 2.2) * Math.sin(2 * Math.PI * (t * 1.15 - p)))]; }); return flaeche(`M${[...kante(i * h), ...kante((i + 1) * h + (i < 2 ? 1 : 0)).reverse()].map((q) => q.join(' ')).join('L')}Z`, f); }).join('');

/** Die Szene rechts im Bild. t: auf farbigem Grund fürs Team */
const SZENEN = {
  neujahr: (p, t) => rakete(p, 1072, 118, 92, t ? P.weiss : P.gelb, 12, 9, 0.4) + rakete(p, 712, 118, 66, t ? P.tinte : P.rosa, 10, 8, 0.52) + rakete(p, 1128, 318, 48, t ? P.tinte : P.blau, 8, 7, 0.32) + punkte(p, [[640, 236, 8, t ? P.weiss : P.gruen], [806, 58, 8, P.lila], [1150, 226, 8, P.rosa], [664, 420, 7, P.gelb]]) + schwebe(p, KLEID.neujahr(true, p), 700, 190, 0.43),
  ostern: (p) => punkte(p, [[660, 150, 9, P.gelb], [1130, 120, 9, P.rosa], [1140, 300, 8, P.gruen]]) + schwebe(p, KLEID.ostern(true, p), 716, 176, 0.43) + ei(690, 500, P.gelb, P.orange, -10 + 8 * welle(p)) + ei(1066, 506, P.blau, P.weiss, 8 + 7 * welle(p, 0.3)) + ei(1136, 520, P.gruen, P.gelb, 16 + 7 * welle(p, 0.55), 0.8),
  einheit: (p) => punkte(p, [[668, 180, 8, P.gelb], [1142, 420, 8, P.rot]]) + schwebe(p, geist(true), 652, 196, 0.42) + fahne(p, 1072, 48, 186, 44) + '<rect x="1068" y="34" width="14" height="470" rx="7" fill="#d4d7dc"/>',
  halloween: (p) => rund(1064, 146, 88, P.gelb) + fledermaus(686 + 14 * welle(p, 0.2), 150 + 10 * welle(p), 1, 0.45 + 0.55 * Math.cos(4 * Math.PI * p)) + fledermaus(1118 + 10 * welle(p, 0.6), 330 + 9 * welle(p, 0.4), 0.8, 0.45 + 0.55 * Math.cos(4 * Math.PI * p + 1)) + schwebe(p, KLEID.halloween(false, p), 676, 176, 0.44) + kuerbis(p, 1056, 474),
  nikolaus: (p) => schnee(p, [[652, 130, 8], [746, 40, 6], [842, 170, 7], [936, 70, 6], [1030, 150, 8], [1116, 30, 6], [1168, 120, 7]], H, 200) + schwebe(p, KLEID.weihnachten(true, p), 644, 164, 0.42) + dreh(schieb(stiefel, 1092, 384, 0.76), 5 * welle(p, 0.3), 1090, 518),
  weihnachten: (p) => schnee(p, [[650, 120, 7], [744, 30, 6], [840, 170, 7], [936, 60, 6], [1160, 100, 7]], H, 200) + schieb(tanne(p), 1058, 122, 0.88) + schwebe(p, KLEID.weihnachten(true, p), 640, 176, 0.42) + geschenk(976, 452 + huepf(p, 0), P.blau, P.weiss) + geschenk(1092, 478 + huepf(p, 0.35), P.rosa, P.gelb, 0.78),
};
const rahmen = (w, h, grund, inhalt) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${grund}"/>${inhalt}</svg>`;
const TEAMGRUND = { neujahr: P.blau, ostern: P.lila, einheit: P.lila, halloween: P.blau, nikolaus: P.blau, weihnachten: P.orange }; // Farben, auf denen nichts von der Szene verschwindet

/** key: Szene, zeilen: Überschrift (höchstens drei kurze Zeilen), unter: kleine Zeile darunter. Ergebnis: Zeichner für eine Stelle der Schleife */
export function feiertagsSvg(key, { zeilen, unter, team = false }) {
  const bg = team ? TEAMGRUND[key] : '#000', schrift = team ? P.tinte : '#fff';
  let px = 92; while (Math.max(...zeilen.map((z) => breite(z, px, 700))) > 540) px -= 2;
  const zeile = px * 1.04, y0 = 318 - zeilen.length * zeile / 2 + px * 0.78;
  const fest = `<g transform="translate(72 62) scale(.056)">${flaeche(GEIST, schrift)}<rect x="348" y="350" width="91" height="224" rx="45.5" fill="${bg}"/><rect x="530" y="350" width="91" height="224" rx="45.5" fill="${bg}"/></g>` + schreibe(team ? 'Ayvo Team' : 'Ayvo', 138, 104, 34, { w: 700, farbe: schrift })
    + zeilen.map((z, i) => schreibe(z, 72, y0 + i * zeile, px, { w: 700, farbe: schrift })).join('') + schreibe(unter, 74, y0 + (zeilen.length - 1) * zeile + 60, 30, { farbe: team ? '#2c2c2e' : '#a1a1a6' });
  return (p = 0) => rahmen(W, H, bg, SZENEN[key](p, team) + fest);
}

// ---------- Logo und Banner des Servers ----------
const GRUND = '#0d0f12'; // wie das normale Server-Logo
/** Quadratisch, mit denselben Augen wie das Logo. Alles Wichtige liegt im Kreis, den Discord ausschneidet. */
const LOGO = {
  neujahr: [208, 322, 0.6, (p) => rakete(p, 232, 292, 112, P.rosa, 10, 17, 0.4) + rakete(p, 792, 292, 112, P.blau, 10, 17, 0.5)],
  ostern: [200, 304, 0.62, (p) => punkte(p, [[196, 330, 20, P.gelb], [838, 330, 20, P.gruen]])],
  halloween: [206, 278, 0.62, () => rund(772, 262, 104, P.gelb)],
  weihnachten: [167, 214, 0.68, (p) => schnee(p, [[90, 260, 16], [196, 80, 20], [322, 158, 16], [500, 60, 14], [668, 120, 15], [822, 246, 20], [940, 150, 16]], 1024, 342)],
};
export const logoSvg = (key) => { const [x, y, s, drum] = LOGO[key]; return (p = 0) => rahmen(1024, 1024, GRUND, drum(p) + schwebe(p, KLEID[key](false, p), x, y, s)); };
/** 16:9. Oben links legt Discord den Servernamen darüber, deshalb beginnt der Text tiefer. */
export function bannerSvg(key, zeilen) {
  let px = 84; while (Math.max(...zeilen.map((z) => breite(z, px, 700))) > 530) px -= 2;
  const fest = `<g transform="translate(68 186) scale(.085)">${geist(false)}</g>${schreibe('Ayvo', 164, 244, 50, { w: 700 })}` + zeilen.map((z, i) => schreibe(z, 72, 348 + i * px * 1.06, px, { w: 700 })).join('') + schreibe('ayvo-home.eu', 74, 348 + (zeilen.length - 1) * px * 1.06 + 64, 30, { farbe: '#a1a1a6' });
  return (p = 0) => rahmen(1200, 675, GRUND, `<g transform="translate(0 44)">${SZENEN[key](p, false)}</g>${fest}`);
}

// ---------- Ausgabe ----------
export const standbild = (zeichner) => png(zeichner(0));
/** Animiertes GIF, breit: Breite in Pixeln. Rechnet in einem eigenen Thread, damit der Bot solange weiter antwortet. */
export const bewegt = async (zeichner, breit) => Buffer.from((await imArbeiter('gif.js', { svgs: Array.from({ length: BILDER }, (_, i) => zeichner(i / BILDER)), takt: TAKT, breit }, { sekunden: 90, mb: 512 })).gif);
