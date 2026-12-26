#!/usr/bin/env bash
# Spielt eine Sicherung von sichern.sh auf dem neuen Server ein und vergleicht jede Datei. Startet weder Bot noch Webseiten.
#   bash einspielen.sh /root/ayvo-umzug-...            mit Cloudflare Tunnel
#   bash einspielen.sh /root/ayvo-umzug-... --direkt   ohne Tunnel, Ports 80 und 443 offen
set -euo pipefail
umask 022
WURZEL="${WURZEL:-}"   # nur für den Selbsttest
sag() { printf '\n== %s\n' "$*"; }
stopp() { printf '\nABGEBROCHEN: %s\n' "$*" >&2; exit 1; }
QUELLE="$(cd "${1:?Bitte den Ordner der Sicherung angeben}" && pwd)"; ART="${2:-}"
AYVO="$WURZEL/opt/ayvo"
[ -n "$WURZEL" ] || [ "$(id -u)" = 0 ] || stopp "Bitte als root ausführen."
docker compose version >/dev/null 2>&1 || stopp "Docker mit Compose fehlt."
for d in ayvo ayvo-shop ayvo-shop-data; do [ ! -e "$WURZEL/opt/$d" ] || stopp "/opt/$d gibt es hier schon. Es wird nichts überschrieben."; done

sag "Prüfsummen vergleichen"
(cd "$QUELLE" && sha256sum --quiet -c SHA256SUMS) || stopp "Die Sicherung ist beim Kopieren beschädigt worden. Bitte noch einmal kopieren."
MODUS="$(cat "$QUELLE/modus.txt")"
[ "$MODUS" = umzug ] || echo "Hinweis: Diese Sicherung entstand im laufenden Betrieb. Für den endgültigen Wechsel eine mit --umzug nehmen."

entpacke() { # Archiv, Zielordner: auspacken und danach jede Datei mit dem Archiv vergleichen
  mkdir -p "$2"
  tar --numeric-owner -xzpf "$1" -C "$2"
  local unterschied; unterschied="$(tar --numeric-owner -dzf "$1" -C "$2" 2>&1 || true)"
  [ -z "$WURZEL" ] || unterschied="$(grep -v 'Mode differs' <<< "$unterschied" || true)"   # Selbsttest unter Windows: dort gibt es keine Linux-Rechte
  [ -z "$unterschied" ] || { head -20 <<< "$unterschied"; stopp "$(basename "$1") stimmt nach dem Auspacken nicht überein."; }
  echo "$(basename "$1"): alle Dateien gleich"
}
sag "Projekte, Einstellungen und Daten"
entpacke "$QUELLE/opt.tar.gz" "${WURZEL:-/}"
[ ! -f "$QUELLE/weitere-ordner.tar.gz" ] || entpacke "$QUELLE/weitere-ordner.tar.gz" "${WURZEL:-/}"

sag "Docker-Volumes"
for f in "$QUELLE"/volumes/*.tar.gz; do
  [ -e "$f" ] || continue
  v="$(basename "$f" .tar.gz)"; marken=()
  ! docker volume inspect "$v" >/dev/null 2>&1 || stopp "Das Volume $v gibt es hier schon."
  case "$v" in ayvo_*) marken=(--label com.docker.compose.project=ayvo --label "com.docker.compose.volume=${v#ayvo_}");; esac
  docker volume create "${marken[@]}" "$v" >/dev/null
  entpacke "$f" "$(docker volume inspect -f '{{.Mountpoint}}' "$v")"
done

sag "Neuesten Stand der Projekte holen"
TOKEN="$(sed -n 's/^GITHUB_TOKEN=//p' "$AYVO/serverpanel/.env" | tail -1 | tr -d "\"' \r")"
if [ -n "$TOKEN" ]; then export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraHeader GIT_CONFIG_VALUE_0="Authorization: Basic $(printf 'x-access-token:%s' "$TOKEN" | base64 -w0)"; fi
export GIT_TERMINAL_PROMPT=0
for d in "$AYVO" "$AYVO/sites/_server" "$AYVO/sites/_payment"; do
  [ -d "$d/.git" ] || continue
  git -C "$d" pull --ff-only || stopp "git pull in $d hat nicht geklappt."
done
unset GIT_CONFIG_COUNT GIT_CONFIG_KEY_0 GIT_CONFIG_VALUE_0

sag "Einstellungen für diesen Server"
ENVDATEI="$AYVO/.env"; cp -p "$ENVDATEI" "$ENVDATEI.vor-umzug"
lies() { sed -n "s/^$1=//p" "$ENVDATEI" | tail -1 | tr -d "\"'\r"; }
setze() { # Name, Wert: vorhandene Zeile ersetzen, sonst anhängen
  local rest; rest="$(grep -v "^$1=" "$ENVDATEI" || true)"
  printf '%s\n%s=%s\n' "$rest" "$1" "$2" > "$ENVDATEI"
}
DOMAIN="$(lies DOMAIN)"; [ -n "$DOMAIN" ] || stopp "DOMAIN fehlt in /opt/ayvo/.env."
PROFILE=()
grep -qx ayvo-shop "$QUELLE/container.txt" && PROFILE+=(shop)
grep -qx ayvo-payment "$QUELLE/container.txt" && PROFILE+=(payment)
grep -qx ayvo-turn "$QUELLE/container.txt" && PROFILE+=(turn)
if [ "$ART" != --direkt ]; then
  PROFILE+=(tunnel)
  setze CADDY_SCHEME http://
  setze CADDY_TRUST '172.16.0.0/12 192.168.0.0/16'
  setze CADDY_BIND 127.0.0.1:
  setze PAYMENT_API_URL "https://payment-api.$DOMAIN"
  setze PAYMENT_HOOKS_URL "https://payment-hooks.$DOMAIN"
  setze PAYMENT_DOCS_URL "https://payment-docs.$DOMAIN"
  [ -n "$(lies TUNNEL_TOKEN)" ] || setze TUNNEL_TOKEN ''
fi
setze COMPOSE_PROFILES "$(IFS=,; echo "${PROFILE[*]-}")"
echo "Teile: ${PROFILE[*]-keine}"

if [ -f "$QUELLE/payment.dump" ]; then
  sag "Datenbank von Payment"
  ! docker volume inspect ayvo_payment_db >/dev/null 2>&1 || stopp "Das Volume ayvo_payment_db gibt es hier schon."
  (cd "$AYVO" && docker compose --profile payment up -d --wait payment-db)
  docker exec -i ayvo-payment-db sh -c 'pg_restore --exit-on-error --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$QUELLE/payment.dump" || stopp "Die Datenbank ließ sich nicht einspielen."
  docker exec -i ayvo-payment-db sh -c 'psql -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" "$POSTGRES_DB"' < "$QUELLE/zaehlen.sql" > /tmp/ayvo-zeilen.txt
  if diff "$QUELLE/payment-zeilen.txt" /tmp/ayvo-zeilen.txt; then echo "Alle Tabellen haben gleich viele Zeilen."
  elif [ "$MODUS" = umzug ]; then stopp "Die Zeilen der Datenbank stimmen nicht überein."
  else echo "Kleine Unterschiede sind möglich, weil die Sicherung im laufenden Betrieb entstand."; fi
fi

printf '\nFERTIG. Alles ist eingespielt, Bot und Webseiten sind noch aus.\n'
[ "$ART" = --direkt ] || echo "Jetzt den Tunnel-Token in /opt/ayvo/.env bei TUNNEL_TOKEN= eintragen (nano /opt/ayvo/.env)."
[ -z "$(lies TURN_EXTERNAL_IP)" ] || echo "TURN_EXTERNAL_IP in /opt/ayvo/.env steht noch auf der alten Adresse: bitte ändern."
echo "Danach: bash /opt/ayvo/umzug/starten.sh"
