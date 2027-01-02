# Ayvo Discord-Bot

Node.js-Bot (discord.js). Baut den Ayvo-Server per Befehl komplett auf und betreibt ihn danach: Rollen-Hierarchie mit Rechten, Kanäle, Regeln mit Freischaltung, Benachrichtigungs-Rollen, Ticket-System über private Threads, Sprach-Support mit Warteraum und Ansage, Ankündigungen und Changelogs im Ayvo-Design sowie ein Team-Panel im Browser.

## Einrichtung

1. **Bot anlegen:** [Discord Developer Portal](https://discord.com/developers/applications) > *New Application* > *Bot* > *Reset Token*. Den Token kopieren.
   Privilegierte Intents braucht der Bot nicht.
2. **Konfigurieren:** `.env.example` nach `.env` kopieren und `DISCORD_TOKEN` eintragen.
3. **Installieren und starten** (Node.js 20.6 oder neuer):
   ```powershell
   npm install
   ```
   ```powershell
   npm start
   ```
   Den Token liest der Bot aus `.env` oder aus einer Umgebungsvariable `DISCORD_TOKEN`, etwa im Startup-Tab eines Hosting-Panels.
   Ist der Bot noch nicht auf dem Server, steht der Einladungslink in der Konsole (Rechte: Administrator).
4. **Bot-Rolle nach oben ziehen:** Servereinstellungen > Rollen > die Rolle des Bots ganz nach oben. Sonst darf er die Team-Rollen nicht anlegen und sortieren.
5. **Setup ausführen:** In einem beliebigen Kanal `/setup alles_loeschen:True`.
   Nach einer Sicherheitsabfrage löscht der Bot **alle Kanäle, Kategorien, Rollen und Emojis** und baut den Server neu auf. Alle Mitglieder müssen danach die Regeln neu bestätigen. Das Ergebnis kommt per DM, weil der Kanal mit dem Befehl mitgelöscht wird.
   Später, z.B. nach Textänderungen, mit `alles_loeschen:False` ausführen: Dann wird nur aktualisiert, nichts gelöscht.

`/setup` sehen nur Mitglieder mit *Server verwalten*. Ausführen kann ihn ausschließlich der Discord Manager (`1227890622153883668`).

## Was /setup macht

1. Löscht auf Wunsch alle Kanäle, Rollen und Emojis. Ausgenommen sind nur Rollen, die Discord selbst verwaltet (Bot-Rolle, Server-Booster), und Rollen, die über der Bot-Rolle stehen.
2. Lädt die 34 Ayvo-Emojis hoch.
3. Legt die Rollen an und setzt Rechte und Reihenfolge. Der Founder (`1325861926663880769`) bekommt *Founder*, der Discord Manager (`1227890622153883668`) bekommt *Discord Manager*, *Bot & Website Lead* und *Moderations-Leitung*, beide zusätzlich *Mitglied*. Die IDs stehen in `src/config.js`.
4. Legt Kategorien und Kanäle mit Rechten an.
5. Setzt die Servereinstellungen: Verifizierungsstufe *Mittel*, Inhaltsfilter für alle, Benachrichtigungen standardmäßig *nur @Erwähnungen*. Sprache Deutsch, AFK-Kanal *AFK* nach 15 Minuten, Sicherheitsmeldungen von Discord in #team-hinweise. Das Server-Icon wird nur gesetzt, wenn noch keins da ist. Aktiviert die Community-Funktion, damit #ankündigungen, #updates und #team-updates echte Ankündigungskanäle sind, denen andere Server folgen können.
6. Postet die Panels in #willkommen, #regeln, #rollen und #support. Bei einem erneuten Lauf werden sie bearbeitet, nicht doppelt gepostet.
7. Setzt Avatar und Banner des Bots, falls noch keine gesetzt sind.

## Rollen-Hierarchie

Von oben nach unten. Eine Rolle kann nur Mitglieder mit *tieferen* Rollen moderieren. Nur *Founder* hat Administrator.

| Rolle | Für wen | Rechte |
|---|---|---|
| **Founder** | Inhaber von Ayvo | Administrator |
| **Discord Manager** | Verwaltung des Discord-Servers, darf `/setup` | wie Management |
| **Bot & Website Lead** | leitet Discord-Bot und Team-Website (bekommt der Discord Manager automatisch) | wie Developer, über `/call` im Ticket rufbar |
| **Management** | Leitung | Server, Rollen, Kanäle, Webhooks, Emojis und Events verwalten, volle Moderation, @everyone |
| **Social Media Leitung** | Social Media und Außenauftritt | Mitgliedsrechte, @everyone, Events, darf in #ankündigungen, #updates und #beta-infos posten, gehört zum Team (sieht den Team-Bereich, bekommt Ayvo Team) |
| **Lead Developer** | Leitung Entwicklung | wie Developer, vergibt im Team-Panel Developer und Dev Trainee |
| **Developer** | Entwickler-Team | Mitgliedsrechte, @everyone, Events, darf in #updates und #beta-infos posten (#ankündigungen über `/ankündigung`), sieht im Panel nur Fehler- und Technik-Tickets |
| **Dev Trainee** | neue Entwickler in der Einarbeitung (bestehende Rolle, per ID in `config.js` übernommen) | Mitgliedsrechte, sieht im Panel nur Fehler- und Technik-Tickets, keine Posts in Ankündigungskanälen, keine Bewerbungen. Angenommene Developer-Bewerbungen bekommen diese Rolle |
| **Security Lead** | Leitung Cyber Security | schreibt in #security-news, entscheidet als einzige Rolle neben dem Inhaber (`OWNER_ID`) über Bewerbungen für Cyber Security (#security-bewerbungen) und vergibt die Rolle. Ernannt wird der Security Lead über Bot und Panel nur vom Inhaber |
| **Cyber Security** | Sicherheit von Server, Bot, Websites und App | Mitgliedsrechte, bewusst ohne Admin- oder Bann-Rechte. Sieht #team-moderation und #team-app-webhooks, im Panel nur Fehler- und Technik-Tickets, über `/call` im Ticket rufbar. Angelegt wird die Rolle auf Discord mit `/server update` |
| **Moderations-Leitung** | Leitung Moderation | wie Moderator, vergibt im Team-Panel die Rolle Moderator |
| **Moderator** | Moderation | Kicken, Bannen, Timeout, Nachrichten, Threads und Nicknames verwalten, Audit-Log, Voice-Moderation |
| **Support-Leitung** | Leitung Support | wie Support plus Voice verschieben und stummschalten, vergibt im Team-Panel Support und Support Trainee |
| **Support** | Ticket-Team | Mitgliedsrechte, in #support Threads und Nachrichten verwalten (sieht alle Tickets) |
| **Support Trainee** | neue Support-Mitglieder in der Einarbeitung | wie Support |
| **Ayvo Team** | automatisch für alle mit einer Team-Rolle (und den Founder) | keine eigenen Rechte. Der Bot gibt und nimmt sie selbst: sofort bei Vergabe über Bot oder Panel, sonst beim Start, nach `/server update` und alle 10 Minuten |
| **Bots** | weitere Bots | nur Sortierung in der Mitgliederliste |
| **Partner** | Partner | Anzeige, liest und schreibt in #team-chat (sonst nichts aus dem Team-Bereich) |
| **OG** | wer in der OG-Woche (ab 7.12.2026) etwas geschrieben hat | Anzeige; der Bot vergibt sie nicht mehr automatisch, Vergabe nur noch von Hand |
| **Beta-Tester** | Tester | Zugang zum Beta-Bereich |
| **Ayvo Besitzer** | Kunden mit Gerät | Anzeige, wird manuell vergeben |
| **Aktiv**, **Stammgast**, **Legende** | Level 5, 15 und 30 im Level-System | Anzeige, vergibt der Bot selbst (nur die höchste erreichte) |
| **Mitglied** | alle nach Bestätigung der Regeln | Schreiben, Reagieren, Dateien, Threads erstellen, Voice |
| **Ankündigungen**, **Updates** | Selbstwahl in #rollen | keine Rechte, nur für Pings |

Leitungen bekommen die Team-Rolle automatisch mit (z.B. Support-Leitung auch Support), damit sie bei Tickets gepingt werden. Jede Rolle hat eine eigene Farbe. Verläufe und Rollen-Icons (Linien-Icons im Ayvo-Stil) setzt der Bot, sobald Discord sie für den Server freischaltet (Server-Boosts), danach `/server update`.

Wer die Regeln noch nicht bestätigt hat, sieht nur #willkommen und #regeln. Alle Team-Rollen sehen zusätzlich die Bereiche *Beta* und *Team*.

## Kanäle

Einheitliches Schema: vor jedem Namen ein Emoji und ein senkrechter Strich (z.B. *📢│ankündigungen*), einstellbar über `emoji` in `src/config.js`. Textkanäle klein und mit Bindestrich, in geschlossenen Bereichen mit dem Bereich davor (*team-…*, *beta-…*). Sprachkanäle groß geschrieben. Jedes Kanalthema sagt, wofür der Kanal ist und wer dort schreibt. `/server update` benennt bestehende Kanäle nach diesem Schema um und sortiert sie; Nachrichten und IDs bleiben erhalten.

| Kategorie | Kanäle |
|---|---|
| Information | #willkommen, #kommen-und-gehen, #regeln, #wichtige-links, #ankündigungen, #updates, #team-updates, #rollen (nur lesen) |
| Community | #allgemein, #setups, #vorschläge, #off-topic, Lounge (Voice), Zuhause erstellen (Voice: Wer beitritt, bekommt einen eigenen Kanal „Zu Hause von …“, siehe `src/zuhause.js`), Bühne (Stage: Team spricht, alle hören zu, Mitreden per Hand heben), AFK (Voice) |
| Support | #support (Ticket-Panel, Mitglieder schreiben nur in ihrem Ticket-Thread), Warteraum (Voice, nur zuhören) |
| Beta | #beta-infos, #beta-feedback (Beta-Tester und Team) |
| Team | #team-info (Abläufe und Link-Knöpfe, nur der Bot), #team-gesetzbuch (Übersicht und Link zum AyTGB, Text in `src/teamgesetz.js`, nur der Bot), #team-wahlen (Ausschreibungen und Ergebnisse, nur der Bot), #team-anträge (eingereichte Anträge mit PDF und Bescheid, nur der Bot), #team-liste (wer wofür zuständig ist, hält der Bot aktuell), #team-docs (Links und Anleitungen), #team-news (Neuigkeiten und neue Aufgaben, Founder, Leitungen und Management schreiben), #team-chat (auch Partner), Team-Besprechung (Voice) |
| Entwicklung | Nur die Entwicklung und die Leitung: #dev-infos, #dev-chat, #dev-hilfe, #dev-dateien (nur der Bot), Dev-Besprechung (Voice) |
| Leitung | Nur Founder, Discord Manager, Management und die Leitungen: #leitung (Chat, Meldungen zur Testphase), #management (ohne die Team-Leitungen), #team-bewerbungen, #team-beschwerden (nur Founder, Discord Manager, Management), #team-beta-anfragen |
| Protokolle | Ganzes Team liest, nur Bot und Discord schreiben: #team-ticket-log, #team-moderation, #team-hinweise |

**Wer wo schreibt:** Support, Trainees und Moderation schreiben nur in der Community (#allgemein, #setups, #vorschläge, #off-topic), in #beta-feedback und in #team-chat. #team-info, #team-news, die Logs, #team-hinweise, die Info-Kanäle und das Büro (außer dem Warteraum) sind für sie nur zum Lesen. In #team-updates schreiben nur Discord Manager und Management selbst, Beförderungen postet sonst der Bot. `npm run check` prüft das bei jeder Änderung.
| Büro (nur Team, ganz unten) | #rezeption (Auswahl, zu wem man möchte), Büro-Warteraum (Voice), #büro-anfragen (nur Founder, Discord Manager, Social Media Leitung, Lead Developer) |

### Team-Infos

In #team-info stehen zwei Karten: **Wer ist wofür zuständig** (jede Team-Rolle mit den Personen, die sie haben, und ihren Aufgaben, dazu „An wen wende ich mich bei …“, gleiche Texte wie auf der Website unter `/befehle`) und eine Karte mit allem, was nur das Team wissen muss: Tickets und `/claim`, `/unclaim`, `/call`, `/close`, Sprach-Support, Team-Panel, Bewerbungsformular, Rollen und Vertraulichkeit. Sie wird bei jedem `/server update` aktualisiert.

### Wichtige Links

In #wichtige-links postet der Bot eine Karte mit Buttons: *Ticket eröffnen*, *Regeln* und, wenn die Website läuft, *Bewerben*. Weitere Links (Website, Shop, Socials) in `src/config.js` unter `LINKS` eintragen und `/server update` ausführen.

## Ticket-System

1. Mitglied wählt in #support eine Kategorie: *Allgemeine Frage*, *Technischer Support*, *Fehler melden*, *Partnerschaft & Presse* oder *Bewerbung* (Formular fragt nach Rolle und „Über dich“).
2. Formular mit Betreff und Beschreibung.
3. Der Bot öffnet einen **privaten Thread** (`0001 · Kategorie · Name`), fügt das Mitglied hinzu und antwortet bei Fragen, Technik und Fehlern zuerst selbst. Das Team wird erst gepingt, wenn er nicht weiterkommt (siehe *Erst der Bot, dann das Team*). Partnerschaft, Online-Support und Bewerbungen pingen sofort.
4. Ein Teammitglied klickt *Übernehmen*. Ersteller oder Team klickt *Ticket schließen*: Der Thread wird gesperrt und 5 Minuten später gelöscht. Vorher sichert der Bot den Verlauf nach `data/transkripte/`, er bleibt im Team-Panel und als Transkript lesbar. Bilder und Dateien löscht Discord mit. Lässt sich der Verlauf nicht sichern, bleibt der Thread stehen. Tickets zu offenen Bewerbungen bleiben bis zur Entscheidung, Tickets, die vor dem 31.12.2026 geschlossen wurden, rührt der Bot nicht an.

**Erst der Bot, dann das Team:** Bei Kategorien mit `bot: true` in `TICKET_TYPES` (`src/config.js`) wird beim Öffnen niemand zugewiesen oder gepingt. Der Bot antwortet mit dem, was im KI-Handbuch (Team-Panel, *Nachrichten*) und in der Server-Konfiguration steht. Er ruft das Team, wenn das Wissen nicht reicht, das Anliegen dringend ist, nach 8 Antworten, wenn die Person nur ein Bild schickt, wenn Ayvo AI nicht erreichbar ist, wenn ein Neustart dazwischenkam oder wenn jemand *Team rufen* drückt. Erst dann wird zugewiesen und gepingt, einmal je Ticket und mit Grund. Schreibt oder übernimmt vorher jemand aus dem Team, entfällt der Ping. Hat Ayvo AI keinen aktiven Anbieter, pingt jedes Ticket sofort.

**KI-Vorprüfung (Ayvo AI):** Sobald in der Verwaltung unter *KI-Hub* ein Anbieter aktiv ist, schickt der Bot Kategorie, Betreff und Text jedes neuen Tickets (nicht Bewerbungen) an Ayvo AI. Ein eigener Schlüssel in der `.env` ist nicht nötig. Die KI stuft es als *dringend*, *normal* oder *niedrig* ein und schreibt eine Zusammenfassung in zwei Sätzen. Das Ergebnis erscheint in #team-ticket-log, bei *dringend* mit Ping an die Support-Leitung. Fällt ein Anbieter aus, übernimmt der nächste. Ist keiner erreichbar, wird das Team gerufen. Die Einschätzung ist nur ein Hinweis für das Team. Weil Ticket-Texte an einen externen Dienst gehen, gehört das in die Datenschutzerklärung.

**Bewerbungen** fasst die KI nur zusammen (Erfahrung, Zeit, was die Person machen will), ohne Bewertung oder Empfehlung. Name, Alter und Discord-Name gehen dabei nicht an die KI. Laufende Bewerbungen ohne Zusammenfassung holt der Bot nach jedem Start einmal nach.

`/server update` fragt Ayvo AI einmal kurz an und meldet, wenn kein Anbieter aktiv ist oder keiner antwortet. Ist die KI-Vorprüfung aus, steht das beim Start im Log und bei `/server update`. Scheitert sie bei einem Ticket (falscher Schlüssel, Anbieter nicht erreichbar), steht ein kurzer Hinweis mit dem Grund in #team-ticket-log.

**Antworten aus dem Team-Panel** erscheinen im Ticket als Karte mit dem Namen der Person. Über den @-Knopf neben dem Emoji-Knopf markierst du jemanden: zuerst die Leute im Ticket, darunter das Team. Beim Senden wird daraus eine echte Erwähnung. Rollen und @everyone pingt das Panel nie.

**Wo die KI schreibt:** Einstufung und Zusammenfassung nur in #team-ticket-log (sieht nur das Team). Im Ticket selbst beantwortet sie das Anliegen, wenn die Lösung im Handbuch oder im Server-Wissen steht, oder fragt nach fehlenden Infos (Version, Gerät, Fehlermeldung), ohne Zeiten zu versprechen und ohne die Dringlichkeit zu nennen. Sie ist als automatische Antwort gekennzeichnet und erwähnt niemanden. In Bewerbungs-Tickets schreibt die KI nichts. Die KI kennt den Server: öffentliche Kanäle mit Beschreibung, Ticket-Kategorien, Rollen zum Abonnieren, Befehle für alle, Bewerben und die Regeln. Das baut der Bot aus `src/config.js` und den Regeln zusammen, neue Kanäle kennt sie also automatisch. Team-, Büro- und Beta-Kanäle bekommt sie nicht mit. Nennt sie einen Kanal wie #vorschläge, wird er im Ticket anklickbar.

**Sichtbarkeit der Befehle:** Discord zeigt Team-Befehle nur Leuten mit der Rolle *Ayvo Team*. Als Erkennungszeichen dient deren Recht *Externe Sounds verwenden* (`TEAM_MARK` in `src/config.js`), das ohne Soundboard-Recht nichts bewirkt. Der Bot setzt es beim Start selbst. Klappt das nicht, bleiben die Befehle für alle sichtbar, damit niemand ohne dasteht.

Befehle für Tickets (Support-Team):

- `/claim`: Ticket übernehmen (wie der Button)
- `/unclaim`: Übernahme zurückgeben. Darf, wer das Ticket hat, oder das Management.
- **Schreiben im Ticket:** nur wer es eröffnet, übernommen (oder zugewiesen bekommen) hat oder mit `/add` bzw. `/call` dazugeholt wurde, dazu Administratoren und das Management (Recht *Server verwalten*) immer. Private Threads kennen in Discord keine Schreibrechte pro Person, deshalb löscht der Bot andere Nachrichten sofort und schickt der Person ihren Text mit Hinweis per DM. Auch das Antwortfeld im Team-Panel ist dann gesperrt. `/add` kann nur nutzen, wer selbst schreiben darf. Wer beim ersten Start mit dieser Regel schon in einem offenen Ticket war, darf dort weiter schreiben (`mayWrite` in `src/tickets.js`, Stand in `state.tickets[…].added`)
- `/add person`: holt jemanden zusätzlich ins Ticket (z.B. einen Freund der Person oder jemanden aus dem Team), mit Erwähnung im Thread. Nicht für Bots und nur in offenen Tickets.
- `/assign person`: gibt das Ticket an ein Teammitglied (Erwähnung, wird dem Thread hinzugefügt). Erlaubt sind nur Teammitglieder, die in den letzten 30 Minuten etwas geschrieben haben, in Discord oder als Antwort im Team-Panel. Weitergeben darf, wer das Ticket hat, oder das Management. Im Team-Panel geht das über die Auswahl *Zuweisen* im Ticket
- **Automatisch:** Sobald ein Ticket das Team braucht (außer Bewerbungen), weist der Bot es selbst zu: an die aktive Person mit den wenigsten offenen Tickets, die die Kategorie sehen darf. Dann wird nur sie erwähnt statt der ganzen Support-Rolle. Ist niemand aktiv, pingt der Bot wie bisher die Rollen
- **Abwesenheit:** Mit `/abwesend bis:20.12.` (optional `ab:15.12.` und `grund:…`) meldet sich jemand aus dem Team ab. In der Zeit teilt der Bot keine Tickets zu, und die Person zählt weder bei `/assign`, im Panel noch beim Sprach-Support als aktiv. `/wieder-da` beendet das vorzeitig, sonst endet es am bis-Tag um Mitternacht. Beides steht kurz in #team-chat; gespeichert in `state.away`. Im Team-Panel unter Team zeigt die Karte **Abwesend**, wer gerade oder demnächst weg ist (bis wann, Grund), und die Mitgliederliste markiert diese Personen. Founder, Discord Manager und Discord-Administratoren können dort auch andere abmelden (Mitglied, ab, bis, Grund) und mit „Wieder da“ zurückholen; der Hinweis in #team-chat nennt dann, wer es eingetragen hat.
- **Aktivitäts-Check:** Jeden Montag um 00:02 Uhr (deutsche Zeit) fragt der Bot in #team-news, wer noch dabei ist, und erwähnt alle Gefragten einzeln. 3 Tage Zeit für den Knopf „Ich bin aktiv“, er zählt für alle laufenden Checks. Einmal verpasst: DM. Zweimal hintereinander: alle Team-Rollen weg, mit Post in #team-updates. Wer sich meldet, fängt wieder bei null an. Abgemeldete werden nicht gefragt, auch wenn sie sich erst während der Frist abmelden. Inhaber, Founder, Co-Founder und Discord Manager entfernt der Bot nie. Das Ergebnis steht in #leitung. War der Bot zur Frist aus, gibt es einen Tag Aufschub. Mit `/aktivcheck` (Recht „Rollen verwalten“) sieht die Leitung den nächsten Termin und ändert `tage:Mo, Do`, `uhrzeit:00:02` und `frist:3`. Laufende Checks behalten ihre Frist, ein heute schon vergangener Termin wird nicht nachgeholt. Standard und Anzahl: `ACTIVITY` in `src/config.js`, Stand in `state.activity`
- **Feiertagsgrüße:** Zu Neujahr (genau um 00:00 Uhr), Ostern (9 Uhr), am Tag der Deutschen Einheit (9 Uhr), zu Halloween (17 Uhr), Nikolaus (9 Uhr) und Heiligabend (12 Uhr) schickt der Bot von selbst einen Gruß mit bewegtem Bild (GIF): einen an alle in #ankündigungen und einen eigenen fürs Team in #team-news, ohne jemanden zu erwähnen. Jeder Gruß kommt pro Jahr einmal. War der Bot gerade aus, holt er ihn bis zu 6 Stunden später nach. Texte und Zeiten stehen in `src/feiertage.js`, die Bilder zeichnet `src/feiertagsbild.js`.
- **Fest-Logo und Fest-Banner:** Zu Weihnachten (1. Dezember bis zum Beginn von Silvester), Silvester und Neujahr (31. Dezember, 6 Uhr, bis 1. Januar, 22 Uhr), Ostern (drei Tage vor Karfreitag bis drei Tage nach Ostermontag) und Halloween (22. Oktober bis 3. November) setzt der Bot ein passendes Server-Logo ein und danach wieder das vorherige, das er so lange in `data/serverbild` aufhebt. Was Discord zulässt, hängt am Boost: bewegtes Logo ab Level 1, Banner ab Level 2, bewegtes Banner ab Level 3, darunter kommt das Standbild. Wer in der Zeit Logo oder Banner von Hand ändert, behält sein Bild bis zum nächsten Fest. Zeiten stehen in `src/serverbild.js`.
- `/close [grund]`: schließt das Ticket sofort, Transkript per DM und ins Ticket-Log. Der Grund steht in Abschlussnachricht, Log und DM. Auch die Person, die das Ticket eröffnet hat, darf es
- `/close fragen:True [grund]`: fragt die Person mit Erwähnung, ob ihr Anliegen erledigt ist. Buttons „Ja, schließen“ und „Nein, offen lassen“ (nur die Person selbst oder das Team). Im Team-Panel gibt es dafür im Ticket den Knopf „Erledigt?“
- `/reopen [ticket] [grund]`: öffnet ein geschlossenes Ticket wieder, in jedem Kanal nutzbar, mit Auswahlliste und Suche. Innerhalb der ersten 5 Minuten geht derselbe Thread wieder auf. Danach ist er gelöscht: Dann macht ein neuer Thread mit derselben Nummer weiter, der frühere Verlauf steht im Transkript und im Team-Panel, alte Transkript-Links führen weiter dorthin (`state.ticketAlias`). Das Team darf immer, wer das Ticket eröffnet hat, 30 Tage lang. Denselben Knopf gibt es im Ticket-Log und in der DM
- `/call rolle:… [grund]`: ruft Discord Manager, Founder, Management, Social Media, Lead Developer, Moderations- oder Support-Leitung ins Ticket (fügt alle mit der Rolle dem Thread hinzu und pingt sie, höchstens 10 Personen). In der Auswahl steht, wer wofür da ist. Geht auch außerhalb von Tickets: Wer den Kanal sieht, wird dort erwähnt, alle anderen bekommen eine DM. Je Rolle höchstens alle 10 Minuten. Liste und Texte: `CALLS` in `src/config.js`

Pro Person ist ein Ticket gleichzeitig offen. Eröffnen, Übernehmen, Freigeben, Manager-Ruf und Schließen werden in #team-ticket-log protokolliert.

**Transkript:** Beim Schließen baut der Bot den kompletten Verlauf als HTML-Datei (*Transkript-Ticket-<Nr>.html*, im Browser lesbar). Sie hängt an der Schließ-Meldung in #team-ticket-log und geht per DM an den Ersteller (wenn er DMs von Servermitgliedern erlaubt). Dazu gibt es das Transkript auf der Website unter `/transkript/<Ticket-ID>`: Die Schließ-Meldung hat den Button *Transkript ansehen*, die DM den Button *Im Browser ansehen*. Ansehen darf, wer sich mit Discord anmeldet und das Ticket eröffnet hat oder es im Team-Panel sehen darf. Im Team-Panel öffnet der Button *Transkript* die Seite, das Symbol daneben lädt sie als Datei herunter. Damit der Text der Nachrichten drin steht, muss der *Message Content Intent* an sein. Links zu Anhängen zeigen auf Discord und laufen nach einiger Zeit ab.

## Sprach-Support

1. Ein Mitglied betritt den Sprachkanal **Warteraum**. Dort kann es nur zuhören.
2. Der Bot kommt in den Kanal und spielt nach einem Gong die Ansage: *„Guten Tag und willkommen beim Support. Bitte haben Sie einen Moment Geduld. Ein Support-Mitarbeiter ist bereits auf dem Weg zu Ihnen.“*
   Solange jemand wartet, folgt jede Minute eine kurze Erinnerung.
3. In #team-ticket-log erscheint gleichzeitig eine Meldung mit dem Button **Annehmen**. Gepingt werden nur Teammitglieder, die in den letzten 30 Minuten etwas geschrieben haben (höchstens 5). Ist niemand aktiv, pingt der Bot @Support und @Moderator.
4. Klickt ein Teammitglied auf *Annehmen*, legt der Bot einen privaten Sprachkanal `Support · Name` an und verschiebt das Mitglied hinein. Ist das Teammitglied gerade in einem Sprachkanal, wird es mit verschoben, sonst klickt es auf den Raum-Link in der Meldung.
5. Sobald der Raum leer ist, löscht der Bot ihn. Wenn niemand mehr wartet, verlässt der Bot den Warteraum.

**Discord Manager:** Schaltet ihm jemand Mikrofon oder Kopfhörer auf dem Server stumm, hebt der Bot das sofort wieder auf (`keepUnmuted` in `src/voice.js`). Selbst stummschalten geht weiterhin.

Die Ansagen spricht die deutsche ElevenLabs-Stimme *WC Elena*. **Ansagen ändern:** Texte und Stimme stehen oben in `scripts/build-voice.js`. Neu erzeugen mit `npm run voice` (braucht `ELEVENLABS_API_KEY` in `.env` und ffmpeg). Eine andere Stimme einmalig: `ELEVENLABS_VOICE_ID` in `.env` setzen.
Für eine eigene Aufnahme (z.B. professioneller Sprecher) die Datei umwandeln und ersetzen:
```powershell
ffmpeg -i aufnahme.mp3 -ar 48000 -ac 2 -c:a libopus -b:a 96k assets/voice/warteraum.ogg
```

## Website

| Adresse | Inhalt |
|---|---|
| `/` | Startseite: Ayvo vorgestellt, Discord-Community, Bewerbung. Mitgliederzahl live, Button *Discord beitreten* mit dauerhafter Einladung |
| `/panel` | Team-Panel (siehe unten), jeder Reiter mit eigenem Link: `/panel/team`, `/panel/teamdaten`, `/panel/updates` |
| `/transkript/<Ticket-ID>` | Transkript eines Tickets, für das Team und die Person, die es eröffnet hat |
| `/bewerben` | Bewerbungsformular |
| `/teamdaten` | Teamdaten-Formular |

`PUBLIC_URL` ist die Hauptadresse, aktuell `https://team.ayvo-home.eu`. Links in Discord zeigen dorthin. Daneben läuft die Seite unter allen Adressen aus `WEB_URLS` (ohne Eintrag: `team.ayvo-home.eu` und `ayvoteam.spawnport.eu`), jede mit eigenem Login. Dafür muss jede Adresse im Developer Portal unter *OAuth2 > Redirects* stehen, z.B. `https://ayvoteam.spawnport.eu/auth/callback`. Die Hauptdomain ohne `team.` (also `ayvo-home.eu` und `www.ayvo-home.eu`) zeigt die öffentliche Ayvo-Seite, alle anderen Pfade dort gehen zu `team.`. Jede andere Domain, die auf den Server zeigt, leitet der Bot vorübergehend (302) auf `PUBLIC_URL` um. Aufrufe per IP und ohne https werden nicht umgeleitet.

**Domain wechseln:**
1. Die neue Domain auf den Server zeigen lassen, mit HTTPS (beim Hoster als eigene Domain eintragen oder per Reverse Proxy). Erst weiter, wenn `https://neue-adresse/` die Startseite zeigt.
2. Developer Portal > *OAuth2* > *Redirects*: `https://neue-adresse/auth/callback` hinzufügen. Den alten Eintrag erst später löschen.
3. In `.env` auf dem Server `PUBLIC_URL=https://neue-adresse` setzen und den Bot neu starten.
4. `/server update` ausführen: Die Buttons in den Panels (Support, Links, Team-News) zeigen dann auf die neue Adresse.

Alle sind danach einmal abgemeldet, weil Login-Cookies an der Adresse hängen.

Den Einladungslink legt der Bot beim ersten Aufruf der Startseite selbst an (dauerhaft, auf #willkommen) und merkt ihn sich. Hat der Server eine Vanity-URL, wird die genommen. Alte Ticket-Links auf `/#ticket=…` leiten aufs Panel weiter. Texte der Startseite stehen in `web/landing.html`.

## AutoMod und Verwarnungen

`/server update` legt in Discords eigenem AutoMod vier Regeln an (Name beginnt mit „Ayvo:“, andere Regeln bleiben unberührt): Beleidigungen und anstößige Wörter (Discord-Listen), Einladungen zu anderen Servern, Massen-Erwähnungen (ab 5) und Spam. Treffer werden blockiert und in #team-moderation gemeldet. Team-Rollen sind ausgenommen.

Jeder Block ist eine **Verwarnung**: Die Person bekommt eine DM mit Grund und Anzahl, #team-moderation ein Protokoll. Verwarnungen gelten 30 Tage. Ab 3 aktiven gibt es automatisch 1 Stunde Timeout, ab 5 einen Tag, ab 7 eine Woche (`WARN_DAYS`, `WARN_STEPS` in `src/config.js`). Die Regeln in #regeln erklären das.

**Teammitglieder ohne Grund markieren:** Markiert ein Mitglied ohne Team-Rolle jemanden aus dem Team (außerhalb von Tickets), gibt es beim ersten Mal eine Verwarnung mit Hinweis auf den Support, ab dem zweiten Mal in 30 Tagen zusätzlich 1 Stunde Timeout (`PING_TIMEOUT` in `src/config.js`). Eine Antwort auf eine Nachricht aus dem Team zählt nicht. Steht auch in #regeln.

- `/verwarnung geben user grund`: von Hand verwarnen, gleiche Folgen (nur Personen unter der eigenen Rolle)
- `/verwarnung liste user`: alle Verwarnungen einer Person, nur für dich sichtbar
- `/verwarnung entfernen user [nummer]`: eine oder alle entfernen

Sichtbar für alle mit *Mitglieder moderieren* (Moderation, Leitungen, Management). Für den Grund eines AutoMod-Treffers im Protokoll braucht der Bot den *Message Content Intent*.

## Teambeschwerde

Unter dem Support-Panel gibt es den Button **Teambeschwerde**. Im Formular wählt man das Teammitglied aus und beschreibt, was passiert ist (Belege optional). Die Beschwerde landet in #team-beschwerden, den nur Founder, Discord Manager und Management sehen, nie das betroffene Teammitglied. Die Person bekommt eine Bestätigung per DM.

In #team-beschwerden: **Antworten** schickt eine Antwort per DM an die Person (steht auch im Kanal), **Erledigt** schließt die Beschwerde. Pro Person höchstens eine Beschwerde alle 10 Minuten.

## Büro (Rezeption)

Die Kategorie **Büro** steht ganz unten unter *Team* und ist nur für das Team sichtbar. Darüber kann das Team Gespräche mit allen anfragen, die ein Büro haben: Founder, Co-Founder, Discord Manager, Social Media Leitung und Lead Developer (`OFFICE` in `src/config.js`), dazu einzelne Personen über `/büro anlegen`. Die Büro-Räume legt der Bot selbst an, man muss nichts vorbereiten:

1. Man geht in den **Büro-Warteraum** und wählt in **#rezeption** aus, zu wem man möchte. Zur Auswahl stehen nur Personen mit Büro, jede einmal, auch mit mehreren Rollen (dahinter stehen ihre Rollen).
2. Die gewählte Person bekommt in **#büro-anfragen** einen Ping mit **Annehmen** und **Ablehnen**. Nur sie kann entscheiden.
3. Jede dieser Personen hat ein **festes Büro**, einen Sprachkanal „Büro · Name“ unter der Kategorie Büro. Das Team sieht es, betreten können es nur die Person selbst und wer ihre Zugangsrolle hat. **Annehmen** gibt dem Besuch Zutritt und holt ihn hinein (die Person selbst auch, wenn sie gerade in einem Sprachkanal ist). Verlässt der Besuch das Büro, verliert er den Zutritt wieder. **Ablehnen** schickt dem Besuch eine DM.
4. Wer den Warteraum vorher verlässt, bricht die Anfrage ab. Pro Person eine offene Anfrage.

**Zugangsrolle:** Zu jedem Büro legt der Bot eine Rolle ohne eigene Rechte an. Wer sie hat, kommt jederzeit hinein. Die Person mit dem Büro nutzt `/büro umbenennen`, `/büro vergeben`, `/büro entziehen` und `/büro zugang` (wer hat Zutritt).

**Büro für einzelne Personen:** `/büro anlegen person rolle` (Gründer, Discord Manager, Management) gibt genau dieser Person ein Büro, solange sie die Rolle hat. Andere mit dieser Rolle bekommen keins. Verliert sie die Rolle, löscht der Bot Raum und Zugangsrolle, bekommt sie die Rolle zurück, entstehen beide neu (die Zugänge muss sie dann neu vergeben). `/büro löschen` hebt die Bindung auf. Gespeichert in `state.officeBinds`.

Die Büros legt `/server update` an. Danach gleicht der Bot sie von selbst ab, wenn sich Rollen ändern, und nach jedem Start: neue Person mit Büro-Rolle bekommt ein Büro, wer die Rolle verliert, dessen Büro wird gelöscht, der Kanalname folgt dem Anzeigenamen. Genauso aktualisiert er die Auswahl in #rezeption und die Zuständigkeiten in #team-info (wer welche Rolle hat). Dafür braucht er den *Server Members Intent*.

## Level-System

Wer schreibt, sammelt XP: 15 bis 25 pro Nachricht, höchstens einmal pro Minute. Tickets zählen nicht. Pro Level braucht es etwas mehr XP (100, 155, 220, …). Beim Aufstieg schreibt der Bot eine kurze Glückwunsch-Nachricht in den Kanal. Ab Level 5 gibt es die Rolle **Aktiv**, ab 15 **Stammgast**, ab 30 **Legende**; der Bot behält nur die höchste (`LEVEL_ROLES` in `src/config.js`).

- `/level [user]`: Level, Platz, XP bis zum nächsten Level und nächste Rolle
- `/rangliste`: die zehn aktivsten Mitglieder

## Entwickler-Dashboard (Team-Panel, Reiter *Entwicklung*)

Unter `/panel/entwicklung` sehen Lead Developer, Developer und Dev Trainee sowie Founder, Discord Manager und Management:

- **Wer arbeitet woran**: jede Person mit Entwickler-Rolle und ihre offenen Aufgaben samt Status
- **Aufgaben-Spalten** Offen, In Arbeit, Review, Fertig

Lead Developer und alle mit *Rollen verwalten* legen Aufgaben an (Titel, Beschreibung, Zuständige), weisen zu, ändern den Status und löschen. Jede neue Aufgabe erscheint in #team-news, auf Wunsch mit Ping an die Entwicklung, die Zuständigen werden immer erwähnt. Developer und Dev Trainees übernehmen Aufgaben selbst (*Übernehmen*, *Abgeben*) und setzen den Status ihrer eigenen Aufgaben.

**Selbst eintragen, woran man arbeitet:** Developer und Dev Trainees tragen im Dashboard unter *Woran arbeitest du gerade?* oder mit `/woran was:…` in Discord ein, woran sie gerade sitzen. Das wird ihre eigene Aufgabe *In Arbeit*, ohne Post in #team-news. Status und Erledigt setzen sie danach im Dashboard. `/woran` ohne Text zeigt allen in der Entwicklung, wer gerade woran arbeitet, und wie viele Aufgaben noch niemand hat.

## Wer macht was und Bot-Befehle (Website)

`/befehle` auf der Website (verlinkt auf der Startseite und im Team-Info-Panel) zeigt:

- **Wer ist wofür zuständig**: jede Team-Rolle mit ihren Aufgaben, nach Bereichen (`DUTIES` in `src/config.js`)
- **An wen wende ich mich bei …**: typische Anliegen und der Weg dorthin (`CONTACTS` in `src/config.js`)
- **Bot-Befehle**: jeder Slash-Befehl mit Unterbefehlen, Optionen, wer ihn nutzt und wo. Die Liste kommt aus `src/commands.js`, also derselben, die der Bot registriert; die Erklärungen stehen dort in `HELP`.

`npm run check` meldet einen Befehl ohne Erklärung oder eine Team-Rolle ohne Zuständigkeit.

**Sprachchat-Statistik** (`src/voicetime.js`): Der Bot zählt, wie lange wer in Sprachkanälen ist (AFK-Kanal und Bots zählen nicht), je Tag für 35 Tage und insgesamt, in `state.voiceTime`. Im Team-Panel unter *Team* zeigt die Karte *Sprachchat* die 15 Mitglieder mit den meisten Minuten der letzten 7 Tage, dazu die Zeit insgesamt und wer gerade drin ist. Gezählt wird erst ab diesem Update; bei einem Neustart gehen höchstens 5 Minuten verloren.

**Erste Schritte im Team** (`/erste-schritte`, `web/erste-schritte.html`): Anleitung für neue Teammitglieder (erste Woche, Werkzeuge, Kanäle, Ticket-Ablauf, nach Rolle, Regeln, Hilfe). Verlinkt unten in der Seitenleiste des Panels und als Knopf in #team-info und #team-docs. Bei neuen Abläufen hier mitpflegen.

## Team-Panel (Webseite)

Läuft im selben Prozess wie der Bot unter `https://deine-adresse/panel` (Button *Team-Login* auf der Startseite). Das Team meldet sich mit Discord an. Zugang hat, wer im Server Tickets verwalten darf (Support, Moderator, Developer, Management, Discord Manager, Founder). Die Rolle wird bei jeder Anfrage neu geprüft: Wer sie verliert, verliert sofort den Zugang.

- Kennzahlen: offen, in Bearbeitung, heute geschlossen, gesamt
- Live-Ansicht des Sprach-Warteraums und der laufenden Support-Gespräche
- Ticket-Liste mit Filter und Suche, kompletter Verlauf jedes Tickets, auch geschlossener, mit Transkript zum Ansehen und Herunterladen
- Antworten, Übernehmen, Freigeben und Schließen direkt im Browser. Antworten postet der Bot mit dem Namen des Teammitglieds in den Ticket-Thread. Eigene Server-Emojis lassen sich über den Emoji-Knopf einfügen (auch im Reiter *Updates*), der Bot setzt sie beim Senden als Emoji ein.
- Website und Discord sind ein Ticket: Ein offenes Ticket gleicht sich alle 4 Sekunden ab, jede Meldung in #team-ticket-log hat den Button *Im Team-Panel öffnen*, jedes Ticket im Panel den Button *In Discord*.
- Reine Developer (ohne weitere Team-Rolle) sehen nur *Fehler melden* und *Technischer Support* (`DEV_TICKET_TYPES` in `src/config.js`).
- **Team-Verwaltung** (Reiter *Team*, für Founder, Discord Manager, Management und Leitungen): alle Team-Mitglieder nach Rolle gruppiert, Rollen vergeben (optional mit Post in #team-updates) und entziehen (letzte Team-Rolle weg: Abschied in #team-updates). Es gelten dieselben Regeln wie bei `/teamupdate`: nur Rollen unter der eigenen, Leitungen nur ihr Team. Founder und Discord Manager können dort auch *Server aktualisieren* (wie `/server update`).
- Für die vollständige Mitgliederliste im Developer Portal unter *Bot* den *Server Members Intent* einschalten. Ohne ihn zeigt die Seite nur Mitglieder, die der Bot gerade kennt.

**Einrichten:**
1. Developer Portal > *OAuth2*: *Client Secret* kopieren und unter *Redirects* `https://deine-adresse/auth/callback` eintragen. Ohne Domain z.B. `http://5.175.192.93:PORT/auth/callback`.
2. In `.env` eintragen: `DISCORD_CLIENT_SECRET`, `PUBLIC_URL` (dieselbe Adresse ohne `/auth/callback`) und `SESSION_SECRET` (eine lange Zufallszeichenfolge, damit Logins Neustarts überstehen).
3. Port: Der Server nutzt `PORT`, sonst `SERVER_PORT` (setzt Pterodactyl automatisch), sonst 3000.
4. Den Verlauf von Nachrichten zeigt das Panel nur, wenn im Developer Portal unter *Bot* der *Message Content Intent* eingeschaltet ist.

Ohne `DISCORD_CLIENT_SECRET` bleibt das Panel aus, der Bot läuft normal. Für den Dauerbetrieb eine Domain mit HTTPS nutzen (z.B. über Cloudflare oder einen Reverse Proxy), damit Logins verschlüsselt übertragen werden.

## Ankündigungen und Changelogs

Für Founder, Discord Manager, Management und Developer (alle mit dem Recht *@everyone erwähnen*):

- `/ankündigung ping:True|False`: Formular mit Titel und Text, Post in #ankündigungen.
- `/changelog ping:True|False`: Formular mit Version und den Abschnitten *Neu*, *Verbessert*, *Behoben*, *Entfernt*, ein Punkt pro Zeile. Post in #updates.
- **Team-Panel, Reiter *Updates*** (nur Founder, Discord Manager und Management, also wer *Rollen verwalten* darf): dasselbe Formular im Browser, mit Vorschau, optionalem Ping auf @Updates und einer Liste der zuletzt veröffentlichten Updates (auch die per `/changelog`). Der Bot postet im selben Design, im Fuß steht der Name der Person. Erst der zweite Klick veröffentlicht.

Beide Posts haben Header-Grafik und Ayvo-Design und werden in Ankündigungskanälen automatisch veröffentlicht. `ping` erwähnt die Abonnenten aus #rollen. Emojis im Formulartext einfach als `:ayvo_neu:` schreiben.

## Testphase (Trainees)

Wer **Dev Trainee** oder **Support Trainee** wird, hat eine Testphase von 14 Tagen (`TRIAL_DAYS`, `TRIALS` in `src/config.js`). Danach postet der Bot in **#leitung** eine Meldung mit Ping an Discord Manager und die zuständige Leitung (Lead Developer bzw. Support-Leitung): seit wann die Person Trainee ist und dass entschieden werden muss (mit `/teamupdate` übernehmen, verlängern oder beenden). Die Meldung kommt einmal pro Testphase. Verliert die Person die Trainee-Rolle, ist die Testphase erledigt. Wer beim ersten Start schon Trainee ist, wird ab dann gezählt.

## Bewerbungen

Mit eingeschaltetem Team-Panel führt der Button *Bewerbung* in #support zum Formular unter `https://deine-adresse/bewerben` (ohne Panel öffnet er ein Ticket).

1. Bewerber melden sich mit Discord an. Sie müssen auf dem Server sein, Zugriff aufs Team-Panel bekommen sie dadurch nicht.
2. Formular: Name, Alter, Position (Support, Moderation, Developer, Sonstiges), Zeit, Über dich, Erfahrung, Motivation, Einwilligung. Bei **Developer** zusätzlich Pflicht: **GitHub-Profil** (Link oder Benutzername, wird zu `https://github.com/name`) und **Vibe Coding** (Programmierst du mit KI? Ja, vor allem / Teilweise / Nein, `APPLY_VIBE`). Beides steht im Post, online und im PDF.
3. Der Bot erzeugt daraus ein PDF im Ayvo-Design („Bewerbung von …“ mit Header-Grafik) und postet es mit einer Kurzübersicht und den Buttons **Annehmen** und **Ablehnen** in #team-bewerbungen.
4. Gleichzeitig öffnet er ein Ticket (Kategorie Bewerbung) mit der Person und pingt Management und Team-Leitungen. Dort klärt das Team Rückfragen. Hat die Person schon ein offenes Ticket, kommt die Bewerbung dort hinein.
5. Entscheiden dürfen alle mit *Rollen verwalten* und die Team-Leitungen:
   - **Annehmen**: Die Person bekommt die passende Rolle (Support → Support Trainee, Moderation → Moderator, Developer → Dev Trainee, bei *Sonstiges* von Hand per `/teamupdate vergeben`), die Begrüßung in #team-updates und die Rolle Ayvo Team. Name, Alter und Zeit wandern in die Teamdaten, im Ticket steht der Glückwunsch mit Link zum Teamdaten-Formular.
   - **Ablehnen**: freundliche Absage im Ticket.
   - Die Buttons an der Bewerbung werden durch das Ergebnis ersetzt, der Link *Im Browser ansehen* bleibt.
6. Pro Person eine Bewerbung alle 7 Tage (`APPLY_COOLDOWN_DAYS`).
7. **Testaufgabe (Developer):** Bei Developer-Bewerbungen postet der Bot die Testaufgabe (`DEV_TASK` in `src/config.js`, Abgabe in 7 Tagen) ins Bewerbungs-Ticket. Mit *Testaufgabe abgeben* trägt die Person den Link zu ihrem GitHub-Repository und eine Anmerkung ein (änderbar bis zur Entscheidung), Lead Developer wird im Ticket gepingt. Die Abgabe steht bei der Bewerbung im Team-Panel und online. An der Aufgabe hängt eine PDF-Anleitung (zwei Seiten: Anforderungen, Beispieldaten lights.json, Schritte, worauf wir achten, freiwillige Extras, Abgabe) mit Name und Abgabedatum. Inhalt und Karte kommen beide aus `DEV_TASK` in `src/config.js`. Lead Developer und die Leitung können die Testaufgabe mit `/testaufgabe` auch in jedem anderen offenen Ticket an die Person geben, die es eröffnet hat (z.B. bei Bewerbungen per Ticket oder für Trainees).
7. **Im Ticket:** Im Team-Panel steht über dem Verlauf eines Bewerbungs-Tickets die Bewerbung selbst (Eckdaten, GitHub, Texte), als schmale Leiste mit Position, Alter und Status, per Klick auf- und zuklappbar (der Zustand bleibt gemerkt), mit *Online ansehen* und *PDF*. Nur für alle, die #team-bewerbungen sehen.
8. **Online lesen statt herunterladen:** `https://deine-adresse/bewerbungen` listet alle Bewerbungen (offen zuerst), `/bewerbung/<nr>` zeigt eine komplett mit allen Texten, Link zum Ticket und *PDF herunterladen*. Login mit Discord; sehen darf, wer #team-bewerbungen sieht (Founder, Discord Manager, Management, Team-Leitungen). Dafür speichert der Bot die ganze Bewerbung bis 30 Tage nach der Entscheidung, danach steht sie nur noch im PDF in Discord.
9. **Einzelne Personen freigeben:** Wer keine Leitungsrolle hat, aber trotzdem alle Bewerbungen sehen und die PDFs herunterladen soll, kommt mit seiner Discord-ID in `APPLY_VIEWERS` (`src/config.js`). Nach `/server update` sieht die Person #team-bewerbungen. Online braucht sie kein `/server update`: Sie meldet sich im Team-Panel an und sieht dort nur den Reiter *Bewerbungen* (Online ansehen, PDF), sonst nichts aus dem Panel. Wer nicht auf dem Server ist, wird übersprungen.

Positionen, Wartezeit, Rollen pro Position (`APPLY_ROLES`) und wer im Ticket gepingt wird (`APPLY_PING`) stehen in `src/config.js`. Kein zusätzlicher Redirect im Developer Portal nötig.

## Gesetz: Gesetzbuch, Strafen, Formulare, Fälle und Wahlen

Eigene Adresse `https://gesetz.ayvo-home.eu` (`GESETZ_URL`, Docker Compose setzt sie selbst). Die alten Links im Team-Panel gehen dorthin weiter; mit leerem `GESETZ_URL=` bleibt alles im Team-Panel. Nötig ist nur der Redirect `https://gesetz.ayvo-home.eu/auth/callback` im Discord Developer Portal.

Eine Seite mit mehreren Ansichten (`web/gesetz.html`), Anmeldung mit Discord. Mitglieder ohne Team-Rolle sehen das AyGB, ihren Stand und die Formulare für alle, das Team sieht alles:

- `/aygb`: Ayvo Gesetzbuch (AyGB) für alle auf dem Server. `/aytgb`: Ayvo Team-Gesetzbuch (AyTGB), nur fürs Team. Beide mit Suche, Inhaltsübersicht und eigener Zählung ab § 1. Alte Links auf `/gesetzbuch` leitet die Seite zum richtigen Paragraphen. Text in `src/teamgesetz.js` (`ALLE` und `TEAM`); Nummern und Verweise (`{kürzel}`) vergibt der Bot, gespeicherte Strafen stellt er beim Start auf die heutige Nummer um (nach Überschrift). Bei Änderungen `FASSUNG` anpassen und `/server update` ausführen.
- `/` (im Team-Panel `/recht`): Übersicht mit einer Suche über Paragraphen und Formulare und dem eigenen Stand.
- `/strafen`: eigener Stand (Server und Team), Regeln für alle, Strafrahmen aller Vorschriften und für Moderation und Leitung das Strafregister (`src/strafen.js`). Team-Verwarnungen anderer sieht nur die Leitung.
- `/formulare`: Vordrucke für alle (Nummern unter 100, `src/formulare.js`) und die Antragsarten aus `src/antragskatalog.js`, online oder als leere, am PC ausfüllbare PDF.
- `/antraege`: Stand der eigenen Anträge und offene Entscheidungen. Aus jedem Antrag entsteht eine PDF mit Aktenzeichen (`401-0001/2026`: Antragsart, laufende Nummer, Jahr).
- `/antragsarchiv`: alle Anträge, Suche nach Discord-Name, ID oder Aktenzeichen, auch „hat keinen Antrag gestellt“.

Regeln in `src/antraege.js`: Es entscheidet die Leitung, im eigenen Bereich auch die Bereichsleitung, niemand über den eigenen Antrag. Die Antragsarten 401 bis 406 geben Rechte im Team-Panel; darüber entscheiden nur Founder und Discord Manager, der Bot setzt und entzieht das Recht selbst. Alle anderen Rechte richtet die zuständige Stelle nach der Genehmigung von Hand ein. Vertrauliche Anträge (900 bis 999) landen in #leitung statt in #team-anträge. Genehmigungen enden mit der Frist, einem Widerruf oder dem Ausscheiden. Nach 24 Monaten löscht der Bot abgeschlossene Anträge samt Beitrag.

**Zwei Gesetzbücher auf Discord:** #gesetzbuch zeigt allen das AyGB im Wortlaut, #team-gesetzbuch dem Team das AyTGB.

**Ausgefüllte Formulare** (`src/faelle.js`, Seite `/einreichen`): PDF, JPG oder PNG bis 10 MB. Das Original bleibt unverändert unter `data/`, die Angaben liest ein eigener Arbeiter mit Zeit- und Speichergrenze (`src/arbeiter/`). Jede Einreichung bekommt eine Fallnummer (`F-0001/2026`) und eine Karte in #team-fälle, Vertrauliches (Beschwerde, Auskunft) geht nur an die Leitung. Ayvo AI fasst zusammen und nennt den Paragraphen, entscheiden tut immer ein Mensch, der nicht selbst betroffen ist. Formulare ab Nummer 100 werden zu normalen Anträgen. Aufbewahrung 24 Monate.

**Strafen** (`src/massnahmen.js`): `/verwarnung geben`, `/timeout`, `/kick`, `/bann`, `/timeout-aufheben`, `/entbannen` und `/nachrichten-löschen`, die Strafen alle mit Paragraph und Grund, oder auf der Seite `/strafen` über „Strafe aussprechen“. Es gelten dieselben Discord-Rechte und die Rollen-Reihenfolge. Wer über Rechtsklick auf Discord straft, umgeht Paragraph und Akte.

**Wahlen** (`src/wahlen.js`, Seite `/wahlen`): nur fürs Team. Die Leitung schreibt aus (Knopf „Wahl ausschreiben“ auf der Seite und bei `/wahlen`), danach Kandidatur, Abstimmung und Ergebnis mit Bild in #team-wahlen. Wer wen gewählt hat, wird nie gespeichert, Zwischenstände sieht niemand. Unter drei Stimmen bleibt das Ergebnis geheim. Gleichstand: Stichwahl, danach Los. Höchstens so viele Kandidaturen wie Plätze: Ja oder Nein pro Person.

**Dateien der Entwicklung** (`src/devdateien.js`, Seite `/dateien`, Karten in #dev-dateien): bis 2 GB je Datei in Stücken, zusammen höchstens `DEV_DATEIEN_GB` (Standard 20), 5 GB auf der Platte bleiben immer frei. Jede Datei wird auf Zugänge geprüft (`src/geheimnisse.js`, auch in ZIP, TAR und GZ). Mit Fund ist Teilen gesperrt, bis Lead Developer oder Leitung mit Grund freigeben, nie die eigene Datei (außer Founder und Discord Manager). Nicht im Backup, Ablauf nach 7, 30 oder 90 Tagen. In den Dev-Kanälen löscht der Bot Nachrichten und Anhänge mit eindeutigen Schlüsseln.

Tests für das alles: `node scripts/check-recht.js` (läuft in `check.js` mit).

**Verwarnungen und Team-Akte** (`src/teamakte.js`): Bei `/verwarnung geben` und `/verwarnung team` wählt man den verletzten Paragraphen aus, bei Mitgliedern nur aus dem AyGB. Er steht in DM, Protokoll, Liste und Akte; automatische Verwarnungen setzen ihn selbst. Team-Verwarnungen gibt nur die Leitung, sie zählen getrennt von den Server-Verwarnungen und laufen nicht ab. Die dritte entfernt sofort alle Team-Rollen. Der Bot merkt sich Zeiten im Team samt Rollen und Grund und zeigt das bei jeder Bewerbung (Karte, PDF, Webseite, Panel) als Vorgeschichte, nie im Ticket mit dem Bewerber. Frühere Abschiede liest er einmalig aus #team-updates nach.

## Teamdaten

Stammdaten aller Teammitglieder, damit die Teamliste aktuell ist.

- **Formular** unter `https://deine-adresse/teamdaten`: Anmeldung mit Discord, nur für Mitglieder mit einer Team-Rolle. Discord-Name und Team-Rolle trägt der Bot ein, das Mitglied prüft Vorname, Nachname (optional), Alter, Verfügbarkeit und Sprachen (optional) und bestätigt die Einwilligung.
- Nach einer angenommenen Bewerbung sind die Angaben schon vorausgefüllt und gelten als *noch nicht bestätigt*, bis die Person sie speichert.
- **Vorname als Nickname:** Jedes Teammitglied mit Teamdaten heißt auf dem Server mit Vornamen, auch vor der Bestätigung (dann aus der Bewerbung). Der Bot setzt ihn beim Speichern, bei Rollenänderungen und alle 10 Minuten, ein geänderter Nickname wird also zurückgesetzt. Wer das Team verlässt, bekommt seinen alten Discord-Namen zurück. Den Server-Owner und Rollen über der Bot-Rolle kann Discord nicht umbenennen. Den eigenen Nickname ändern kann niemand (Mitgliedsrechte ohne *Nickname ändern*), nur Moderation und Leitung über *Nicknames verwalten*.
- `/teamdaten anfrage`: postet in #team-news eine Bitte mit Ping an Ayvo Team und Button zum Formular, die Antwort zeigt, wie viele noch fehlen.
- `/teamdaten liste`: alle Teammitglieder mit ihren Angaben, Stand und Status (geprüft, noch nicht bestätigt, fehlt). Nur für dich sichtbar.
- **Team-Panel, Reiter *Teamdaten***: dieselbe Liste als Tabelle. Kennzahlen (im Team, geprüft, nicht bestätigt, fehlt), Filter nach Status und Rolle, Suche über Name, Benutzername, Rolle, Alter, Verfügbarkeit und Sprachen, Sortieren per Klick auf die Spaltenüberschrift. *CSV* lädt alles für Excel herunter, *Erinnern* postet dasselbe wie `/teamdaten anfrage` (zweiter Klick bestätigt, weil es @Ayvo Team pingt).
- Befehle und Reiter nur mit *Rollen verwalten* (Founder, Discord Manager, Management).
- Wer keine Team-Rolle mehr hat oder den Server verlässt, dessen Teamdaten löscht der Bot (beim Abgleich alle 10 Minuten). Gespeichert wird in `data/state.json` auf dem Server.

## Begrüßung und Abschied

Wer dem Server beitritt, bekommt in #kommen-und-gehen eine Karte mit Profilbild, Hinweis auf #regeln und Mitgliedsnummer. Wer geht, bekommt einen kurzen Abschied mit der neuen Mitgliederzahl. Niemand wird dabei gepingt, Bots werden übergangen. Braucht den *Server Members Intent*.

## App und Geräte (Team-Panel, Reiter *App und Geräte*)

Die Ayvo-App und die Ayvo-Geräte melden Live-Daten an den Bot. Das Team (Entwicklung, Founder, Discord Manager) sieht unter `/panel/app`: Live-Nutzer (Meldung in den letzten 5 Minuten), heute aktive Installationen, Versionen im Einsatz, Abstürze, Fehler, KI-Antworten mit Fehlerquote, das letzte Ergebnis des Sicherheitschecks und den Verlauf der letzten 14 Tage. Darunter die **Geräteverwaltung**: Suche nach Seriennummer, Modell oder Version; je Gerät Online-Status, Software-Version, Garantie (Standard 24 Monate ab Anmeldung, änderbar), Notiz und die Befehle **Neustart**, **Software-Update** (optional mit Zielversion) und **Zurücksetzen**. Befehle schicken nur Lead Developer, wer „Rollen verwalten“ hat, Founder und Discord Manager.

**Einrichten:** In der `.env` `APP_API_KEY=` auf einen langen Zufallswert setzen (z.B. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) und denselben Wert in die App bzw. Geräte-Firmware eintragen. Ohne Schlüssel ist die Schnittstelle aus.

**App-Schnittstelle** (für die Entwickler der App). Jede Anfrage mit `Authorization: Bearer <APP_API_KEY>`, POST mit `Content-Type: application/json`:

| Anfrage | Inhalt | Wann |
|---|---|---|
| `POST /api/app/heartbeat` | `{ install, version, platform }` | alle 1–2 Minuten, solange die App offen ist. `install`: zufällige ID (8–64 Zeichen), einmal pro Installation erzeugt. `platform`: ios, android, web, windows, mac, linux, other |
| `POST /api/app/event` | `{ type, ok, version, message }` | `type`: `crash`, `error`, `ai` (jede KI-Antwort, `ok: false` bei Fehler), `security` (Ergebnis des Sicherheitschecks). `message` höchstens 300 Zeichen, **keine** Nutzerdaten, Fragen oder Antworten |
| `POST /api/app/device` | `{ serial, model, version }` | Gerät bei der Einrichtung und danach regelmäßig. Antwort enthält `pending` (Zahl offener Befehle) |
| `GET /api/app/device/<serial>/commands` | | Gerät holt offene Befehle: `{ commands: [{ id, type, version }] }`, `type` ist `restart`, `update` oder `reset`. Jeder Befehl kommt genau einmal |
| `POST /api/app/device/<serial>/commands/<id>` | `{ ok, message, version }` | Gerät meldet das Ergebnis; bei `update` mit der neuen `version` |

## Vorschläge

Wer in #vorschläge schreibt, dessen Nachricht macht der Bot zu einer Karte „Vorschlag #N“ mit Profilbild, Text und den Buttons **Dafür** und **Dagegen** (mit Zahl). Darunter steht der Stand mit Zustimmung in Prozent. Sobald die Leitung einen Status setzt (Angenommen, Abgelehnt ...), ist die Abstimmung beendet: statt Dafür/Dagegen steht dann das Ergebnis auf der Karte.

- Pro Person eine Stimme. Nochmal klicken nimmt sie zurück, die andere Seite wechselt sie.
- Zu jedem Vorschlag öffnet der Bot einen Thread zur Diskussion. Angehängte Bilder landen dort.
- Die ursprüngliche Nachricht löscht der Bot erst, wenn die Karte steht. Nachrichten ohne Text bleiben unverändert.
- Braucht den *Message Content Intent*.

## Team-Updates

Für Founder, Discord Manager und Management (Recht *Rollen verwalten*). Gepostet wird in #team-updates, das alle Mitglieder lesen können.

| Befehl | Was passiert |
|---|---|
| `/teamupdate formular user` | Öffnet ein Formular: letzte Rolle (vorausgewählt, fällt weg), neue Rolle oder *raus aus dem Team*, Grund (Pflicht). Ändert alles auf einmal und postet **Wer, Ausgeführt von, Grund, Letzte Rolle, Neue Rolle** in #team-updates, auch bei Herabstufungen. |
| `/teamupdate vergeben user role [grund]` | Rolle dazu. War die Person noch nicht im Team: **Willkommen im Team**, sonst **Beförderung** bzw. **Neue Rolle**. Alte Rollen bleiben. |
| `/teamupdate entziehen user role [grund]` | Rolle weg. Bleibt danach keine Team-Rolle übrig, kommt der **Abschied aus dem Team**, sonst kein Post. |
| `/teamupdate verlassen user [grund]` | Alle Team-Rollen und *Ayvo Team* weg, Teamdaten gelöscht, **Abschied aus dem Team** mit den bisherigen Rollen und dem Grund. |

Verlässt jemand aus dem Team den Discord-Server, postet der Bot den Abschied von selbst (braucht den *Server Members Intent*). Im Team-Panel gilt dasselbe: Wer dort seine letzte Team-Rolle verliert, bekommt den Abschied.

Vergeben und entziehen lassen sich nur Rollen unterhalb der eigenen höchsten Rolle, Leitungen nur die ihres Teams.

## Emojis

Alle im Logo-Stil: dunkle Kachel, Chrom-Linien-Icon. In Discord als `:name:` nutzbar.

| Zweck | Emojis |
|---|---|
| Marke | `ayvo` |
| Changelog | `ayvo_neu`, `ayvo_verbessert`, `ayvo_behoben`, `ayvo_entfernt`, `ayvo_geaendert`, `ayvo_bug`, `ayvo_version`, `ayvo_update`, `ayvo_beta` |
| Status | `ayvo_info`, `ayvo_warnung`, `ayvo_erfolg`, `ayvo_fehler`, `ayvo_status`, `ayvo_bald` |
| Community | `ayvo_ankuendigung`, `ayvo_regeln`, `ayvo_ticket`, `ayvo_support`, `ayvo_community`, `ayvo_kalender`, `ayvo_link`, `ayvo_pfeil`, `ayvo_sicherheit`, `ayvo_schloss`, `ayvo_dafuer`, `ayvo_dagegen` |
| Smart Home | `ayvo_licht`, `ayvo_wlan`, `ayvo_display`, `ayvo_chip`, `ayvo_mikrofon`, `ayvo_einstellungen`, `ayvo_temperatur`, `ayvo_automation` |

## Grafiken

| Datei | Verwendung |
|---|---|
| `assets/banner.png` | Profil-Banner des Bots (1360×480) |
| `assets/avatar.png` | Avatar des Bots und Server-Icon |
| `assets/emojis/*.png` | Server-Emojis (128×128) |
| `assets/headers/*.png` | Header der Panels und Posts (1200×400) |
| `assets/voice/*.ogg` | Ansagen im Warteraum (Ogg Opus, 48 kHz) |

Der Bot setzt Avatar und Banner selbst. Klappt das nicht (Discord begrenzt Profiländerungen), lade sie unter *Developer Portal > Bot* hoch.

## Entwickeln

**Sprachausgabe (Speech-Hub):** Anwendungen schicken Text an `api.<domain>/v1/speech` und bekommen Ton zurück, mit Haupt- oder Zweitstimme (`src/speech.js`). Eigene Stimmen laufen kostenlos auf dem Server ([stimme/README.md](stimme/README.md)), ElevenLabs ist nur noch eine Option. Teammitglieder nehmen ihre Stimme unter `/stimme` auf der Team-Adresse auf (`src/stimmen.js`): zustimmen, Text vorlesen, übernehmen. Die Aufnahme wird nicht gespeichert, nur das Modell der Stimme. Löschen geht dort jederzeit, und wer das Team oder den Server verlässt, dessen Stimme löscht der Bot. Ändert sich der Text der Zustimmung, `ZUSTIMMUNG.fassung` hochzählen.

**Ayvo Code:** Ayvo AI fürs Programmieren im Terminal, liest und ändert Dateien im Projekt und fragt vorher nach. Installieren mit `npm install -g https://api.<domain>/code/ayvo-code.tgz`, das Paket packt der Bot aus `ayvo-code/` (`src/codepaket.js`). Welches Modell antwortet, steht in der Verwaltung unter KI-Hub bei der Stufe „Ayvo Code“. Anleitung: [ayvo-code/README.md](ayvo-code/README.md)

Wie ein neues Projekt oder eine neue Funktion bei Ayvo aufgebaut wird (Ordner, Ablauf, Prüfung, KI-Hub nutzen): [docs/dev-projekt-aufbauen.md](docs/dev-projekt-aufbauen.md).

## Anpassen

- Rollen, Kanäle, Rechte und Ticket-Kategorien: `src/config.js`
- Texte der Panels: `src/content.js`
- Grafiken neu erzeugen: `npm run assets` (aus `logo.png` und `scripts/build-assets.js`)
- Nach Änderungen: `npm run check` (prüft Konfiguration und Panels ohne Discord), Bot neu starten, danach `/server update` (legt Neues an, löscht nichts; nur Founder und Discord Manager)

## Betrieb

**Auf einen Server hochladen** (z.B. Pterodactyl-Panel per SFTP oder Datei-Manager):
1. Diese Dateien und Ordner hochladen: `package.json`, `package-lock.json`, `src/`, `assets/`, `web/`. Fertig gepackt liegen sie in `ayvo-bot-upload.zip`, das Panel kann es entpacken.
2. Im Panel als Startdatei `src/index.js` eintragen, Node.js 22 oder neuer wählen.
3. `DISCORD_TOKEN` als Variable im Panel setzen oder eine `.env` mit `DISCORD_TOKEN=...` ins Hauptverzeichnis legen.
4. Abhängigkeiten installieren (`npm install --omit=dev`, die meisten Panels machen das beim Start selbst) und starten.

Den Bot nie gleichzeitig lokal und auf dem Server laufen lassen. Lief `/setup` schon lokal, `data/state.json` mit hochladen.

- `data/state.json` speichert IDs, Ticket-Zähler und offene Tickets. Beim Umzug auf einen Server mitnehmen, nicht löschen.
- Intents: Der Bot fragt beim Start ab, welche privilegierten Intents im Developer Portal (unter *Bot*) eingeschaltet sind, und nutzt nur diese. Im Log steht dazu eine Zeile `Intents: …`.
  - *Server Members Intent*: Begrüßung und Abschied, sofortiger Abgleich der Rolle Ayvo Team, vollständige Mitgliederlisten.
  - *Presence Intent*: Online-Status des Co-Founders für seine Website (`GET /v1/public/status`, liefert nur `online`, `idle`, `dnd` oder `offline`). Ohne ihn ist der Status `null`.
  - *Message Content Intent*: Vorschlags-Abstimmungen und Ticket-Verlauf im Panel. ffmpeg braucht er im Betrieb nicht. Im Dauerbetrieb läuft er z.B. mit `pm2` oder als Dienst.

Die Icons basieren auf [Lucide](https://lucide.dev) (ISC-Lizenz).

## Giveaways

Kanal #giveaways (Information, nach `/server update`). Starten dürfen Founder, Discord Manager, Management und Social Media Leitung:

- `/giveaway start preis dauer [gewinner] [beschreibung] [mindestlevel]`: Dauer z.B. `30m`, `2h`, `1d`, `1d12h`, `3 tage` (1 Minute bis 30 Tage). Postet eine Karte mit *Teilnehmen*-Button, Teilnehmerzahl und Endzeit. Nochmal drücken heißt aussteigen.
- Am Ende lost der Bot selbst aus, auch wenn er zwischendurch neu gestartet wurde. Gezogen wird nur, wer noch auf dem Server ist. Die Karte zeigt danach die Gewinner, darunter kommt eine Gratulation mit Erwähnung.
- `/giveaway beenden giveaway`: jetzt auslosen (Auswahlliste der laufenden Giveaways).
- `/giveaway stoppen giveaway`: abbrechen, ohne Auslosung und ohne Gewinner (z.B. bei einem Fehler im Preis).
- `/giveaway nachziehen giveaway [anzahl]`: neue Gewinner ziehen, z.B. wenn sich jemand nicht meldet. Wer schon gewonnen hat, wird nicht nochmal gezogen.
- `mindestlevel` (optional): nur wer mindestens dieses Level hat (XP aus `/level`), darf mitmachen. Die Karte zeigt die Bedingung, wer darunter liegt, bekommt eine Erklärung.
- **Im Team-Panel** unter *Funktionen → Giveaways* (`/panel/giveaways`): neues Giveaway starten (Preis, Dauer, Gewinner, Mindest-Level, Beschreibung) und alle Giveaways mit Teilnehmerzahl und Gewinnern sehen, dazu *Auslosen*, *Stoppen* und *Reroll*. Gleiche Rechte wie beim Befehl.

## Sicherheits-Check

Der Bot prüft das eigene System nach dem Start und dann alle 6 Stunden und postet Neues und Behobenes in #security-news. Den Kanal sehen nur Cyber Security und die Gründer. Bei Stufe *hoch* oder *kritisch* pingt er Security Lead und Cyber Security. Jeder Fund kommt nur einmal. Code: `src/secscan.js`.

- **Pakete:** alle npm-Pakete von Bot, Desktop-App und Ayvo Payment gegen [OSV.dev](https://osv.dev). Dorthin gehen nur Paketname und Version. Dazu die Node-Version.
- **Websites:** alle Adressen aus der `.env` und aus `SECURITY_URLS`: Zertifikat, HTTPS, Schutz-Header und ob Dateien wie `.env` oder `.git` versehentlich öffentlich sind.
- **Einstellungen:** ob Schlüssel in der `.env` lang genug sind. Der Wert steht nie in der Meldung.
- **Discord:** gefährliche Rechte bei @everyone, fremde Rollen mit Administrator, 2FA für die Moderation, versehentlich öffentliche interne Kanäle.
- `/sicherheit prüfen` startet sofort, `/sicherheit offen` zeigt alles, was noch offen ist (Cyber Security und die Gründer).
- Der Check liest nur und ändert nichts. Er findet bekannte Lücken und falsche Einstellungen, keine Denkfehler im eigenen Code. Dafür braucht es weiter Menschen und Code-Reviews.

## Beta-Tester werden

#beta-bewerbung (Kategorie Beta, sehen alle) zeigt nach `/server update` ein Panel mit *Bewerben*-Button. Das Formular fragt nach Setup (Home Assistant, Geräte, Android oder iOS), warum die Person testen will und wie oft sie Zeit hat.

- Die Bewerbung landet in #team-beta-anfragen (Team-Kategorie) mit *Annehmen* und *Ablehnen*. Entscheiden dürfen alle Leitungen (Entwicklung, Support, Moderation, Social Media, Robotik, Cyber Security, Bot & Website), alle mit „Rollen verwalten“ (Founder, Discord Manager, Management, Administratoren) und das Teammitglied, dem die Bewerbung zugeteilt ist.
- Annehmen vergibt die Rolle Beta-Tester (damit sieht die Person #beta-infos und #beta-feedback). Die Person bekommt bei jeder Entscheidung eine Direktnachricht, wie es weitergeht: bei Annahme mit Link zum Beta-Portal, auf der Warteliste mit ihrem Platz, bei Absage ab wann sie sich neu bewerben kann. Ein Grund aus dem Panel steht mit in der Nachricht.
- **Begrenzte Plätze:** Im Panel stellt man ein, wie viele Beta-Tester es geben darf (0 = unbegrenzt). Belegt ist ein Platz durch die Rolle Beta-Tester. Sind alle belegt, setzt *Annehmen* (auch der Knopf in Discord) die Person auf die **Warteliste**. Wird ein Platz frei (Rolle weg oder mehr Plätze), nimmt das Team die Wartenden in ihrer Reihenfolge an. Automatisches Nachrücken gibt es nicht.
- **Zuteilen:** Eine Leitung gibt eine Bewerbung an ein Teammitglied: über die Auswahl an der Karte in #team-beta-anfragen, mit `/beta zuteilen` oder im Panel. Beim Auslosen (`/beta auslosen anzahl:5 an:@…` oder im Panel) lassen sich alle Gezogenen gleich einer Person zuteilen. Sie bekommt eine Direktnachricht, sieht mit `/beta meine` und `/beta ansehen` und im Panel nur ihre eigenen Bewerbungen, nimmt an, lehnt ab und erinnert. Plätze, Auslosen und Zuteilen bleiben bei den Leitungen. Wer das Team verlässt, verliert den Zugriff sofort.
- **Schreiben:** *Schreiben* (Karte, `/beta schreiben` oder Panel) öffnet einen privaten Thread in #support mit dem Bewerber und der zuständigen Person. Wer anfängt, obwohl niemand zuständig ist, wird es. Im Panel steht das Gespräch direkt in der Bewerbung. Es läuft als Ticket der Art `beta` (Verlauf beim Beenden, DM bei neuer Antwort), pingt aber nicht den Support, zählt nicht bei den Tickets und die KI antwortet dort nicht. Bei einem Wechsel der Zuständigen wechselt es mit.
- Unterschriebene Geheimhaltungsvereinbarungen (PDF) und die Demo-Freigaben sehen weiter nur Lead Developer und alle mit „Rollen verwalten“ (`canBetaAdmin`).
- Pro Person ist immer nur eine Bewerbung offen. Nach einer Absage geht es erst nach `APPLY_COOLDOWN_DAYS` Tagen wieder, wer schon Beta-Tester ist, kann sich nicht bewerben. Wer nochmal auf *Bewerben* klickt oder sich ohne Rolle im Beta-Portal anmeldet, sieht den Stand seiner Bewerbung (in Prüfung, Platz auf der Warteliste, abgelehnt bis).
- **Team-Panel, Reiter *Beta*** (`/panel/beta`, Gruppe Funktionen, gleiche Rechte wie oben): Zahlen (offen, Warteliste, angenommen, abgelehnt), belegte und freie Plätze mit Feld für die Zahl der Plätze, alle Bewerbungen mit Filter, Suche und den Angaben aus dem Formular, dazu *Annehmen*, *Warteliste* und *Ablehnen* mit optionalem Grund. Die Karte in #team-beta-anfragen zieht nach. Darunter die Beta-Meldungen aus dem Beta-Portal mit Zahlen je Status, nur zum Lesen (bearbeitet unter Entwicklung, Beta-Feedback). Schnittstelle: `/api/beta/team` (`betaTeamApi` in `src/beta.js`). Bewerbungen von vor diesem Update haben ihre Angaben nur in der Discord-Karte.

## Aufbau des Team-Panels

Links eine Seitenleiste mit allen Bereichen, gruppiert in *Support* (Tickets, Bewerbungen), *Team* (Team, Teamdaten, Updates), *Funktionen* (Giveaways, Entwicklung) und *Moderation* (AutoMod). Jeder sieht nur, wofür er Rechte hat, leere Gruppen werden ausgeblendet. Auf dem Handy gibt es unten eine Leiste wie in einer App: die ersten drei Bereiche, die man sehen darf, und *Menü* für den Rest (öffnet die Seitenleiste). Ein offenes Ticket füllt dort den ganzen Bildschirm, die Knöpfe im Ticket-Kopf wischt man seitlich, die Menüs in Drive, Entwicklung und Beta ebenso. Auf developers. und drive. sitzt das Bereichsmenü hinter dem Hamburger oben links. Auf dem iPhone (als App vom Startbildschirm) reicht die obere Leiste unter Notch und Dynamic Island, die Inhalte bleiben in der sicheren Zone. Jeder Bereich hat einen eigenen Link (`/panel/team`, `/panel/giveaways` …).

## AutoMod im Team-Panel

Unter *Moderation → AutoMod* (`/panel/automod`):

- **Regeln** an- und ausschalten (Beleidigungen, Werbung, Massen-Erwähnungen, Spam, eigene Wörter). Ausgeschaltete Regeln bleiben auch nach `/server update` aus.
- **Gesperrte Wörter** pflegen, ein Wort pro Zeile (`*wort*` sperrt es auch innerhalb anderer Wörter). Daraus macht der Bot die Discord-Regel *Ayvo: Eigene Wörter*; ist die Liste leer, wird sie gelöscht.
- **Letzte Verwarnungen** (bis 100) mit Grund, wer verwarnt hat und Datum; einzelne lassen sich entfernen.

Rechte: Ansehen und Verwarnungen entfernen mit „Mitglieder moderieren“, Regeln und Wörter ändern mit „Server verwalten“.

## Adressen der Website

- `https://team.ayvo-home.eu/` ist direkt das **Team-Panel** (Login mit Discord). Alte Links auf `/panel` gehen weiter.
- `https://ayvo-home.eu/` ist die öffentliche Startseite, dazu `/warteliste`, `/support`, `/impressum`, `/datenschutz` und `/agb`. Aufbau und Gestaltung liegen in `web/site/` (`kopf.html` und `fuss.html` gelten für alle diese Seiten), Bilder in `assets/site/`. Hell und dunkel lässt sich oben umschalten.
- `https://partner.ayvo-home.eu/` ist das Partnerprogramm für Creator (`web/partner.html`, `PARTNER_URL` in der `.env`, ohne Eintrag unter `/partner`). Provision, Rabatt und Laufzeit stehen dort als Text.
- Weitere öffentliche Seiten: `/community` (fester Link zum Discord), `/bewerben` (Formular), `/befehle` (Wer macht was), `/teamdaten`. `/mitmachen` zeigt ebenfalls die Startseite.

## Updates: mehrere Kanäle, KI und Vorlagen

- Im Panel unter *Updates* wählt man die Kanäle (#updates, #ankündigungen, #beta-infos, #allgemein, #team-news). Der Ping auf @Updates geht nur in den ersten.
- **Mit KI ausfüllen:** Notizen, Stichpunkte oder Markdown (auch von einer anderen KI) einfügen, Ayvo AI sortiert sie in Neu, Verbessert, Behoben, Entfernt. Es wird nur das Formular gefüllt, veröffentlicht wird erst per Knopf.
- **Vorlagen:** fertige Changelogs stehen in `vorlagen/updates.json` (kommt per git auf den Server). Im Panel unter *Schneller ausfüllen → Vorlage* laden. Nach dem Veröffentlichen verschwindet die Vorlage aus der Auswahl. Format: `{ "id", "title", "version", "new", "improved", "fixed", "removed" }`, ein Punkt pro Zeile.

## Anti-Raid

Im Panel unter *AutoMod → Anti-Raid*: Kommen mehr als *Beitritte* in *Sekunden* (Standard 10 in 60), schaltet der Bot den Raid-Modus an. Dann meldet er sich in #team-moderation (Ping Moderations-Leitung und Discord Manager), kickt neue Konten unter *Tagen* (Standard 7) mit kurzer DM und pausiert auf Wunsch die Einladungen. Nach 30 Minuten oder per Knopf *Beenden* ist er wieder aus. Braucht den Server Members Intent.

## Rechte im Team-Panel

Unter *Team → Rechte* (`/panel/rechte`, nur Founder und Discord Manager) bekommen einzelne Personen zusätzlich Bereiche frei: Tickets, Bewerbungen (mit Bewerbungs-Tickets und PDFs), Giveaways, AutoMod (ansehen, Verwarnungen entfernen), Updates, Entwicklung. Das ergänzt die Rechte aus Discord-Rollen und nimmt nichts weg. Alle Häkchen weg und speichern entfernt die Freigabe. Wer eine Freigabe hat, kann sich im Panel anmelden, auch ohne Team-Rolle.

**Tickets und Bewerbungen getrennt:** Der Bereich Tickets zeigt nur Support-Tickets (die Zahlen oben auch). Bewerbungs-Tickets stehen unter *Bewerbungen*, darunter die Online-Bewerbungen mit PDF.

Auf dem Handy öffnet der Knopf links oben (drei Striche) die Seitenleiste als Menü.

**Als App installieren (PWA):** Team-Panel, Drive, Entwicklung, Webmail und Beta-Portal lassen sich vom Handy aus auf den Startbildschirm legen (Android/Chrome: Menü, *App installieren*; iPhone/Safari: Teilen, *Zum Home-Bildschirm*). Sie öffnen sich dann ohne Browserleiste mit Ayvo-Symbol. Das Manifest (`/manifest.webmanifest`) baut `src/web.js` je Adresse mit eigenem Namen, die Symbole liegen in `assets/pwa/`. Ohne Netz geht nichts (kein Service Worker, damit nie eine alte Version aus dem Speicher kommt).

## Akten, Anti-Spam und Nachrichten

- **Akten** (Panel, unter Moderation): jede Verwarnung mit fortlaufender Nummer, Grund, wer sie vergeben hat (AutoMod oder Person) und Beweis (Nachrichtentext, Kanal, Treffer). Filter nach Vergeber, nur aktive, Suche. `/verwarnung geben` hat die Option `beweis`.
- **Anti-Spam** (Panel, AutoMod): X Nachrichten in Y Sekunden oder dieselbe Nachricht N-mal in 30 Sekunden: löschen und verwarnen. Team, Tickets und #zählen sind ausgenommen. Braucht den Message Content Intent.
- **Nachrichten** (Founder, Discord Manager, Server verwalten): als Bot in einen Kanal schreiben (Karte oder normal, erwähnt niemanden), Bot-Nachrichten über ihren Link laden und Text ändern, Begrüßung und Fußzeile im Ticket und das KI-Handbuch einstellen. Karten, die `/server update` schreibt, werden dabei wieder überschrieben.

## Drive

**Nur noch lesen:** Der Drive nimmt nichts Neues mehr an. Ansehen, Herunterladen, Freigeben und Löschen geht weiter, im Panel, auf drive. und im Windows-Laufwerk. `DRIVE_WRITE=1` in der `.env` und ein Neustart erlauben das Schreiben wieder; der Rest dieses Abschnitts beschreibt diesen vollen Umfang.

Jede Person im Team hat eigenen Speicher, Standard 5 GB (`DRIVE_DEFAULT_GB`), Founder und Discord Manager stellen ihn pro Person ein. Dateien liegen auf dem Bot-Server unter `data/drive` (nicht im Git, beim Hoster mitsichern). Eine Datei höchstens 2 GB. Dateien über 32 MB lädt das Panel in Stücken hoch (`X-Total`, `X-Offset`, `X-Upload`), weil der nginx des Hosters vor dem Bot nur Anfragen bis etwa 60 MB annimmt (darüber Fehler 413). **Freigeben** erzeugt einen dauerhaften Link `/d/...`, der ohne Anmeldung lädt, bis die Freigabe aufgehoben oder die Datei gelöscht wird. Downloads kommen immer als Anhang, nie im Browser geöffnet.

## Subdomains developers. und drive.

Optional, beide laufen auf demselben Bot. Je Subdomain:
1. DNS: A-Eintrag (oder CNAME) auf denselben Server wie `team.ayvo-home.eu`.
2. Beim Hoster die Domain dem Server zuordnen (wie bei team.).
3. Discord Developer Portal, OAuth2 > Redirects: `https://developers.ayvo-home.eu/auth/callback` bzw. `https://drive.ayvo-home.eu/auth/callback`.
4. `.env`: `DEV_URL=https://developers.ayvo-home.eu`, `DRIVE_URL=https://drive.ayvo-home.eu`, Bot neu starten.

Beide sind eigene Dashboards: nur der eine Bereich, ohne Seitenleiste, oben ein Knopf zurück ins Team-Panel. Erkannt wird das am Anfang der Adresse (`drive.` bzw. `developers.`). Ohne Eintrag erreicht man beides im Panel unter `/panel/entwicklung` und `/panel/drive`.

## AYVO für Windows (desktop/)

Eigene Desktop-App für das Team (Electron). Ein Fenster mit eigener Titelleiste und Seitenleiste:

- **Seitenleiste** mit allen Bereichen, gruppiert wie im Panel (Support, Team, Verwaltung, Funktionen, Moderation). Die App liest die Bereiche aus dem Panel, also sieht jede Person genau das, was sie darf. Neue Bereiche im Panel erscheinen ohne neue Installation. Entwicklung und Drive öffnen ihre eigenen Adressen (developers., drive.) im selben Fenster.
- **Titelleiste**: Zurück, Vor, Neu laden (auch Alt+Pfeil, F5, Maustasten Zurück/Vor), wo man gerade ist, Glocke mit Zähler.
- **Benachrichtigungen** (Windows-Meldung, Liste hinter der Glocke, roter Punkt am Taskleisten-Symbol): neues Ticket, neue Antwort in einem Ticket, das du bearbeitest, neue Bewerbung, neue Entwickler-Aufgabe oder Aufgabe dir zugewiesen, neue Beta-Meldung, neue Mail (Webmail). Die App fragt alle 30 Sekunden `/api/desktop/feed` (`desktopFeed` in `src/web.js`). Antworten in Tickets merkt sich der Bot nur seit dem letzten Neustart.
- **Infobereich**: Schließen lässt AYVO im Hintergrund weiterlaufen (Symbol neben der Uhr), startet mit Windows (abschaltbar).
- **Profil-Menü** (unten links): Drive im Explorer öffnen, Seite im Browser öffnen, Benachrichtigungen und Autostart an/aus, Abmelden, Beenden.
- **Drive im Explorer**: Laufwerk „AYVO Drive“ unter „Dieser PC“ (WebDAV, `src/dav.js`). Beim ersten Mal fragt Windows einmal nach Admin-Rechten, damit Dateien bis 2 GB gehen (sonst 50 MB). Achtung: Der Explorer schickt jede Datei in einem Stück, dort gilt deshalb das Limit des Hosters (etwa 60 MB), bis der Hoster es anhebt (`client_max_body_size`). Größere Dateien übers Panel hochladen.
- Das Panel blendet in der App Kopfzeile, Seitenleiste und Abmelden aus (Erkennung über `AyvoDesktop/` im User-Agent, Klasse `.desktop` in `web/app.css`).

**Installieren:** `AYVO-Setup-1.1.0.exe` starten. Windows warnt bei der unsignierten Datei („Der Computer wurde durch Windows geschützt“): **Weitere Informationen**, dann **Trotzdem ausführen**. Die App startet danach, **Mit Discord anmelden** öffnet den Browser. Eine alte Fassung mit Edge-Verknüpfungen wird dabei entfernt. Deinstallieren unter Einstellungen > Apps > AYVO entfernt auch Laufwerk und Autostart.

**Anmeldung:** Discord im Browser (`/auth/login?ziel=desktop`), danach Einmal-Code an `127.0.0.1`, die App tauscht ihn bei `/api/desktop` gegen einen App-Schlüssel (30 Tage, bei jedem Start und alle 6 Stunden erneuert, auf dem PC mit Windows verschlüsselt) und eine Panel-Sitzung, die sie als Cookie setzt. Der Server prüft die Rolle bei jeder Anfrage. Alle Schlüssel ungültig machen: `SESSION_SECRET` ändern.

**Updates:** Inhalte, Bereiche und Benachrichtigungen kommen vom Server, dafür reicht Push und Bot-Neustart. Nur Änderungen an der App selbst (`desktop/main.js`, `desktop/shell/`) brauchen einen neuen Installer.

**Bauen:** `cd desktop`, `npm install`, `npm run dist` → `desktop/dist/AYVO-Setup-<version>.exe` (nicht im Git). Vorher `version` in `desktop/package.json` erhöhen, dann installiert sich die neue Fassung über die alte. Symbole: `python desktop/build-icons.py`.

**Hausschrift AYVO Standard:** eigene Schrift im Stil des Logos (Großbuchstaben, Ziffern, Umlaute, Satzzeichen; klein Geschriebenes erscheint groß). Sie steckt in der Wortmarke im Panel, auf allen Seiten und in der App. Bauen: `pip install fonttools skia-pathops brotli`, dann `python scripts/build-font.py`; das schreibt `assets/fonts/AYVO-Standard.ttf` (zum Installieren unter Windows: Rechtsklick, Installieren) und `ayvo-standard.woff2` (Web unter `/ayvo-standard.woff2`, Kopie in `desktop/shell/`). Zum Ausprobieren gegen einen anderen Server: `AYVO_BASE=http://... npm start`.

## Beta-Portal (beta.ayvo-home.eu)

Eigene Seite für Beta-Tester, getrennt vom Team-Panel, mit eigenem Discord-Login (Rolle Beta-Tester, die Entwicklung sieht es mit). Tester melden **Fehler oder Ideen** mit Version und Gerät, sehen **ihre Meldungen** mit Status und Antwort der Entwicklung, die **bekannten Fehler** (ohne Namen) und die **Beta-Versionen**: jedes Update, das im Panel unter Updates auch nach #beta-infos geht. Höchstens 10 Meldungen pro Stunde und Person.

Die Entwicklung bearbeitet die Meldungen im Entwickler-Dashboard unter **Beta-Feedback**: Status (Neu, Bestätigt, In Arbeit, Behoben, Abgelehnt), Antwort an den Tester und „Als Aufgabe“. Bestätigt und In Arbeit erscheinen bei allen Testern als bekannter Fehler.

Einrichten wie die anderen Subdomains: DNS-Eintrag `beta`, Domain beim Hoster, OAuth2-Redirect `https://beta.ayvo-home.eu/auth/callback`, in `.env` `BETA_URL=https://beta.ayvo-home.eu`. Ohne Eintrag läuft das Portal unter `/beta`.

## Webmail (email.ayvo-home.eu)

Webmail für das Team im Stil von Gmail (im Team-Panel unter Funktionen, Reiter **Mail**, für alle mit Postfach und für die Admins): Posteingang, Gesendet, Entwürfe, Papierkorb, Lesen, Schreiben, Antworten, Allen antworten, Weiterleiten, Suche, Anhänge herunterladen. Anmeldung mit Discord wie im Team-Panel (nur wer ins Panel darf). Jede Person sieht nur die Postfächer, die ihr zugewiesen sind, ein Postfach kann mehreren Personen gehören (z.B. info@).

**Die Postfächer liegen beim Mail-Anbieter** (zurzeit `plk2.pein-gbr.de`, IMAP und SMTP), nicht auf dem Bot-Server: Ein eigener Mailserver geht auf dem Hosting nicht (Port 25, Reverse-DNS, Spam-Ruf). Der Bot spricht IMAP (`imapflow`) zum Lesen und SMTP (`nodemailer`) zum Senden und legt eine Kopie gesendeter Mails in Gesendet ab. Code: `src/mail.js`, Seite `web/mail.html` und `web/mail.js`.

**Kontakte** (wie bei Teams): Alle aus dem Team, denen eine Adresse zugewiesen ist, mit Bild, Team-Rolle und ihren Adressen (geteilte Postfächer markiert), mit Suche und Knopf zum Schreiben. Im Feld „An“ schlägt der Browser die Team-Adressen vor.

**Neue Mails in der Glocke:** Der Bot schaut jede Minute in den Posteingang jedes Kontos (nur lesend) und meldet neue, ungelesene Mails den zugewiesenen Personen. Nach einem Neustart meldet er nur, was danach ankommt.

**Konten verwalten** (Founder, Discord Manager, Discord-Administratoren): Postfach zuerst beim Anbieter anlegen, dann in der Webmail unter „Konten verwalten“ Adresse, Passwort (und Benutzername, falls nicht die Adresse) eintragen und Personen zuweisen. Beim Speichern meldet sich der Bot einmal beim Mail-Server an, falsche Zugangsdaten werden nicht gespeichert. Admins verwalten nur, fremde Post lesen sie nicht. „Entfernen“ löscht nur Zuweisung und gespeichertes Passwort, nicht das Postfach beim Anbieter.

**Sicherheit:** Passwörter liegen mit `MAIL_SECRET` verschlüsselt (AES-256-GCM) in `data/state.json`, gehen nie an den Browser und landen nie im Log. `MAIL_SECRET` ändern macht alle gespeicherten Passwörter unbrauchbar (dann neu eintragen). Der HTML-Teil einer Mail läuft in einem abgeschotteten Rahmen: keine Skripte, keine Formulare, keine Bilder von außen (Tracking-Pixel), Links öffnen in einem neuen Tab. Höchstens 120 Anfragen pro Minute und 30 gesendete Mails pro Stunde je Person, 20 Empfänger pro Mail.

**Einrichten:**
1. DNS: A-Eintrag der Webmail-Subdomain auf denselben Server wie `team.ayvo-home.eu` (5.175.192.93). **Achtung:** `mail.ayvo-home.eu` und `webmail.ayvo-home.eu` gehören zurzeit dem Mail-Anbieter (82.29.5.5, der MX-Eintrag zeigt auf `mail.ayvo-home.eu`). Wer `mail.` für die Webmail will, stellt zuerst den MX-Eintrag auf `plk2.pein-gbr.de` um (gleicher Server) und biegt erst danach `mail` (A auf 5.175.192.93, AAAA löschen) um; sonst kommt keine Mail mehr an. Deshalb läuft die Webmail auf `email.ayvo-home.eu`.
2. Beim Hoster die Domain dem Server zuordnen (wie bei team.).
3. Discord Developer Portal, OAuth2 > Redirects: `https://email.ayvo-home.eu/auth/callback`.
4. `.env`: `MAIL_URL`, `MAIL_IMAP_HOST`, `MAIL_SMTP_HOST`, `MAIL_SECRET` (siehe `.env.example`), Bot neu starten. Ohne `MAIL_URL` läuft die Webmail unter `/mail`.

Einschränkungen: Schreiben nur als Text (keine Formatierung), Anhänge senden geht noch nicht, eine neue IMAP-Verbindung pro Klick (etwa eine halbe Sekunde).

## Shop (shop.ayvo-home.eu) und Verwaltung (verwaltung.ayvo-home.eu)

Eigenständige Shop-Seite für das Ayvo Display und Zubehör (`web/shop.html`, `shop.css`, `shop.js`, `shop3d.js`), angelehnt an das Repository `ayvohome/ayvo-shop` (Beispielprodukte, Standardversand 4,90 €, frei ab 99 €, Abholung nach Absprache). Dazu der Server-Teil `src/shop.js` und die Verwaltung (`web/verwaltung.html`, `.css`, `.js`). Es ist eine **Vorbestellung**: nichts wird geliefert, bevor es einen Liefertermin gibt.

- **Katalog** liefert der Server (`GET /api/shop/catalog`), nicht mehr `shop.js`. Standardwerte stehen in `src/shop.js`, Änderungen aus der Verwaltung liegen in `data/state.json` unter `shop` (nicht im Repo).
- **3D-Modell** (Konzeptdarstellung, kein Produktfoto): aus Primitiven gebaut, three.js ist eingebaut in `web/shop3d.js` (ca. 570 KB, wird erst geladen, wenn die Fläche fast sichtbar ist). Drei Ansichten zum Wählen (Schräg, Vorne, Seite), die Kamera fährt weich dorthin; Zeigerbewegung neigt leicht, Pfeiltasten wechseln die Ansicht, Plus/Minus zoomen, Null setzt zurück. Kein Ziehen, damit Scrollen auf dem Handy nicht stört. Jede Auswahl (Ausführung, Montage, Kabelabdeckung, beim Set alle Teile) ändert das Modell mit sanftem Übergang. Ohne WebGL oder wenn das Laden scheitert, bleibt die gezeichnete SVG-Darstellung; bei `prefers-reduced-motion` gibt es kein Auto-Schwenken und keine Übergänge. Quelle: `scripts/shop3d.src.js`, neu bauen mit
  `npm i --no-save esbuild three@0.187.0` und `npx esbuild scripts/shop3d.src.js --bundle --minify --format=esm --outfile=web/shop3d.js`.
- **Kasse** in vier Schritten (Adresse, Versandart, Zahlungsart, Prüfen), danach die Bestätigung mit Bestellnummer (`AY-JJJJ-NNNN`). Der Warenkorb liegt im Browser (`localStorage`), aber **der Server rechnet Preise, Versand und Summe selbst** und prüft jede Auswahl und alle Eingaben. Rate-Limit: 5 Bestellungen je 15 Minuten und Adresse. Zahlungsdaten gibt es im Shop nie.
- **Zahlungsarten:** unverbindliche Anfrage und Vorkasse per Überweisung (Bankdaten aus der Verwaltung, erscheinen nur auf der Bestätigung mit Verwendungszweck). „Online bezahlen“ läuft über Mollie (siehe unten) und ist ohne `MOLLIE_API_KEY` „nicht verfügbar“. Mit einer **Noreply-Adresse** (`src/sysmail.js`, `NOREPLY_PASS` in der `.env`, Postfach `noreply@…` beim Mail-Anbieter anlegen, Versand über `MAIL_SMTP_HOST`) geht an die Kundschaft eine Eingangsbestätigung, bei Vorkasse mit Bankdaten. Ohne `NOREPLY_PASS` bleibt das aus. `sendSystemMail({ to, subject, text })` ist für weitere Systemmails gedacht, bisher nutzt es nur der Shop. Bestellungen erscheinen immer in der Verwaltung, das Team meldet sich persönlich.
- **Verwaltung** (`/api/verwaltung`, nur Founder, Co-Founder, Discord Manager und Management, gleiche Prüfung wie der Passwort-Tresor, bei jeder Anfrage serverseitig): Übersicht mit echten Zahlen, Bestellungen mit Status (neu, bezahlt, versendet, storniert), Verlauf und interner Notiz, Produkte und Preise (auch ausblenden), Aufpreise, Versandarten, Zahlungsarten und Bankdaten (IBAN wird geprüft). Login wie im Team-Panel (Discord).
- **Datenschutz:** Bestellungen enthalten Name, Anschrift und E-Mail. Diese Kundendaten liegen verschlüsselt (AES-256-GCM) in `data/state.json`, der Schlüssel ist `SHOP_SECRET`, sonst `VAULT_SECRET` oder `MAIL_SECRET` aus der `.env` (ohne einen davon nimmt der Shop keine Bestellungen an; ältere Klartext-Bestellungen werden beim Start verschlüsselt; Schlüssel ändern macht die Daten unlesbar, Backup von `data/` und `.env` aufbewahren). Artikel, Summen, Status und Notizen bleiben lesbar. Datenschutzerklärung und AGB (`web/datenschutz.html`, `web/agb.html`) vor dem echten Verkauf um den Shop ergänzen und rechtlich prüfen; Preise, Lieferzeit und technische Daten sind vorläufig.

**Mollie (Online-Zahlung):** Der Server legt die Bestellung als „Zahlung offen“ an und erzeugt über die Mollie Payments API (`fetch`, kein SDK) eine Zahlung mit dem serverseitig berechneten Betrag. Der Kunde geht zur Mollie-Kasse und kommt auf `SHOP_URL/?bestellung=…&t=…` zurück, wo der Shop den Status der eigenen Bestellung abfragt („Zahlung wird geprüft“, bezahlt, „nicht abgeschlossen“ mit „Erneut bezahlen“). **Nur der Server setzt auf bezahlt**, und nur nachdem er die Zahlung per ID bei Mollie neu geladen und den Betrag verglichen hat: über den Webhook `POST /api/shop/mollie-webhook` (Mollie sendet nur `id=tr_…`) oder beim Abfragen der Rückkehrseite. Der Schlüssel bleibt auf dem Server (nie im Browser, nie im Log). In der Verwaltung zeigt „Versand und Zahlung“ Schlüssel gesetzt (ja/nein) und Test- oder Livemodus, an jeder Bestellung stehen Zahlungs-ID und Zahlungsstatus. Der Webhook braucht eine öffentlich erreichbare `https`-Adresse (`SHOP_URL`), lokal wird er weggelassen.
1. Konto auf mollie.com anlegen, Profil und Website (shop.ayvo-home.eu) angeben und die Zahlungsmethoden aktivieren.
2. Im Dashboard unter Entwickler > API-Schlüssel den Test-Schlüssel (`test_…`) kopieren und als `MOLLIE_API_KEY` in die `.env` eintragen, `docker compose up -d --build`.
3. Testzahlung: im Shop mit „Online bezahlen“ bestellen und auf der Mollie-Testseite den Status „bezahlt“ wählen. Die Bestellung steht danach in der Verwaltung auf „Bezahlt“.
4. Live: Mollie-Konto vollständig verifizieren, den Live-Schlüssel (`live_…`) eintragen, neu starten.
5. Rechtliches vor dem Live-Gang prüfen lassen: AGB, Widerrufsbelehrung, Datenschutz, Impressum, Preisangaben mit Umsatzsteuer und der Button „Zahlungspflichtig bestellen“ (steht an der Kasse bei Vorkasse und Online-Zahlung).

**Einrichten:**
1. DNS: A-Einträge `shop` und `verwaltung` auf denselben Server wie `team.ayvo-home.eu` (Caddy holt die Zertifikate, beide stehen im `Caddyfile`).
2. `.env`: `SHOP_URL=https://shop.ayvo-home.eu` und `VERWALTUNG_URL=https://verwaltung.ayvo-home.eu`. Ohne die Einträge laufen sie unter `/shop` und `/verwaltung`.
3. Discord Developer Portal, OAuth2: Redirect `https://verwaltung.ayvo-home.eu/auth/callback` hinzufügen (der Shop braucht keinen).
4. Optional: Postfach `noreply@ayvo-home.eu` beim Mail-Anbieter anlegen und `NOREPLY_PASS` in die `.env` eintragen.
5. In der Verwaltung unter „Versand und Zahlung“ die Bankdaten eintragen, sonst ist Vorkasse im Shop nicht wählbar.
6. Auf dem Server: `git pull` und `docker compose up -d --build` in `/opt/ayvo`.

## Glocke: Benachrichtigungen auf allen Team-Seiten

Oben rechts im Team-Panel, auf developers. und drive. und in der Webmail sitzt eine Glocke (`web/notify.js`, Daten aus `/api/feed`). Sie zeigt dasselbe wie die Glocke der Desktop-App (`desktopFeed` in `src/web.js`): neue Tickets, Antworten in deinen Tickets, Bewerbungen, Entwickler-Aufgaben, Beta-Meldungen und neue Mails, jeweils der letzten 7 Tage und nur, was du sehen darfst. Ein Klick öffnet die Stelle, neue Mails direkt in der Webmail. Die Zahl an der Glocke zählt, was seit dem letzten Öffnen dazugekommen ist (merkt sich der Browser). Aktualisiert sich alle 30 Sekunden.

## Vorschläge mit Status

Unter jeder Vorschlagskarte in #vorschläge gibt es den Knopf **Status** (nur Leitung und Management: Lead Developer, „Rollen verwalten“ oder „Server verwalten“). Angenommen und Wird umgesetzt legen einmalig eine Aufgabe im Entwickler-Dashboard an: Ayvo AI fasst den Vorschlag zu Titel, Beschreibung, Priorität und Bereich zusammen, ohne aktiven Anbieter wird der Text übernommen. Die Karte zeigt den Status, im Thread steht ein Hinweis.

## FAQ

#faq (Information) zeigt häufige Fragen und die Voraussetzungen für Bewerbungen. Alter und Anforderungen je Stelle stehen in `src/config.js` unter `APPLY_REQUIREMENTS` und `APPLY_EVERYONE`, danach `/server update`.

## Honeypot #nicht-schreiben

Ein Kanal in der Community mit deutlicher Warnung. Spam-Bots schreiben trotzdem hinein: Der Bot bannt sie sofort, Discord löscht dabei ihre Nachrichten der letzten Stunde auf dem ganzen Server, und #team-moderation bekommt eine Meldung. Das Team (und wer Nachrichten verwalten darf) wird nicht gebannt, die Nachricht wird nur gelöscht. Bannen braucht das Recht „Mitglieder bannen“ für den Bot.

## Passwörter (Team-Panel, Reiter *Passwörter*)

Gemeinsamer Tresor für Zugänge des Teams (Social-Media-Konten, Hoster, Dienste). Sehen und nutzen dürfen ihn nur Founder, Discord Manager und die Rolle Management, geprüft bei jeder Anfrage auf dem Server. Alle Berechtigten sehen alle Einträge.

Ein Eintrag hat Name, Benutzername oder E-Mail, Passwort, Adresse (URL), Notiz und optional eine Kategorie. Das Passwort ist verborgen, bis jemand auf Anzeigen oder Kopieren klickt; angezeigt verschwindet es nach 30 Sekunden wieder. Jedes Anzeigen und Kopieren steht mit Person und Zeit im Verlauf des Eintrags, ebenso Anlegen, Bearbeiten und Passwortänderungen. Der Knopf mit den Pfeilen erzeugt ein sicheres Passwort (20 Zeichen). Beim Bearbeiten bleibt das alte Passwort, wenn das Feld leer bleibt. Löschen fragt nach und ist endgültig.

**Sicherheit:** Passwörter liegen mit `VAULT_SECRET` verschlüsselt (AES-256-GCM) in `data/state.json`. Die Liste geht ohne Passwörter an den Browser, ein Passwort kommt nur einzeln über `POST /api/vault/<id>/reveal` (höchstens 60 Abrufe in 10 Minuten je Person) und landet nie im Log. Ohne `VAULT_SECRET` ist der Reiter aus und sagt das. `VAULT_SECRET` ändern oder verlieren macht alle gespeicherten Passwörter unbrauchbar, also den Wert zusätzlich sicher aufbewahren (nicht im Git).

**Einrichten:** In der `.env` `VAULT_SECRET` setzen (lange Zufallszeichenkette, z.B. `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`), Bot neu starten.

## Rechtliches

Bereich Verwaltung > Rechtliches im Team-Panel: pro Person Verträge, Verschwiegenheitserklärungen, Einverständnis der Eltern und Sonstiges hochladen (PDF, Bild, Word, bis 25 MB). Sehen darf das nur, wer in `LEGAL_IDS` in `src/config.js` steht (Standard: nur der Discord Manager). Die Dateien liegen auf dem Bot-Server unter `data/legal/` und zählen nicht zum Drive-Speicher. Der Filter „Ohne Verschwiegenheit“ zeigt, wem die Erklärung noch fehlt.

## Status-Seite: Messung anstoßen

Gemessen wird bei GitHub (Repository `ayvohome/ayvo-status`), den Takt gibt der Bot: alle 5 Minuten, `src/statusmessung.js`. Dafür in `.env` `STATUS_GITHUB_TOKEN` setzen (Fine-grained Token, nur dieses Repository, Recht „Actions: Read and write“) und den Bot neu starten. Ob es klappt, steht im Protokoll des Bots unter „Status-Messung“. Bleibt der Anstoß aus, misst GitHub nach 7 Minuten allein weiter.

## Anmeldung mit E-Mail, Passwort und Code

Das Team kann sich zusätzlich zu Discord mit E-Mail und Passwort anmelden (`/auth/email`), danach kommt ein Code per Mail. Wer sich mit Discord anmeldet und noch nichts hinterlegt hat, wird direkt danach gefragt (`/konto`, mit „Später“ überspringbar). Ändern und Entfernen geht im Panel unten links unter „E-Mail-Anmeldung“.

- Braucht den Mail-Versand (`NOREPLY_PASS`). Fehlt er, fragt niemand danach, und es bleibt bei Discord.
- Das Konto gehört zu einer Discord-ID. Rechte kommen weiter aus den Rollen, wer das Team verlässt, verliert den Zugang sofort und das Konto wird innerhalb eines Tages gelöscht.
- Passwörter liegen nur als scrypt-Hash in `state.logins`, Codes gelten 10 Minuten und fünf Versuche. Ein neues Passwort beendet alle Sitzungen aus dieser Anmeldung.
- Server-Verwaltung: dasselbe Konto, aber jede Person muss es dort einmal nach einer Discord-Anmeldung freischalten (`serverpanel/mail.js`). Nach einem neuen Passwort verfällt das. Ayvo Payment hat eine eigene Anmeldung. Code: `src/konten.js`, Oberfläche `web/anmelden.*`.

## Panel für Shop, Website und Marketplace (websites.<domain>)

Dazu kommen unter „Weitere Websites“ (`src/weitere.js`): die Texte der Partner-Seite, Meldungen für die Status-Seite (die Messung bei GitHub holt sie unter `/api/site/meldungen` ab) und Hinweise für einzelne Panels (`/api/site/hinweis`, Anzeige in `web/leiste.js`).

Anmeldung mit Discord. Founder, Co-Founder, Discord Manager und Management dürfen alles und geben unter „Zugriff“ andere Personen frei: je Bereich „Ansehen“ oder „Bearbeiten“. Die Person muss auf dem Discord-Server sein, braucht aber keine Rolle im Team. Jede Änderung steht im Protokoll. Code: `src/websites.js`, Oberfläche `web/websites.*`.

- **Shop und Marketplace** laufen in eigenen Containern. Das Panel unterschreibt jede Anfrage (`src/panellink.js`), der geheime Schlüssel liegt nur in `data/websites-schluessel.pem`. Beide brauchen einmal die Zeile `AYVO_PANEL_KEY=…`, die das Panel in der Übersicht zeigt: der Shop in `/opt/ayvo-shop/.env`, der Marketplace in `/opt/ayvo/sites/marketplace.env`. Danach neu starten. Es gilt immer nur ein Schlüssel, ein anderes Panel verliert damit den Zugang.
- **Texte und Rechtstexte** von ayvo-home.eu: `src/seitentexte.js` speichert nur, welcher Textblock ersetzt wird, die Vorlage bleibt in `web/`. Der Container der Startseite holt Änderungen jede Minute über `/api/site/inhalte`.
- Einmalig im Discord Developer Portal unter OAuth2 > Redirects eintragen: `https://websites.<domain>/auth/callback`

## KI-Prüfung vor Verwarnungen

Bevor der Bot automatisch verwarnt (AutoMod-Regel, Anti-Spam, Team ohne Grund markiert), schaut Ayvo AI auf die Nachricht und bis zu 6 Nachrichten davor. An die KI gehen nur die Regel und die Texte, keine Namen oder IDs (Absender nur als „Verfasser“, „Team“ oder „Mitglied“). Hält die KI es für einen Fehlalarm, gibt es keine Verwarnung und keinen Timeout, nur eine Meldung in #team-moderation; das Team kann dann selbst mit `/verwarnung geben` entscheiden. Bei Anti-Spam bleiben die Nachrichten dann stehen. Hat Ayvo AI keinen aktiven Anbieter oder antwortet nicht, verwarnt der Bot mit dem Paragraphen, der zur Regel gehört.

**Paragraph mit Link:** Die KI wählt den passenden Paragraphen aus den Regeln für alle. Eine Nummer, die es dort nicht gibt, zählt nicht. In der Direktnachricht, in der Akte in #team-moderation, bei `/verwarnung liste` und im Team-Panel führt der Paragraph direkt zur Stelle auf gesetz.ayvo-home.eu. Bei `/verwarnung geben` und `/verwarnung team` gilt immer der Paragraph, den das Teammitglied auswählt, die KI ändert daran nichts.
