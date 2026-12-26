# Ayvo: Discord-Bot, Team-Panel und Websites

## Design-Vorgaben (gelten für jede Oberfläche in diesem Projekt)

Landingpage, Team-Panel, Drive, Entwicklung, Beta-Portal, Webmail, Shop, Server-Verwaltung und alles Neue.

Arbeite als Senior UI/UX Designer, Creative Director und Lead Frontend Engineer. Nutze bei jeder Frontend-Aufgabe die installierten Design-Skills.

**Prinzipien**
- Keine generischen KI-Layouts, keine austauschbaren Standard-Dashboards.
- Eigene Art Direction je Bereich, aber ein gemeinsames Ayvo-Designsystem: die Sprache der Ayvo-App. Dunkel (Standard) reines Schwarz `#000`, Karten `#161617` ohne Rahmen mit großen Radien, Hauptaktion als Pille in der Vordergrundfarbe, dazu eine helle Ansicht, Pastellfarben mit Bedeutung (darauf immer dunkle Schrift), Text und Zahlen in Figtree, Mono nur für Code und Protokolle. Keine Verläufe, kein Glas. Tokens wie in `web/app.css`.
- Hochwertige Typografie, durchdachte Farbpalette, saubere Abstände, Proportionen und visuelle Hierarchie.
- Hochwertige, sinnvolle Animationen und Mikrointeraktionen, immer mit `prefers-reduced-motion`.
- Voll responsiv: auch bei 375 px Breite nichts seitlich scrollen, Touch-Ziele mindestens 44 px, Eingaben 16 px, Safe Areas (Dynamic Island) beachten.
- Barrierefreiheit (Fokus sichtbar, Tastatur, ARIA, Kontrast) und Performance.
- Stilrichtungen wie Luxury, Swiss, Editorial oder Minimalism nur, wenn sie zum Bereich passen.
- Keine Emojis und keine bunten Unicode-Symbole als Bildchen, nur Inline-SVG-Linien-Icons (Ausnahme: Discord-Kanalnamen und Ticket-Statuspunkte im Discord).

- Ausnahme auf Wunsch des Inhabers: ayvo-home.eu (Start, Warteliste, Support, Rechtliches) und partner.ayvo-home.eu folgen 1 zu 1 eigenen Vorlagen mit blauem Einstieg, Geist-Logo und heller Ansicht. Gestaltung nur in `web/site/`, nicht mit `web/app.css` mischen.
- Gemeinsame Leiste in allen Panels: Geist-Logo mit Pille (Bereich), Gruppen mit Farbpunkt, Linien-Icons, aktiver Eintrag als graue Fläche mit blauem Icon, unten „Hell / Dunkel“. Kommt aus `web/leiste.js` und `web/leiste.css`; Server-Verwaltung und Payment haben eigene Fassungen. Farben nur über Tokens (`--fg`, `--chrome`, `--nav`, …), nie fest, sonst bricht die helle Ansicht.
- Alle übrigen Seiten sprechen diese eine Sprache: Kennzahlen als eine Karte (Zahl über Beschriftung), Listenzeilen mit Pastell-Symbolkachel, grüne Schalter, am Handy eine schwebende runde Leiste und Dialoge als Blatt von unten. Öffentliche Seiten ergänzen das in `web/glass.css` (größere Radien), Ayvo AI in `web/ai.css`, Ayvo Payment in `payment/`.

**Ablauf**
1. Bereich, Zielgruppe und Anforderungen analysieren.
2. Eigenständige visuelle Richtung festlegen.
3. Farben, Typografie, Abstände und Komponenten definieren.
4. Umsetzen.
5. Lokal starten.
6. Im Browser prüfen, auf Desktop und Handy.
7. Schwächen finden und beheben.
8. Erneut prüfen.

Designqualität hat denselben Stellenwert wie funktionierender Code: Arbeit auf dem Niveau professioneller SaaS-Produkte und guter Agentur-Websites.

## Arbeitsweise

- Antworten auf Deutsch. Klare nächste Schritte direkt umsetzen statt nachzufragen, nur echte Entscheidungen fragen.
- Nach jeder Änderung: `node scripts/check.js`, Start-Check `DISCORD_TOKEN=x timeout 20 node src/index.js` (erwartet `TokenInvalid`), `rm -rf data`, gezielt `git add` (nie die PDFs/GIFs im Wurzelordner), Commit auf Deutsch, direkt auf `main` pushen.
- Nie `.env` oder Geheimnisse committen; nie selbst in Discord posten (Team-News und Changelogs sind Vorlagen in `vorlagen/updates.json`).
