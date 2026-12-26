#!/usr/bin/env bash
# Alles auf dem Server aktualisieren, ohne Browser. Auf dem Server als root:
#   bash /opt/ayvo/aktualisieren.sh            Bot, Server-Verwaltung und alle Seiten mit eigenem Repository
#   bash /opt/ayvo/aktualisieren.sh team ai    nur diese Seiten
# Shop und Payment nur mit Namen: bash /opt/ayvo/aktualisieren.sh shop
set -euo pipefail
haupt() { # als Funktion: git pull darf diese Datei ersetzen, während sie läuft
  cd "$(dirname "${BASH_SOURCE[0]}")"
  if [ $# = 0 ]; then
    echo "== Neuesten Stand holen"
    git pull --ff-only
    if [ -d sites/_server/.git ]; then git -C sites/_server pull --ff-only; fi
    echo "== Bot und Server-Verwaltung bauen"
    docker compose up -d --build bot serverpanel
  fi
  echo "== Seiten"
  for _ in $(seq 30); do docker exec ayvo-serverpanel true 2>/dev/null && break; sleep 1; done
  docker exec ayvo-serverpanel node konsole.js "$@"
}
haupt "$@"; exit
