# Ayvo Payment

Zahlungen, Abos und Rückerstattungen für alle Ayvo-Projekte: Dashboard, Bezahlseite, API, Webhooks und Doku in einem Container, dazu eine eigene PostgreSQL-Datenbank.

| Adresse | Wofür |
| --- | --- |
| `payment.<DOMAIN>` | Dashboard, Bezahlseite |
| `api.payment.<DOMAIN>` | API `/v1` |
| `hooks.payment.<DOMAIN>` | Rückmeldungen von Mollie |
| `docs.payment.<DOMAIN>` | API-Doku |

## Auf dem Server einrichten

1. DNS: Für alle vier Adressen einen A-Eintrag (und AAAA bei IPv6) auf die IP des Servers.
2. `cp payment/.env.example payment/.env` und ausfüllen. Pflicht sind `POSTGRES_PASSWORD`, `DATABASE_URL` (mit demselben Passwort), `ENCRYPTION_KEY`, `DISCORD_CLIENT_ID` und `DISCORD_CLIENT_SECRET` (dieselben Werte wie in `serverpanel/.env`). `OWNER_DISCORD_IDS` sagt, wer als Owner hineindarf. Die Adressen setzt `docker-compose.yml` aus `DOMAIN`.
3. Im Discord Developer Portal unter OAuth2 > Redirects `https://payment.<DOMAIN>/auth/callback` ergänzen.
4. `docker compose --profile payment up -d --build payment`, danach `docker compose up -d --force-recreate caddy`.
5. `https://payment.<DOMAIN>` öffnen und mit Discord anmelden. Weitere Personen gibt man unter Einstellungen > Personen mit ihrer Discord-ID frei. Empfehlung: unter Mein Konto die Zwei-Faktor-Anmeldung einschalten.

Der Container spielt beim Start neue Datenbank-Migrationen ein. Aktualisieren: `git pull`, dann Schritt 4.

## Modi

| Modus | Was passiert |
| --- | --- |
| DEMO | Standard ohne Mollie-Key. Der eingebaute Demo-Anbieter spielt Zahlungen durch, es fließt nie Geld. |
| TEST | Mit geprüftem Mollie-Test-Key. Zahlungen laufen über die Testumgebung von Mollie. |
| LIVE | Echtes Geld. Ein Live-Key schaltet LIVE nie von selbst ein, das gibt ein Owner im Dashboard frei. |

API-Keys gehören fest zu einem Modus. Ein Demo-Key kann keine echte Zahlung auslösen, ein Test-Key gilt nicht in LIVE.

## Mollie verbinden

Test- und Live-Key entweder in `payment/.env` oder im Dashboard eintragen. Im Dashboard eingetragene Schlüssel liegen verschlüsselt in der Datenbank und werden nur noch mit den letzten vier Zeichen angezeigt. Mollie muss `hooks.payment.<DOMAIN>` von außen erreichen.

Die Anbindung ist gegen einen nachgebauten Mollie-Server getestet, noch nicht mit einem echten Konto. Vor LIVE deshalb mit einem Test-Key einmal komplett durchspielen: Zahlung, Abbruch, Rückerstattung, Abo.

## Sicherung

Wichtig sind zwei Dinge, und sie gehören an getrennte Orte:

- **Datenbank**, am besten täglich:
  `docker compose exec -T payment-db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > payment-$(date +%F).dump`
- **`ENCRYPTION_KEY`** aus `payment/.env`, einmalig im Passwort-Manager. Ohne ihn sind gespeicherte Mollie-Keys, Webhook-Geheimnisse und Zwei-Faktor-Anmeldungen verloren.

Zurückspielen: `docker compose exec -T payment-db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < payment-DATUM.dump`. Bitte einmal im Quartal auf einem Testsystem ausprobieren. Eine automatische Sicherung ist nicht eingebaut.

## Entwickeln

```sh
npm ci
cp .env.example .env
npm run db:dev      # Datenbank ohne Docker, Daten in .devdb
npm run db:migrate
npm run dev         # http://localhost:3200
npm test
npm run typecheck && npm run build
```


## Warum so gebaut

- **Eigener Container, eigene Datenbank:** Ein Fehler im Bot trifft keine Zahlungen. Die Datenbank hängt in einem Netz, das nur Payment erreicht.
- **Vertrag zwischen Kern und Oberfläche:** `src/server/contract.ts`. Die Oberfläche spricht nie direkt mit Datenbank oder Mollie.
- **Anmeldung nur mit Discord:** Keine eigenen Passwörter. Gespeichert wird nur die Discord-ID, das Zugriffstoken von Discord wird einmal benutzt und verworfen. Echte Zahlungen freigeben verlangt den Zwei-Faktor-Code oder eine Anmeldung aus den letzten zehn Minuten.
- **Anbieter austauschbar:** Demo und Mollie erfüllen dieselbe Schnittstelle in `src/server/providers`.
- **Status nur vom Anbieter:** Ob bezahlt ist, sagt nie der Browser. Nach einem Mollie-Webhook wird die Zahlung direkt bei Mollie abgefragt.
- **Beträge in Cent** als ganze Zahlen, nie als Kommazahl.
- **Keine Kartendaten:** Karten gibt man bei Mollie ein, hier werden nie Kartennummern gespeichert.
- **Kein Verwahren von Kundengeld:** Auszahlungen laufen zwischen Mollie und dem Kontoinhaber.
