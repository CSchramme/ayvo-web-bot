#!/usr/bin/env bash
# Kommt UDP durch? Discord-Sprache (/protokoll, Sprach-Support, Meet) braucht das, und zwar über IPv4. Ändert nichts, liest nur. Als root auf dem Server:
#   bash /opt/ayvo/umzug/udp-test.sh
set -u
# STUN-Anfrage: 20 Byte hin, mindestens 20 Byte zurück. 19302 liegt im Bereich, den auch Discords Sprach-Server nutzen.
ZIELE="stun.cloudflare.com:3478 stun.l.google.com:19302"

adresse() { getent "ahostsv$1" "$2" 2>/dev/null | awk '{print $1}' | grep -v '^::ffff:' | head -1; } # $1 = 4 oder 6. Fest vorgeben, sonst nimmt das System gern IPv6
vom_server() { # $1 = Adresse, $2 = Port
  local n
  for _ in 1 2 3; do
    n=$( { exec 3<>"/dev/udp/$1/$2" && printf '\x00\x01\x00\x00\x21\x12\xa4\x42ayvo-udptest' >&3 && timeout 2 dd bs=512 count=1 <&3 | wc -c; } 2>/dev/null )
    [ "${n:-0}" -ge 20 ] && return 0
  done
  return 1
}
aus_docker() {
  docker exec ayvo-bot node -e 'import("/app/src/sprachnetz.js").then((m) => m.udpWorks({ host: process.argv[1], port: +process.argv[2] })).then((ok) => process.exit(ok ? 0 : 3), () => process.exit(2))' "$1" "$2" >/dev/null 2>&1
}

v4=0; v6=0; docker=0; anzahl=0; fehlt=0
echo "== UDP-Test"
for z in $ZIELE; do
  anzahl=$((anzahl + 1)); host=${z%:*}; port=${z#*:}; ip4=$(adresse 4 "$host"); ip6=$(adresse 6 "$host")
  if [ -n "$ip4" ] && vom_server "$ip4" "$port"; then a=ja; v4=$((v4 + 1)); else a=NEIN; fi
  if [ -z "$ip6" ]; then c="keine Adresse"; elif vom_server "$ip6" "$port"; then c=ja; v6=$((v6 + 1)); else c=nein; fi
  aus_docker "${ip4:-$host}" "$port"; case $? in 0) b=ja; docker=$((docker + 1)) ;; 3) b=NEIN ;; *) b="nicht prüfbar"; fehlt=1 ;; esac
  echo "Port $port: vom Server IPv4 $a, vom Server IPv6 $c, aus dem Bot-Container (IPv4) $b"
done

echo "== Firewall auf dem Server"
regeln=$( {
  command -v ufw >/dev/null && ufw status verbose | grep -iE '^(Status|Default)'
  command -v iptables >/dev/null && iptables -S | grep -E '^-P (OUTPUT|INPUT|FORWARD) DROP|^-A (OUTPUT|DOCKER-USER) .*(DROP|REJECT)|^-A .*-p udp .*(DROP|REJECT)'
} 2>/dev/null )
echo "${regeln:-keine sperrenden Regeln gefunden}"
echo "== Server: $(cat /sys/class/dmi/id/sys_vendor /sys/class/dmi/id/product_name 2>/dev/null | tr '\n' ' ')"

if [ $v4 = $anzahl ] && [ $docker -lt $anzahl ]; then # nur dann sind die Docker-Regeln interessant
  echo "== Weiterleitung (Docker)"
  { iptables -S FORWARD; iptables -S DOCKER-USER; iptables -S DOCKER-FORWARD; iptables -S ufw-user-forward; iptables -t nat -S POSTROUTING; } 2>/dev/null
  echo "ip_forward $(cat /proc/sys/net/ipv4/ip_forward 2>/dev/null), Verbindungen $(cat /proc/sys/net/netfilter/nf_conntrack_count 2>/dev/null) von $(cat /proc/sys/net/netfilter/nf_conntrack_max 2>/dev/null)"
fi | { ip=$(hostname -I 2>/dev/null | awk '{print $1}'); sed "s/${ip:-KEINE}/SERVER-IP/g"; }

echo "== Ergebnis"
if [ $docker = $anzahl ]; then echo "UDP funktioniert auch im Bot. Bitte /protokoll start noch einmal versuchen."
elif [ $v4 = $anzahl ] && [ $fehlt = 1 ]; then echo "Der Server selbst kommt durch, der Bot-Container ließ sich nicht prüfen. Läuft ayvo-bot mit dem neuesten Stand?"
elif [ $v4 = $anzahl ]; then echo "Der Server selbst kommt über IPv4 durch, der Bot-Container nicht: Docker oder eine Regel für weitergeleitete Pakete blockiert."
elif [ $v4 = 0 ] && echo "$regeln" | grep -qE 'deny \(outgoing\)|reject \(outgoing\)|-P OUTPUT DROP|-A OUTPUT'; then echo "Schon der Server kommt über IPv4 nicht durch. Es gibt Sperren für ausgehende Pakete auf dem Server selbst (oben), dazu kann die Firewall beim Anbieter kommen."
elif [ $v4 = 0 ]; then echo "Schon der Server kommt über IPv4 nicht durch$([ $v6 -gt 0 ] && echo ', über IPv6 schon'). Auf ihm ist ausgehend nichts gesperrt: Der Anbieter blockiert UDP über IPv4. Docker ist nicht schuld."
else echo "Nur einzelne Ports kommen durch: Eine Firewall erlaubt UDP nur teilweise."; fi
