#!/bin/bash
# Add ONLY the two native Luxury hosts; preserve the live Caddy configuration.
# Run on the existing MatchRV VM as root AFTER stage/smoke/switch.
set -euo pipefail
FILE=/etc/caddy/Caddyfile
BACKUP=/etc/caddy/Caddyfile.pre-luxury-native
hosts=(luxury.matchrv.com newmar.matchrv.com)
die() { echo "[luxury-caddy] ERROR: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root on the MatchRV VM"
verify_public() {
  for host in "${hosts[@]}"; do
    body=$(curl -fsS --max-time 20 "https://$host/") || return 1
    [[ "$body" == *'rel="canonical" href="https://'"$host"'/"'* ]] || return 1
  done
}
case "${1:-}" in
 verify)
   verify_public || die "one or both public HTTPS pages have not passed"
   echo "Both native HTTPS storefronts verified."
   ;;
 apply)
   for host in "${hosts[@]}"; do
     body=$(curl -fsS --max-time 30 -H "Host: $host" http://127.0.0.1:10000/) || die "local release unavailable for $host"
     [[ "$body" == *'rel="canonical" href="https://'"$host"'/"'* ]] || die "deploy the native release before Caddy ($host)"
     # Stop if DNS does not resolve to a current origin address.
     comm -12 <(getent ahostsv4 "$host" | awk '{print $1}' | sort -u) <(getent ahostsv4 matchrv.com | awk '{print $1}' | sort -u) | grep . >/dev/null || die "DNS for $host does not match the apex"
   done
   if verify_public; then echo "Native HTTPS already working; no edit needed."; exit 0; fi
   [ ! -e "$BACKUP" ] || die "backup already exists; inspect config before applying again"
   # Don't overwrite any existing hosts or redirects (including imported configs).
   tmp=$(mktemp /etc/caddy/Caddyfile.luxury.XXXXXX)
   adapted=$(mktemp)
   trap 'rm -f "$tmp" "$adapted"' EXIT
   caddy adapt --config "$FILE" --adapter caddyfile >"$adapted"
   if grep -Ei '"(luxury|newmar)\.matchrv\.com"' "$adapted" >/dev/null; then
     die "a Luxury/Newmar host already exists; review its live block rather than appending a duplicate"
   fi
   grep -Eq '^\s*\(matchrv_app\)\s*\{' "$FILE" || die "expected live matchrv_app snippet absent"
   cp -a "$FILE" "$BACKUP"
   cp -a "$FILE" "$tmp"
   cat >>"$tmp" <<'CADDY'

# Native MatchRV Luxury storefronts
luxury.matchrv.com, newmar.matchrv.com {
    import matchrv_app
}
CADDY
   caddy validate --config "$tmp" --adapter caddyfile
   mv -f "$tmp" "$FILE"
   if ! systemctl reload caddy; then
     cp -a "$BACKUP" "$FILE"
     systemctl reload caddy
     die "reload failed; restored original configuration"
   fi
   for _ in $(seq 1 15); do
     if verify_public; then echo "Both native HTTPS storefronts verified."; exit 0; fi
     sleep 4
   done
   die "TLS/content not yet verified. Inspect journalctl -u caddy; use verify or rollback."
   ;;
 rollback)
   [ -f "$BACKUP" ] || die "no backup"
   caddy validate --config "$BACKUP" --adapter caddyfile
   cp -a "$BACKUP" "$FILE"
   systemctl reload caddy
   echo "Restored pre-luxury Caddyfile. Review later changes before any rollback."
   ;;
 *) die "usage: $0 {apply|verify|rollback}" ;;
esac
