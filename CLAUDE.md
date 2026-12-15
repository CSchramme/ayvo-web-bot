# Ayvo: Discord-Bot, Team-Panel und Websites

## Design-Vorgaben (gelten für jede Oberfläche in diesem Projekt)

Landingpage, Team-Panel, Drive, Entwicklung, Beta-Portal, Webmail, Shop, Server-Verwaltung und alles Neue.

Arbeite als Senior UI/UX Designer, Creative Director und Lead Frontend Engineer. Nutze bei jeder Frontend-Aufgabe die installierten Design-Skills.

**Prinzipien**
- Keine generischen KI-Layouts, keine austauschbaren Standard-Dashboards.
- Eigene Art Direction je Bereich, aber ein gemeinsames Ayvo-Designsystem: dunkel (Graphit, `#050506`), Chrom-Verlauf für Wordmark und Hauptaktionen, Hausschrift `AYVO Standard` nur für die Wordmark, Text in Segoe UI Variable bzw. Systemschrift, Daten in Mono mit Tabellenziffern. Tokens wie in `web/app.css`.
- Hochwertige Typografie, durchdachte Farbpalette, saubere Abstände, Proportionen und visuelle Hierarchie.
- Hochwertige, sinnvolle Animationen und Mikrointeraktionen, immer mit `prefers-reduced-motion`.
- Voll responsiv: auch bei 375 px Breite nichts seitlich scrollen, Touch-Ziele mindestens 44 px, Eingaben 16 px, Safe Areas (Dynamic Island) beachten.
- Barrierefreiheit (Fokus sichtbar, Tastatur, ARIA, Kontrast) und Performance.
- Stilrichtungen wie Luxury, Swiss, Editorial oder Minimalism nur, wenn sie zum Bereich passen.
- Keine Emojis und keine bunten Unicode-Symbole als Bildchen, nur Inline-SVG-Linien-Icons (Ausnahme: Discord-Kanalnamen und Ticket-Statuspunkte im Discord).

- Öffentliche Seiten (Startseite, Warteliste, Rechtsseiten, Shop) sprechen die Sprache der Ayvo-App (Liquid Glass, siehe `web/glass.css`, Vorlage `Ayvo-Pro-Max-Demo.html`): Eckenlichter Blau und Violett auf `#050507`, Glasflächen mit feiner Kante und heller Oberkante, große Radien, Pillen als Knöpfe, aktive Kacheln hell mit dunkler Schrift, Systemschrift. Team-Panel und Verwaltung bleiben im ruhigen Leitstand-Look (`web/app.css`).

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
