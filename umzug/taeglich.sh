#!/usr/bin/env bash
# Tägliche Sicherung im laufenden Betrieb. Jede ist vollständig und lässt sich mit einspielen.sh zurückspielen.
#   bash taeglich.sh --einrichten   einmal: jede Nacht um 03:30 Uhr sichern und gleich die erste Sicherung machen
#   bash taeglich.sh                jetzt sofort sichern
# Behalten werden die letzten 7 Sicherungen und dahinter je eine pro Woche für 4 Wochen. Aufgeräumt wird erst nach einer gelungenen neuen.
set -euo pipefail
umask 077
WURZEL="${WURZEL:-}"   # nur für den Selbsttest
HIER="$(cd "$(dirname "$0")" && pwd)"; BASIS="$WURZEL/var/backups/ayvo"
[ -n "$WURZEL" ] || [ "$(id -u)" = 0 ] || { echo "Bitte als root ausführen." >&2; exit 1; }

if [ "${1:-}" = --einrichten ]; then
  cat > "$WURZEL/etc/systemd/system/ayvo-sicherung.service" <<UNIT
[Unit]
Description=Ayvo: vollständige Sicherung
Wants=docker.service
After=docker.service

[Service]
Type=oneshot
Environment=HOME=/root
ExecStart=/usr/bin/env bash $HIER/taeglich.sh
UNIT
  cat > "$WURZEL/etc/systemd/system/ayvo-sicherung.timer" <<'UNIT'
[Unit]
Description=Ayvo: Sicherung jede Nacht

[Timer]
OnCalendar=*-*-* 03:30:00 Europe/Berlin
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now ayvo-sicherung.timer
fi

mkdir -p "$BASIS"
exec 9> "$BASIS/.sperre"; if command -v flock >/dev/null; then flock -n 9 || { echo "Es läuft schon eine Sicherung." >&2; exit 1; }; fi
rm -rf "$BASIS"/.unfertig-*   # Reste eines abgebrochenen Laufs
NAME="$(date +%Y%m%d-%H%M%S)"
ZIEL="$BASIS/.unfertig-$NAME" bash "$HIER/sichern.sh" > "$BASIS/letzter-lauf.log" 2>&1 || { tail -5 "$BASIS/letzter-lauf.log" >&2; echo "Sicherung fehlgeschlagen, die alten bleiben erhalten. Protokoll: $BASIS/letzter-lauf.log" >&2; exit 1; }
mv "$BASIS/.unfertig-$NAME" "$BASIS/$NAME"

nr=0; wochen=()
while read -r d; do
  nr=$((nr + 1)); [ "$nr" -gt 7 ] || continue
  w="$(date -d "${d:0:8}" +%G-%V)"
  if [ ${#wochen[@]} -lt 4 ] && [[ " ${wochen[*]-} " != *" $w "* ]]; then wochen+=("$w"); continue; fi
  rm -rf "${BASIS:?}/$d"
done < <(ls -1 "$BASIS" | grep -E '^[0-9]{8}-[0-9]{6}$' | sort -r)

# Der Bot liest diese Datei und warnt in #security-news, wenn die letzte Sicherung zu alt ist
STAND="$WURZEL/opt/ayvo/data/sicherung.json"
printf '{"at":%s000,"name":"%s"}\n' "$(date +%s)" "$NAME" > "$STAND.neu"; chmod 644 "$STAND.neu"; mv "$STAND.neu" "$STAND"
echo "FERTIG: $BASIS/$NAME ($(du -sh "$BASIS/$NAME" | cut -f1))"
echo "Vorhanden: $(ls -1 "$BASIS" | grep -cE '^[0-9]{8}-[0-9]{6}$') Sicherungen, zusammen $(du -sh "$BASIS" | cut -f1), frei: $(df -Ph "$BASIS" | awk 'NR==2 {print $4}')"
