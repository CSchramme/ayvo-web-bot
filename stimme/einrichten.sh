#!/usr/bin/env bash
# Eigene Stimmen einrichten oder erneuern. Auf dem Server als root: bash /opt/ayvo/stimme/einrichten.sh
set -euo pipefail
haupt() { # als Funktion: git pull darf diese Datei ersetzen, während sie läuft
  cd "$(dirname "${BASH_SOURCE[0]}")/.."
  echo "== Neuesten Stand holen"
  git pull --ff-only
  # Eine Stimme zu lernen braucht kurz viel Speicher. Ohne Auslagerung beendet Linux das Programm mittendrin.
  if [ "$(awk '/^SwapTotal/ {print $2}' /proc/meminfo)" -ge 1000000 ]; then echo "== Auslagerungsspeicher ist schon da"
  elif [ -e /swapfile ]; then echo "== /swapfile gibt es schon, ist aber nicht aktiv. Bitte von Hand ansehen."
  elif [ "$(df -Pk / | awk 'NR==2 {print $4}')" -lt 5000000 ]; then echo "== Zu wenig Platz für Auslagerungsspeicher (5 GB frei nötig). Es geht ohne weiter, die Stimme wird dann aus weniger Ton gelernt."
  else
    echo "== 2 GB Auslagerungsspeicher anlegen"
    if (umask 077 && dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none) && mkswap /swapfile >/dev/null && swapon /swapfile; then
      grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
    else rm -f /swapfile; echo "Das ging auf diesem Server nicht. Es geht ohne weiter."; fi
  fi
  echo "== Sprachdienst bauen und starten"
  docker compose up -d --build stimme
  echo "== Warten, bis die Modelle geladen sind (beim ersten Mal ein paar Minuten)"
  for _ in $(seq 120); do
    s="$(docker exec ayvo-stimme node -e "fetch('http://127.0.0.1:3200/status').then((r) => r.json()).then((s) => console.log(s.klonen ? 'bereit' : s.grund), () => {})" 2>/dev/null || true)"
    if [ "$s" = bereit ]; then break; fi
    sleep 5
  done
  if [ "$s" = bereit ]; then echo "Fertig. Aufnehmen geht jetzt auf /stimme."; else echo "Noch nicht bereit: ${s:-keine Antwort}"; fi
  awk '/^(MemTotal|MemAvailable|SwapTotal)/ {printf "%s %d MB\n", $1, $2/1024}' /proc/meminfo
}
haupt "$@"; exit
