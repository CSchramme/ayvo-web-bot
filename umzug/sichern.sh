#!/usr/bin/env bash
# Vollständige Sicherung des Servers in einen Ordner. Anleitung: umzug/README.md
#   bash sichern.sh            Sicherung im laufenden Betrieb, es wird nichts angehalten
#   bash sichern.sh --umzug    letzte Sicherung vor dem Wechsel: hält alles an und lässt es aus
# Der Ordner enthält alle Geheimnisse. Nur direkt von Server zu Server oder auf den eigenen PC kopieren.
set -euo pipefail
umask 077
WURZEL="${WURZEL:-}"   # nur für den Selbsttest
MODUS=laufend; [ "${1:-}" = "--umzug" ] && MODUS=umzug
ZIEL="${ZIEL:-$WURZEL/root/ayvo-umzug-$(date +%Y%m%d-%H%M%S)}"
sag() { printf '\n== %s\n' "$*"; }
stopp() { printf '\nABGEBROCHEN: %s\n' "$*" >&2; exit 1; }
[ -n "$WURZEL" ] || [ "$(id -u)" = 0 ] || stopp "Bitte als root ausführen."
command -v docker >/dev/null || stopp "Docker fehlt."
[ -d "$WURZEL/opt/ayvo" ] || stopp "/opt/ayvo gibt es hier nicht."
[ ! -e "$ZIEL" ] || stopp "$ZIEL gibt es schon."
SACHTE=(); command -v ionice >/dev/null && SACHTE=(ionice -c2 -n7 nice -n10)   # Festplatte des laufenden Servers schonen

# tar meldet 1, wenn sich eine Datei beim Lesen ändert: im laufenden Betrieb normal, nach dem Anhalten ein Fehler
packe() { # Datei, ob Änderungen erlaubt sind, tar-Angaben ...
  local datei="$1" locker="$2" code=0; shift 2
  "${SACHTE[@]}" tar --numeric-owner -czpf "$datei" "$@" || code=$?
  [ "$code" = 0 ] || { [ "$code" = 1 ] && [ "$locker" = ja ]; } || stopp "Packen von $(basename "$datei") ist fehlgeschlagen (Code $code)."
}
LOCKER=ja; [ "$MODUS" = umzug ] && LOCKER=nein

sag "Platz prüfen"
mkdir -p "$ZIEL"
mapfile -t VOLUMES < <(docker volume ls -q)
ORTE=("$WURZEL/opt")
for v in "${VOLUMES[@]}"; do ORTE+=("$(docker volume inspect -f '{{.Mountpoint}}' "$v")"); done
BRAUCHT=$(du -skc "${ORTE[@]}" 2>/dev/null | tail -1 | cut -f1); FREI=$(df -Pk "$ZIEL" | awk 'NR==2 {print $4}')
echo "Daten: $((BRAUCHT / 1024)) MB, frei: $((FREI / 1024)) MB"
[ "$FREI" -gt "$BRAUCHT" ] || stopp "Zu wenig freier Speicher für die Sicherung."

sag "Übersicht schreiben"
echo "$MODUS" > "$ZIEL/modus.txt"
docker ps -a --format '{{.Names}}' | sort > "$ZIEL/container.txt"
{
  date -u; echo; echo "--- Container"; docker ps -a --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Ports}}'
  echo; echo "--- Volumes"; printf '%s\n' "${VOLUMES[@]}"
  echo; echo "--- Ordner in /opt"; du -sh "$WURZEL"/opt/* 2>/dev/null || true
  echo; echo "--- Stand der Projekte"
  for g in "$WURZEL"/opt/*/.git "$WURZEL"/opt/ayvo/sites/*/.git; do
    [ -d "$g" ] || continue
    d="$(dirname "$g")"; echo "$d: $(git -C "$d" log -1 --format='%h %s' 2>/dev/null || echo unbekannt)"; git -C "$d" status --short 2>/dev/null | head -20 || true
  done
  echo; echo "--- Zeitgesteuerte Aufgaben"; crontab -l 2>/dev/null || true; ls "$WURZEL/etc/cron.d" 2>/dev/null || true
  echo; echo "--- Offene Ports"; ss -tulpn 2>/dev/null || true
} > "$ZIEL/uebersicht.txt"

# Ordner außerhalb von /opt, die ein Container benutzt: ebenfalls mitnehmen
EXTRA=()
while read -r quelle; do
  case "$quelle" in ''|/|/opt|/opt/*|/var/run/*|/run/*|/proc*|/sys*|/dev*|/etc/localtime|/etc/timezone|/var/lib/docker*) continue;; esac
  [ -e "$WURZEL$quelle" ] && EXTRA+=("${quelle#/}")
done < <(docker ps -aq | xargs -r docker inspect -f '{{range .Mounts}}{{if eq .Type "bind"}}{{.Source}}{{"\n"}}{{end}}{{end}}' | sort -u)
[ ${#EXTRA[@]} = 0 ] || { printf '%s\n' "${EXTRA[@]}" > "$ZIEL/weitere-ordner.txt"; echo "Weitere Ordner von Containern: ${EXTRA[*]}"; }

if [ "$MODUS" = umzug ]; then
  sag "Alles außer der Datenbank anhalten"
  docker ps --format '{{.Names}}' | grep -vx ayvo-payment-db | xargs -r docker stop -t 30
fi

if grep -qx ayvo-payment-db "$ZIEL/container.txt"; then
  sag "Datenbank von Payment sichern"
  docker start ayvo-payment-db >/dev/null
  for _ in $(seq 30); do docker exec ayvo-payment-db sh -c 'pg_isready -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"' && break; sleep 2; done
  cat > "$ZIEL/zaehlen.sql" <<'SQL'
select table_schema || '.' || table_name || ' ' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
from information_schema.tables where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema') order by 1;
SQL
  docker exec ayvo-payment-db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$ZIEL/payment.dump" || stopp "Die Datenbank ließ sich nicht sichern."
  [ -s "$ZIEL/payment.dump" ] || stopp "Die Sicherung der Datenbank ist leer."
  docker exec -i ayvo-payment-db pg_restore -l < "$ZIEL/payment.dump" >/dev/null || stopp "Die Sicherung der Datenbank ist nicht lesbar."
  docker exec -i ayvo-payment-db sh -c 'psql -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" "$POSTGRES_DB"' < "$ZIEL/zaehlen.sql" > "$ZIEL/payment-zeilen.txt"
  echo "$(wc -l < "$ZIEL/payment-zeilen.txt") Tabellen"
  [ "$MODUS" = laufend ] || docker stop ayvo-payment-db >/dev/null
fi

sag "Projekte, Einstellungen und Daten packen (/opt)"
packe "$ZIEL/opt.tar.gz" "$LOCKER" -C "${WURZEL:-/}" --exclude=opt/containerd --exclude=opt/ayvo/data/hub-antworten --exclude=opt/ayvo/data/devdateien opt
[ ${#EXTRA[@]} = 0 ] || packe "$ZIEL/weitere-ordner.tar.gz" "$LOCKER" -C "${WURZEL:-/}" "${EXTRA[@]}"

sag "Docker-Volumes packen"
mkdir "$ZIEL/volumes"
for v in "${VOLUMES[@]}"; do
  [ "$v" = ayvo_payment_db ] && { echo "$v: liegt als Datenbank-Sicherung bei"; continue; }
  packe "$ZIEL/volumes/$v.tar.gz" "$LOCKER" -C "$(docker volume inspect -f '{{.Mountpoint}}' "$v")" .
  echo "$v"
done

sag "Systemeinstellungen zum Nachsehen packen (werden nicht automatisch eingespielt)"
SYSTEM=(); for p in etc root home var/spool/cron usr/local/bin; do [ -e "$WURZEL/$p" ] && SYSTEM+=("$p"); done
packe "$ZIEL/system.tar.gz" ja -C "${WURZEL:-/}" --exclude='root/ayvo-umzug-*' --exclude=root/messung.log --exclude=root/.cache "${SYSTEM[@]}"

sag "Pflichtteile und Prüfsummen"
tar -tzf "$ZIEL/opt.tar.gz" > "$ZIEL/inhalt.txt"
for p in opt/ayvo/.env opt/ayvo/data/state.json opt/ayvo/serverpanel/.env opt/ayvo/serverpanel/services.json; do grep -qx "$p" "$ZIEL/inhalt.txt" || stopp "$p fehlt in der Sicherung."; done
for p in opt/ayvo/data/drive/ opt/ayvo/data/legal/ opt/ayvo/serverpanel/data/domains.json opt/ayvo/payment/.env opt/ayvo-shop/.env opt/ayvo-shop-data/; do grep -qx "$p" "$ZIEL/inhalt.txt" && echo "dabei: $p" || echo "NICHT vorhanden (nur in Ordnung, wenn ihr das nicht nutzt): $p"; done
(cd "$ZIEL" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
du -sh "$ZIEL"
printf '\nFERTIG: %s\n' "$ZIEL"
if [ "$MODUS" = umzug ]; then
  echo "Auf diesem Server ist jetzt alles angehalten und bleibt aus. Zurück auf den alten Stand: docker start \$(cat $ZIEL/container.txt)"
else echo "Alles läuft weiter. Diese Sicherung schützt vor Datenverlust, für den Wechsel selbst später noch einmal mit --umzug."; fi
