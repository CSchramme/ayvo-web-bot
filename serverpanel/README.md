# Ayvo auf einem Server (mit Server-Verwaltung)

Alles läuft in Docker auf einem Server: **Bot und Team-Panel**, die **Server-Verwaltung** (`server.<DOMAIN>`) und **Caddy** als Webserver mit
automatischem HTTPS. Caddy hat keine Größenbegrenzung für Uploads, der Fehler 413 beim Drive entfällt damit.

## Einmal einrichten

1. Server mit Docker (Ubuntu/Debian: `curl -fsSL https://get.docker.com | sh`), Ports 80 und 443 offen.
2. DNS: Diese Adressen zeigen mit einem A-Eintrag auf die IP des Servers: `DOMAIN`, `www`, `team`, `developers`, `drive`, `beta`, `email`, `server`.
   Die Mail-Einträge (MX, SPF, DKIM) beim Mail-Anbieter bleiben unverändert.
3. Projekt holen: `git clone <Repo> /opt/ayvo && cd /opt/ayvo` (der Pfad `/opt/ayvo` muss genau so heißen, die Verwaltung braucht ihn für Updates)
4. **`.env`** (Bot) vom alten Server hierher kopieren und zwei Dinge ergänzen: `DOMAIN=ayvo-home.eu` und `SESSION_SECRET=` (langer Zufallswert, sonst
   werden bei jedem Neustart alle abgemeldet). `PUBLIC_URL`, `DEV_URL`, `DRIVE_URL` usw. bleiben wie bisher.
5. **`data/`** vom alten Server nach `/opt/ayvo/data` kopieren (enthält Tickets, Drive-Dateien, Passwort-Tresor). Der Bot sollte vorher auf dem alten Server gestoppt sein.
6. `cp serverpanel/.env.example serverpanel/.env` und ausfüllen (`ADMIN_IDS` = Discord-IDs der Leitung). Im Discord Developer Portal unter OAuth2 > Redirects
   `https://server.<DOMAIN>/callback` ergänzen.
7. `cp serverpanel/services.example.json serverpanel/services.json` (die Liste der Container, die die Verwaltung steuern darf).
8. `docker compose up -d --build`

Danach ist `https://server.<DOMAIN>` die Verwaltung: Zustand, Speicher und CPU je Container, **Logs, Neustart, Start, Stopp und Update**
(`git pull` und neu bauen, so wie in `services.json` eingetragen).

## GitHub verbinden

In `serverpanel/services.json` steht beim Container `"github": { "repo": "CSchramme/ayvo-web-bot", "branch": "main" }`. Der Reiter **GitHub** zeigt dann den Stand
auf dem Server gegen den neuesten Commit auf GitHub, wie viele Änderungen fehlen, und mit **Jetzt aktualisieren** holt und baut die Verwaltung den neuesten Stand.
Private Repositories: in `serverpanel/.env` `GITHUB_TOKEN` setzen (ein Token nur mit Lesezugriff auf dieses Repository).

**Automatisch bei jedem Push:** In `serverpanel/.env` `GITHUB_WEBHOOK_SECRET` auf einen langen Zufallswert setzen und die Verwaltung neu starten. Bei GitHub unter
*Settings > Webhooks > Add webhook*: Adresse `https://server.<DOMAIN>/hook/github`, Typ `application/json`, dasselbe Geheimnis, nur das Ereignis *push*. Danach
aktualisiert sich der Server nach jedem Push auf den eingetragenen Zweig selbst. Ohne gültige Signatur lehnt die Verwaltung die Anfrage ab.

## Sicherheit

- Anmeldung nur mit Discord und nur für `ADMIN_IDS`. Jede Aktion steht mit Person und Zeit im Log (`docker logs ayvo-serverpanel`).
- Steuerbar ist nur, was in `services.json` steht. Löschen, Terminal im Container und Images sind bewusst nicht dabei.
- Der Docker-Zugriff der Verwaltung ist so mächtig wie Root auf dem Server. `ADMIN_IDS` klein halten, Discord-Konten mit 2FA.
- Das Update der Verwaltung selbst geht per SSH: `cd /opt/ayvo && git pull && docker compose up -d --build serverpanel`.

## Mail

Die Postfächer liegen beim Mail-Anbieter, nur die Webmail-Oberfläche läuft im Bot. Ein eigener Mail-Server (Docker) ist nicht Teil davon. Soll einer dazu,
wird er in `docker-compose.yml` und `services.json` eingetragen, dann steuert ihn die Verwaltung wie die anderen.

## Shop als eigener Container, mit Zugriff für eine Person

Der Shop (Repository `ayvohome/ayvo-shop`) läuft in einem eigenen Container `ayvo-shop` auf `store.<domain>`, getrennt vom Bot. Einrichten auf dem Server:

```bash
git clone https://github.com/ayvohome/ayvo-shop /opt/ayvo-shop
cp /opt/ayvo-shop/.env.example /opt/ayvo-shop/.env   # Werte eintragen
cd /opt/ayvo && docker compose --profile shop up -d --build shop
```

In `serverpanel/services.json` steht dann der Eintrag `ayvo-shop` (Vorlage in `services.example.json`): Mit `"users": ["<Discord-ID>"]` dürfen genau diese Personen den Shop-Container in der Verwaltung sehen, starten, stoppen, Logs lesen und per GitHub aktualisieren, aber **keine anderen Container**. Die Leitung (`ADMIN_IDS`) sieht alles. Die Person meldet sich mit Discord an, auch ohne in `ADMIN_IDS` zu stehen. Für automatische Updates bei jedem Push im Shop-Repository dort denselben Webhook eintragen wie beim Bot (`/hook/github`, gleiches Geheimnis).

## Repository im Browser ändern

Im Reiter **GitHub** gibt es die Karte **Repository ändern** (nur für die Leitung, nicht für freigegebene Einzelpersonen). Dort trägst du Besitzer/Name (oder die GitHub-Adresse) und den Branch ein. Beim Speichern stellt die Verwaltung auch den Projektordner (`dir`) um: `git remote set-url`, `git fetch` und `git checkout -f -B <Branch> origin/<Branch>`. Änderungen an versionierten Dateien in diesem Ordner gehen dabei verloren, nicht versionierte Dateien wie `.env` bleiben. Klappt das nicht, wird nichts gespeichert. Die Einstellung steht in `serverpanel/data/github.json` und gilt vor `services.json`, auch nach einem Neustart. Private Repositories brauchen `GITHUB_TOKEN`.

