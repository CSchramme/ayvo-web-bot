// Bewerbung als PDF im Ayvo-Design: Header-Grafik aus dem Logo-Stil, darunter die Angaben druckfreundlich auf Weiß.
import { readFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { DEV_TASK } from './config.js';
import { asset } from './ui.js';

const [W, H] = [595.28, 841.89]; // A4
const M = 56; // Seitenrand
const INK = rgb(0.067, 0.075, 0.086);
const MUTED = rgb(0.43, 0.45, 0.49);
const LINE = rgb(0.87, 0.88, 0.9);

/** Bricht Text auf die Breite um. Absätze bleiben erhalten, überlange Wörter werden geteilt. */
function wrap(text, font, size, width) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (font.widthOfTextAtSize(word, size) > width) { // z.B. lange Links
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut--;
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/**
 * a: { num, name, tag, userId, age, position, hours, about, experience, motivation, at }
 * Rückgabe: PDF als Uint8Array.
 */
export async function applicationPdf(a) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const header = await doc.embedPng(await readFile(asset('headers/bewerbung.png')));
  // Die Standardschrift kennt nur westeuropäische Zeichen: Emojis und Ähnliches fallen weg statt den Export abzubrechen.
  const known = new Set(font.getCharacterSet());
  const clean = (s) => [...String(s ?? '').normalize('NFC').replace(/\r/g, '')].filter((c) => c === '\n' || known.has(c.codePointAt(0))).join('').trim();
  const date = new Date(a.at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'short' });
  const name = clean(a.name) || clean(a.tag) || 'Unbekannt';
  doc.setTitle(`Bewerbung von ${name}`);
  doc.setAuthor(name);
  doc.setSubject(`Bewerbung als ${a.position} bei Ayvo`);
  doc.setCreator('Ayvo Team-Panel');
  doc.setCreationDate(new Date(a.at));

  let page;
  let y;
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const need = (h) => { if (y - h < M + 24) newPage(); };
  const text = (s, { f = font, size = 10.5, color = INK, lead = 1.45 } = {}) => {
    for (const line of wrap(clean(s), f, size, W - 2 * M)) {
      need(size * lead);
      page.drawText(line, { x: M, y: y - size, size, font: f, color });
      y -= size * lead;
    }
  };
  const rule = (gap = 14) => { page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: LINE }); y -= gap; };

  // Kopf: Grafik über die volle Breite, dann Titel
  newPage();
  const hh = (W * header.height) / header.width;
  page.drawImage(header, { x: 0, y: H - hh, width: W, height: hh });
  y = H - hh - 42;
  text(`Bewerbung von ${name}`, { f: bold, size: 22, lead: 1.25 });
  y -= 2;
  text(`${a.position}  ·  Bewerbung Nr. ${a.num}  ·  eingegangen am ${date}`, { size: 10, color: MUTED });
  y -= 14;

  // Eckdaten als zweispaltige Tabelle
  rule(18);
  for (const [label, value] of [
    ['Discord', `@${a.tag}`], ['Discord-ID', a.userId], ['Alter', `${a.age} Jahre`],
    ['Position', a.position], ['Verfügbarkeit', a.hours],
    ...(a.github ? [['GitHub', a.github], ['Vibe Coding', a.vibe]] : []),
  ]) {
    const lines = wrap(clean(value), font, 10.5, W - 2 * M - 130);
    need(lines.length * 15 + 8);
    page.drawText(label, { x: M, y: y - 10.5, size: 9.5, font: bold, color: MUTED });
    lines.forEach((l, i) => page.drawText(l, { x: M + 130, y: y - 10.5 - i * 15, size: 10.5, font, color: INK }));
    y -= lines.length * 15 + 8;
  }
  y -= 4;
  rule(26);

  // Freitexte
  for (const [title, body] of [['Über mich', a.about], ['Erfahrung', a.experience], ['Motivation', a.motivation]]) {
    if (!clean(body)) continue;
    need(60);
    text(title.toUpperCase(), { f: bold, size: 9.5, color: MUTED, lead: 1.6 });
    text(body);
    y -= 18;
  }

  // Fußzeile auf jeder Seite
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: M - 6 }, end: { x: W - M, y: M - 6 }, thickness: 0.6, color: LINE });
    p.drawText(`Ayvo  ·  Bewerbung von ${name}  ·  vertraulich`, { x: M, y: M - 22, size: 8, font, color: MUTED });
    const n = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 8), y: M - 22, size: 8, font, color: MUTED });
  });
  return doc.save();
}

/**
 * Anleitung zur Developer-Testaufgabe (Inhalt aus DEV_TASK in config.js), hängt im Ticket an der Aufgabe.
 * opts: { name, due } (due: Zeitpunkt in ms). Rückgabe: PDF als Uint8Array.
 */
export async function devTaskPdf({ name = '', due } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const header = await doc.embedPng(await readFile(asset('headers/bewerbung.png')));
  const known = new Set(font.getCharacterSet());
  const clean = (s) => [...String(s ?? '').normalize('NFC')].filter((c) => c === '\n' || known.has(c.codePointAt(0))).join('').trim();
  const T = DEV_TASK;
  doc.setTitle(`Testaufgabe: ${T.title}`);
  doc.setSubject('Developer-Bewerbung bei Ayvo');
  doc.setAuthor('Ayvo');
  doc.setCreator('Ayvo Bot');

  let page;
  let y;
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const need = (h) => { if (y - h < M + 24) newPage(); };
  const text = (s, { f = font, size = 10.5, color = INK, lead = 1.45, x = M } = {}) => {
    for (const line of wrap(clean(s), f, size, W - M - x)) {
      need(size * lead);
      page.drawText(line, { x, y: y - size, size, font: f, color });
      y -= size * lead;
    }
  };
  const heading = (s) => { y -= 10; need(60); text(s.toUpperCase(), { f: bold, size: 9.5, color: MUTED, lead: 1.7 }); };
  // Liste: Marke (Punkt oder Nummer) links, Text eingerückt und umgebrochen
  const list = (items, numbered = false) => items.forEach((it, i) => {
    const mark = numbered ? `${i + 1}.` : '\u2022';
    need(16);
    page.drawText(mark, { x: M + 4, y: y - 10.5, size: 10.5, font: numbered ? bold : font, color: numbered ? INK : MUTED });
    text(it, { x: M + 22 });
    y -= 3;
  });
  const code = (lines) => {
    const size = 8.6;
    const lh = size * 1.45;
    const h = lines.length * lh + 20;
    need(h);
    page.drawRectangle({ x: M, y: y - h, width: W - 2 * M, height: h, color: rgb(0.96, 0.965, 0.97), borderColor: LINE, borderWidth: 0.6 });
    // Punkt davor: die Einrückung bleibt trotz trim() in clean()
    lines.forEach((l, i) => page.drawText(clean(`.${l}`).slice(1) || ' ', { x: M + 12, y: y - 10 - size - i * lh, size, font: mono, color: INK }));
    y -= h + 8;
  };

  newPage();
  const hh = (W * header.height) / header.width;
  page.drawImage(header, { x: 0, y: H - hh, width: W, height: hh });
  y = H - hh - 42;
  text(`Testaufgabe: ${T.title}`, { f: bold, size: 22, lead: 1.25 });
  y -= 2;
  const dueText = due ? `  ·  Abgabe bis ${new Date(due).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long' })}` : '';
  text(`Developer-Bewerbung${clean(name) ? ` von ${clean(name)}` : ''}  ·  Aufwand etwa ${T.hours}${dueText}`, { size: 10, color: MUTED });
  y -= 10;

  heading('Worum es geht');
  text(T.intro);
  heading('Das muss drin sein');
  list(T.must);
  heading('Beispieldaten (lights.json)');
  text('Du kannst diese Datei so übernehmen oder erweitern. Wichtig sind drei Räume.', { color: MUTED, size: 10 });
  y -= 6;
  code(T.example);
  heading('So gehst du vor');
  list(T.steps, true);
  heading('KI und README');
  text(T.readme);
  heading('Worauf wir achten');
  list(T.criteria);
  heading('Extras (freiwillig, kein Muss)');
  list(T.bonus);
  heading('Abgeben');
  text(`Im Ticket unter der Aufgabe auf "Testaufgabe abgeben" klicken und den Link zum GitHub-Repository eintragen, optional mit einer Anmerkung. Bis das Ticket geschlossen wird, kannst du den Link noch ändern. Fragen stellst du einfach im Ticket. Die Frist ist ${T.days} Tage. Wenn du mehr Zeit brauchst, sag im Ticket Bescheid.`);

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: M - 6 }, end: { x: W - M, y: M - 6 }, thickness: 0.6, color: LINE });
    p.drawText(`Ayvo  ·  Testaufgabe ${clean(T.title)}`, { x: M, y: M - 22, size: 8, font, color: MUTED });
    const n = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 8), y: M - 22, size: 8, font, color: MUTED });
  });
  return doc.save();
}
