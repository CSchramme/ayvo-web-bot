// Zwei Gesetzbücher, aufgebaut wie deutsche Gesetze (Buch, Abschnitt, Paragraph, Absatz, Nummer), jedes mit eigener Zählung ab § 1:
// AyGB, Ayvo Gesetzbuch: gilt für alle auf dem Server. Website /aygb, im Wortlaut in #gesetzbuch.
// AyTGB, Ayvo Team-Gesetzbuch: gilt zusätzlich fürs Team, nur das Team liest es. Website /aytgb, Übersicht in #team-gesetzbuch.
// Nach Änderungen die Fassung anpassen und /server update ausführen. Paragraphen nummerieren sich selbst. Akten folgen der Überschrift (stelleUm), schon verschickte Links nennen die alte Nummer.
// Verweise stehen als {kürzel} im Text, in das andere Gesetzbuch kommt dessen Kürzel dazu („§ 10 AyGB“). Kanäle stehen als {#schlüssel} aus config.js.
import { ACTIVITY, CATEGORIES, WARN_DAYS, WARN_STEPS } from './config.js';
import { card, em, gesetzUrl, linkKnopf, state } from './ui.js';
import { ActionRowBuilder } from 'discord.js';

const ORD = ['Erster', 'Zweiter', 'Dritter', 'Vierter', 'Fünfter', 'Sechster', 'Siebter', 'Achter', 'Neunter', 'Zehnter'];
const BUCH = ['Erstes', 'Zweites', 'Drittes', 'Viertes', 'Fünftes', 'Sechstes', 'Siebtes'];
const dauer = (m) => (m >= 1440 ? `${m / 1440} ${m === 1440 ? 'Tag' : 'Tage'}` : `${m / 60} ${m === 60 ? 'Stunde' : 'Stunden'}`);
export const ROEMISCH = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

/** Maßnahmen, von der mildesten zur schwersten. Der Strafrahmen eines Paragraphen nennt die niedrigste und die höchste Stufe. */
export const STUFEN = [
  ['Hinweis', 'Formloser Hinweis auf den Verstoß, ohne Eintrag.'],
  ['Verwarnung', 'Förmliche Rüge mit Begründung und Eintrag in der Team-Akte. Die dritte führt zum Ausschluss.'],
  ['Befristeter Entzug von Rechten', 'Einzelne Rechte oder Zugänge ruhen für höchstens 30 Tage.'],
  ['Entzug der Rolle', 'Verlust einer Team-Rolle oder Herabstufung.'],
  ['Ausschluss aus dem Team', 'Verlust aller Team-Rollen und Zugänge.'],
  ['Bann', 'Dauerhafter Ausschluss vom Discord-Server.'],
];

// [Buch, [[Abschnitt, [[Überschrift, [Absatz | [Absatz, [Nummern]]], Kürzel?, [Stufe von, Stufe bis]?]]]]]
const TEAM = [
  ['Allgemeiner Teil', [
    ['Geltung und Begriffe', [
      ['Geltungsbereich', [
        'Dieses Gesetzbuch gilt für alle Mitglieder des Ayvo Teams, vom Trainee bis zum Founder.',
        'Daneben gilt für das Team wie für alle auf dem Discord-Server das Ayvo Gesetzbuch (AyGB).',
        'Es gilt überall, wo Mitglieder in ihrer Eigenschaft als Teammitglied auftreten, insbesondere auf dem Discord-Server, im Team-Panel, in den Repositories und auf den Social-Media-Konten von Ayvo.',
        'Der Wortlaut des AyGB steht in {#law}, die Kurzfassung in {#rules}.',
      ]],
      ['Kenntnis der Regeln', [
        'Jedes Teammitglied ist verpflichtet, dieses Gesetzbuch zu kennen und einzuhalten.',
        'Unwissenheit schützt nicht vor Maßnahmen.',
      ], 'kenntnis'],
      ['Rechtsnatur und Vorrang staatlichen Rechts', [
        'Dieses Gesetzbuch ist eine interne Ordnung von Ayvo. Es ist kein staatliches Gesetz.',
        'Staatliches Recht und geschlossene Verträge gehen diesem Gesetzbuch immer vor.',
      ], 'vorrang'],
      ['Begriffsbestimmungen', [
        ['Im Sinne dieses Gesetzbuchs ist', [
          'Leitung: Founder, Co-Founder, Discord Manager und Management,',
          'Bereichsleitung: wer die Leitungsrolle eines Teams trägt,',
          'Antragsstelle: die für einen Antrag nach {zustaendig} zuständige Stelle,',
          'Bescheid: die Entscheidung über einen Antrag,',
          'Textform: jede lesbare Erklärung, auch eine Nachricht auf Discord oder über das Antragsportal,',
          'öffentlich: jeder Ort, an dem Personen außerhalb des Teams mitlesen können, auch andere Server und Direktnachrichten.',
        ]],
      ], 'begriffe'],
      ['Fristen', [
        'Fristen beginnen mit dem Tag nach dem Ereignis, das sie auslöst, und enden mit Ablauf des letzten Tages.',
        'Maßgeblich ist die deutsche Zeit.',
        'Wer eine Frist unverschuldet versäumt, wird auf Verlangen so gestellt, als wäre sie eingehalten worden.',
      ], 'fristen'],
    ]],
    ['Grundsätze', [
      ['Grundsatz der Gleichbehandlung', [
        'Gleiche Sachverhalte werden gleich behandelt, unabhängig von Rolle, Dauer der Mitgliedschaft und persönlicher Nähe.',
        'Dieses Gesetzbuch gilt unabhängig von Rang und Position. Sonderrechte aufgrund der eigenen Position gibt es nicht. Befugnisse, die zu einer Aufgabe gehören, bleiben unberührt.',
        'Benachteiligungen wegen Herkunft, Geschlecht, Religion, Behinderung, Alter oder sexueller Identität sind unzulässig. Altersgrenzen, die dem Schutz Minderjähriger dienen, bleiben unberührt.',
      ], 'gleich', [2, 5]],
      ['Verhältnismäßigkeit', [
        'Jede Maßnahme muss geeignet, erforderlich und angemessen sein.',
        'Von mehreren geeigneten Mitteln ist das mildeste zu wählen.',
      ], 'verhaeltnis'],
      ['Freiwilligkeit', [
        'Die Mitarbeit im Team ist freiwillig. Niemand ist verpflichtet, zu bestimmten Zeiten erreichbar zu sein, soweit er nichts anderes zugesagt hat.',
        'Schule, Ausbildung, Beruf, Familie und Gesundheit gehen der Mitarbeit vor.',
      ]],
      ['Schutz Minderjähriger', [
        'Auf minderjährige Teammitglieder ist besondere Rücksicht zu nehmen.',
        'Soweit das Gesetz die Zustimmung der Eltern verlangt, ist sie vorher einzuholen.',
      ], 'minderjaehrig', [3, 6]],
    ]],
  ]],
  ['Rechte und Pflichten der Teammitglieder', [
    ['Verhalten', [
      ['Umgang', [
        'Teammitglieder behandeln einander und alle Mitglieder des Servers jederzeit respektvoll und professionell.',
        'Konflikte im Team werden intern geklärt und nicht öffentlich ausgetragen.',
        'Sachliche Kritik und berechtigte Rückfragen sind immer erlaubt.',
      ], 'umgang', [1, 4]],
      ['Beleidigung, Belästigung und Mobbing', [
        'Es ist verboten, andere zu beleidigen, zu provozieren, zu bedrohen, zu belästigen oder auszugrenzen.',
        'Andere Teammitglieder dürfen nicht absichtlich behindert oder schlechtgemacht werden.',
        'Das Verbot gilt auch in Direktnachrichten und Sprachkanälen, wenn ein Zusammenhang mit der Teamarbeit besteht.',
      ], 'mobbing', [2, 6]],
      ['Ansehen von Ayvo', [
        'Das Team repräsentiert die gesamte Community und tritt entsprechend auf.',
        'Wer erkennbar für Ayvo auftritt, unterlässt alles, was das Ansehen von Ayvo erheblich schädigt.',
        'Sachliche Kritik bleibt zulässig.',
      ], 'ansehen', [1, 5]],
      ['Unbefugtes Auftreten für Ayvo', [
        'Verbindliche Zusagen, Verträge und öffentliche Stellungnahmen im Namen von Ayvo darf nur abgeben, wer dazu ermächtigt ist.',
        'Die Ermächtigung ergibt sich aus der Rolle oder aus einem Bescheid.',
      ], 'vertretung', [2, 5]],
      ['Dokumentation von Streitigkeiten', [
        'Jedes Teammitglied vermeidet unnötige Diskussionen und Konflikte.',
        'Unnötige Diskussionen, wiederholte Provokationen und teaminterne Streitigkeiten werden von Max dokumentiert.',
        'Die dokumentierten Vorfälle werden alle zwei Wochen gesammelt an Shiggy weitergeleitet.',
        'Sachliche Kritik und berechtigte Rückfragen werden nicht dokumentiert.',
      ], 'streit', [1, 3]],
    ]],
    ['Zusammenarbeit', [
      ['Sorgfalt', [
        'Übernommene und zugewiesene Aufgaben sind zuverlässig, sorgfältig und vollständig zu erledigen.',
        'Bei Problemen ist unverzüglich die zuständige Leitung zu informieren. Wer eine Aufgabe nicht erledigen kann, teilt das rechtzeitig mit.',
        'Jedes Teammitglied ist für seine eigenen Handlungen verantwortlich.',
        'Wiederholte Pflichtverletzungen werden nicht hingenommen.',
      ], 'sorgfalt', [1, 5]],
      ['Eigenmächtige Entscheidungen', [
        'Entscheidungen außerhalb des eigenen Aufgabenbereichs sind verboten, solange keine Genehmigung vorliegt.',
        'Bei Gefahr für Personen, Daten oder Systeme darf jedes Teammitglied das Nötigste tun. Die Leitung ist sofort zu informieren.',
      ], 'eigenmacht', [1, 4]],
      ['Fehlerkultur', [
        'Fehler sind unverzüglich zu melden.',
        'Wer einen eigenen Fehler von sich aus meldet, wird dafür nicht belangt. Dies gilt nicht bei Vorsatz.',
      ], 'fehler'],
      ['Weisungen', [
        'Fachliche Weisungen der Leitung und der eigenen Bereichsleitung sind zu befolgen.',
        'Eine Weisung, die gegen staatliches Recht oder dieses Gesetzbuch verstößt, darf nicht befolgt werden. Der Leitung ist das mitzuteilen.',
      ], 'weisung', [1, 4]],
      ['Interessenkonflikte', [
        'Wer für ein Projekt mitarbeitet, das mit Ayvo im Wettbewerb steht, zeigt das der Leitung an.',
        'Wissen und Material von Ayvo dürfen dort nicht verwendet werden.',
      ], 'konflikt', [2, 5]],
    ]],
    ['Anwesenheit', [
      ['Aktivitätspflicht', [
        'Jedes Teammitglied ist regelmäßig im Team aktiv.',
        'Unentschuldigtes Fehlen ist unzulässig.',
        'Wer seine Aufgaben dauerhaft vernachlässigt, muss mit dem Ausschluss rechnen.',
      ], 'aktiv', [1, 5]],
      ['Abmeldung', [
        'Wer längere Zeit nicht da ist, meldet sich vorher mit `/abwesend` ab.',
        'Gründe müssen nicht genannt werden.',
      ], 'abmeldung', [1, 2]],
      ['Aktivitäts-Check', [
        'Der Bot fragt regelmäßig in {#teamNews}, wer noch dabei ist. Teammitglieder antworten innerhalb der dort genannten Frist.',
        'Wer die Frist einmal verpasst, bekommt eine Direktnachricht.',
        `Wer sie ${ACTIVITY.misses === 2 ? 'zweimal' : `${ACTIVITY.misses}-mal`} hintereinander verpasst, verliert alle Team-Rollen.`,
        'Wer abgemeldet ist oder vom Bot nicht gefragt wird, muss nicht antworten.',
      ], 'check', [5, 5]],
      ['Ausscheiden', [
        'Jedes Teammitglied kann das Team jederzeit ohne Angabe von Gründen verlassen.',
        'Mit dem Ausscheiden erlöschen alle Rechte und Zugänge. Laufende Aufgaben sollen übergeben werden.',
      ], 'ausscheiden'],
    ]],
  ]],
  ['Vertraulichkeit, Daten und Sicherheit', [
    ['Vertraulichkeit', [
      ['Teaminterne Dokumente', [
        'Teaminterne Dokumente dürfen nicht veröffentlicht werden.',
        ['Teamintern sind insbesondere', [
          'interne Gespräche,',
          'Dateien und Links aus den Team-Kanälen und dem Drive,',
          'Tickets, Bewerbungen und Transkripte,',
          'Protokolle und Aufnahmen von Besprechungen,',
          'Bildschirmfotos aus Team-Kanälen und dem Team-Panel,',
          'Anträge und Bescheide anderer Personen.',
        ]],
        'Eine Veröffentlichung ist erlaubt, wenn die Leitung sie vorher freigegeben hat.',
      ], 'dokumente', [2, 6]],
      ['Unveröffentlichte Produkte und Pläne', [
        'Funktionen, Termine, Preise und Entwürfe, die noch nicht öffentlich sind, dürfen nicht nach außen gegeben werden.',
      ], 'leak', [3, 6]],
      ['Aufnahmen', [
        'Sprachgespräche und Bildschirmübertragungen dürfen nur aufgenommen werden, wenn alle Beteiligten vorher zugestimmt haben.',
        'Die Zustimmung kann jederzeit zurückgenommen werden.',
        'Heimliche Tonaufnahmen können nach § 201 des Strafgesetzbuchs strafbar sein.',
      ], 'aufnahmen', [3, 6]],
      ['Fortgeltung', [
        'Die Pflichten aus diesem Abschnitt gelten weiter, wenn jemand das Team verlässt.',
      ]],
    ]],
    ['Personenbezogene Daten', [
      ['Zweckbindung', [
        'Persönliche Daten von Mitgliedern und Teammitgliedern dürfen nur für die eigene Aufgabe im Team genutzt werden.',
        'Die Datenschutz-Grundverordnung bleibt unberührt.',
      ], 'daten', [2, 6]],
      ['Verbot der Veröffentlichung', [
        'Es ist verboten, Klarnamen, Anschriften, Telefonnummern, Bilder oder sonstige private Angaben einer Person ohne deren Einwilligung weiterzugeben.',
      ], 'doxing', [5, 6]],
      ['Stimmen und Bilder', [
        'Aufnahmen der Stimme und Bilder eines Teammitglieds dürfen nur mit dessen Einwilligung verwendet werden.',
        'Die Einwilligung ist freiwillig und kann jederzeit widerrufen werden.',
      ], 'stimme', [3, 6]],
    ]],
    ['Identität und Zugänge', [
      ['Zweitaccounts und Stimmverzerrer', [
        'Zweitaccounts sind Teammitgliedern verboten.',
        'Stimmverzerrer (Voicechanger) sind verboten.',
        'Wer mit einem Zweitaccount und einem Stimmverzerrer auftritt, wird vom Server gebannt.',
      ], 'zweitaccount', [2, 6]],
      ['Zugangsdaten', [
        'Eigene Accounts, Zugänge, Passwörter und Schlüssel dürfen nicht weitergegeben werden, auch nicht im Team.',
        'Kein Teammitglied fragt Mitglieder nach Passwörtern oder Zugangsdaten.',
      ], 'zugang', [2, 6]],
      ['Missbrauch von Rechten', [
        'Rechte und Zugänge dürfen nur für den Zweck benutzt werden, für den sie erteilt wurden.',
        'Wer Rechte zum eigenen Vorteil oder zum Nachteil anderer benutzt, handelt missbräuchlich.',
      ], 'missbrauch', [3, 6]],
      ['Sicherheitsvorfälle', [
        'Verlorene Geräte, bekannt gewordene Passwörter und Sicherheitslücken sind unverzüglich der Leitung oder Cyber Security zu melden.',
        'Sicherheitslücken dürfen nicht öffentlich beschrieben werden, solange sie nicht behoben sind.',
      ], 'vorfall', [2, 5]],
      ['Sicherheitsprüfungen', [
        'Systeme von Ayvo dürfen nur mit vorheriger Genehmigung auf Schwachstellen geprüft werden.',
        'Zeitraum und Umfang der Genehmigung sind einzuhalten. Fremde Systeme dürfen nie geprüft werden.',
      ], 'pentest', [3, 6]],
    ]],
  ]],
  ['Besondere Aufgabenbereiche', [
    ['Support und Tickets', [
      ['Schreiben im Ticket', [
        ['In einem Ticket schreiben darf nur, wer', [
          'es eröffnet hat,',
          'es mit `/claim` übernommen oder zugewiesen bekommen hat oder',
          'mit `/add` oder `/call` dazugeholt wurde.',
        ]],
        'Administratoren und das Management dürfen in jedem Ticket schreiben.',
        'Nachrichten anderer Personen löscht der Bot.',
      ], 'ticket'],
      ['Bearbeitungspflicht', [
        'Support-Anfragen dürfen nicht grundlos ignoriert werden.',
        'Wer nicht zuständig ist oder nicht weiterweiß, gibt die Anfrage an die richtige Stelle weiter.',
      ], 'bearbeitung', [1, 4]],
      ['Übernahme', [
        'Wer ein Ticket übernimmt, kümmert sich darum, bis es erledigt ist.',
        'Wer das nicht mehr kann, gibt es mit `/unclaim` frei oder mit `/assign` weiter.',
      ], 'uebernahme', [1, 3]],
      ['Abschluss', [
        'Ist ein Ticket erledigt, wird es geschlossen. Der Bot löscht es kurz danach in Discord.',
        'Der Verlauf bleibt im Team-Panel und als Transkript lesbar. Bilder und Dateien daraus sind vorher zu sichern, wenn sie noch gebraucht werden.',
      ]],
    ]],
    ['Moderation', [
      ['Grundsätze der Moderation', [
        'Moderationsmaßnahmen sind zu begründen und müssen verhältnismäßig sein.',
        'In eigener Sache darf niemand moderieren.',
      ], 'moderation', [2, 4]],
      ['Willkürliche Maßnahmen', [
        'Es ist verboten, Mitglieder ohne sachlichen Grund zu verwarnen, stummzuschalten, zu entfernen oder zu bannen.',
        'Eine zu Unrecht verhängte Maßnahme ist unverzüglich aufzuheben.',
      ], 'willkuer', [3, 5]],
    ]],
    ['Entwicklung', [
      ['Quelltext und Repositories', [
        'Quelltext von Ayvo darf nur in den dafür vorgesehenen Repositories gespeichert werden.',
        'Die Veröffentlichung oder Weitergabe bedarf der Genehmigung.',
      ], 'code', [2, 6]],
      ['Änderungen an laufenden Systemen', [
        'Änderungen an laufenden Systemen nimmt nur vor, wer dazu befugt ist. Sie sind vorher zu prüfen.',
        'Geheimnisse und Schlüssel dürfen nie in Quelltext oder Chats stehen.',
      ], 'produktiv', [2, 5]],
      ['Fremde Werke', [
        'Fremder Quelltext, Bilder, Schriften und Musik dürfen nur verwendet werden, wenn die Lizenz es erlaubt.',
        'Der Einsatz von KI ist zulässig. Für das Ergebnis bleibt die Person verantwortlich, die es einbringt.',
      ], 'lizenz', [1, 4]],
    ]],
    ['Social Media und Öffentlichkeit', [
      ['Veröffentlichungen', [
        'Auf den Konten von Ayvo veröffentlicht nur, wer dazu befugt ist.',
        'Inhalte sind vor der Veröffentlichung mit der Social Media Leitung abzustimmen.',
      ], 'social', [2, 4]],
      ['Kooperationen und Werbung', [
        'Kooperationen, Werbung und Gewinnspiele im Namen von Ayvo bedürfen der Genehmigung.',
        'Bezahlte Inhalte sind als Werbung zu kennzeichnen.',
      ], 'werbung', [2, 5]],
    ]],
    ['Kanäle und Besprechungen', [
      ['Ordnung in den Kanälen', [
        'Kanäle sind ihrem Zweck entsprechend zu benutzen.',
        'Erwähnungen aller Mitglieder sind auf wichtige Fälle zu beschränken.',
      ], 'kanal', [1, 3]],
      ['Unnötiges Pingen', [
        'Teammitglieder und Leitung dürfen nicht unnötig markiert werden.',
        'Besonders verboten ist das Markieren, wenn danach kein konkretes Anliegen folgt.',
      ], 'pingen', [1, 3]],
      ['Sprachkanäle', [
        'Sprachkanäle sind respektvoll und nur entsprechend ihrer vorgesehenen Nutzung zu verwenden.',
        'Wer sich in einem Sprachgespräch befindet, darf ohne Erlaubnis weder in einen anderen Sprachkanal wechseln noch von anderen Teammitgliedern verschoben werden.',
        'Das eigenmächtige Verschieben anderer Personen (Move) ist verboten. Das Abholen aus einem Warteraum bleibt erlaubt.',
      ], 'voice', [1, 4]],
      ['Besprechungen', [
        'Zu Besprechungen wird mit Thema und Uhrzeit eingeladen.',
        'Beschlüsse sollen in einem Protokoll festgehalten werden.',
      ], 'besprechung'],
    ]],
  ]],
  ['Antragsverfahren', [
    ['Antrag', [
      ['Erlaubnisvorbehalt', [
        'Wer ein Recht, einen Zugang oder eine Ausnahme braucht, die nicht schon mit seiner Rolle verbunden ist, stellt vorher einen Antrag.',
        'Bis zur Genehmigung gilt das Recht als nicht erteilt.',
        'Wer ohne die erforderliche Genehmigung handelt, handelt ordnungswidrig.',
      ], 'erlaubnis', [1, 4]],
      ['Form des Antrags', [
        'Anträge werden über das Antragsportal in Textform gestellt. Das Portal erstellt daraus eine PDF-Ausfertigung. Eine Unterschrift ist nicht erforderlich.',
        ['Der Antrag muss enthalten:', [
          'die Art des beantragten Rechts,',
          'den genauen Gegenstand und Umfang,',
          'eine Begründung und',
          'bei zeitlich begrenztem Bedarf das gewünschte Ende.',
        ]],
        'Für Anliegen, die der Antragskatalog nicht nennt, steht der formlose Antrag offen.',
      ], 'form'],
      ['Aktenzeichen und Bekanntgabe', [
        'Jeder Antrag erhält ein Aktenzeichen.',
        'Eingereichte Anträge werden in {#teamRequests} bekannt gegeben. Dies gilt nicht für vertrauliche Anträge.',
      ], 'akten'],
      ['Falsche Angaben', [
        'Angaben im Antrag müssen vollständig und wahr sein.',
        'Eine Genehmigung, die auf vorsätzlich falschen Angaben beruht, wird widerrufen.',
      ], 'falsch', [2, 5]],
      ['Rücknahme', [
        'Ein Antrag kann bis zur Entscheidung ohne Angabe von Gründen zurückgenommen werden.',
      ], 'ruecknahme'],
    ]],
    ['Entscheidung', [
      ['Zuständigkeit', [
        'Über Anträge entscheidet die Leitung.',
        'Über Anträge aus ihrem Bereich entscheidet auch die jeweilige Bereichsleitung.',
        'Zusätzliche Rechte im Team-Panel erteilen nur der Founder und der Discord Manager.',
      ], 'zustaendig'],
      ['Befangenheit', [
        'Niemand entscheidet über den eigenen Antrag.',
        'Wer am Ergebnis ein persönliches Interesse hat, gibt die Entscheidung ab.',
      ], 'befangen', [2, 4]],
      ['Bearbeitungszeit', [
        'Über Anträge soll innerhalb von sieben Tagen entschieden werden.',
        'Schweigen gilt nicht als Genehmigung.',
      ], 'dauer'],
      ['Bescheid', [
        'Die Entscheidung ergeht als Bescheid in Textform und wird der antragstellenden Person mitgeteilt.',
        'Eine Ablehnung und ein Widerruf sind zu begründen.',
        'Eine Genehmigung kann befristet oder mit Auflagen verbunden werden.',
      ], 'bescheid'],
      ['Wirkung der Genehmigung', [
        'Die Genehmigung gilt nur für die antragstellende Person und nur im genannten Umfang. Sie ist nicht übertragbar.',
        'Sie erlischt mit Ablauf der Frist und mit dem Ausscheiden aus dem Team.',
      ], 'wirkung'],
      ['Widerruf', [
        ['Eine Genehmigung kann widerrufen werden, wenn', [
          'ihre Voraussetzungen weggefallen sind,',
          'gegen Auflagen verstoßen wurde,',
          'das Recht missbraucht wurde oder',
          'die Sicherheit von Ayvo es erfordert.',
        ]],
      ], 'widerruf'],
      ['Widerspruch', [
        'Gegen eine Ablehnung oder einen Widerruf kann innerhalb von 14 Tagen Widerspruch eingelegt werden. Er wird über das Antragsportal erhoben.',
        'Über den Widerspruch soll eine Person entscheiden, die an der ersten Entscheidung nicht beteiligt war.',
      ], 'widerspruch'],
    ]],
    ['Archiv', [
      ['Antragsarchiv', [
        'Anträge und Bescheide werden im Antragsarchiv geführt.',
        'Alle Teammitglieder können darin nach Personen, Aktenzeichen und Antragsarten suchen.',
        'Vertrauliche Anträge sehen nur die antragstellende Person und die zuständige Stelle.',
      ], 'archiv'],
      ['Aufbewahrung', [
        'Anträge werden 24 Monate nach Abschluss gelöscht. Anträge mit laufender Genehmigung bleiben bis zu deren Ende erhalten.',
        'Der Anspruch auf frühere Löschung nach der Datenschutz-Grundverordnung bleibt unberührt.',
      ], 'aufbewahrung'],
    ]],
  ]],
  ['Wahlen', [
    ['Wahl auf eine Stelle im Team', [
      ['Wahl auf eine freie Stelle', [
        'Die Leitung kann eine freie Stelle im Team durch Wahl besetzen. Die Ausschreibung nennt die Stelle, die Aufgabe und die Fristen.',
        'Wählen und kandidieren kann nur, wer zum Team gehört und bei der Ausschreibung schon auf dem Server war.',
        'Wahlen sind teamintern. Ausschreibung, Vorstellungen und Ergebnis dürfen nicht nach außen gegeben werden.',
      ], 'wahl'],
      ['Kandidatur', [
        'Wer kandidiert, stellt sich auf der Wahlseite mit einem eigenen Text vor. Bis zum Beginn der Abstimmung lässt sich die Kandidatur ändern oder zurückziehen.',
        'Die Leitung darf eine Kandidatur nur aus einem sachlichen Grund ablehnen und muss ihn nennen.',
      ], 'kandidatur'],
      ['Freie und geheime Wahl', [
        'Die Wahl ist frei, gleich und geheim. Jede Person stimmt einmal ab, die Stimme lässt sich danach nicht mehr ändern.',
        'Wer abgestimmt hat und wie viele Stimmen eine Kandidatur hat, wird getrennt gespeichert. Welche Stimme von wem kam, wird nicht festgehalten.',
        'Zwischenstände gibt es bis zum Ende der Wahl für niemanden, auch nicht für die Leitung.',
        'Druck, Stimmenkauf und das Abstimmen mit Zweitaccounts sind verboten.',
      ], 'geheim', [2, 5]],
      ['Ergebnis', [
        'Gewählt ist, wer die meisten Stimmen hat. Gibt es nur eine Kandidatur, müssen die Ja-Stimmen überwiegen.',
        'Bei Gleichstand an der Spitze folgt eine Stichwahl. Endet auch sie gleich, entscheidet das Los.',
        'Eine Wahl mit weniger als drei abgegebenen Stimmen ist ungültig. Ihr Ergebnis wird nicht veröffentlicht, weil sich sonst einzelne Stimmen erraten ließen.',
        'Die Leitung überträgt die Stelle innerhalb von sieben Tagen. Davon absehen darf sie nur aus wichtigem Grund, den sie nennt.',
      ], 'wahlergebnis'],
    ]],
  ]],
  ['Maßnahmen, Verfahren und Schlussvorschriften', [
    ['Maßnahmen bei Verstößen', [
      ['Maßnahmen', [
        ['Bei Verstößen kann die Leitung je nach Schwere anordnen:', STUFEN.map(([n], i) => `${n} (Stufe ${ROEMISCH[i + 1]})${i < STUFEN.length - 1 ? ',' : '.'}`)],
        'Der bei einer Vorschrift genannte Strafrahmen gibt die niedrigste und die höchste zulässige Stufe an.',
        'Fehlt ein Strafrahmen, sind nur Maßnahmen der Stufen I und II zulässig. Bei Verstößen gegen das AyGB gilt {m_folgen}.',
        '{verwarnungen}, {zweitaccount} Absatz 3 und {check} Absatz 3 bleiben unberührt.',
      ], 'massnahmen'],
      ['Verwarnungen und endgültiger Ausschluss', [
        'Verwarnungen spricht die Leitung aus. Sie nennen die verletzte Vorschrift, werden begründet und in der Team-Akte dokumentiert.',
        ['Dabei gilt:', [
          'Die erste Verwarnung ist eine offizielle Ermahnung.',
          'Die zweite Verwarnung ist die letzte deutliche Warnung.',
          'Die dritte Verwarnung führt zum sofortigen und endgültigen Ausschluss aus dem Team.',
        ]],
        'Wer nach der dritten Verwarnung ausgeschlossen wurde, wird nicht wieder in das Team aufgenommen.',
        'Besonders schwere Verstöße können unabhängig vom Stand der Verwarnungen zum sofortigen Ausschluss führen.',
        'Verwarnungen nach {m_folgen} zählen dabei nicht mit.',
      ], 'verwarnungen'],
      ['Bemessung', [
        ['Bei der Auswahl sind insbesondere zu berücksichtigen', [
          'die Schwere und die Folgen des Verstoßes,',
          'Vorsatz oder Fahrlässigkeit,',
          'frühere Verstöße,',
          'das Alter und die Erfahrung der Person und',
          'ob der Verstoß eingeräumt und der Schaden behoben wurde.',
        ]],
        'In besonders leichten Fällen kann von einer Maßnahme abgesehen werden.',
      ], 'bemessung'],
      ['Wiederholung', [
        'Wer innerhalb von sechs Monaten erneut gegen dieselbe Vorschrift verstößt, muss mit der nächsthöheren Stufe rechnen.',
        'Der Strafrahmen darf dabei um eine Stufe überschritten werden.',
      ], 'wiederholung'],
      ['Unzulässige Maßnahmen', [
        'Geldstrafen, öffentliche Bloßstellung und Maßnahmen gegen Unbeteiligte sind unzulässig.',
        'Wegen desselben Verstoßes darf nur einmal eine Maßnahme verhängt werden.',
      ], 'unzulaessig'],
      ['Sofortmaßnahmen', [
        'Bei Gefahr für Personen, Daten oder Systeme können Rechte sofort vorläufig entzogen werden.',
        'Die Entscheidung ist innerhalb von sieben Tagen zu überprüfen.',
      ], 'sofort'],
    ]],
    ['Verfahren', [
      ['Anhörung', [
        'Vor einer Maßnahme ab Stufe II ist der betroffenen Person Gelegenheit zu geben, sich zu äußern.',
        'Dies gilt nicht für Sofortmaßnahmen und für Maßnahmen, die der Bot nach diesem Gesetzbuch selbst vollzieht. Die Anhörung ist auf Verlangen nachzuholen.',
      ], 'anhoerung'],
      ['Unschuldsvermutung', [
        'Bis zum Nachweis eines Verstoßes gilt jede Person als unschuldig.',
        'Niemand muss sich selbst belasten.',
      ], 'unschuld'],
      ['Verjährung', [
        'Verstöße können sechs Monate, nachdem sie der Leitung bekannt geworden sind, nicht mehr verfolgt werden.',
        'Dies gilt nicht für Verstöße, bei denen ein Bann in Betracht kommt.',
      ], 'verjaehrung'],
      ['Beschwerde', [
        'Wer sich ungerecht behandelt fühlt, kann über „Teambeschwerde“ in {#support} eine Überprüfung verlangen.',
        'Die Beschwerde darf niemandem zum Nachteil werden.',
      ], 'beschwerde'],
      ['Falsche Verdächtigung', [
        'Wer eine andere Person wider besseres Wissen eines Verstoßes beschuldigt, handelt ordnungswidrig.',
      ], 'verdacht', [2, 5]],
    ]],
    ['Schlussvorschriften', [
      ['Änderungen', [
        'Änderungen dieses Gesetzbuchs beschließt die Leitung.',
        'Vorschläge kann jedes Teammitglied als Antrag einreichen.',
      ], 'aenderung'],
      ['Salvatorische Klausel', [
        'Ist eine Vorschrift unwirksam, bleiben die übrigen Vorschriften in Kraft.',
      ]],
      ['Inkrafttreten', [
        'Dieses Gesetzbuch gilt ab seiner Veröffentlichung, Änderungen ebenso.',
        'Es ersetzt das bisherige Regelwerk fürs Team. Für frühere Verstöße gilt das mildere Recht.',
      ]],
    ]],
  ]],
];

// AyGB: Das lesen auch Mitglieder ohne Team-Rolle, Verweise deshalb nur innerhalb dieses Gesetzbuchs
const ALLE = [
  ['Regeln für alle auf dem Server', [
    ['Verhalten auf dem Server', [
      ['Respekt', [
        'Alle behandeln einander respektvoll.',
        'Beleidigungen, Diskriminierung, Belästigung und Hassrede sind verboten.',
      ], 'm_respekt'],
      ['Spam und Werbung', [
        'Spam, Kettennachrichten und massenhaftes Markieren sind verboten.',
        'Werbung, Eigenwerbung und Einladungen zu anderen Servern brauchen die Freigabe des Teams.',
      ], 'm_spam'],
      ['Nutzung der Kanäle', [
        'Jeder Kanal ist für seinen Zweck zu benutzen.',
        'Persönliche Supportanfragen gehören in ein Ticket.',
      ], 'm_kanal'],
      ['Verbotene Inhalte', [
        'Pornografische, gewaltverherrlichende und illegale Inhalte sind verboten, auch als Link.',
      ], 'm_inhalte'],
      ['Persönliche Daten', [
        'Persönliche Daten anderer dürfen nicht veröffentlicht werden.',
        'Eigene Passwörter, Tokens, API-Schlüssel und Netzwerkdaten gehören nicht in den Chat.',
      ], 'm_daten'],
      ['Unnötiges Markieren des Teams', [
        'Das Team darf nicht ohne Anliegen markiert werden. Für Fragen gibt es den Support.',
      ], 'm_ping'],
      ['Anweisungen des Teams', [
        'Anweisungen von Moderation und Team sind zu befolgen.',
        'Fragen zu einer Entscheidung werden per Ticket geklärt, nicht im Chat.',
      ], 'm_weisung'],
      ['Regeln von Discord', [
        'Die Community-Richtlinien und Nutzungsbedingungen von Discord gelten auch auf diesem Server.',
      ], 'm_discord'],
    ]],
    ['Gleiches Recht und Folgen', [
      ['Gleiches Recht für alle', [
        'Dieses Gesetzbuch gilt für alle auf dem Discord-Server, mit und ohne Team-Rolle gleichermaßen.',
        'Für das Team gilt zusätzlich das strengere Ayvo Team-Gesetzbuch (AyTGB).',
        'Jede Verwarnung nennt die Vorschrift, gegen die verstoßen wurde, und einen Grund.',
      ], 'm_gleich'],
      ['Folgen eines Verstoßes', [
        'Je nach Schwere sind Verwarnung, Timeout, Entfernung vom Server oder Bann möglich.',
        `Eine Verwarnung gilt ${WARN_DAYS} Tage. Bei mehreren gültigen Verwarnungen folgt ein Timeout: ${WARN_STEPS.map(([n, m]) => `ab ${n} für ${dauer(m)}`).join(', ')}.`,
        'Wer sich ungerecht behandelt fühlt, kann über ein Ticket oder die „Teambeschwerde“ in {#support} eine Überprüfung verlangen.',
      ], 'm_folgen'],
    ]],
  ]],
  ['Eingereichte Formulare', [
    ['Einreichung und Prüfung', [
      ['Einreichung', [
        'Ausgefüllte Formulare können auf der Gesetz-Seite hochgeladen werden. Das Original bleibt unverändert bei der Akte.',
        'Jede Einreichung bekommt ein Aktenzeichen. Über sie entscheidet ein Mensch, der an der Sache nicht beteiligt ist, und begründet die Entscheidung.',
        'Einreichungen werden 24 Monate nach ihrem Abschluss gelöscht.',
      ], 'einreichung'],
      ['Vorprüfung durch Ayvo AI', [
        'Ayvo AI fasst ein Formular zusammen, nennt den passenden Paragraphen und weist auf fehlende Angaben hin. Sie entscheidet nicht.',
        'Beschwerden, Auskünfte zu eigenen Daten und Protokolle von Anhörungen liest Ayvo AI nur, wenn die einreichende Person zustimmt.',
      ], 'vorpruefung'],
    ]],
  ]],
];

/** kurz steht auch in den Adressen: /aygb#p-3, /aytgb#p-3 */
const FASSUNG = '31. Dezember 2026';
export const AYGB = { id: 'aygb', name: 'Ayvo Gesetzbuch', kurz: 'AyGB', fassung: FASSUNG, buecher: ALLE };
export const AYTGB = { id: 'aytgb', name: 'Ayvo Team-Gesetzbuch', kurz: 'AyTGB', fassung: FASSUNG, buecher: TEAM };
export const GESETZE = [AYGB, AYTGB];

/** Alle Paragraphen beider Gesetzbücher: { g, nr, titel, absaetze, key, strafe } */
export const PARAGRAFEN = GESETZE.flatMap((g) => g.buecher.flatMap(([, secs]) => secs.flatMap(([, list]) => list)).map(([titel, absaetze, key, strafe], i) => ({ g, nr: i + 1, titel, absaetze, key, strafe: strafe ?? null })));
const ausweis = (p) => `§ ${p.nr} ${p.g.kurz} ${p.titel}`;
const nachKey = new Map(PARAGRAFEN.filter((p) => p.key).map((p) => [p.key, p])), nachTitel = new Map(PARAGRAFEN.map((p) => [p.titel, p]));
// Kürzel -> Paragraphennummer im eigenen Gesetzbuch
export const PARAGRAF = Object.fromEntries([...nachKey].map(([k, p]) => [k, p.nr]));
/** „§ 61 AyTGB“ */
export const stelle = (key) => `§ ${nachKey.get(key).nr} ${nachKey.get(key).g.kurz}`;
/** „§§ 61 bis 64 AyTGB“ */
export const spanne = (von, bis) => `§§ ${nachKey.get(von).nr} bis ${stelle(bis).slice(2)}`;

/** Vorschriften, gegen die man verstoßen kann: für Mitglieder das AyGB, im Team zusätzlich das AyTGB, soweit es einen Strafrahmen nennt. */
const VORSCHRIFTEN = PARAGRAFEN.filter((p) => (p.g === AYGB ? p.key?.startsWith('m_') && !['m_gleich', 'm_folgen'].includes(p.key) : p.key && p.strafe)).map((p) => ({ key: p.key, nr: p.nr, team: p.g === AYTGB, text: ausweis(p) }));
export const vorschrift = (key, team = true) => VORSCHRIFTEN.find((v) => v.key === key && (team || !v.team))?.text ?? null;
/** Auswahl für Discord (höchstens 25): Suche nach Nummer oder Wort. */
export function vorschriften(suche, team, max = 25) { // Discord zeigt höchstens 25
  const q = String(suche ?? '').toLowerCase().replace('§', '').trim();
  const nr = /^\d+$/.test(q);
  return VORSCHRIFTEN.filter((v) => (team || !v.team) && (!q || (nr ? String(v.nr).startsWith(q) : v.text.toLowerCase().includes(q)))).slice(0, max).map((v) => ({ name: v.text.slice(0, 100), value: v.key }));
}
/** Regeln für alle als Text für die KI-Prüfung: Nummer, Überschrift und Wortlaut. */
export const regelText = () => PARAGRAFEN.filter((p) => p.g === AYGB && vorschrift(p.key, false))
  .map((p) => `§ ${p.nr} AyGB: ${p.titel}. ${p.absaetze.map((x) => fuelle(Array.isArray(x) ? [x[0], ...(x[1] ?? [])].join(' ') : x)).join(' ')}`).join('\n');
/** Nummer im AyGB -> Kürzel, nur Verstöße. */
export const regelNr = (nr) => VORSCHRIFTEN.find((v) => !v.team && v.nr === Number(nr))?.key ?? null;
/** Alle übrigen Paragraphen mit Nummer und Überschrift, für die KI. */
export const titelListe = () => PARAGRAFEN.filter((p) => !(p.g === AYGB && vorschrift(p.key, false))).map((p) => `§ ${p.nr} ${p.g.kurz}: ${p.titel}`).join('\n');
/** Antwort der KI („§ 3 AyGB“) -> { text, key } oder null. Ohne Kürzel ist das AyGB gemeint. key nur bei Verstößen gegen das AyGB. */
export function ausAntwort(antwort) {
  const [, nr, kurz] = String(antwort ?? '').match(/(\d+)\s*(AyT?GB)?/i) ?? [], g = kurz?.toLowerCase() === AYTGB.id ? AYTGB : AYGB;
  const p = PARAGRAFEN.find((x) => x.g === g && x.nr === Number(nr));
  return p ? { text: ausweis(p), key: g === AYGB ? regelNr(p.nr) : null } : null;
}
/** „§ 1 AyGB Respekt“ -> Link auf genau diesen Paragraphen (Discord-Markdown). Ohne Website bleibt der Text, wie er ist. */
export const paragrafUrl = (text) => { const [, nr, kurz] = String(text ?? '').match(/^§ (\d+) (AyT?GB)\b/) ?? []; return nr ? gesetzUrl(`/${kurz.toLowerCase()}#p-${nr}`) : null; };
export const verweis = (text) => { const url = paragrafUrl(text); return url ? `[${text}](${url})` : text; };
/** Gespeicherte Angaben („§ 11 Spam und Werbung“) auf die heutige Nummer bringen. Es zählt die Überschrift, Unbekanntes bleibt stehen. */
export const heutig = (text) => { const p = nachTitel.get(String(text ?? '').match(/^§ \d+ (?:AyT?GB )?(.+)$/)?.[1]); return p ? ausweis(p) : text; };
/** Beim Start: alle Akten auf die heutigen Nummern bringen. Gibt die Zahl der Änderungen zurück. */
export function stelleUm() {
  let n = 0;
  const neu = (x) => { if (!x?.paragraf) return; const t = heutig(x.paragraf); if (t !== x.paragraf) { x.paragraf = t; n++; } };
  for (const list of [...Object.values(state.warnings ?? {}), ...Object.values(state.massnahmen ?? {})]) if (Array.isArray(list)) list.forEach(neu);
  for (const f of Object.values(state.faelle?.liste ?? {})) neu(f.pruefung);
  for (const a of Object.values(state.teamAkte ?? {})) for (const w of a.warn ?? []) { // Team-Verwarnungen: „§ 20 Umgang: laut geworden“
    const [, par, rest] = String(w.grund).match(/^(§ \d+ [^:]+)(: [\s\S]*)$/) ?? [], t = par && heutig(par);
    if (t && t !== par) { w.grund = t + rest; n++; }
  }
  return n;
}
const kanaele = new Map(CATEGORIES.flatMap((c) => c.channels.map((x) => [x.key, x.name])));

/** Verweise einsetzen. discord: Kanäle als Erwähnung, sonst mit Namen. g: Gesetzbuch, in dem der Text steht. */
export const fuelle = (s, discord = false, g = AYGB) => s.replace(/\{(#?)(\w+)\}/g, (_, kanal, k) => {
  if (kanal ? !kanaele.has(k) : !nachKey.has(k)) throw new Error(`${g.name}: Verweis {${kanal}${k}} gibt es nicht`);
  if (kanal) return discord ? `<#${state.channels[k]}>` : `#${kanaele.get(k)}`;
  return nachKey.get(k).g === g ? `§ ${nachKey.get(k).nr}` : stelle(k);
});
export const rahmen = (s) => (s ? `Stufe ${ROEMISCH[s[0]]}${s[1] > s[0] ? ` bis ${ROEMISCH[s[1]]}` : ''}` : null);

/** Ein Gesetzbuch als Daten für die Website. */
function daten(g) {
  let n = 0;
  const buecher = g.buecher.map(([buch, secs], b) => ({
    ord: `${BUCH[b]} Buch`, titel: buch,
    abschnitte: secs.map(([titel, list], a) => ({
      ord: `${ORD[a]} Abschnitt`, titel,
      paragrafen: list.map(([kopf, absaetze, key, strafe]) => ({
        nr: ++n, titel: kopf, strafe: strafe ?? null, ...(g === AYGB && vorschrift(key, false) ? { regel: true } : {}),
        absaetze: absaetze.map((x) => { const [text, nummern] = Array.isArray(x) ? x : [x]; return { text: fuelle(text, false, g), nummern: (nummern ?? []).map((y) => fuelle(y, false, g)) }; }),
      })),
    })),
  }));
  return { id: g.id, name: g.name, kurz: g.kurz, fassung: g.fassung, anzahl: n, buecher };
}
/** Ohne Team-Rolle gibt es nur das AyGB. */
export const gesetzDaten = (team = true) => (team ? GESETZE : [AYGB]).map(daten);

/** Jeder Abschnitt eines Gesetzbuchs als fertiger Textblock für Discord. */
export function lawSections(g) {
  let n = 0;
  return g.buecher.flatMap(([buch, secs], b) => secs.map(([titel, list], a) => `${a ? '' : `## ${BUCH[b]} Buch: ${buch}\n`}### ${ORD[a]} Abschnitt: ${titel}\n` + list.map(([kopf, absaetze, , strafe]) => `**§ ${++n} ${kopf}**\n` +
    absaetze.map((p, i) => {
      const [text, items] = Array.isArray(p) ? p : [p];
      return `${absaetze.length > 1 ? `(${i + 1}) ` : ''}${fuelle(text, true, g)}${items ? `\n${items.map((x, k) => `${k + 1}. ${fuelle(x, true, g)}`).join('\n')}` : ''}`;
    }).join('\n') + (strafe ? `\n-# Strafrahmen: ${rahmen(strafe)}` : '')).join('\n\n')));
}
const anzahl = (g) => PARAGRAFEN.filter((p) => p.g === g).length;

const link = (label, path, emoji) => linkKnopf(label, gesetzUrl(path), emoji);
/** Textblöcke auf Karten verteilen (höchstens 4000 Zeichen je Nachricht, Fußzeile eingerechnet). */
function seiten(blocks, header, fuss, rows = []) {
  const pages = [[]];
  for (const s of blocks) {
    if (pages.at(-1).length && [...pages.at(-1), s].join('').length > 3800) pages.push([]);
    pages.at(-1).push(s);
  }
  return pages.map((sections, i) => card({ header: i ? undefined : header, sections, footer: [pages.length > 1 ? `Seite ${i + 1} von ${pages.length}` : '', i === pages.length - 1 ? fuss : ''].filter(Boolean).join(', ') || undefined, rows: i === pages.length - 1 ? rows : [] }));
}
/** Karten für #gesetzbuch: das AyGB im Wortlaut, dazu die Links auf die Website. */
export function publicLawPanels() {
  const intro = `## ${em('gesetzbuch')} ${AYGB.name} (${AYGB.kurz})\nDas Gesetzbuch für alle auf dem Server, mit und ohne Team-Rolle. ${anzahl(AYGB)} Paragraphen, Fassung vom ${AYGB.fassung}.\n\n${em('gesetz')} Fürs Team gilt zusätzlich das strengere ${AYTGB.name} (${AYTGB.kurz}).`;
  return seiten([intro, ...lawSections(AYGB)], 'gesetzbuch', 'Interne Ordnung von Ayvo, kein staatliches Gesetz.', gesetzUrl('/') ? [new ActionRowBuilder().addComponents(link('AyGB lesen', '/aygb', 'gesetzbuch'), link('Dein Stand', '/strafen', 'gesetz'), link('Formular einreichen', '/einreichen', 'formular'))] : []);
}

/** Karten für #team-gesetzbuch: Übersicht des AyTGB mit Link auf die Website. Ohne Website steht es ganz im Kanal, passend geteilt (4000 Zeichen je Nachricht). */
export function lawPanels() {
  const intro = `## ${em('gesetzbuch')} ${AYTGB.name} (${AYTGB.kurz})\nDas Gesetzbuch nur fürs Team, ${anzahl(AYTGB)} Paragraphen in ${TEAM.length} Büchern. Fassung vom ${AYTGB.fassung}.\n\n${em('gesetz')} Daneben gilt auch für dich das ${AYGB.name} (${AYGB.kurz}) aus <#${state.channels.law}>.`;
  if (gesetzUrl('/')) {
    let n = 0;
    const inhalt = TEAM.map(([buch, secs], b) => { const von = n + 1; n += secs.reduce((sum, [, l]) => sum + l.length, 0); return `${em('paragraf')} **${BUCH[b]} Buch:** ${buch} (§§ ${von} bis ${n})`; });
    return [card({
      header: 'gesetzbuch',
      sections: [intro, inhalt.join('\n'), `### ${em('urteil')} Maßnahmen\n${STUFEN.map(([name, text], i) => `**${ROEMISCH[i + 1]} ${name}:** ${text}`).join('\n')}`],
      footer: 'Interne Ordnung von Ayvo, kein staatliches Gesetz.',
      rows: [new ActionRowBuilder().addComponents(link('AyTGB lesen', '/aytgb', 'gesetzbuch'), link('AyGB lesen', '/aygb', 'gesetzbuch'), link('Strafen', '/strafen', 'gesetz'), link('Antrag stellen', '/formulare', 'antrag'), link('Wahlen', '/wahlen', 'wahl'))],
    })];
  }
  return seiten([intro, ...lawSections(AYTGB)], 'gesetzbuch');
}
