# Ayvo Code

Ayvo AI fürs Programmieren im Terminal. Liest das Projekt, ändert Dateien, führt Befehle aus und sucht im Internet. Vor jeder Änderung, jedem Befehl und jeder Suche fragt es nach.

## Installieren

Braucht [Node.js](https://nodejs.org) ab Version 20. Windows, macOS und Linux:

```
npm install -g https://api.ayvo-home.eu/code/ayvo-code.tgz
```

Derselbe Befehl aktualisiert es auch. Danach in einen Projektordner wechseln und `ayvo-code` starten.

## Anmelden

Beim ersten Start fragt Ayvo Code nach einem Hub-Zugang. Das Management legt ihn in der Verwaltung an: KI-Hub, Zugänge für Anwendungen, Bereich „KI“. Am besten ein Zugang je Person mit Monatslimit, dann lässt er sich einzeln sperren. Er liegt danach in `~/.ayvo-code/config.json`.

## Was wohin geht

- Was Ayvo Code liest, geht über den KI-Hub an den KI-Anbieter, der in der Verwaltung für die Stufe „Ayvo Code“ eingestellt ist.
- Dateien mit Zugangsdaten (`.env`, Schlüssel und Ähnliches) liest es nur nach einem Ja. Die Suche lässt sie aus.
- Bei einer Internetsuche geht nur der angezeigte Suchbegriff hinaus, über den KI-Hub an den Suchanbieter.
- Lesen und Ändern geht nur im Projektordner. Ein freigegebener Befehl läuft dagegen mit deinen Rechten und kann mehr, lies ihn vorher.
- `/zurueck` nimmt die letzte Änderung an einer Datei zurück. Was ein Befehl geändert hat, nicht.

## Modelle

Candy Ai kann keine Werkzeuge aufrufen und fällt deshalb weg. Groq, Claude, Gemini und ChatGPT gehen. Der kostenlose Tarif von Groq erlaubt nur wenige Tausend Tokens pro Minute, damit gehen kleine Aufgaben mit Pausen. Für ernsthafte Arbeit braucht es einen bezahlten Zugang.

## Regeln fürs Projekt

Steht im Projektordner eine `AYVO.md`, hält sich Ayvo Code daran. Sonst liest es `AGENTS.md` oder `CLAUDE.md`.
