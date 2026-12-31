// Slash-Commands (nur auf dem Ayvo-Server). Der Bot registriert sie, die Website zeigt sie unter /befehle.
import { ChannelType, InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { CALLS } from './config.js';

const pingOption = (c) => c.addBooleanOption((o) => o.setName('ping').setDescription('Abonnenten der Rolle benachrichtigen'));
export const COMMANDS = [
  // Teambesprechung ansetzen: Leitung (Recht "Rollen verwalten")
  new SlashCommandBuilder().setName('tb').setDescription('Teambesprechung ansetzen: Termin in #team-news und Discord-Event')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles).setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('datum').setDescription('z.B. 12.12. oder 12.12.2026').setRequired(true).setMaxLength(10))
    .addStringOption((o) => o.setName('uhrzeit').setDescription('z.B. 19:00').setRequired(true).setMaxLength(8))
    .addStringOption((o) => o.setName('thema').setDescription('Worum geht es? (optional)').setMaxLength(90)),
  // Aktivitäts-Check einstellen: Leitung (Recht "Rollen verwalten", prüft auch src/aktivcheck.js)
  new SlashCommandBuilder().setName('aktivcheck').setDescription('Aktivitäts-Check fürs Team ansehen oder einstellen')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles).setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('tage').setDescription('z.B. Montag oder Mo, Do').setMaxLength(80))
    .addStringOption((o) => o.setName('uhrzeit').setDescription('Deutsche Zeit, z.B. 00:02').setMaxLength(9))
    .addIntegerOption((o) => o.setName('frist').setDescription('So viele Tage hat man Zeit').setMinValue(1).setMaxValue(7)),
  // Wichtige Links schnell posten: Support-Team (Recht "Threads verwalten")
  new SlashCommandBuilder().setName('website').setDescription('Wichtige Links posten, z.B. für jemanden im Ticket')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageThreads).setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('link').setDescription('Nur diesen Link (leer: alle)').setAutocomplete(true))
    .addUserOption((o) => o.setName('user').setDescription('Für wen? Die Person wird erwähnt.')),
  // Nur für Leute mit "Server verwalten" sichtbar; ausführen darf ihn zusätzlich nur MANAGER_ID.
  new SlashCommandBuilder().setName('setup').setDescription('Server einrichten (nur Inhaber)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setContexts(InteractionContextType.Guild)
    .addBooleanOption((o) => o.setName('alles_loeschen').setRequired(true)
      .setDescription('True: vorher ALLE Kanäle, Rollen und Emojis löschen. False: nur aktualisieren.')),
  // Sichtbar für alle mit "@everyone erwähnen" (Founder, Discord Manager, Management, Developer).
  pingOption(new SlashCommandBuilder().setName('ankuendigung').setDescription('Ankündigung im Ayvo-Design veröffentlichen')
    .setDefaultMemberPermissions(PermissionFlagsBits.MentionEveryone).setContexts(InteractionContextType.Guild)),
  pingOption(new SlashCommandBuilder().setName('changelog').setDescription('Changelog im Ayvo-Design veröffentlichen')
    .setDefaultMemberPermissions(PermissionFlagsBits.MentionEveryone).setContexts(InteractionContextType.Guild)),
  // Wie /setup alles_loeschen:False: legt neue Kanäle/Rollen aus config.js an, löscht nichts.
  new SlashCommandBuilder().setName('server').setDescription('Server verwalten')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('update').setDescription('Neue Kanäle, Rollen und Panels übernehmen, ohne etwas zu löschen')),
  // Sichtbar für alle mit "Rollen verwalten" (Founder, Discord Manager, Management). Team-Leitungen nutzen das Team-Panel.
  new SlashCommandBuilder().setName('teamupdate').setDescription('Team-Rollen ändern und in #team-updates verkünden')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles).setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('formular').setDescription('Aufnahme, Rollenwechsel oder Rauswurf per Formular, mit Grund')
      .addUserOption((o) => o.setName('user').setDescription('Um wen geht es?').setRequired(true)))
    .addSubcommand((s) => s.setName('vergeben').setDescription('Rolle vergeben: neu im Team oder aufgestiegen (wird verkündet)')
      .addUserOption((o) => o.setName('user').setDescription('Wer kommt ins Team oder steigt auf?').setRequired(true))
      .addRoleOption((o) => o.setName('role').setDescription('Die neue Rolle').setRequired(true))
      .addStringOption((o) => o.setName('grund').setDescription('Optional, steht im Team-Update').setMaxLength(300)))
    .addSubcommand((s) => s.setName('entziehen').setDescription('Eine Rolle entziehen (verkündet nur, wenn danach keine Team-Rolle bleibt)')
      .addUserOption((o) => o.setName('user').setDescription('Wem?').setRequired(true))
      .addRoleOption((o) => o.setName('role').setDescription('Welche Rolle?').setRequired(true))
      .addStringOption((o) => o.setName('grund').setDescription('Optional, steht im Team-Update').setMaxLength(300)))
    .addSubcommand((s) => s.setName('verlassen').setDescription('Jemand verlässt das Team: alle Team-Rollen weg, Abschied wird verkündet')
      .addUserOption((o) => o.setName('user').setDescription('Wer verlässt das Team?').setRequired(true))
      .addStringOption((o) => o.setName('grund').setDescription('Optional, steht im Abschied (z.B. "Mehr Zeit für das Studium")').setMaxLength(300))),
  // Stammdaten des Teams: Anfrage an alle in #team-news bzw. Übersicht (nur für Rollen verwalten).
  new SlashCommandBuilder().setName('teamdaten').setDescription('Teamdaten der Teammitglieder')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles).setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('anfrage').setDescription('Alle im Team bitten, ihre Daten auf der Website zu prüfen'))
    .addSubcommand((s) => s.setName('liste').setDescription('Teamdaten anzeigen (nur für dich sichtbar)')),
  // Sichtbar für alle mit "Mitglieder moderieren" (Moderation, Leitungen, Management).
  new SlashCommandBuilder().setName('verwarnung').setDescription('Verwarnungen geben, ansehen und entfernen')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('geben').setDescription('Jemanden verwarnen (per DM mitgeteilt, ab 3 aktiven gibt es einen Timeout)')
      .addUserOption((o) => o.setName('user').setDescription('Wer?').setRequired(true))
      .addStringOption((o) => o.setName('paragraf').setDescription('Gegen welchen Paragraphen wurde verstoßen? Nummer oder Wort tippen').setRequired(true).setAutocomplete(true))
      .addStringOption((o) => o.setName('grund').setDescription('Steht in der DM und im Protokoll').setRequired(true).setMaxLength(300))
      .addStringOption((o) => o.setName('beweis').setDescription('Optional: Nachrichten-Link oder Text, kommt in die Akte').setMaxLength(1000)))
    .addSubcommand((s) => s.setName('team').setDescription('Leitung: Team-Verwarnung geben. Die dritte entfernt sofort alle Team-Rollen')
      .addUserOption((o) => o.setName('user').setDescription('Wer?').setRequired(true))
      .addStringOption((o) => o.setName('paragraf').setDescription('Gegen welchen Paragraphen wurde verstoßen? Nummer oder Wort tippen').setRequired(true).setAutocomplete(true))
      .addStringOption((o) => o.setName('grund').setDescription('Steht in der DM und in der Team-Akte').setRequired(true).setMaxLength(300)))
    .addSubcommand((s) => s.setName('team-entfernen').setDescription('Leitung: eine Team-Verwarnung zurücknehmen')
      .addUserOption((o) => o.setName('user').setDescription('Wer?').setRequired(true))
      .addIntegerOption((o) => o.setName('nummer').setDescription('Nummer aus /verwarnung liste').setRequired(true).setMinValue(1)))
    .addSubcommand((s) => s.setName('liste').setDescription('Verwarnungen einer Person ansehen (nur für dich sichtbar)')
      .addUserOption((o) => o.setName('user').setDescription('Wer?').setRequired(true)))
    .addSubcommand((s) => s.setName('entfernen').setDescription('Eine oder alle Verwarnungen einer Person entfernen')
      .addUserOption((o) => o.setName('user').setDescription('Wer?').setRequired(true))
      .addIntegerOption((o) => o.setName('nummer').setDescription('Nummer aus /verwarnung liste. Leer: alle').setMinValue(1))),
  // Level-System: für alle
  new SlashCommandBuilder().setName('level').setDescription('Dein Level und deine XP (oder die von jemand anderem)').setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('user').setDescription('Optional: wessen Level?')),
  new SlashCommandBuilder().setName('rangliste').setDescription('Die zehn aktivsten Mitglieder').setContexts(InteractionContextType.Guild),
  // Nur in Ticket-Threads und nur fürs Support-Team (prüft der Bot selbst, weil Support die Rechte nur in #support hat).
  ...[['claim', 'Ticket übernehmen'], ['unclaim', 'Ticket wieder freigeben']]
    .map(([name, text]) => new SlashCommandBuilder().setName(name).setDescription(text).setContexts(InteractionContextType.Guild)),
  new SlashCommandBuilder().setName('close').setDescription('Ticket schließen, mit Transkript für alle').setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('grund').setDescription('Optional, steht in der Abschlussnachricht und der DM').setMaxLength(300)),
  new SlashCommandBuilder().setName('close-request').setDescription('Die Person fragen, ob das Ticket geschlossen werden kann').setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('grund').setDescription('Optional, z.B. "Problem ist mit Version 1.4 behoben"').setMaxLength(300)),
  new SlashCommandBuilder().setName('add').setDescription('Jemanden zu diesem Ticket hinzufügen').setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('user').setDescription('Wer soll das Ticket sehen und mitschreiben?').setRequired(true)),
  new SlashCommandBuilder().setName('zuweisen').setDescription('Ticket an jemanden aus dem Team geben, der gerade aktiv ist').setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('user').setDescription('Nur wer in den letzten 30 Minuten etwas geschrieben hat').setRequired(true)),
  new SlashCommandBuilder().setName('abwesend').setDescription('Abmelden: in der Zeit bekommst du keine Tickets zugeteilt').setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('bis').setDescription('Letzter Tag, z.B. 20.12.').setRequired(true).setMaxLength(10))
    .addStringOption((o) => o.setName('ab').setDescription('Optional: erster Tag, z.B. 15.12. Leer: ab sofort').setMaxLength(10))
    .addStringOption((o) => o.setName('grund').setDescription('Optional, z.B. Urlaub oder Prüfungen. Steht in #team-chat').setMaxLength(200)),
  new SlashCommandBuilder().setName('wieder-da').setDescription('Abmeldung beenden: du bekommst wieder Tickets zugeteilt').setContexts(InteractionContextType.Guild),
  new SlashCommandBuilder().setName('woran').setDescription('Eintragen, woran du gerade arbeitest, oder sehen, wer woran arbeitet').setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('was').setDescription('Leer lassen für die Übersicht').setMaxLength(100)),
  // Büros (prüft src/office.js): create und delete für die Leitung, der Rest für Leute mit eigenem Büro
  new SlashCommandBuilder().setName('büro').setDescription('Dein Büro: wer hinein darf. Für die Leitung: Büros anlegen').setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('create').setDescription('Leitung: einer Person ein Büro geben, solange sie eine bestimmte Rolle hat')
      .addUserOption((o) => o.setName('user').setDescription('Wer bekommt das Büro?').setRequired(true))
      .addRoleOption((o) => o.setName('rolle').setDescription('Verliert die Person diese Rolle, ist auch das Büro weg').setRequired(true)))
    .addSubcommand((s) => s.setName('delete').setDescription('Leitung: ein mit create angelegtes Büro wieder entfernen')
      .addUserOption((o) => o.setName('user').setDescription('Wessen Büro?').setRequired(true)))
    .addSubcommand((s) => s.setName('umbenennen').setDescription('Die Zugangsrolle deines Büros umbenennen')
      .addStringOption((o) => o.setName('name').setDescription('Neuer Name der Rolle').setRequired(true).setMinLength(2).setMaxLength(60)))
    .addSubcommand((s) => s.setName('vergeben').setDescription('Jemandem Zutritt zu deinem Büro geben')
      .addUserOption((o) => o.setName('user').setDescription('Wer darf hinein?').setRequired(true)))
    .addSubcommand((s) => s.setName('entziehen').setDescription('Jemandem den Zutritt zu deinem Büro nehmen')
      .addUserOption((o) => o.setName('user').setDescription('Wer soll nicht mehr hinein?').setRequired(true)))
    .addSubcommand((s) => s.setName('zugang').setDescription('Zeigen, wer in dein Büro darf')),
  // Meetings im Browser mit Discord-Kanal (Team; prüft src/meet.js)
  new SlashCommandBuilder().setName('meeting').setDescription('Meeting starten: Link für den Browser und ein Discord-Sprachkanal, beide hören sich').setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('start').setDescription('Neues Meeting starten und den Link hier posten')
      .addStringOption((o) => o.setName('name').setDescription('Name des Meetings').setMaxLength(60))
      .addBooleanOption((o) => o.setName('alle').setDescription('Sprachkanal für alle Mitglieder sichtbar (sonst nur Team)')))
    .addSubcommand((s) => s.setName('ende').setDescription('Deine offenen Meetings beenden und die Kanäle löschen')),
  // Demo-Zugang: Nachricht mit Link in #allgemein (Founder, Co-Founder, Discord Manager, Management; prüft src/demoapp.js)
  new SlashCommandBuilder().setName('demozugang').setDescription('In #allgemein den Link posten, mit dem man sich den Demo-Zugangscode holt').setContexts(InteractionContextType.Guild),
  // Sprach-Protokoll: Bot schreibt in einem Sprachkanal mit (Founder, Co-Founder, Discord Manager, Management; prüft src/protokoll.js)
  new SlashCommandBuilder().setName('protokoll').setDescription('Der Bot schreibt in einem Sprachkanal mit und erstellt ein Protokoll').setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('start').setDescription('Dem Sprachkanal beitreten und mitschreiben')
      .addChannelOption((o) => o.setName('kanal').setDescription('Sprachkanal (leer: der Kanal, in dem du gerade bist)').addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)))
    .addSubcommand((s) => s.setName('stop').setDescription('Beenden und das Protokoll hier posten'))
    .addSubcommand((s) => s.setName('status').setDescription('Läuft ein Protokoll? Wie viel Kontingent ist noch frei?')),
  new SlashCommandBuilder().setName('giveaway').setDescription('Giveaways in #giveaways').setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('start').setDescription('Neues Giveaway in #giveaways starten')
      .addStringOption((o) => o.setName('preis').setDescription('Was gibt es zu gewinnen?').setRequired(true).setMaxLength(100))
      .addStringOption((o) => o.setName('dauer').setDescription('Wie lange, z.B. 30m, 2h, 1d oder 1d12h (höchstens 30 Tage)').setRequired(true).setMaxLength(20))
      .addIntegerOption((o) => o.setName('gewinner').setDescription('Wie viele gewinnen (Standard 1)').setMinValue(1).setMaxValue(20))
      .addStringOption((o) => o.setName('beschreibung').setDescription('Optional: Details oder Bedingungen').setMaxLength(500))
      .addIntegerOption((o) => o.setName('mindestlevel').setDescription('Optional: nur wer mindestens dieses Level hat (XP), z.B. 2').setMinValue(1).setMaxValue(100)))
    .addSubcommand((s) => s.setName('beenden').setDescription('Ein laufendes Giveaway jetzt auslosen')
      .addStringOption((o) => o.setName('giveaway').setDescription('Welches Giveaway?').setRequired(true).setAutocomplete(true)))
    .addSubcommand((s) => s.setName('stoppen').setDescription('Ein laufendes Giveaway abbrechen, ohne Gewinner')
      .addStringOption((o) => o.setName('giveaway').setDescription('Welches Giveaway?').setRequired(true).setAutocomplete(true)))
    .addSubcommand((s) => s.setName('reroll').setDescription('Neue Gewinner ziehen, z.B. wenn sich jemand nicht meldet')
      .addStringOption((o) => o.setName('giveaway').setDescription('Welches Giveaway?').setRequired(true).setAutocomplete(true))
      .addIntegerOption((o) => o.setName('anzahl').setDescription('Wie viele neu ziehen (Standard 1)').setMinValue(1).setMaxValue(20))),
  new SlashCommandBuilder().setName('beta').setDescription('Beta-Bewerbungen auslosen, zuteilen und betreuen').setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('auslosen').setDescription('Zufällig Beta-Tester ziehen, auf Wunsch gleich einem Teammitglied zuteilen')
      .addIntegerOption((o) => o.setName('anzahl').setDescription('Wie viele Personen, z.B. 5').setRequired(true).setMinValue(1).setMaxValue(500))
      .addUserOption((o) => o.setName('an').setDescription('Optional: dieses Teammitglied betreut alle Gezogenen')))
    .addSubcommand((s) => s.setName('zuteilen').setDescription('Eine Bewerbung einem Teammitglied geben')
      .addStringOption((o) => o.setName('bewerbung').setDescription('Welche Bewerbung?').setRequired(true).setAutocomplete(true))
      .addUserOption((o) => o.setName('an').setDescription('Wer betreut sie? Leer lassen hebt die Zuteilung auf')))
    .addSubcommand((s) => s.setName('ansehen').setDescription('Eine Bewerbung lesen, annehmen oder ablehnen')
      .addStringOption((o) => o.setName('bewerbung').setDescription('Welche Bewerbung?').setRequired(true).setAutocomplete(true)))
    .addSubcommand((s) => s.setName('schreiben').setDescription('Privates Gespräch mit einem Bewerber öffnen')
      .addStringOption((o) => o.setName('bewerbung').setDescription('Mit wem?').setRequired(true).setAutocomplete(true)))
    .addSubcommand((s) => s.setName('meine').setDescription('Die Beta-Bewerbungen, die dir zugeteilt sind')),
  new SlashCommandBuilder().setName('sicherheit').setDescription('Sicherheits-Check des eigenen Systems').setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('pruefen').setDescription('Jetzt prüfen, neue Funde erscheinen in #security-news'))
    .addSubcommand((s) => s.setName('offen').setDescription('Alle offenen Funde ansehen')),
  new SlashCommandBuilder().setName('testaufgabe').setDescription('Der Person in diesem Ticket die Developer-Testaufgabe geben').setContexts(InteractionContextType.Guild),
  new SlashCommandBuilder().setName('call').setDescription('Jemanden aus Leitung oder Management ins Ticket rufen').setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('rolle').setDescription('Wen brauchst du? Dahinter steht, wofür').setRequired(true)
      .addChoices(...CALLS.map(([value, name]) => ({ name, value })))),
];

// Für die Seite /befehle: wer den Befehl nutzt, wo und was er genau macht. Reihenfolge = Reihenfolge auf der Seite.
export const HELP = [
  ['Community', 'Alle Mitglieder', 'In jedem Kanal', {
    level: 'Zeigt Level, Platz in der Rangliste und wie viele XP bis zum nächsten Level fehlen. XP gibt es fürs Schreiben, höchstens einmal pro Minute, Tickets zählen nicht. Ab Level 5 gibt es die Rolle Aktiv, ab 15 Stammgast, ab 30 Legende.',
    rangliste: 'Die zehn Mitglieder mit den meisten XP.',
  }],
  ['Tickets', 'Support-Team, Moderation, Leitungen', 'Nur im Ticket-Thread', {
    claim: 'Du übernimmst das Ticket und kannst ab dann darin schreiben. Die Person sieht, wer sich kümmert, das Team sieht im Panel, dass es vergeben ist.',
    unclaim: 'Gibt das Ticket wieder frei, zum Beispiel wenn du Schluss machst oder jemand anderes besser passt.',
    close: 'Schließt das Ticket sofort, nach 5 Minuten löscht der Bot es. Die Person bekommt das Transkript per DM, das Team im Ticket-Log. Auch die Person selbst kann /close nutzen.',
    'close-request': 'Fragt die Person mit Erwähnung, ob ihr Anliegen erledigt ist. Sie klickt „Ja, schließen“ oder „Nein, offen lassen“.',
    zuweisen: 'Gibt das Ticket an ein Teammitglied, das in den letzten 30 Minuten etwas geschrieben hat (Discord oder Team-Panel). Die Person wird erwähnt und dem Thread hinzugefügt. Neue Tickets weist der Bot selbst zu: an die aktive Person mit den wenigsten offenen Tickets.',
    add: 'Holt jemanden zusätzlich ins Ticket, zum Beispiel einen Freund der Person oder jemanden aus dem Team. Die Person wird erwähnt und kann ab dann mitlesen und mitschreiben. Dazuholen kann nur, wer selbst im Ticket schreiben darf.',
    website: 'Postet wichtige Links (Mitmachen, Bewerben, Wer macht was und alles aus LINKS in config.js) als Karte, mit user:… für eine Person. Geht in jedem Kanal.',
    call: 'Holt Leitung oder Management dazu: Alle mit der gewählten Rolle kommen in den privaten Thread und werden erwähnt. Je Rolle höchstens alle 10 Minuten.',
  }],
  ['Abwesenheit', 'Alle im Team', 'In jedem Kanal, die Antwort siehst nur du', {
    abwesend: 'Meldet dich ab: bis:20.12., optional ab:15.12. und grund:…. In der Zeit teilt der Bot dir keine Tickets zu und du stehst nicht bei /zuweisen, im Team-Panel oder beim Sprach-Support als aktiv. #team-chat bekommt einen kurzen Hinweis. Am Ende des bis-Tages endet die Abmeldung von selbst.',
    'wieder-da': 'Beendet die Abmeldung vorzeitig, mit Hinweis in #team-chat. Neue Tickets bekommst du wieder, sobald du etwas schreibst.',
  }],
  ['Moderation', 'Moderation, Leitungen, Management (Recht „Mitglieder moderieren“)', 'In jedem Kanal, die Antwort siehst nur du', {
    verwarnung: 'Du wählst den Paragraphen aus dem Gesetzbuch, gegen den verstoßen wurde. Team-Verwarnungen (/verwarnung team) gibt nur die Leitung, die dritte führt zum endgültigen Ausschluss. Die Person bekommt eine DM mit dem Grund, #team-moderation ein Protokoll. AutoMod verwarnt automatisch, ebenso wer das Team ohne Grund markiert (ab dem zweiten Mal mit Timeout). Verwarnungen gelten 30 Tage, ab 3 aktiven gibt es automatisch einen Timeout (1 Stunde, ab 5 ein Tag, ab 7 eine Woche).',
  }],
  ['Beiträge', 'Founder, Discord Manager, Management, Developer (Recht „@everyone erwähnen“)', 'In jedem Kanal, es öffnet sich ein Formular', {
    ankuendigung: 'Erscheint im Ayvo-Design in #ankündigungen. Mit ping:True wird die Rolle Ankündigungen erwähnt.',
    changelog: 'Erscheint in #changelog, gegliedert in Neu, Verbessert, Behoben und Entfernt. Mit ping:True wird die Rolle Updates erwähnt. Geht auch im Team-Panel unter Updates, mit Vorschau und Emojis.',
  }],
  ['Entwicklung', 'Lead Developer, Developer, Dev Trainee und die Leitung', 'In jedem Kanal, die Antwort siehst nur du', {
    testaufgabe: 'Nur Lead Developer und die Leitung, nur im Ticket: postet die Testaufgabe an die Person, die das Ticket eröffnet hat, mit Button zum Abgeben (GitHub-Link). Bei Developer-Bewerbungen über das Formular passiert das automatisch. Jede Abgabe pingt Lead Developer im Ticket.',
    woran: 'Mit was:… trägst du ein, woran du gerade arbeitest. Es landet als deine Aufgabe „In Arbeit“ im Entwickler-Dashboard, dort setzt du später Prüfen oder Erledigt. Ohne was zeigt es, wer gerade woran arbeitet.',
  }],
  ['Team', 'Founder, Discord Manager, Management (Recht „Rollen verwalten“)', 'In jedem Kanal', {
    aktivcheck: 'Ohne Angaben: zeigt, wann der nächste Aktivitäts-Check fürs Team kommt. Mit tage:Mo, Do, uhrzeit:00:02 und frist:3 stellst du ihn ein. Einmal verpasst gibt eine DM, zweimal hintereinander verpasst nimmt der Person alle Team-Rollen. Abgemeldete werden nicht gefragt.',
    tb: 'Teambesprechung ansetzen: datum:12.12. uhrzeit:19:00, optional thema. Erscheint in #team-news mit Ping an das Team und als Discord-Event im Kanal Team-Besprechung.',
    teamupdate: 'formular: Person wählen, dann neue Rolle (oder raus aus dem Team) und Grund eintragen. Der Bot ändert die Rollen und verkündet in #team-updates, wer es ist, wer es ausgeführt hat, Grund, letzte und neue Rolle. vergeben, entziehen und verlassen gehen weiterhin direkt. Team-Leitungen vergeben ihre Rollen im Team-Panel.',
    teamdaten: 'anfrage bittet alle im Team, ihre Daten auf der Website zu prüfen. liste zeigt die Daten, nur für dich sichtbar.',
  }],
  ['Giveaways', 'Founder, Discord Manager, Management, Social Media Leitung', 'In jedem Kanal, das Giveaway erscheint in #giveaways', {
    giveaway: 'start: Preis, Dauer (z.B. 30m, 2h, 1d12h, höchstens 30 Tage), Anzahl Gewinner, optional eine Beschreibung und ein Mindest-Level (XP aus /level). Mitglieder machen per Button mit, der Bot lost am Ende selbst aus und gratuliert. beenden: jetzt auslosen. stoppen: abbrechen, ohne Gewinner. reroll: neue Gewinner ziehen, wer schon gewonnen hat, wird nicht nochmal gezogen.',
  }],
  ['Beta', 'Auslosen und zuteilen: alle Leitungen (Entwicklung, Support, Moderation und die übrigen) und das Management. Ansehen, schreiben und meine: auch alle, denen etwas zugeteilt ist', 'In jedem Kanal, die Antwort siehst nur du', {
    beta: 'auslosen: Zieht zufällig so viele Personen aus den offenen Bewerbungen und der Warteliste, wie du angibst. Mit an:… betreut dieses Teammitglied alle Gezogenen. zuteilen: Gibt eine einzelne Bewerbung an ein Teammitglied, ohne an:… wird die Zuteilung aufgehoben. ansehen: Zeigt die Angaben mit Annehmen und Ablehnen. schreiben: Öffnet einen privaten Thread mit dem Bewerber. meine: Zeigt, welche Bewerbungen dir zugeteilt sind. Wer zuständig ist, nimmt an, lehnt ab und schreibt mit den Leuten, auch im Team-Panel unter Beta.',
  }],
  ['Sicherheit', 'Cyber Security und die Gründer', 'In jedem Kanal, die Antwort siehst nur du', {
    sicherheit: 'pruefen: Prüft sofort Pakete, Websites, Einstellungen und Discord-Rechte. Das passiert auch von selbst alle 6 Stunden, Neues und Behobenes steht dann in #security-news. offen: Zeigt alle Funde, die noch offen sind.',
  }],
  ['Büro', 'Alle mit eigenem Büro. create und delete: Gründer, Discord Manager, Management', 'In jedem Kanal, die Antwort siehst nur du', {
    'büro': 'Zu jedem Büro gehört eine Zugangsrolle, wer sie hat, kommt jederzeit hinein. umbenennen: Gibt der Rolle einen eigenen Namen. vergeben und entziehen: Gibt jemandem den Zutritt oder nimmt ihn. zugang: Zeigt, wer hinein darf. create: Gibt einer einzelnen Person ein Büro, solange sie die gewählte Rolle hat. Andere mit dieser Rolle bekommen keins. delete: Entfernt so ein Büro wieder.',
  }],
  ['Meetings', 'Team', 'In jedem Kanal, die Nachricht erscheint dort', {
    meeting: 'start: Legt ein Meeting an und postet den Link. Der Browser-Link (meet.ayvo-home.eu) funktioniert für alle, auch ohne Discord und ohne Team. Dazu gibt es einen Discord-Sprachkanal, beide Seiten hören sich (nur Ton, Video gibt es im Browser). Wer im Discord-Kanal ist, kann nicht zusätzlich im Browser sein und umgekehrt. ende: beendet deine Meetings und löscht den Kanal. Leere Meetings enden nach 15 Minuten von selbst.',
  }],
  ['Demo-Zugang', 'Founder, Co-Founder, Discord Manager, Management', 'In jedem Kanal, die Nachricht erscheint in #allgemein', {
    demozugang: 'Postet in #allgemein eine Nachricht mit Link. Wer darauf klickt, meldet sich mit Discord an und bekommt einen persönlichen Zugangscode für die Ayvo-Demo, jede Person nur einen. Geht erst, wenn die Demo-Datei in der Verwaltung hochgeladen ist.',
  }],
  ['Sprach-Protokoll', 'Founder, Co-Founder, Discord Manager, Management', 'In jedem Kanal, das Protokoll erscheint dort, wo du startest', {
    protokoll: 'start: Der Bot tritt dem Sprachkanal bei (kanal wählen oder leer lassen, dann ist es dein Kanal), weist im Kanal darauf hin, dass aufgenommen wird, und schreibt mit. stop: Der Bot geht. Zusammenfassung mit Beschlüssen und Aufgaben, rohes Transkript, Zusammenfassung als Datei und die Aufnahme als MP3 (bei langen Besprechungen in mehreren Teilen) gehen nur per Direktnachricht an den Discord Manager, in keinen Kanal. status: zeigt, ob es läuft und wie viel Monatskontingent frei ist. Der Bot beendet selbst nach 3 Stunden oder wenn alle gegangen sind.',
  }],
  ['Server', 'Founder und Discord Manager', 'In jedem Kanal', {
    server: 'Übernimmt neue Kanäle, Rollen, AutoMod-Regeln und Panels aus der Konfiguration. Löscht nichts.',
    setup: 'Ersteinrichtung, nur Discord Manager. alles_loeschen:True löscht vorher alle Kanäle, Rollen und Emojis.',
  }],
];
