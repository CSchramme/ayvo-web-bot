// Ayvo Team-Gesetzbuch: das Regelwerk fürs Team, aufgebaut wie ein deutsches Gesetz (Abschnitt, Paragraph, Absatz, Nummer).
// Steht in #team-gesetzbuch. Nach Änderungen /server update ausführen, die Nachrichten werden dann aktualisiert.
// Paragraphen nummerieren sich von selbst. Verweise stehen als {kürzel} im Text (Kürzel = drittes Feld des Paragraphen).
import { card, em, state } from './ui.js';

const ch = (k) => `<#${state.channels[k]}>`;
const ORD = ['Erster', 'Zweiter', 'Dritter', 'Vierter', 'Fünfter', 'Sechster', 'Siebter', 'Achter', 'Neunter', 'Zehnter'];

// [Abschnitt, [[Überschrift, [Absatz | [Absatz, [Nummern]]], Kürzel?]]]
export const LAW = () => [
  ['Allgemeine Vorschriften', [
    ['Geltungsbereich', [
      'Dieses Gesetzbuch gilt für alle Mitglieder des Ayvo Teams, vom Trainee bis zum Founder.',
      `Die Server-Regeln in ${ch('rules')} gelten daneben weiter.`,
    ]],
    ['Umgang', [
      'Teammitglieder behandeln einander und alle Mitglieder des Servers respektvoll.',
      'Meinungsverschiedenheiten im Team werden intern geklärt, nicht vor Mitgliedern.',
    ]],
  ]],
  ['Identität und Zugänge', [
    ['Zweitaccounts und Stimmverzerrer', [
      'Es ist verboten, mit einem Zweitaccount und einem Stimmverzerrer aufzutreten.',
      'Wer gegen Absatz 1 verstößt, wird vom Server gebannt.',
    ], 'zweitaccount'],
    ['Zugangsdaten', [
      'Eigene Zugänge, Passwörter und Schlüssel dürfen nicht weitergegeben werden, auch nicht im Team.',
      'Kein Teammitglied fragt Mitglieder nach Passwörtern oder Zugangsdaten.',
    ]],
  ]],
  ['Vertraulichkeit', [
    ['Teaminterne Dokumente', [
      'Teaminterne Dokumente dürfen nicht öffentlich gepostet werden.',
      ['Teamintern sind insbesondere', [
        'Dateien und Links aus den Team-Kanälen und dem Drive,',
        'Tickets, Bewerbungen und Transkripte,',
        'Protokolle und Aufnahmen von Besprechungen,',
        'Bildschirmfotos aus Team-Kanälen und dem Team-Panel.',
      ]],
      'Öffentlich ist jeder Ort, an dem Personen außerhalb des Teams mitlesen können, auch andere Server und Direktnachrichten.',
      'Eine Veröffentlichung ist erlaubt, wenn die Leitung sie vorher freigegeben hat.',
    ], 'dokumente'],
    ['Daten von Mitgliedern', [
      'Persönliche Daten von Mitgliedern und Teammitgliedern dürfen nur für die eigene Aufgabe im Team genutzt werden.',
    ]],
    ['Fortgeltung', [
      'Die Pflichten aus diesem Abschnitt gelten weiter, wenn jemand das Team verlässt.',
    ]],
  ]],
  ['Tickets', [
    ['Schreiben im Ticket', [
      ['In einem Ticket schreiben darf nur, wer', [
        'es eröffnet hat,',
        'es mit `/claim` übernommen oder zugewiesen bekommen hat oder',
        'mit `/add` oder `/call` dazugeholt wurde.',
      ]],
      'Administratoren und das Management dürfen in jedem Ticket schreiben.',
      'Nachrichten anderer Personen löscht der Bot.',
    ]],
    ['Übernahme', [
      'Wer ein Ticket übernimmt, kümmert sich darum, bis es erledigt ist.',
      'Wer das nicht mehr kann, gibt es mit `/unclaim` frei oder mit `/zuweisen` weiter.',
    ]],
    ['Abschluss', [
      'Ist ein Ticket erledigt, wird es geschlossen. Der Bot löscht es kurz danach in Discord.',
      'Der Verlauf bleibt im Team-Panel und als Transkript lesbar. Bilder und Dateien daraus vorher sichern, wenn sie noch gebraucht werden.',
    ]],
  ]],
  ['Anwesenheit', [
    ['Abmeldung', [
      'Wer längere Zeit nicht da ist, meldet sich vorher mit `/abwesend` ab.',
    ]],
    ['Aktivitäts-Check', [
      `Der Bot fragt regelmäßig in ${ch('teamNews')}, wer noch dabei ist. Teammitglieder antworten innerhalb der dort genannten Frist.`,
      'Wer die Frist einmal verpasst, bekommt eine Direktnachricht.',
      'Wer sie zweimal hintereinander verpasst, verliert alle Team-Rollen.',
      'Wer abgemeldet ist oder vom Bot nicht gefragt wird, muss nicht antworten.',
    ], 'check'],
  ]],
  ['Folgen und Schlussvorschriften', [
    ['Maßnahmen', [
      ['Bei Verstößen kann die Leitung je nach Schwere', [
        'eine Ermahnung aussprechen,',
        'einzelne Rollen entziehen,',
        'die Person aus dem Team ausschließen oder',
        'sie vom Server bannen.',
      ]],
      '{zweitaccount} Absatz 2 und {check} Absatz 3 bleiben unberührt.',
    ]],
    ['Beschwerde', [
      `Wer sich ungerecht behandelt fühlt, kann über „Teambeschwerde“ in ${ch('support')} eine Überprüfung verlangen.`,
      'Die Beschwerde darf niemandem zum Nachteil werden.',
    ]],
    ['Inkrafttreten', [
      'Dieses Gesetzbuch gilt ab seiner Veröffentlichung in diesem Kanal, Änderungen ebenso.',
      'Staatliches Recht geht diesem Gesetzbuch immer vor.',
    ]],
  ]],
];

/** Jeder Abschnitt als fertiger Textblock. */
export function lawSections(law = LAW()) {
  const refs = {};
  let n = 0;
  for (const [, list] of law) for (const [, , key] of list) { n++; if (key) refs[key] = `§ ${n}`; }
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => { if (!refs[k]) throw new Error(`Team-Gesetzbuch: Verweis {${k}} gibt es nicht`); return refs[k]; });
  n = 0;
  return law.map(([title, list], a) => `### ${ORD[a]} Abschnitt: ${title}\n` + list.map(([head, paras]) => `**§ ${++n} ${head}**\n` +
    paras.map((p, i) => {
      const [text, items] = Array.isArray(p) ? p : [p];
      return `${paras.length > 1 ? `(${i + 1}) ` : ''}${fill(text)}${items ? `\n${items.map((x, k) => `${k + 1}. ${fill(x)}`).join('\n')}` : ''}`;
    }).join('\n')).join('\n\n'));
}

/** Karten für #team-gesetzbuch, so aufgeteilt, dass jede in eine Discord-Nachricht passt (4000 Zeichen). */
export function lawPanels() {
  const intro = `## ${em('regeln')} Ayvo Team-Gesetzbuch\nDie Regeln für alle im Team. Fragen dazu beantwortet die Leitung.`;
  const pages = [[intro]];
  for (const s of lawSections()) {
    if ([...pages.at(-1), s].join('').length > 3800) pages.push([]);
    pages.at(-1).push(s);
  }
  return pages.map((sections, i) => card({ header: i ? undefined : 'regeln', sections, footer: pages.length > 1 ? `Seite ${i + 1} von ${pages.length}` : undefined }));
}
