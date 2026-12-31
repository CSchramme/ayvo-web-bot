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
    # Neue Adressen stehen im Caddyfile. Der Webserver sieht die neue Datei erst nach einem Neustart, vorher wird sie geprüft.
    if ! docker exec ayvo-caddy cat /etc/caddy/Caddyfile 2>/dev/null | cmp -s - Caddyfile; then
      echo "== Webserver kennt neue Adressen, kurzer Neustart"
      if docker compose run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then docker compose up -d --force-recreate --no-deps caddy
      else echo "Das Caddyfile hat einen Fehler. Der Webserver läuft mit den bisherigen Adressen weiter."; fi
    fi
    echo "== Eigene Stimmen (beim ersten Mal dauert das ein paar Minuten)"
    docker compose up -d --build stimme || echo "Der Sprachdienst ließ sich nicht starten. Alles andere läuft weiter, Hilfe: stimme/README.md"
  fi
  echo "== Seiten"
  for _ in $(seq 30); do docker exec ayvo-serverpanel true 2>/dev/null && break; sleep 1; done
  docker exec ayvo-serverpanel node konsole.js "$@"
}
haupt "$@"; exit
