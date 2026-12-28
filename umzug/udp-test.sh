#!/usr/bin/env bash
# Kommt UDP durch? Discord-Sprache (/protokoll, Sprach-Support, Meet) braucht das. Ändert nichts, liest nur. Als root auf dem Server:
#   bash /opt/ayvo/umzug/udp-test.sh
set -u
# STUN-Anfrage: 20 Byte hin, mindestens 20 Byte zurück. 19302 liegt im Bereich, den auch Discords Sprach-Server nutzen.
ZIELE="stun.cloudflare.com:3478 stun.l.google.com:19302"

vom_server() { # $1 = Host, $2 = Port
  local n
  for _ in 1 2 3; do
    n=$( { exec 3<>"/dev/udp/$1/$2" && printf '\x00\x01\x00\x00\x21\x12\xa4\x42ayvo-udptest' >&3 && timeout 2 dd bs=512 count=1 <&3 | wc -c; } 2>/dev/null )
    [ "${n:-0}" -ge 20 ] && return 0
  done
  return 1
}
aus_docker() {
  docker exec ayvo-bot node -e 'import("/app/src/sprachnetz.js").then((m) => m.udpWorks({ host: process.argv[1], port: +process.argv[2] })).then((ok) => process.exit(ok ? 0 : 1), () => process.exit(2))' "$1" "$2" >/dev/null 2>&1
}

server=0; docker=0; anzahl=0; fehlt=0
echo "== UDP-Test"
for z in $ZIELE; do
  anzahl=$((anzahl + 1)); host=${z%:*}; port=${z#*:}
  if vom_server "$host" "$port"; then a=ja; server=$((server + 1)); else a=NEIN; fi
  aus_docker "$host" "$port"; case $? in 0) b=ja; docker=$((docker + 1)) ;; 1) b=NEIN ;; *) b="nicht prüfbar"; fehlt=1 ;; esac
  echo "Port $port: vom Server $a, aus dem Bot-Container $b"
done

echo "== Firewall auf dem Server"
regeln=$( {
  command -v ufw >/dev/null && ufw status verbose | grep -iE '^(Status|Default)'
  command -v iptables >/dev/null && iptables -S | grep -E '^-P (OUTPUT|INPUT|FORWARD) DROP|^-A (OUTPUT|DOCKER-USER) .*(DROP|REJECT)|^-A .*-p udp .*(DROP|REJECT)'
  command -v nft >/dev/null && nft list ruleset | grep -E 'hook (output|input|forward).*policy drop|udp .*(drop|reject)'
} 2>/dev/null )
echo "${regeln:-keine sperrenden Regeln gefunden}"
echo "== Server: $(cat /sys/class/dmi/id/sys_vendor /sys/class/dmi/id/product_name 2>/dev/null | tr '\n' ' ')"

echo "== Ergebnis"
if [ $docker = $anzahl ]; then echo "UDP funktioniert auch im Bot. Bitte /protokoll start noch einmal versuchen."
elif [ $server = $anzahl ] && [ $fehlt = 1 ]; then echo "Der Server selbst kommt durch, der Bot-Container ließ sich nicht prüfen. Läuft ayvo-bot mit dem neuesten Stand?"
elif [ $server = $anzahl ]; then echo "Der Server selbst kommt durch, der Bot-Container nicht: Docker oder eine Regel für weitergeleitete Pakete blockiert."
elif [ $server = 0 ] && ! echo "$regeln" | grep -qE 'deny \(outgoing\)|reject \(outgoing\)|-P (OUTPUT|INPUT) DROP|-A OUTPUT|hook (output|input).*policy drop'; then echo "Schon der Server kommt nicht durch, und auf ihm sperrt nichts Sichtbares: Die Firewall beim Anbieter blockiert."
elif [ $server = 0 ]; then echo "Schon der Server kommt nicht durch. Es gibt Sperren auf dem Server selbst (oben), dazu kann die Firewall beim Anbieter kommen."
else echo "Nur einzelne Ports kommen durch: Eine Firewall erlaubt UDP nur teilweise."; fi
