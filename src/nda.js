// Geheimhaltungsvereinbarung (NDA) für Beta-Tester: Wer für die Beta ausgelost wurde, bekommt erst Zugang, wenn er sie auf der Website bestätigt hat.
// Bestätigt wird elektronisch (Discord-Anmeldung, vollständiger Name, zwei Häkchen). Gespeichert: Person, Name, Zeitpunkt und ein Fingerabdruck des Textes,
// den die Person gesehen hat. Davon gibt es ein PDF zum Herunterladen. Der Text ist ein Entwurf und sollte juristisch geprüft werden.
import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { contactEmail } from './legal.js';
import { save, state } from './ui.js';

state.nda ??= {}; // userId -> { at, name, version, hash, displayName }
export const NDA_VERSION = '1.0 vom 15.12.2026';

/** Der Text: Abschnitte mit Überschrift und Absätzen. {EMAIL} wird durch die Kontaktadresse ersetzt. */
export const NDA_SECTIONS = [
  ['Parteien', ['Diese Vereinbarung gilt zwischen Ayvo (Christoph Schramme, Anschrift laut Impressum auf ayvo-home.eu, nachfolgend „Ayvo“) und der Person, die unten ihren Namen eingibt und zustimmt (nachfolgend „Tester“).']],
  ['1. Gegenstand', ['Der Tester darf Ayvo vor der Veröffentlichung testen (Beta). Dazu gehören die Demo, Test-Versionen der Software, Entwürfe, Designs, Hardware-Konzepte und alles, was Ayvo dem Tester dafür zeigt oder zugänglich macht.']],
  ['2. Vertrauliche Informationen', ['Vertraulich ist alles, was nicht öffentlich bekannt ist, insbesondere Funktionen, Aussehen und Bedienung der Beta, Bildschirmfotos, Videos, Zugangscodes, Preise, Termine, Pläne, Fehler und Rückmeldungen anderer Tester sowie Gespräche in den Beta-Kanälen.']],
  ['3. Pflichten des Testers', ['Der Tester hält alle vertraulichen Informationen geheim und nutzt sie nur zum Testen und für Rückmeldungen an Ayvo.', 'Er gibt nichts weiter, veröffentlicht nichts und zeigt nichts Dritten, auch nicht in Chats, sozialen Netzwerken, Videos oder Foren. Das gilt auch für Bildschirmfotos, Aufnahmen und Beschreibungen.', 'Der Zugangscode gehört nur dem Tester. Er darf ihn nicht weitergeben und keine anderen Personen mit seinem Zugang testen lassen.', 'Er versucht nicht, die Beta zu kopieren, auseinanderzunehmen oder deren Schutz zu umgehen.']],
  ['4. Ausnahmen', ['Die Pflichten gelten nicht für Informationen, die ohne Verstoß des Testers öffentlich bekannt sind oder werden, die er rechtmäßig von Dritten erhalten hat oder die er aufgrund einer gesetzlichen oder behördlichen Pflicht offenlegen muss. Im letzten Fall informiert er Ayvo vorher, soweit das erlaubt ist.']],
  ['5. Dauer', ['Die Vereinbarung gilt ab der Zustimmung. Die Pflichten bestehen, bis die jeweilige Information von Ayvo öffentlich gemacht wird, mindestens aber zwei Jahre ab der Zustimmung. Ayvo kann den Zugang jederzeit beenden. Die Pflichten bleiben dann bestehen.']],
  ['6. Folgen bei Verstößen', ['Bei einem Verstoß kann Ayvo den Zugang sofort sperren und die Beta-Teilnahme beenden. Gesetzliche Ansprüche, insbesondere auf Unterlassung und Schadensersatz, bleiben unberührt.']],
  ['7. Löschen', ['Auf Verlangen und am Ende der Beta löscht der Tester alle vertraulichen Unterlagen und Aufnahmen, die er hat.']],
  ['8. Alter', ['Der Tester bestätigt, dass er mindestens 18 Jahre alt ist. Wer jünger ist, meldet sich vorher beim Team, dann klären wir die Zustimmung der Eltern.']],
  ['9. Datenschutz', ['Ayvo speichert zur Dokumentation der Zustimmung den eingegebenen Namen, die Discord-Kennung, den Zeitpunkt und die Textfassung (Art. 6 Abs. 1 lit. b und f DSGVO). Mehr steht in der Datenschutzerklärung auf ayvo-home.eu.']],
  ['10. Schlussbestimmungen', ['Es gilt deutsches Recht. Änderungen und Ergänzungen brauchen mindestens die Textform. Ist eine Bestimmung unwirksam, bleiben die übrigen wirksam. Fragen zu dieser Vereinbarung beantwortet das Team unter {EMAIL}.']],
];

const textOf = () => NDA_SECTIONS.map(([h, ps]) => `${h}\n${ps.join('\n')}`).join('\n\n').replaceAll('{EMAIL}', contactEmail());
const hashOf = () => createHash('sha256').update(`${NDA_VERSION}\n${textOf()}`).digest('hex');

/** Text für die Seite (E-Mail-Adresse eingesetzt). */
export const ndaView = () => ({ version: NDA_VERSION, sections: NDA_SECTIONS.map(([h, ps]) => ({ title: h, paragraphs: ps.map((p) => p.replaceAll('{EMAIL}', contactEmail())) })) });

export const signedNda = (userId) => state.nda[userId] ?? null;

/** Zustimmen. body: { fullName, over18, agree }. Gibt [Status, Antwort] zurück. Doppeltes Zustimmen ändert nichts. */
export function signNda(userId, displayName, body) {
  if (state.nda[userId]) return [200, { signed: true, at: state.nda[userId].at, again: true }];
  const name = String(body?.fullName ?? '').trim().replace(/\s+/g, ' ');
  if (!/^\p{L}[\p{L} '.-]{2,79}$/u.test(name) || !name.includes(' ')) return [400, { error: 'Bitte gib deinen vollständigen Namen an (Vor- und Nachname).' }];
  if (body?.over18 !== true) return [400, { error: 'Bitte bestätige, dass du mindestens 18 Jahre alt bist, oder melde dich beim Team.' }];
  if (body?.agree !== true) return [400, { error: 'Bitte bestätige, dass du die Vereinbarung gelesen hast und ihr zustimmst.' }];
  state.nda[userId] = { at: Date.now(), name, version: NDA_VERSION, hash: hashOf(), displayName: String(displayName).slice(0, 60) };
  save();
  return [200, { signed: true, at: state.nda[userId].at }];
}

const [W, H] = [595.28, 841.89], M = 56;
function wrap(text, font, size, width) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && line) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/** Die unterschriebene Vereinbarung als PDF. Gibt null zurück, wenn die Person nicht zugestimmt hat. */
export async function ndaPdf(userId) {
  const s = state.nda[userId];
  if (!s) return null;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([W, H]), y = H - M;
  const ink = rgb(0.07, 0.08, 0.09), mute = rgb(0.43, 0.45, 0.49);
  const line = (t, f = font, size = 10.5, color = ink, gap = 1.5) => {
    if (y < M + size) { page = doc.addPage([W, H]); y = H - M; }
    page.drawText(t, { x: M, y: y - size, size, font: f, color }); y -= size + gap;
  };
  const para = (t, f = font, size = 10.5, color = ink) => { for (const l of wrap(t, f, size, W - 2 * M)) line(l, f, size, color, 3); y -= 4; };
  line('Geheimhaltungsvereinbarung für Beta-Tester', bold, 18, ink, 8); y -= 2;
  line(`Ayvo · Fassung ${s.version}`, font, 10, mute, 14);
  for (const [h, ps] of NDA_SECTIONS) {
    y -= 4; line(h, bold, 11.5, ink, 4);
    for (const p of ps) para(p.replaceAll('{EMAIL}', contactEmail()));
  }
  y -= 10; line('Zustimmung', bold, 11.5, ink, 6);
  para(`Elektronisch bestätigt von ${s.name} (Discord: ${s.displayName}, Kennung ${userId}) am ${new Date(s.at).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Berlin' })}. Der Tester hat bestätigt, mindestens 18 Jahre alt zu sein und die Vereinbarung gelesen zu haben.`);
  line(`Fingerabdruck des Textes (SHA-256): ${s.hash.slice(0, 32)}`, font, 8.5, mute);
  return doc.save();
}
