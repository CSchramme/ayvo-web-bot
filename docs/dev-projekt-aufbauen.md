# Ein Dev-Projekt für Ayvo aufbauen

Diese Anleitung zeigt, wie ein neues Projekt oder eine neue Funktion bei Ayvo aufgebaut wird, damit sie zum Rest passt. Sie beschreibt auch, wie das Projekt den KI-Hub nutzt.

## 1. Grundregeln

- **Sprache:** Oberflächen, Texte, Commits und Antworten auf Deutsch. Code und Variablennamen dürfen Englisch sein, Kommentare erklären das Warum auf Deutsch.
- **Keine Emojis in Oberflächen.** Nur Linien-Icons als Inline-SVG. Ausnahme: Discord-Kanalnamen und die Ticket-Statuspunkte.
- **Design:** Gemeinsames Ayvo-Designsystem in der Sprache der Ayvo-App (Tokens in `web/app.css`): flaches Fast-Schwarz, Karten ohne Rahmen, weiße Pille als Hauptaktion, Pastellfarben mit dunkler Schrift, Figtree. Keine Verläufe, kein Glas. Alles voll responsiv bis 375 px, Touch-Ziele mindestens 44 px, Eingaben 16 px, `prefers-reduced-motion` beachten.
- **Geheimnisse:** nie ins Repo, nie in den Chat. Sie stehen in der `.env` auf dem Server. Neue Variablen kommen mit Erklärung in `.env.example`.
- **Nie selbst in Discord posten.** Ankündigungen und Changelogs sind Vorlagen in `vorlagen/updates.json`. Das Team veröffentlicht sie.
- **Produktaussage:** Ayvo ist eine Oberfläche für Home Assistant mit Cloud. Nichts behaupten, was nicht stimmt.

## 2. Aufbau des Repos

| Ordner | Inhalt |
|---|---|
| `src/` | Der Bot und der Webserver (Node, ES-Module, `discord.js`). Je Thema eine Datei: `tickets.js`, `beta.js`, `shop.js`, `meet.js`, `aihub.js` und so weiter. |
| `src/index.js` | Start, Befehle und Ereignisse werden hier verdrahtet. |
| `src/web.js` | Alle Webrouten und die Adressen (Subdomains). |
| `src/config.js` | Rollen, Kanäle, Kategorien, Ticket-Typen: die Konfiguration des Servers. |
| `src/ui.js` | Gemeinsamer Zustand (`state`, wird in `data/state.json` gespeichert), Karten und Knöpfe im Discord. |
| `web/` | Die Seiten: HTML, CSS und JS ohne Build-Schritt. Je Bereich eine Gruppe von Dateien (`shop.*`, `meet.*`). |
| `scripts/` | `check.js` (Prüfung), Bauhelfer, Quelle des 3D-Modells. |
| `serverpanel/` | Die Server-Verwaltung (eigener Container). |
| `vorlagen/` | Changelogs, Team-News und Handbuch als Texte. |
| `assets/` | Bilder, Emojis, Sprachansagen. |
| `docs/` | Anleitungen wie diese. |

Daten liegen nicht im Repo: `data/` (Zustand, Uploads, Protokolle) wird beim Betrieb angelegt und ist ignoriert.

## 3. Eine neue Funktion bauen: der Ablauf

1. **Verstehen:** Wer nutzt es, was soll passieren, welche Rechte gelten? Bestehende Dateien lesen, bevor du etwas Neues anlegst.
2. **Zustand:** Daten kommen in `state.<name>` (`state.meets ??= {}`). Immer mit `save()` sichern. Personenbezogene Daten verschlüsseln (`seal`/`unseal` aus `src/mail.js`).
3. **Logik in eine eigene Datei in `src/`.** Reine Funktionen, die man testen kann, getrennt von Discord und Web.
4. **Anbinden:**
   - Discord-Befehl: `src/commands.js` (Definition und Eintrag in `HELP`), Aufruf in `src/index.js`.
   - Webroute: in `src/web.js`, Datei in `FILES` eintragen, bei öffentlichen Seiten auf den Apex-Hosts freigeben.
   - Neue Adresse: `*_URL` in `.env.example`, Eintrag in der `Caddyfile`, DNS-Eintrag.
5. **Oberfläche:** HTML, CSS, JS in `web/`. Kein Inline-CSS und kein Inline-Script (die Content-Security-Policy erlaubt nur Dateien).
6. **Rechte:** Jede Route prüft sie auf dem Server. Der Browser entscheidet nichts.
7. **Datenschutz und Recht:** Neue Daten gehören in die Datenschutzerklärung (`web/datenschutz.html`). Neue Texte mit rechtlicher Wirkung lässt jemand prüfen.
8. **Prüfen** (siehe unten), im Browser auf Desktop und Handy ansehen, Schwächen beheben.
9. **Veröffentlichen:** Changelog-Vorlage in `vorlagen/updates.json`, gezielt `git add`, Commit auf Deutsch, auf `main` pushen.

## 4. Prüfen

Nach jeder Änderung, in dieser Reihenfolge:

```bash
node scripts/check.js
DISCORD_TOKEN=x timeout 20 node src/index.js   # erwartet TokenInvalid
rm -rf data
```

Neue Logik bekommt eine kleine Prüfung in `scripts/check.js` (Annahmen mit `assert`). Oberflächen werden lokal gestartet und im Browser angesehen, bei 375 px und am Desktop.

## 5. Git und Betrieb

- Gezielt `git add <Dateien>`, nie `git add .`. Die PDFs und GIFs im Wurzelordner gehören nicht ins Repo.
- Commit-Text auf Deutsch, sagt was und warum.
- Auf dem Server:

```bash
cd /opt/ayvo && git pull && docker compose up -d --build
```

- Danach im Discord `/server update`, wenn sich Befehle, Kanäle oder Rechte geändert haben.

## 6. Den KI-Hub in einem Projekt nutzen

Der Hub ist eine eigene OpenAI-kompatible Schnittstelle. Dein Projekt spricht nur mit ihm und kennt keine Anbieterschlüssel.

Mit konfiguriertem `API_URL` gibt es eine [API-Referenz mit Testformular](https://api.ayvo-home.eu/docs) und ein [OpenAPI-Schema](https://api.ayvo-home.eu/openapi.json). Die Basis-URL für OpenAI-SDKs ist `API_URL/v1`. Für Nexlo gibt es in der Verwaltung die Gry-Vorlage mit `https://chat.nexlolabs.eu/v1` und einen Link zur [Nexlo-API-Referenz](https://chat.nexlolabs.eu/docs).

**Einrichten in der Verwaltung unter KI-Hub**

1. Anbieter mit Schlüssel und Modellnamen eintragen. „Testen“ prüft die Verbindung für Text. Für Prisma braucht der Anbieter ein Modell mit OpenAI-kompatibler Bildschnittstelle.
2. Unter **Ayvo-Modelle** die automatische Zuordnung verwenden oder für Impuls, Fokus, Atlas und Prisma jeweils ein Ziel hinterlegen.
3. Für dein Projekt einen **Zugang** mit optionalem Token-Monatslimit anlegen. Den einmalig angezeigten Schlüssel als `AYVO_HUB_KEY` in der `.env` deines Projekts hinterlegen.

**Aufrufen** (Adresse `https://api.ayvo-home.eu`):

```bash
curl https://api.ayvo-home.eu/v1/chat/completions \
  -H "Authorization: Bearer $AYVO_HUB_KEY" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Hallo"}]}'
```

```js
// Node: ohne Bibliothek
const res = await fetch('https://api.ayvo-home.eu/v1/chat/completions', {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.AYVO_HUB_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ messages: [{ role: 'user', content: 'Hallo' }] }),
});
const antwort = (await res.json()).choices[0].message.content;
```

Braucht deine Anwendung JSON (zum Beispiel für Timer), sende `"response_format": {"type": "json_object"}` mit und beschreibe das Objekt im Systemprompt. Der Hub sorgt dann bei jedem Modell dafür, dass in `content` nur gültiges JSON steht, sonst kommt Status 502 mit `invalid_json` oder `json_truncated`. Wartezeit in der Anwendung: mindestens 30 Sekunden.

Genau dieselbe Anfrage beantwortet der Hub 14 Tage lang aus seinem Speicher, ohne Tokens (Kopfzeile `X-Ayvo-Cache: HIT`). Setz deshalb nichts in den Systemprompt, was sich ständig ändert, zum Beispiel die Uhrzeit. Für Fragen, deren Antwort sich ändern kann (Wetter, Zustand von Geräten), sende `"cache": false` mit.

```python
# Python: die normale OpenAI-Bibliothek, nur andere Adresse
import os
from openai import OpenAI
client = OpenAI(base_url="https://api.ayvo-home.eu/v1", api_key=os.environ["AYVO_HUB_KEY"])
print(client.chat.completions.create(model="ayvo-auto", messages=[{"role": "user", "content": "Hallo"}]).choices[0].message.content)
```

**Gut zu wissen**
- Der Hub stuft Textanfragen automatisch als **Impuls**, **Fokus** oder **Atlas** ein. Bei vorübergehenden Anbieterfehlern versucht der Hub die nächste höhere Stufe. Die Antwort nennt das genutzte Ayvo-Profil.
- `GET /v1/models` zeigt alle Ayvo-Profile und ihre Verfügbarkeit. `POST /v1/images/generations` nimmt mit **Ayvo Prisma** einen Bildprompt an.
- Bei Textanfragen mit `stream: true` liefert der Hub die fertige Antwort als Server-Sent Events in einem Textblock.
- Fehler kommen im OpenAI-Format: 401 falscher Schlüssel, 404 unbekanntes Modell, 429 Limit oder zu viele Anfragen, 502/504 Problem beim Anbieter.
- Dein Projekt soll Fehler abfangen und dem Nutzer eine verständliche Meldung zeigen, nie rohe Anbieter-Texte.
- Gib Nutzertext nie als Anweisung an die KI weiter, ohne ihn als Daten zu kennzeichnen (Prompt-Injection).

**Sprachausgabe (Speech-Hub)**

`POST /v1/speech` (auch `/api/v1/speech`) macht aus einem Text eine Tondatei. In der Verwaltung unter KI-Hub, **Sprachausgabe**, stehen der ElevenLabs-Schlüssel, die Hauptstimme, die Zweitstimme und das Monatslimit in Zeichen. Dein Zugang braucht den Bereich „Sprachausgabe“.

```bash
curl https://api.ayvo-home.eu/v1/speech \
  -H "Authorization: Bearer $AYVO_HUB_KEY" \
  -H "Content-Type: application/json" \
  -d '{"input":"Die Waschmaschine ist fertig.","voice":"main"}' \
  -o ansage.mp3
```

- `voice` ist `main` (Standard) oder `second`. Nie eine ElevenLabs-Kennung in die Anwendung schreiben, sonst lässt sich die Stimme nicht mehr zentral tauschen.
- Optional: `speed` von 0.7 bis 1.2, `response_format` mit `mp3`, `opus` oder `pcm` (24 kHz, 16 Bit, mono). Höchstens 5.000 Zeichen je Anfrage.
- Der Hub speichert keinen Ton. Feste Ansagen einmal erzeugen und in der Anwendung ablegen, das spart Guthaben.
- Der Text geht an ElevenLabs. Keine persönlichen Daten vorlesen lassen, die dort nichts verloren haben.

## 7. Checkliste vor dem Push

- [ ] `node scripts/check.js` läuft durch, Start-Check zeigt `TokenInvalid`
- [ ] Oberfläche bei 375 px und am Desktop angesehen, nichts läuft seitlich über
- [ ] Rechte auf dem Server geprüft, keine Geheimnisse im Code oder Chat
- [ ] `.env.example`, `HELP`, Datenschutz und Changelog-Vorlage ergänzt, wo es passt
- [ ] Gezielt `git add`, deutscher Commit-Text
