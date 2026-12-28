# Umzug auf einen neuen Server mit Cloudflare Tunnel

Reihenfolge einhalten. Der alte Server wird erst gekündigt, wenn Schritt 7 komplett abgehakt ist.

## 1. Sofort: alten Server sichern

Als root auf dem **alten** Server. Es wird nichts angehalten:

```bash
cd /opt/ayvo && git fetch origin && git show origin/main:umzug/sichern.sh > /root/sichern.sh && bash /root/sichern.sh
```

Am Ende steht der Ordner `/root/ayvo-umzug-...`. Kopiere ihn auf deinen PC. Er enthält alle Passwörter und Schlüssel, also nicht in Discord, Drive oder GitHub legen.

**Was mitkommt:** alles in `/opt` (Bot mit `data/`: Tickets, Warteliste, Drive, Tresor; Shop mit Daten; Payment; Server-Verwaltung mit Domains und Repositories; alle `.env`), die Payment-Datenbank, alle Docker-Volumes, Ordner anderer Container und zum Nachsehen `/etc`, `/root`, `/home` und Zeitpläne.
**Was nicht im Server liegt:** die Postfächer (beim Mail-Anbieter), die Statusseite (GitHub Pages), DNS.
`uebersicht.txt` im Ordner zeigt alles, was auf dem alten Server lief. Steht dort etwas, das nicht zu Ayvo gehört, muss es einzeln umziehen.

## 2. Domain zu Cloudflare holen (noch mit dem alten Server)

1. Bei Cloudflare `ayvo-home.eu` hinzufügen (Free reicht).
2. Beim DNS-Anbieter (pein) die **vollständige Liste aller Einträge** holen und mit dem Import vergleichen. Cloudflare findet nicht jeden Eintrag von selbst. Mindestens:

| Name | Typ | Ziel | Proxy |
|---|---|---|---|
| `@`, `www`, `*` | A | alte Server-IP | Nur DNS (bis Schritt 6) |
| `mail` | A | 82.29.5.5 | **Nur DNS** |
| `@` | MX 10 | mail.ayvo-home.eu | |
| `status` | CNAME | ayvohome.github.io | Nur DNS |
| `_dmarc`, `default._domainkey` | TXT | unverändert übernehmen | |
| `@` | TXT (SPF) | `v=spf1 mx a:plk2.pein-gbr.de ~all` (fehlt bisher, vorher vom Mail-Anbieter bestätigen lassen) | |
| `_imaps._tcp` und weitere SRV | SRV | unverändert übernehmen | |

3. DNSSEC beim alten Anbieter ausschalten, falls aktiv. Dann die Nameserver auf die beiden von Cloudflare ändern.
4. Warten, bis Cloudflare „Aktiv“ meldet. Seiten und Mail laufen dabei normal weiter.
5. SSL/TLS > Edge Certificates: **Always Use HTTPS** einschalten. „Bot Fight Mode“ aus lassen, er blockiert sonst GitHub, Mollie und die KI-Schnittstelle.

## 3. Neuen Server vorbereiten

Debian oder Ubuntu, mindestens so viel Speicher wie bisher. Als root:

```bash
apt-get update && apt-get install -y git curl && curl -fsSL https://get.docker.com | sh
```

**Firewall**, am besten beim Hoster: Eingehend alles sperren, außer

| Port | Wofür |
|---|---|
| 22 TCP | SSH, möglichst nur von euren IPs |
| 3478 UDP und TCP, 49160-49200 UDP | nur mit eigenem TURN-Server für Meet |

80 und 443 bleiben zu, der Tunnel baut die Verbindung von innen auf. Ausgehend braucht der Server 7844 TCP (Tunnel), 443 und 80, 53 (DNS), 993 und 465 (Mail). Für Discord-Sprache (`/protokoll`, Sprach-Support, Meet) kommen dazu: **UDP zu den Ports 19294 bis 19344 und 50000 bis 65535**, für den Test 3478 UDP, und TCP 2053, 2083, 2087, 2096 und 8443.
Merkt sich die Firewall beim Hoster keine Verbindungen (stateless), müssen auch die Antworten herein: eingehend UDP mit diesen **Quellports**. Prüfen mit `bash /opt/ayvo/umzug/udp-test.sh`, das Skript ändert nichts.
Docker umgeht `ufw`. Deshalb bindet die Tunnel-Einstellung 80 und 443 nur an `127.0.0.1`.

**Mail-Anbieter:** die neue Server-IP für 993 und 465 freischalten lassen. Mail geht nicht durch den Tunnel.

## 4. Tunnel anlegen

Cloudflare > Zero Trust > Networks > Tunnels > neuer Tunnel (Cloudflared), Name `ayvo`. Den **Token** kopieren (lange Zeichenkette hinter `--token`), nichts installieren. Noch keine Hostnamen eintragen, sonst wechselt die Adresse sofort.

## 5. Wechsel (ab hier sind die Seiten kurz weg)

1. **Alter Server**, letzte Sicherung. Hält alles an, damit nichts mehr dazukommt:
   ```bash
   cd /opt/ayvo && git fetch origin && git show origin/main:umzug/sichern.sh > /root/sichern.sh && bash /root/sichern.sh --umzug
   ```
2. **Neuer Server**, Sicherung holen (`ORDNER` und `ALTE-IP` ersetzen):
   ```bash
   scp -r root@ALTE-IP:/root/ORDNER /root/
   ```
3. **Neuer Server**, einspielen. Prüft Prüfsummen, jede Datei und die Zeilen jeder Datenbank-Tabelle und überschreibt nichts:
   ```bash
   git clone https://github.com/CSchramme/ayvo-web-bot /root/ayvo-setup && bash /root/ayvo-setup/umzug/einspielen.sh /root/ORDNER
   ```
4. Token eintragen: `nano /opt/ayvo/.env`, Zeile `TUNNEL_TOKEN=`
5. Starten. Baut alles, auch die Container der Subdomains, und prüft jede Adresse auf dem Server:
   ```bash
   bash /opt/ayvo/umzug/starten.sh
   ```

Klappt etwas nicht: auf dem neuen Server `cd /opt/ayvo && docker compose down` (ohne `-v`), auf dem alten den Befehl, den `sichern.sh` am Ende gezeigt hat. Nie beide Bots gleichzeitig laufen lassen.

## 6. Adressen umschalten

1. Im Tunnel unter Hostnamen (Public Hostnames) eintragen, jeweils Dienst `HTTP` und Ziel `caddy:80`: `ayvo-home.eu` und `*.ayvo-home.eu`.
2. Unter DNS die alten A-Einträge `@`, `www` und `*` durch **CNAME** auf `<Tunnel-ID>.cfargotunnel.com` mit Proxy **an** ersetzen. Andere A-Einträge auf die alte IP löschen, sonst gehen sie am Tunnel vorbei.
3. `mail` und `status` bleiben „Nur DNS“.
4. Nur mit TURN: A-Eintrag `turn` auf die neue IP, „Nur DNS“, und in der `.env` `MEET_TURN_URL` auf `turn:turn.ayvo-home.eu:3478?...` sowie `TURN_EXTERNAL_IP` ändern.

**Payment:** Das kostenlose Zertifikat gilt nur für eine Ebene (`*.ayvo-home.eu`). Aus `api.payment.`, `hooks.payment.` und `docs.payment.` werden `payment-api.`, `payment-hooks.` und `payment-docs.`. Angebundene Projekte brauchen die neue API-Adresse. Bei Zahlungen, die vor dem Wechsel begonnen wurden, meldet sich Mollie noch an der alten Adresse: diese im Dashboard nachprüfen.

**Grenze:** Cloudflare Free lässt höchstens 100 MB pro Upload durch und bricht Anfragen ohne Antwort nach etwa 100 Sekunden ab.

## 7. Abhaken, bevor der alte Server weg darf

- [ ] `starten.sh` meldet: Alle Adressen antworten
- [ ] Bot ist online, antwortet im Ticket einmal (nicht doppelt)
- [ ] Anmeldung im Team-Panel, in der Server-Verwaltung und bei Payment
- [ ] Zahl der Wartelisten-Einträge wie vorher, Drive-Datei lässt sich laden, Tresor öffnet sich
- [ ] Shop zeigt Produkte und alte Bestellungen, Payment zeigt alte Zahlungen
- [ ] Webmail öffnet, Testmail geht raus und kommt an
- [ ] Server-Verwaltung > Domains: alle erreichbar, ein Update läuft durch
- [ ] KI-Hub antwortet, Watch und Statusseite öffnen
- [ ] `uebersicht.txt` durchgesehen: keine fremden Dienste oder Zeitpläne vergessen
- [ ] Neue tägliche Sicherung eingerichtet, die letzte Sicherung liegt zusätzlich außerhalb des Servers

Danach alten Server noch eine Woche ausgeschaltet behalten. Beim Kündigen die Daten dort löschen lassen.

## Tägliche Sicherung

Einmal einrichten, sichert danach jede Nacht um 03:30 Uhr und jetzt gleich das erste Mal. Es wird nichts angehalten:

```bash
cd /opt/ayvo && git pull --ff-only && bash umzug/taeglich.sh --einrichten
```

Die Sicherungen liegen in `/var/backups/ayvo`: die letzten 7 und dahinter je eine pro Woche für 4 Wochen. Ist die letzte älter als 36 Stunden, warnt der Bot in #security-news.
Zurückspielen auf einem leeren Server: `bash einspielen.sh <Ordner>`, wie beim Umzug. Zusätzlich gehört regelmäßig eine Kopie **außerhalb** des Servers abgelegt: Fällt er aus, sind sonst auch die Sicherungen weg.
