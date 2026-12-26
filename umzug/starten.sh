#!/usr/bin/env bash
# Startet alles auf dem neuen Server und prüft jede Adresse. Erst ausführen, wenn der Bot auf dem alten Server aus ist.
set -euo pipefail
WURZEL="${WURZEL:-}"; cd "$WURZEL/opt/ayvo"
sag() { printf '\n== %s\n' "$*"; }
stopp() { printf '\nABGEBROCHEN: %s\n' "$*" >&2; exit 1; }
lies() { sed -n "s/^$1=//p" .env | tail -1 | tr -d "\"'\r"; }
DOMAIN="$(lies DOMAIN)"; SCHEME="$(lies CADDY_SCHEME)"
[ "$SCHEME" != http:// ] || [ -n "$(lies TUNNEL_TOKEN)" ] || stopp "TUNNEL_TOKEN fehlt in /opt/ayvo/.env."
echo "Zwei Bots mit demselben Discord-Token antworten doppelt und schreiben getrennte Daten."
read -r -p "Ist auf dem alten Server alles angehalten (sichern.sh --umzug)? Dann ja eingeben: " antwort
[ "$antwort" = ja ] || stopp "Nichts gestartet."

sag "Bauen (dauert einige Minuten)"
mkdir -p sites/_routes serverpanel/data
docker compose build
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile >/dev/null || stopp "Das Caddyfile ist ungültig."
sag "Starten"
mapfile -t DIENSTE < <(docker compose config --services | grep -vx serverpanel)
docker compose up -d "${DIENSTE[@]}"
for _ in $(seq 30); do docker exec ayvo-caddy test -d /etc/caddy/routes 2>/dev/null && break; sleep 2; done
docker compose up -d serverpanel   # baut beim Start die Container der einzelnen Subdomains neu
sag "Container der Subdomains (die Server-Verwaltung baut sie nacheinander)"
mapfile -t SEITEN < <(cat sites/_routes/*.caddy 2>/dev/null | grep -o 'ayvo-site-[a-z0-9-]*' | sort -u)
for s in "${SEITEN[@]}"; do
  da=nein
  for _ in $(seq "${VERSUCHE:-90}"); do [ "$(docker inspect -f '{{.State.Running}}' "$s" 2>/dev/null || true)" = true ] && { da=ja; break; }; sleep 5; done
  [ $da = ja ] && echo "läuft: $s" || echo "FEHLT: $s (Grund: docker logs ayvo-serverpanel, sonst in der Server-Verwaltung unter Domains neu verbinden)"
done

sag "Adressen prüfen (direkt auf diesem Server, unabhängig vom DNS)"
HOSTS=("$DOMAIN"); for n in www team developers drive beta email verwaltung partner demo meet ai api server; do HOSTS+=("$n.$DOMAIN"); done
case ",$(lies COMPOSE_PROFILES)," in *,shop,*) HOSTS+=("shop.$DOMAIN");; esac
case ",$(lies COMPOSE_PROFILES)," in *,payment,*) HOSTS+=("payment.$DOMAIN");; esac
for f in sites/_routes/site-*.caddy; do [ -e "$f" ] && n="$(basename "$f" .caddy)" && HOSTS+=("${n#site-}.$DOMAIN"); done
SCHLECHT=0
for h in "${HOSTS[@]}"; do
  if [ "$SCHEME" = http:// ]; then code="$(curl -s -o /dev/null -m 15 -w '%{http_code}' -H "Host: $h" http://127.0.0.1/ || true)"
  else code="$(curl -sk -o /dev/null -m 15 -w '%{http_code}' --resolve "$h:443:127.0.0.1" "https://$h/" || true)"; fi
  case "$code" in 2*|3*|401|403|404) echo "ok  $code $h";; *) echo "FEHLER $code $h"; SCHLECHT=$((SCHLECHT + 1));; esac
done
sag "Zustand"
docker compose ps --format 'table {{.Name}}\t{{.Status}}'
[ "$SCHLECHT" = 0 ] && echo "Alle Adressen antworten." || { echo "$SCHLECHT Adressen antworten noch nicht. Den alten Server behalten."; exit 1; }
