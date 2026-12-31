// Bewerbung als PDF im Ayvo-Design: Header-Grafik aus dem Logo-Stil, darunter die Angaben druckfreundlich auf Weiß.
import { readFile } from 'node:fs/promises';
import { PDFDocument, PDFHexString, PDFName, StandardFonts, rgb } from 'pdf-lib';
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
  for (const [title, body] of [['Über mich', a.about], ['Erfahrung', a.experience], ['Motivation', a.motivation], ['Vorgeschichte', a.vorgeschichte]]) {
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
export async function devTaskPdf({ name = '', due, team = false } = {}) { // team: für alle, die schon im Team sind (ohne Bewerbungs-Ticket)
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
  const hh = team ? 150 : (W * header.height) / header.width;
  if (team) { // Die Bewerbungs-Grafik passt nicht für Leute, die schon im Team sind: schlichter dunkler Kopf
    page.drawRectangle({ x: 0, y: H - hh, width: W, height: hh, color: rgb(0.04, 0.045, 0.05) });
    page.drawText('A Y V O', { x: M, y: H - 52, size: 11, font: bold, color: rgb(0.85, 0.87, 0.9) });
    page.drawText('TESTAUFGABE', { x: M, y: H - 102, size: 34, font: bold, color: rgb(0.95, 0.96, 0.97) });
    page.drawText('Für das Developer-Team', { x: M, y: H - 126, size: 12, font, color: rgb(0.6, 0.63, 0.67) });
  } else page.drawImage(header, { x: 0, y: H - hh, width: W, height: hh });
  y = H - hh - 42;
  text(`Testaufgabe: ${T.title}`, { f: bold, size: 22, lead: 1.25 });
  y -= 2;
  const dueText = due ? `  ·  Abgabe bis ${new Date(due).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long' })}` : '';
  text(`${team ? 'Für das Developer-Team' : 'Developer-Bewerbung'}${clean(name) ? ` von ${clean(name)}` : ''}  ·  Aufwand etwa ${T.hours}${dueText}`, { size: 10, color: MUTED });
  if (team) { y -= 6; text('Diese Fassung ist für alle, die schon im Developer-Team sind und die Testaufgabe noch nicht gemacht haben.', { size: 10, color: MUTED }); }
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
  list(team ? [...T.steps.slice(0, -1), 'Schick den Link zum Repository per Direktnachricht an den Lead Developer.'] : T.steps, true);
  heading('KI und README');
  text(T.readme);
  heading('Worauf wir achten');
  list(T.criteria);
  heading('Extras (freiwillig, kein Muss)');
  list(T.bonus);
  heading('Abgeben');
  if (team) text(`Schick den Link zum GitHub-Repository per Direktnachricht an den Lead Developer, gern mit einer kurzen Anmerkung. Fragen stellst du im Team-Chat oder direkt dem Lead Developer. Du hast ${T.days} Tage Zeit. Wenn du mehr Zeit brauchst, sag Bescheid.`);
  else text(`Im Ticket unter der Aufgabe auf "Testaufgabe abgeben" klicken und den Link zum GitHub-Repository eintragen, optional mit einer Anmerkung. Bis das Ticket geschlossen wird, kannst du den Link noch ändern. Fragen stellst du einfach im Ticket. Die Frist ist ${T.days} Tage. Wenn du mehr Zeit brauchst, sag im Ticket Bescheid.`);

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: M - 6 }, end: { x: W - M, y: M - 6 }, thickness: 0.6, color: LINE });
    p.drawText(`Ayvo  ·  Testaufgabe ${clean(T.title)}`, { x: M, y: M - 22, size: 8, font, color: MUTED });
    const n = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 8), y: M - 22, size: 8, font, color: MUTED });
  });
  return doc.save();
}

// Geheimhaltungsvereinbarung für Developer. Text hier pflegen; Änderungen gelten nur für neu unterschriebene Exemplare.
const NDA_PARTY = 'Christoph Schramme, c/o Kein Impressum GmbH, Helene-Lange-Straße 47, 23558 Lübeck, handelnd für das Projekt Ayvo';
const NDA = [
  ['Präambel', ['Ayvo entwickelt eine Oberfläche für Home Assistant mit App, Cloud und Website. Der Developer wirkt freiwillig an dieser Entwicklung mit und erhält dafür Zugang zu Informationen, die nicht öffentlich sind. Diese Vereinbarung regelt, wie damit umzugehen ist.']],
  ['§ 1 Vertrauliche Informationen', [
    '(1) Vertraulich sind alle Informationen, die der Developer im Zusammenhang mit Ayvo erhält oder selbst erstellt, gleich in welcher Form und ob sie als vertraulich gekennzeichnet sind. Dazu gehören insbesondere:',
    ['Quellcode, Repositories, Architektur, Schnittstellen und Datenbanken;', 'unveröffentlichte Funktionen, Versionen, Designs, Roadmaps und Termine;', 'Zugangsdaten, Schlüssel, Tokens sowie Angaben zu Servern und Infrastruktur;', 'Inhalte interner Discord-Kanäle, des Team-Panels und des Team-Drives;', 'personenbezogene Daten von Nutzern, Beta-Testern und Teammitgliedern;', 'Geschäfts- und Finanzinformationen sowie Kooperationen.'],
    '(2) Soweit diese Informationen Geschäftsgeheimnisse im Sinne von § 2 Nr. 1 GeschGehG sind, ist diese Vereinbarung Teil der angemessenen Geheimhaltungsmaßnahmen von Ayvo.',
    '(3) Nicht vertraulich sind Informationen, die nachweislich ohne Verstoß gegen diese Vereinbarung allgemein bekannt sind oder werden, die dem Developer vorher rechtmäßig bekannt waren, die er von Dritten rechtmäßig ohne Geheimhaltungspflicht erhalten hat oder die Ayvo in Textform zur Veröffentlichung freigegeben hat.',
  ]],
  ['§ 2 Pflichten', [
    '(1) Der Developer hält vertrauliche Informationen geheim. Er gibt sie nicht an Dritte weiter und veröffentlicht sie nicht, auch nicht auszugsweise, als Screenshot, in sozialen Netzwerken oder in Gesprächen.',
    '(2) Er nutzt sie ausschließlich für seine Mitarbeit an Ayvo, nicht für eigene oder fremde Projekte.',
    '(3) Quellcode und andere vertrauliche Inhalte gibt er nur in KI-Dienste oder andere externe Werkzeuge ein, die Ayvo dafür freigegeben hat.',
    '(4) Er schützt Zugänge und Geräte angemessen: Zugangsdaten gibt er nicht weiter, für Discord und GitHub nutzt er die Zwei-Faktor-Anmeldung, seine Geräte sind mit Sperre gesichert. Vertrauliche Daten speichert er nur in den von Ayvo vorgesehenen Systemen und nur so weit, wie es für seine Aufgabe nötig ist.',
    '(5) Anderen Teammitgliedern macht er vertrauliche Informationen nur zugänglich, soweit diese sie für ihre Aufgabe brauchen.',
    '(6) Verstöße, verlorene oder abgeflossene Zugangsdaten und entdeckte Sicherheitslücken meldet er Ayvo unverzüglich.',
  ]],
  ['§ 3 Personenbezogene Daten', [
    'Personenbezogene Daten verarbeitet der Developer nur, soweit es seine Aufgabe erfordert, und nur nach den Vorgaben von Ayvo (Art. 29, Art. 32 Abs. 4 DSGVO). Diese Pflicht gilt auch nach dem Ende der Mitarbeit. Verstöße gegen das Datenschutzrecht können als Ordnungswidrigkeit oder Straftat verfolgt werden.',
  ]],
  ['§ 4 Arbeitsergebnisse', [
    '(1) An allen Arbeitsergebnissen, die der Developer für Ayvo erstellt, insbesondere Quellcode, Dokumentation, Designs, Grafiken und Texte, räumt er Ayvo das ausschließliche, übertragbare und zeitlich, räumlich und inhaltlich unbeschränkte Nutzungsrecht für alle bekannten Nutzungsarten ein. Das umfasst auch das Recht, die Ergebnisse zu bearbeiten, zu veröffentlichen, kommerziell zu verwerten und Dritten Rechte daran einzuräumen.',
    '(2) Die Rechteeinräumung erfolgt unentgeltlich, weil die Mitarbeit unentgeltlich ist. Gesetzliche Ansprüche nach §§ 32, 32a UrhG bleiben unberührt. Ayvo darf den Developer als Mitwirkenden nennen, muss es aber nicht.',
    '(3) Der Developer bringt keinen fremden Code und keine fremden Inhalte ein, deren Lizenz oder Rechte der Nutzung durch Ayvo entgegenstehen. Verwendete Open-Source-Bestandteile und ihre Lizenzen gibt er an.',
  ]],
  ['§ 5 Rückgabe und Löschung', [
    'Endet die Mitarbeit oder verlangt Ayvo es, gibt der Developer alle Unterlagen und Datenträger mit vertraulichen Informationen zurück oder löscht sie einschließlich Kopien, soweit keine gesetzliche Pflicht zur Aufbewahrung besteht. Auf Verlangen bestätigt er die Löschung in Textform. Mit dem Ende der Mitarbeit enden alle Zugänge.',
  ]],
  ['§ 6 Dauer', [
    'Die Vereinbarung gilt ab Unterzeichnung für die gesamte Dauer der Mitarbeit und für fünf Jahre nach deren Ende. Für Geschäftsgeheimnisse und personenbezogene Daten gilt sie ohne zeitliche Grenze, solange diese nicht öffentlich bekannt sind.',
  ]],
  ['§ 7 Erlaubte Offenlegung', [
    'Diese Vereinbarung hindert nicht daran, Informationen offenzulegen, soweit ein Gesetz, ein Gericht oder eine Behörde es verlangt (Ayvo ist dann vorher zu informieren, soweit das erlaubt ist), Hinweise nach dem Hinweisgeberschutzgesetz oder nach § 5 GeschGehG zu geben oder sich von einer zur Verschwiegenheit verpflichteten Person beraten zu lassen. Minderjährige dürfen sich mit ihren Eltern besprechen.',
  ]],
  ['§ 8 Vertragsstrafe und Folgen eines Verstoßes', [
    '(1) Für jeden schuldhaften Verstoß gegen §§ 2, 3 oder 5 zahlt der Developer eine Vertragsstrafe. Ihre Höhe bestimmt Ayvo nach billigem Ermessen unter Berücksichtigung von Schwere, Folgen und Verschulden, höchstens jedoch 2.500 Euro je Verstoß. Die Höhe kann im Streitfall vom zuständigen Gericht überprüft werden (§ 315 BGB).',
    '(2) Weitergehende Ansprüche auf Unterlassung und Schadensersatz bleiben unberührt. Eine gezahlte Vertragsstrafe wird auf den Schadensersatz angerechnet.',
    '(3) Bei einem Verstoß kann Ayvo die Mitarbeit sofort beenden und alle Zugänge sperren.',
  ]],
  ['§ 9 Kein Arbeitsverhältnis', [
    'Die Mitarbeit ist freiwillig und unentgeltlich. Sie begründet kein Arbeits- oder Dienstverhältnis und keinen Anspruch auf Vergütung. Beide Seiten können die Mitarbeit jederzeit beenden. Die Pflichten aus dieser Vereinbarung bestehen nach § 6 fort.',
  ]],
  ['§ 10 Minderjährige', [
    'Ist der Developer noch nicht 18 Jahre alt, wird diese Vereinbarung erst mit Zustimmung seiner gesetzlichen Vertreter wirksam (§§ 107, 108 BGB). Diese unterschreiben dazu unten. Bei gemeinsamem Sorgerecht unterschreiben beide Elternteile.',
  ]],
  ['§ 11 Schlussbestimmungen', [
    '(1) Es gilt deutsches Recht.',
    '(2) Änderungen und Ergänzungen bedürfen der Textform.',
    '(3) Ist eine Bestimmung unwirksam, bleiben die übrigen wirksam. An die Stelle der unwirksamen Bestimmung tritt die gesetzliche Regelung.',
    '(4) Jede Seite erhält ein unterschriebenes Exemplar oder einen Scan davon.',
  ]],
];

/** Geheimhaltungsvereinbarung als PDF. p: { name, tag, userId } (optional, sonst leere Zeilen zum Ausfüllen). */
export async function ndaPdf(p = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const known = new Set(font.getCharacterSet());
  const clean = (s) => [...String(s ?? '').normalize('NFC')].filter((c) => c === '\n' || known.has(c.codePointAt(0))).join('').trim();
  doc.setTitle('Geheimhaltungsvereinbarung für Developer');
  doc.setAuthor('Ayvo');
  doc.setCreator('Ayvo Team-Panel');

  let page;
  let y;
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const need = (h) => { if (y - h < M + 24) newPage(); };
  const text = (s, { f = font, size = 10, color = INK, lead = 1.45, x = M } = {}) => {
    for (const line of wrap(clean(s), f, size, W - M - x)) {
      need(size * lead);
      page.drawText(line, { x, y: y - size, size, font: f, color });
      y -= size * lead;
    }
  };
  // Feld zum Ausfüllen: Beschriftung klein, darüber der Wert oder eine leere Linie
  const field = (label, value = '', x = M, w = W - 2 * M) => {
    if (value) page.drawText(clean(value), { x, y: y - 12, size: 10.5, font, color: INK });
    page.drawLine({ start: { x, y: y - 17 }, end: { x: x + w, y: y - 17 }, thickness: 0.6, color: MUTED });
    page.drawText(label, { x, y: y - 27, size: 7.5, font, color: MUTED });
  };
  const row = (a, b) => { need(40); field(a[0], a[1], M, (W - 2 * M - 24) / 2); field(b[0], b[1], M + (W - 2 * M + 24) / 2, (W - 2 * M - 24) / 2); y -= 40; };

  newPage();
  text('Geheimhaltungsvereinbarung', { f: bold, size: 22, lead: 1.25 });
  text('Vertraulichkeit und Nutzungsrechte für Developer bei Ayvo', { size: 11, color: MUTED });
  y -= 18;
  text('zwischen', { size: 9.5, color: MUTED });
  text(NDA_PARTY);
  text('nachfolgend „Ayvo“', { size: 9.5, color: MUTED });
  y -= 10;
  text('und', { size: 9.5, color: MUTED });
  y -= 4;
  row(['Vorname und Nachname'], ['Geburtsdatum']);
  need(40); field('Anschrift'); y -= 40;
  row(['Discord-Name', p.tag ? `@${p.tag}` : ''], ['Discord-ID', p.userId ?? '']);
  text('nachfolgend „Developer“', { size: 9.5, color: MUTED });
  y -= 8;

  for (const [title, paras] of NDA) {
    y -= 8;
    need(50);
    text(title, { f: bold, size: 11, lead: 1.6 });
    for (const para of paras) {
      if (Array.isArray(para)) para.forEach((it) => { need(15); page.drawText('\u2022', { x: M + 6, y: y - 10, size: 10, font, color: MUTED }); text(it, { x: M + 20 }); });
      else text(para);
      y -= 3;
    }
  }

  // Unterschriften: jeder Block bleibt auf einer Seite
  const sign = (who, name = '') => { need(86); text(who, { f: bold, size: 9.5, lead: 1.5 }); y -= 18; row(['Ort, Datum'], ['Unterschrift']); if (name) { text(name, { size: 9, color: MUTED }); } y -= 6; };
  y -= 14;
  need(120);
  text('Unterschriften', { f: bold, size: 13, lead: 1.6 });
  y -= 4;
  sign('Für Ayvo', 'Christoph Schramme');
  sign('Developer');
  y -= 6;
  need(180);
  text('Nur wenn der Developer unter 18 ist: Zustimmung der gesetzlichen Vertreter', { f: bold, size: 9.5, lead: 1.5 });
  text('Wir stimmen dieser Vereinbarung als gesetzliche Vertreter zu.', { size: 9.5, color: MUTED });
  y -= 6;
  for (const n of ['Erster Elternteil', 'Zweiter Elternteil']) { y -= 14; row([`${n}: Vorname, Nachname, Ort, Datum`], ['Unterschrift']); }

  const pages = doc.getPages();
  const who = clean(p.name);
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: M, y: M - 6 }, end: { x: W - M, y: M - 6 }, thickness: 0.6, color: LINE });
    pg.drawText(`Ayvo  ·  Geheimhaltungsvereinbarung${who ? ` für ${who}` : ''}  ·  Fassung Dezember 2026`, { x: M, y: M - 22, size: 8, font, color: MUTED });
    const n = `Seite ${i + 1} von ${pages.length}`;
    pg.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 8), y: M - 22, size: 8, font, color: MUTED });
  });
  return doc.save();
}

/**
 * Antrag und Bescheid als amtlich aufgebautes Schreiben (src/antraege.js).
 * a: { az, titel, gruppe, paragraf, kurz, form, widerspruch, name, tag, user, rolle, gegenstand, grund, wunschBis, at, status, statusText, vonName, vonAt, bis, bescheid }
 */
export async function antragPdf(a) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const known = new Set(font.getCharacterSet());
  const clean = (s) => [...String(s ?? '').normalize('NFC').replace(/\r/g, '')].filter((c) => c === '\n' || known.has(c.codePointAt(0))).join('').trim();
  const tag = (t) => new Date(t).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long' });
  const wer = clean(a.name) || clean(a.tag);
  doc.setTitle(`Antrag ${a.az}`); doc.setSubject(clean(a.titel)); doc.setAuthor(wer); doc.setCreator('Ayvo Antragsportal'); doc.setCreationDate(new Date(a.at));

  let page, y;
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const need = (h) => { if (y - h < M + 24) newPage(); };
  const text = (s, { f = font, size = 10.5, color = INK, lead = 1.5, x = M } = {}) => {
    for (const line of wrap(clean(s), f, size, W - M - x)) { need(size * lead); page.drawText(line, { x, y: y - size, size, font: f, color }); y -= size * lead; }
  };
  const kopf = (s) => { need(54); y -= 12; text(s, { f: bold, size: 11.5, lead: 1.7 }); };
  const felder = (rows) => {
    for (const [label, value] of rows) {
      const lines = wrap(clean(value) || 'keine Angabe', font, 10, W - 2 * M - 150);
      const h = lines.length * 14 + 8; need(h);
      page.drawText(label, { x: M, y: y - 14, size: 9, font: bold, color: MUTED });
      lines.forEach((l, i) => page.drawText(l, { x: M + 150, y: y - 14 - i * 14, size: 10, font, color: INK }));
      y -= h; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: LINE });
    }
  };

  // Briefkopf: links die Stelle, rechts Aktenzeichen und Datum
  newPage();
  page.drawText('Ayvo Team', { x: M, y: y - 16, size: 16, font: bold, color: INK });
  page.drawText('Antragsstelle', { x: M, y: y - 31, size: 10, font, color: MUTED });
  [[`Az. ${a.az}`, bold, INK], [tag(a.at), font, MUTED]].forEach(([s, f, color], i) => page.drawText(s, { x: W - M - f.widthOfTextAtSize(s, 10), y: y - 14 - i * 15, size: 10, font: f, color }));
  y -= 46; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.4, color: INK }); y -= 26;

  text(`Antrag auf ${clean(a.titel)}`, { f: bold, size: 17, lead: 1.3 });
  text(`nach § ${a.paragraf} ${a.kurz}, Bereich ${clean(a.gruppe)}`, { size: 10, color: MUTED });
  kopf('1. Antragstellende Person');
  felder([['Name', a.name], ['Discord', `@${a.tag}`], ['Discord-ID', a.user], ['Rolle im Team', a.rolle]]);
  kopf('2. Gegenstand des Antrags');
  text(a.gegenstand);
  y -= 4;
  felder([['Gewünschte Dauer', a.wunschBis ? `bis ${tag(a.wunschBis)}` : 'unbefristet']]);
  kopf('3. Begründung');
  text(a.grund);
  kopf('4. Erklärung');
  text('Die antragstellende Person hat bestätigt, dass ihre Angaben vollständig und wahr sind.');
  text(`Dieser Antrag wurde elektronisch gestellt und ist nach § ${a.form} ${a.kurz} ohne Unterschrift gültig.`, { color: MUTED, size: 9.5 });

  if (a.status !== 'offen') {
    need(190); y -= 18;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.4, color: INK }); y -= 20;
    text(a.vonName ? 'Bescheid' : 'Vermerk', { f: bold, size: 17, lead: 1.4 });
    felder([
      ['Entscheidung', a.statusText], ...(a.vonName ? [['Entschieden von', a.vonName]] : []), ...(a.vonAt ? [['Datum', tag(a.vonAt)]] : []),
      ...(['genehmigt', 'abgelaufen'].includes(a.status) ? [['Geltungsdauer', a.bis ? `bis ${tag(a.bis)}` : 'unbefristet']] : []),
    ]);
    if (clean(a.bescheid)) { kopf(['genehmigt', 'abgelaufen'].includes(a.status) ? 'Auflagen und Hinweise' : 'Begründung'); text(a.bescheid); }
    if (['abgelehnt', 'widerrufen'].includes(a.status)) { kopf('Rechtsbehelf'); text(`Gegen diesen Bescheid kann innerhalb von 14 Tagen Widerspruch eingelegt werden (§ ${a.widerspruch} ${a.kurz}). Er wird im Antragsportal mit der Antragsart 959 erhoben.`); }
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: M - 6 }, end: { x: W - M, y: M - 6 }, thickness: 0.6, color: LINE });
    p.drawText(`Az. ${a.az}  ·  internes Dokument des Ayvo Teams, keine behördliche Urkunde`, { x: M, y: M - 22, size: 8, font, color: MUTED });
    const n = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 8), y: M - 22, size: 8, font, color: MUTED });
  });
  return doc.save();
}

/**
 * Leerer Vordruck, am PC ausfüllbar oder zum Ausdrucken (src/formulare.js).
 * f: { nr, titel, unter, wohin, abschnitte: [[Überschrift, [[Feld, Zeilen]]]], stelle: Felder für die entscheidende Stelle }
 */
export async function formularPdf(f) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const form = doc.getForm(), GRUND = rgb(0.955, 0.96, 0.968), nr = String(f.nr).padStart(3, '0');
  doc.setTitle(`Formular ${nr}: ${f.titel}`); doc.setAuthor('Ayvo'); doc.setCreator('Ayvo Antragsportal'); doc.setLanguage('de-DE');

  let page, y, n = 0;
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const need = (h) => { if (y - h < M + 24) newPage(); };
  const text = (s, { f: schrift = font, size = 10, color = INK, lead = 1.5 } = {}) => { for (const line of wrap(s, schrift, size, W - 2 * M)) { need(size * lead); page.drawText(line, { x: M, y: y - size, size, font: schrift, color }); y -= size * lead; } };
  const feld = (label, zeilen, x, w) => {
    const hoch = zeilen === 1 ? 24 : zeilen * 14 + 10;
    if (bold.widthOfTextAtSize(label, 8.5) > w) throw new Error(`Formular ${nr}: Feldname zu lang: ${label}`);
    page.drawText(label, { x, y: y - 9, size: 8.5, font: bold, color: MUTED });
    const t = form.createTextField(`f${++n}`);
    if (zeilen > 1) t.enableMultiline();
    t.addToPage(page, { x, y: y - 15 - hoch, width: w, height: hoch, font, textColor: INK, backgroundColor: GRUND, borderColor: LINE, borderWidth: 0.6 });
    t.setFontSize(10.5); t.acroField.dict.set(PDFName.of('TU'), PDFHexString.fromText(label)); // Name fürs Vorlesen
    return hoch + 25;
  };
  /** Zwei einzeilige Felder nebeneinander, alles andere über die ganze Breite. */
  const felder = (list) => {
    const halb = (W - 2 * M - 16) / 2, passt = ([label, z]) => z === 1 && bold.widthOfTextAtSize(label, 8.5) <= halb;
    for (let i = 0; i < list.length; i++) {
      const [a, b] = [list[i], list[i + 1]], paar = b && passt(a) && passt(b);
      need((a[1] === 1 ? 24 : a[1] * 14 + 10) + 25);
      const h = feld(a[0], a[1], M, paar ? halb : W - 2 * M);
      if (paar) { feld(b[0], b[1], M + halb + 16, halb); i++; }
      y -= h;
    }
  };
  const kopf = (s, erstes) => { need(24 + (erstes[1] === 1 ? 24 : erstes[1] * 14 + 10) + 25); y -= 6; text(s, { f: bold, size: 12, lead: 1.7 }); y -= 2; };

  newPage();
  page.drawText('Ayvo', { x: M, y: y - 16, size: 16, font: bold, color: INK });
  page.drawText('Antragsstelle', { x: M, y: y - 31, size: 10, font, color: MUTED });
  [[`Formular ${nr}`, bold, INK], ['bitte vollständig ausfüllen', font, MUTED]].forEach(([s, schrift, color], i) => page.drawText(s, { x: W - M - schrift.widthOfTextAtSize(s, 10), y: y - 14 - i * 15, size: 10, font: schrift, color }));
  y -= 46; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.4, color: INK }); y -= 22;
  text(f.titel, { f: bold, size: 17, lead: 1.3 });
  text(f.unter, { color: MUTED });
  y -= 6;
  text(f.wohin, { size: 9.5 });
  y -= 6;
  f.abschnitte.forEach(([titel, list], i) => { kopf(`${i + 1}. ${titel}`, list[0]); felder(list); });
  need(110); kopf(`${f.abschnitte.length + 1}. Erklärung`, ['', 1]); // Erklärung und Unterschrift bleiben zusammen
  text('Meine Angaben sind vollständig und wahr.');
  y -= 6; felder([['Ort und Datum', 1], ['Name oder Unterschrift', 1]]);
  if (f.stelle) { kopf('Nur für die zuständige Stelle', f.stelle[0]); felder([...f.stelle, ['Datum', 1], ['Entschieden von', 1]]); }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: M - 6 }, end: { x: W - M, y: M - 6 }, thickness: 0.6, color: LINE });
    p.drawText(`Formular ${nr}, internes Dokument von Ayvo, keine behördliche Urkunde`, { x: M, y: M - 22, size: 8, font, color: MUTED });
    const s = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(s, { x: W - M - font.widthOfTextAtSize(s, 8), y: M - 22, size: 8, font, color: MUTED });
  });
  form.updateFieldAppearances(font);
  return doc.save();
}
