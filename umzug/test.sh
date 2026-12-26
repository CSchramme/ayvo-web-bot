#!/usr/bin/env bash
# Selbsttest der Umzugsskripte mit nachgestelltem Docker und Git, ohne echte Daten: bash umzug/test.sh
set -euo pipefail
HIER="$(cd "$(dirname "$0")" && pwd)"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/alt/opt/ayvo/data/drive" "$T/alt/opt/ayvo/data/legal" "$T/alt/opt/ayvo/serverpanel/data" "$T/alt/opt/ayvo/payment" "$T/alt/opt/ayvo/sites/_routes" "$T/alt/opt/ayvo-shop" "$T/alt/opt/ayvo-shop-data" "$T/alt/root" "$T/alt/etc" "$T/alt/vol/ayvo_caddy_data" "$T/alt/vol/ayvo_payment_db" "$T/neu/vol" "$T/neu/opt"
cat > "$T/bin/docker" <<'D'
#!/usr/bin/env bash
echo "docker $*" >> "$LOG"
case "$*" in
  'volume ls -q') ls "$WURZEL/vol";;
  'volume inspect -f '*) echo "$WURZEL/vol/${*: -1}";;
  'volume inspect '*) [ -d "$WURZEL/vol/$3" ];;
  'volume create '*) mkdir "$WURZEL/vol/${*: -1}";;
  'ps -a --format {{.Names}}'|'ps --format {{.Names}}') printf '%s\n' ayvo-bot ayvo-shop ayvo-payment ayvo-payment-db ayvo-caddy;;
  'ps -aq') echo 1;;
  *pg_dump*) echo DUMP;;
  *pg_restore*) cat >/dev/null;;
  *psql*) cat >/dev/null; echo "public.Payment ${ZEILEN:-3}";;
  'compose config --services') printf '%s\n' bot caddy serverpanel cloudflared;;
  'inspect -f {{.State.Running}} '*) echo true;;
esac
D
printf '#!/usr/bin/env bash\necho "git $*" >> "$LOG"\n' > "$T/bin/git"
printf '#!/usr/bin/env bash\nprintf "%%s" "${CODE:-200}"\n' > "$T/bin/curl"
chmod +x "$T"/bin/*; export PATH="$T/bin:$PATH" LOG="$T/log"; : > "$LOG"
A="$T/alt/opt/ayvo"
printf 'DOMAIN=x.eu\nGEHEIM=a|b/c&d$e\nCADDY_BIND=alt' > "$A/.env"; echo '{}' > "$A/data/state.json"; head -c 200000 /dev/urandom > "$A/data/drive/Datei mit Leerzeichen.bin"
echo 'GITHUB_TOKEN=' > "$A/serverpanel/.env"; echo '[]' > "$A/serverpanel/services.json"; echo '{}' > "$A/serverpanel/data/domains.json"; echo P=1 > "$A/payment/.env"; echo S=1 > "$T/alt/opt/ayvo-shop/.env"; echo zert > "$T/alt/vol/ayvo_caddy_data/z"
echo 'reverse_proxy ayvo-site-team:3000' > "$A/sites/_routes/route-team.caddy"
ok() { echo "ok: $1"; }; muss() { "$@" >/dev/null 2>&1 || { echo "FEHLER: $*"; exit 1; }; }; nicht() { ! "$@" >/dev/null 2>&1 || { echo "FEHLER, hätte abbrechen müssen: $*"; exit 1; }; }

export WURZEL="$T/alt"
ZIEL="$T/s1" muss bash "$HIER/sichern.sh"; ! grep -q 'docker stop' "$LOG"; ok "Sicherung im Betrieb hält nichts an"
ZIEL="$T/s2" muss bash "$HIER/sichern.sh" --umzug
[ "$(grep -n 'docker stop -t 30 ayvo-bot' "$LOG" | cut -d: -f1)" -lt "$(grep -n pg_dump "$LOG" | tail -1 | cut -d: -f1)" ]; ok "Umzug: erst anhalten, dann sichern"
[ ! -e "$T/s2/volumes/ayvo_payment_db.tar.gz" ] && [ -s "$T/s2/payment.dump" ]; ok "Datenbank als Dump"
mv "$A/data/state.json" "$T/weg"; ZIEL="$T/s3" nicht bash "$HIER/sichern.sh"; mv "$T/weg" "$A/data/state.json"; ok "fehlende Pflichtdatei bricht ab"

export WURZEL="$T/neu"
cp -r "$T/s2" "$T/kaputt"; echo x >> "$T/kaputt/payment.dump"; nicht bash "$HIER/einspielen.sh" "$T/kaputt"; [ ! -e "$T/neu/opt/ayvo" ]; ok "beschädigte Kopie wird abgelehnt"
mv "$T/neu/vol" "$T/leer"; mkdir "$T/neu/vol"
muss bash "$HIER/einspielen.sh" "$T/s2"
cmp "$A/data/drive/Datei mit Leerzeichen.bin" "$T/neu/opt/ayvo/data/drive/Datei mit Leerzeichen.bin"; cmp "$T/alt/vol/ayvo_caddy_data/z" "$T/neu/vol/ayvo_caddy_data/z"; ok "Daten gleich"
E="$T/neu/opt/ayvo/.env"
grep -qxF 'GEHEIM=a|b/c&d$e' "$E"; grep -qx 'CADDY_BIND=127.0.0.1:' "$E"; [ "$(grep -c ^CADDY_BIND= "$E")" = 1 ]; grep -qx 'COMPOSE_PROFILES=shop,payment,tunnel' "$E"; grep -qx 'PAYMENT_API_URL=https://payment-api.x.eu' "$E"; ok "Einstellungen ergänzt, Geheimnisse unverändert"
nicht bash "$HIER/einspielen.sh" "$T/s2"; ok "überschreibt nichts"
rm -rf "$T/neu/opt" "$T/neu/vol"; mkdir -p "$T/neu/opt" "$T/neu/vol"; ZEILEN=2 nicht bash "$HIER/einspielen.sh" "$T/s2"; ok "fehlende Zeilen in der Datenbank fallen auf"

nicht bash "$HIER/starten.sh" <<< ja; ok "ohne Tunnel-Token startet nichts"
sed -i 's/^TUNNEL_TOKEN=.*/TUNNEL_TOKEN=test/' "$E"
nicht bash "$HIER/starten.sh" <<< nein; muss bash "$HIER/starten.sh" <<< ja; ok "Start nur nach Bestätigung"
CODE=502 nicht bash "$HIER/starten.sh" <<< ja; ok "tote Adresse fällt auf"

# Tägliche Sicherung: einrichten, aufräumen, Fehler
export WURZEL="$T/alt"; B="$T/alt/var/backups/ayvo"; mkdir -p "$B/wichtig" "$T/alt/etc/systemd/system"
printf '#!/usr/bin/env bash\necho "systemctl $*" >> "$LOG"\n' > "$T/bin/systemctl"; chmod +x "$T/bin/systemctl"
for i in $(seq 1 45); do mkdir "$B/$(date -d "-$i day" +%Y%m%d)-033000"; done
: > "$LOG"; muss bash "$HIER/taeglich.sh" --einrichten
grep -q 'enable --now ayvo-sicherung.timer' "$LOG"; ! grep -q 'docker stop' "$LOG"; ok "Zeitplan eingerichtet, nichts angehalten"
[ "$(ls "$B" | grep -cE '^[0-9]{8}-')" = 11 ] && [ -d "$B/wichtig" ] && [ -s "$B/$(ls "$B" | grep -E '^[0-9]{8}-' | tail -1)/SHA256SUMS" ]; ok "7 Tage und 4 Wochen bleiben, Fremdes unberührt"
grep -qE '^\{"at":[0-9]{13},' "$A/data/sicherung.json"; ok "Stand für den Bot geschrieben"
VORHER="$(ls "$B")"; mv "$A/.env" "$T/weg"; nicht bash "$HIER/taeglich.sh"; mv "$T/weg" "$A/.env"; [ "$(ls "$B")" = "$VORHER" ]; ok "Fehler löscht keine alte Sicherung"
echo "umzug ok"
