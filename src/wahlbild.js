// Das Wahlergebnis als Bild für Discord: wer gewonnen hat, ein Balken je Person, darunter Beteiligung und Stimmen.
// Farben wie in web/app.css. Nur gewählte Personen bekommen Farbe, alle anderen Balken bleiben grau.
import { breite, kuerze, lesbar, png, schreibe } from './bild.js';

const W = 1200, RAND = 56, MAX = 10;
const F = { bg: '#000', karte: '#161617', spur: '#2c2c2e', grau: '#8e8e93', text: '#fff', leise: '#a1a1a6', gruen: '#a6e3b5', gelb: '#f5c04e', tinte: '#0b0b0c' };
const kasten = (x, y, b, h, r, f) => `<rect x="${x}" y="${y}" width="${b}" height="${h}" rx="${r}" fill="${f}"/>`;
const komma = (n) => String(n).replace('.', ',');

/** Profilbild von Discord, höchstens 4 Sekunden. Ohne Bild kommt der Anfangsbuchstabe. */
async function avatar(url) {
  try {
    if (new URL(url).hostname !== 'cdn.discordapp.com') return null;
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) }), b = Buffer.from(await r.arrayBuffer());
    return r.ok && b.length < 2_000_000 && b.subarray(1, 4).toString() === 'PNG' ? `data:image/png;base64,${b.toString('base64')}` : null;
  } catch { return null; }
}
const kreis = (id, cx, cy, r, bild, name, farbe) => (bild ? `<clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><image href="${bild}" x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" clip-path="url(#${id})"/>`
  : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${farbe}"/>${schreibe(lesbar(name, 'A')[0].toUpperCase(), cx, cy + r * 0.36, r, { w: 700, farbe: F.tinte, anker: 'mitte' })}`);

export function ergebnisSvg(w, bilder = {}) {
  const e = w.ergebnis, reihen = e.reihen.slice(0, MAX), sieger = e.reihen.filter((r) => r.gewaehlt), innen = W - 2 * RAND, out = [];
  let y = RAND + 26;
  out.push(schreibe(w.stichwahlVon ? 'Ergebnis der Stichwahl' : 'Wahlergebnis', RAND, y, 30, { farbe: F.leise }));
  y += 68; out.push(schreibe(kuerze(lesbar(w.amt, 'Wahl'), 62, innen, 700), RAND, y, 62, { w: 700 }));
  y += 44;
  // Wer gewonnen hat
  const kopf = sieger.length ? sieger.slice(0, 5) : [], hoehe = sieger.length === 1 ? 184 : 120;
  if (kopf.length === 1) {
    const s = kopf[0]; out.push(kasten(RAND, y, innen, hoehe, 36, F.gruen), kreis('s0', RAND + 96, y + 92, 60, bilder[s.id], s.name, '#fff'));
    out.push(schreibe('Gewählt', RAND + 186, y + 72, 28, { farbe: F.tinte }), schreibe(kuerze(lesbar(s.name), 52, innen - 186 - 270, 700), RAND + 186, y + 130, 52, { w: 700, farbe: F.tinte }), schreibe(`${komma(s.prozent)} %`, W - RAND - 40, y + 116, 68, { w: 700, farbe: F.tinte, anker: 'rechts' }));
  } else {
    const satz = kopf.length ? `Gewählt: ${kopf.map((s) => lesbar(s.name)).join(', ')}` : e.gleichstand.length ? 'Gleichstand, es folgt eine Stichwahl' : 'Niemand hat die nötige Mehrheit';
    out.push(kasten(RAND, y, innen, hoehe, 36, kopf.length ? F.gruen : F.gelb), schreibe(kuerze(satz, 40, innen - 80, 700), RAND + 40, y + 74, 40, { w: 700, farbe: F.tinte }));
  }
  y += hoehe + 24;
  // Ein Balken je Person
  const zeile = 92, h = reihen.length * zeile + 44; out.push(kasten(RAND, y, innen, h, 36, F.karte)); y += 26;
  for (const [i, r] of reihen.entries()) {
    const x0 = RAND + 40, x1 = W - RAND - 40, voll = x1 - x0 - 88, mitte = y + 8, bx = x0 + 88;
    const zahl = `${komma(r.prozent)} %`, klein = e.jaNein ? `${r.stimmen} Ja, ${r.nein} Nein` : `${r.stimmen} ${r.stimmen === 1 ? 'Stimme' : 'Stimmen'}`;
    out.push(kreis(`k${i}`, x0 + 30, mitte + 32, 30, bilder[r.id], r.name, r.gewaehlt ? F.gruen : F.grau));
    const rechts = breite(zahl, 32, 700); out.push(schreibe(zahl, x1, mitte + 28, 32, { w: 700, anker: 'rechts' }), schreibe(klein, x1 - rechts - 18, mitte + 28, 24, { farbe: F.leise, anker: 'rechts' }));
    out.push(schreibe(kuerze(lesbar(r.name), 32, voll - rechts - breite(klein, 24) - 60, 700), bx, mitte + 28, 32, { w: 700 }));
    out.push(kasten(bx, mitte + 46, voll, 14, 7, F.spur)); if (r.prozent) out.push(kasten(bx, mitte + 46, Math.max(14, voll * r.prozent / 100).toFixed(1), 14, 7, r.gewaehlt ? F.gruen : F.grau));
    y += zeile;
  }
  y += 18 + 24;
  // Kennzahlen als eine Karte
  const werte = [[e.beteiligung === null ? '–' : `${komma(e.beteiligung)} %`, 'Wahlbeteiligung'], [String(e.abgegeben), 'abgegebene Stimmen'], [String(e.enthaltung), e.enthaltung === 1 ? 'Enthaltung' : 'Enthaltungen']];
  out.push(kasten(RAND, y, innen, 132, 36, F.karte));
  werte.forEach(([z, l], i) => { const x = RAND + 40 + i * (innen / 3); out.push(schreibe(z, x, y + 68, 46, { w: 700 }), schreibe(l, x, y + 104, 24, { farbe: F.leise })); });
  y += 132 + RAND;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${y}" viewBox="0 0 ${W} ${y}"><rect width="${W}" height="${y}" fill="${F.bg}"/>${out.join('')}</svg>`;
}
export async function ergebnisBild(w) {
  const bilder = Object.fromEntries(await Promise.all(w.ergebnis.reihen.slice(0, MAX).map(async (r) => [r.id, await avatar(r.avatar)])));
  return png(ergebnisSvg(w, bilder));
}
