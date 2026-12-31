// Vordrucke zum Ausdrucken oder Ausfüllen am PC (Gesetz-Seite, Bereich Formulare). Nummern unter 100 gelten für alle auf dem Server, ab 100 sind es die Antragsarten (antragskatalog.js).
import { ARTEN } from './antragskatalog.js';
import { formularPdf } from './pdf.js';
import { GESETZ, PARAGRAF } from './teamgesetz.js';

const PERSON = ['Angaben zur Person', [['Discord-Name', 1], ['Discord-ID', 1]]];
const HOCHLADEN = 'Lade das ausgefüllte Formular auf der Gesetz-Seite unter „Einreichen“ hoch. Dort siehst du auch den Stand und die Entscheidung.';
// nr, Titel, wofür, Kürzel der Rechtsgrundlage, nur fürs Team?, wohin damit, Abschnitte [Überschrift, [[Feld, Zeilen]]]
const VORDRUCKE = [
  [1, 'Einspruch gegen eine Verwarnung', 'Du hältst eine Verwarnung oder einen Timeout für falsch', 'm_folgen', false, HOCHLADEN, [PERSON,
    ['Die Verwarnung', [['Erhalten am', 1], ['Genannter Paragraph', 1], ['Genannter Grund', 2]]], ['Dein Einspruch', [['Warum ist die Verwarnung nicht richtig?', 7], ['Zeugen oder Belege', 3]]]]],
  [2, 'Beschwerde über ein Teammitglied', 'Jemand aus dem Team hat dich ungerecht behandelt', 'beschwerde', false, `${HOCHLADEN} Eine Beschwerde sieht nur die Leitung.`, [PERSON,
    ['Der Vorfall', [['Um wen geht es?', 1], ['Wann und in welchem Kanal?', 1], ['Was ist passiert?', 8], ['Zeugen oder Belege', 2]]], ['Dein Wunsch', [['Was soll sich ändern?', 3]]]]],
  [3, 'Meldung eines Verstoßes', 'Jemand verstößt gegen die Regeln für alle', 'm_gleich', false, HOCHLADEN, [PERSON,
    ['Der Verstoß', [['Wer hat gegen die Regeln verstoßen?', 1], ['Wann und in welchem Kanal?', 1], ['Verletzter Paragraph, falls bekannt', 1], ['Was ist passiert?', 8], ['Links zu Nachrichten oder andere Belege', 3]]]]],
  [4, 'Auskunft über meine Daten oder deren Löschung', 'Du willst wissen, was über dich gespeichert ist, oder es löschen lassen', 'm_daten', false, HOCHLADEN, [PERSON,
    ['Dein Anliegen', [['Auskunft, Berichtigung oder Löschung?', 1], ['Um welche Daten geht es?', 6], ['Wie erreichen wir dich für die Antwort?', 2]]]]],
  [5, 'Protokoll einer Anhörung', 'Für die Leitung, vor einer Maßnahme ab Stufe II', 'anhoerung', true, 'Lade das ausgefüllte Protokoll auf der Gesetz-Seite unter „Einreichen“ hoch. Es ist vertraulich, nur die Leitung sieht es.', [
    ['Beteiligte', [['Betroffene Person', 1], ['Discord-ID', 1], ['Anhörung geführt von', 1], ['Datum und Uhrzeit', 1]]],
    ['Vorwurf', [['Verletzter Paragraph', 1], ['Sachverhalt', 6]]], ['Anhörung', [['Stellungnahme der betroffenen Person', 9]]], ['Ergebnis', [['Vorgesehene Maßnahme und Stufe', 2], ['Begründung', 5]]]]],
];
/** Nummer -> { titel, team } */
export const VORDRUCK = new Map(VORDRUCKE.map(([nr, titel, , , team]) => [nr, { titel, team }]));
export const vordrucke = (team) => VORDRUCKE.filter((v) => team || !v[4]).map(([nr, titel, hilfe, kurz, , wohin]) => ({ nr, titel, hilfe, wohin, paragraf: PARAGRAF[kurz] }));

/** Rückgabe: { pdf, name } oder null, wenn es das Formular nicht gibt oder die Person es nicht sehen darf. */
export async function formular(nr, team) {
  const v = VORDRUCKE.find((x) => x[0] === nr && (team || !x[4])), art = team ? ARTEN.get(nr) : null;
  if (!v && !art) return null;
  const pdf = await formularPdf(v
    ? { nr, titel: v[1], unter: `nach § ${PARAGRAF[v[3]]} ${GESETZ.kurz}`, wohin: v[5], abschnitte: v[6] }
    : { nr, titel: `Antrag auf ${art.titel}`, unter: `nach § ${art.paragraf} ${GESETZ.kurz}, Bereich ${art.gruppe}`, wohin: 'Schneller geht es online: Dort bekommt der Antrag sofort ein Aktenzeichen und geht an die zuständige Stelle. Das ausgefüllte Formular kannst du sonst auf der Gesetz-Seite unter „Einreichen“ hochladen, daraus wird derselbe Antrag.',
      abschnitte: [['Antragstellende Person', [['Name', 1], ['Discord-Name', 1], ['Discord-ID', 1], ['Rolle im Team', 1]]], ['Gegenstand', [[`Worum geht es genau? ${art.hilfe}`, 3], ['Gewünschte Dauer', 1]]], ['Begründung', [['Wofür brauchst du das und was passiert ohne die Genehmigung?', 9]]]],
      stelle: [['Aktenzeichen', 1], ['Genehmigt oder abgelehnt', 1], ['Gültig bis', 1], ['Auflagen oder Begründung', 4]] });
  return { pdf, name: `Formular-${String(nr).padStart(3, '0')}.pdf` };
}
