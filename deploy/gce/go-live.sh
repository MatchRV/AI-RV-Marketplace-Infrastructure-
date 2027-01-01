#!/bin/bash
# MatchRV go-live steps on matchrv-core (run as root on the VM). Each step is
# separate, prints what it did, and has an undo. Nothing here touches DNS.
#
#   go-live.sh stage <sha>     unpack /opt/matchrv/staging-upload/matchrv-src-<sha>.tar.gz into
#                              /opt/matchrv/releases/<sha>, install, build, link the live snapshot
#   go-live.sh smoke <sha>     run that release on 127.0.0.1:10002 with /var/data READ-ONLY and check it
#   go-live.sh switch <sha>    point /opt/matchrv/current at it and restart (same ~35 s pause as the
#                              5-hourly inventory restart); remembers the previous release
#   go-live.sh rollback        point current back at the remembered previous release and restart
#   go-live.sh caddy           install deploy/gce/Caddyfile (adds dealer.matchrv.com), validate, reload
#   go-live.sh caddy-rollback  restore the Caddyfile saved by `caddy`
#   go-live.sh pulse-install      install the Market Pulse history pull (service + hourly timer) and run it once
#   go-live.sh converters-install install the Luxury Prevost converter sync (service + 6h timer) and run it once
#   go-live.sh converters-sync    run one manual Luxury Prevost converter sync as matchrv
#   go-live.sh verify [port]      check the public contracts through Host headers on the local port
set -euo pipefail

ROOT=/opt/matchrv
UPLOAD=$ROOT/staging-upload
PREV_FILE=$ROOT/previous-release
SNAP=/var/data/inventory/inventory.snapshot.json.gz
HERE=$(cd "$(dirname "$0")" && pwd)

log() { echo "[go-live] $*"; }
die() { echo "[go-live] ERROR: $*" >&2; exit 1; }

wait_listings() { # port
  for _ in $(seq 1 90); do
    sleep 2
    if curl -s -m 5 "http://127.0.0.1:$1/api/listings?limit=1" | grep -q '"total":[1-9]'; then return 0; fi
  done
  return 1
}

check() { # port host path expect-code [expect-location-prefix]
  local out code loc
  out=$(curl -s -o /dev/null -m 60 -w '%{http_code} %{redirect_url}' -H "Host: $2" "http://127.0.0.1:$1$3") || true
  code=${out%% *}; loc=${out#* }
  if [ "$code" != "$4" ]; then echo "FAIL $2$3 -> $code (want $4)"; return 1; fi
  if [ -n "${5:-}" ] && [[ "$loc" != "$5"* ]]; then echo "FAIL $2$3 -> $loc (want $5...)"; return 1; fi
  echo "ok   $2$3 -> $code ${loc}"
}

# Shared by the live probe and the offline fixture check. Slogans may change.
check_gateway() {
  local body=$1 kind
  [[ "$body" == *'class="rv-tiles"'* && "$body" == *'over 150,000'* ]] || {
    echo "FAIL matchrv.com/ missing RV type grid or inventory copy"; return 1
  }
  for kind in travel_trailer fifth_wheel class_a class_c class_b truck_camper toy_hauler popup_camper; do
    if [[ "$body" != *"href=\"/shop?type=$kind&amp;refine=1\""* ]]; then
      echo "FAIL matchrv.com/ missing shopping link for $kind"; return 1
    fi
  done
  echo "ok   matchrv.com/ is the shopping homepage"
}

verify() { # port
  local p=$1 bad=0
  # matchrv.com/ depends on CONSUMER_HOME: gateway (default) landing page, app = 302 into /app/, site = old homepage.
  local home_mode
  home_mode=$(sed -n 's/^CONSUMER_HOME=//p' /etc/matchrv/matchrv.env | tail -1)
  case "${home_mode:-gateway}" in
    app) check "$p" matchrv.com / 302 "http://127.0.0.1:$p/app/" || bad=1 ;;
    site) check "$p" matchrv.com / 200 || bad=1 ;;
    *)
      check "$p" matchrv.com / 200 || bad=1
      # Read the whole body first: with pipefail, `curl | grep -q` fails when grep stops reading early.
      local home_body
      home_body=$(curl -s -m 60 -H 'Host: matchrv.com' "http://127.0.0.1:$p/") || true
      check_gateway "$home_body" || bad=1
      check "$p" matchrv.com /home-assets/hero-night.webp 200 || bad=1
      ;;
  esac
  # express.static answers the bare directory with a slash redirect; the app itself is at /app/.
  check "$p" matchrv.com /app 301 || bad=1
  check "$p" matchrv.com /app/ 200 || bad=1
  # The app's scripts must load from /app/_expo/ (a Windows Git Bash export once rewrote /app into a local path).
  local app_body app_js
  app_body=$(curl -s -m 60 -H 'Host: matchrv.com' "http://127.0.0.1:$p/app/") || true
  app_js=$(grep -o 'src="/app/_expo/static/js/web/entry-[0-9a-f]*\.js"' <<<"$app_body" | head -1 | sed 's/^src="//; s/"$//') || true
  if [ -n "$app_js" ] && [ "$(curl -s -o /dev/null -m 60 -w '%{http_code}' -H 'Host: matchrv.com' "http://127.0.0.1:$p$app_js")" = "200" ]; then
    echo "ok   matchrv.com/app/ scripts load ($app_js)"
  else
    echo "FAIL matchrv.com/app/ script paths are broken"; bad=1
  fi
  check "$p" matchrv.com /app/pulse 200 || bad=1
  check "$p" matchrv.com /lotai 301 https://dealer.matchrv.com/lotai || bad=1
  check "$p" matchrv.com /visibility-solution 301 https://dealer.matchrv.com/visibility-solution || bad=1
  check "$p" matchrv.com /dealers/login 301 https://dealer.matchrv.com/dealers/login || bad=1
  check "$p" matchrv.com /swipe 200 || bad=1
  check "$p" matchrv.com /api/pulse 200 || bad=1
  check "$p" matchrv.com /api/market-pulse/health 200 || bad=1
  check "$p" matchrv.com /sitemap.xml 200 || bad=1
  check "$p" dealer.matchrv.com / 200 || bad=1
  check "$p" dealer.matchrv.com /lotai 200 || bad=1
  check "$p" dealer.matchrv.com /book 200 || bad=1
  check "$p" dealer.matchrv.com /for-dealers 200 || bad=1
  check "$p" dealer.matchrv.com /shop 301 https://matchrv.com/shop || bad=1
  # Check content, not only the status: a branded SPA 404 can still return 200.
  local brand_host brand_body
  for brand_host in luxury.matchrv.com newmar.matchrv.com; do
    check "$p" "$brand_host" / 200 || bad=1
    check "$p" "$brand_host" /sitemap.xml 200 || bad=1
    brand_body=$(curl -fsS -m 60 -H "Host: $brand_host" "http://127.0.0.1:$p/") || true
    if [[ "$brand_body" == *'rel="canonical" href="https://'"$brand_host"'/"'* ]] && [[ "$brand_body" == *"motorhomes for sale"* ]]; then
      echo "ok   $brand_host native inventory page and canonical"
    else
      echo "FAIL $brand_host native content"; bad=1
    fi
  done
  local luxury_page luxury_html
  for luxury_page in /factory-order /private-collection /seller-application /luxury-registry /loki; do
    check "$p" luxury.matchrv.com "$luxury_page" 200 || bad=1
    luxury_html=$(curl -fsS -m 60 -H 'Host: luxury.matchrv.com' "http://127.0.0.1:$p$luxury_page") || true
    if [[ "$luxury_html" == *'rel="canonical" href="https://luxury.matchrv.com'"$luxury_page"'"'* ]]; then
      echo "ok   luxury.matchrv.com$luxury_page canonical"
    else
      echo "FAIL luxury.matchrv.com$luxury_page canonical"; bad=1
    fi
  done
  check "$p" luxury.matchrv.com /api/luxury/collection 200 || bad=1
  local lux_sum
  lux_sum=$(curl -fsS -m 60 -H 'Host: luxury.matchrv.com' "http://127.0.0.1:$p/api/luxury/catalog/summary") || true
  if printf '%s' "$lux_sum" | node -e '
    let body = ""; process.stdin.on("data", c => body += c); process.stdin.on("end", () => {
      try { const d = JSON.parse(body); if (!(d.total > 0 && Array.isArray(d.brands) && d.brands.length > 0)) process.exit(1); } catch { process.exit(1); }
    });'; then
    echo "ok   luxury.matchrv.com/api/luxury/catalog/summary"
  else
    echo "FAIL luxury.matchrv.com/api/luxury/catalog/summary"; bad=1
  fi
  check "$p" matchrv.com /luxury 200 || bad=1
  check "$p" tiffin.matchrv.com / 200 || bad=1
  check "$p" tiffin.matchrv.com /compare/tiffin-vs-newmar 200 || bad=1
  local make catalog
  for make in Tiffin Newmar Foretravel Tiffin%2CNewmar Tiffin%2CNewmar%2CForetravel; do
    catalog=$(curl -fsS -m 60 -H 'Host: luxury.matchrv.com' "http://127.0.0.1:$p/api/swipe/catalog?make=$make&motorhomes=1&limit=25") || true
    if printf '%s' "$catalog" | node -e '
      let body = ""; process.stdin.on("data", c => body += c); process.stdin.on("end", () => {
        try { const d = JSON.parse(body); const allowed = decodeURIComponent(process.argv[1]).toLowerCase().split(",");
          if (!(d.total > 0 && Array.isArray(d.items) && d.items.length > 0 && d.items.every(i => i.rvType === "class_a" && allowed.some(b => String(i.make || "").toLowerCase().startsWith(b))))) process.exit(1);
        } catch { process.exit(1); }
      });' "$make"; then
      echo "ok   catalog scope $make (class_a only)"
    else
      echo "FAIL catalog scope $make"; bad=1
    fi
  done
  local bypass
  bypass=$(curl -fsS -m 60 -H 'Host: luxury.matchrv.com' "http://127.0.0.1:$p/api/swipe/catalog?make=Winnebago&limit=5") || true
  if printf '%s' "$bypass" | node -e '
    let body = ""; process.stdin.on("data", c => body += c); process.stdin.on("end", () => {
      try { const d = JSON.parse(body); if (!(d.total === 0 && Array.isArray(d.items) && d.items.length === 0)) process.exit(1); } catch { process.exit(1); }
    });'; then
    echo "ok   luxury.matchrv.com bypass control (Winnebago -> 0)"
  else
    echo "FAIL luxury.matchrv.com bypass control (Winnebago)"; bad=1
  fi
  # Lead forms must be live (400 for an empty form saves nothing; 503 means leads are being dropped).
  local lf code
  # (/api/leads has no required fields, so any probe would be saved as a lead; it is covered by tests instead.)
  for lf in /api/contact /api/match-report/lead /api/sell /api/price-alerts; do
    code=$(curl -s -o /dev/null -m 20 -w '%{http_code}' -X POST -H 'Host: dealer.matchrv.com' -H 'Content-Type: application/json' -d '{"probe":true}' "http://127.0.0.1:$p$lf") || true
    if [ "$code" = "400" ]; then echo "ok   dealer.matchrv.com$lf empty form -> 400"; else echo "FAIL dealer.matchrv.com$lf empty form -> $code (want 400)"; bad=1; fi
  done
  # MCP: initialize must answer on the apex and /mcp/luxury, not redirect.
  local mcp lux_mcp
  mcp=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H 'Host: matchrv.com' -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"go-live-check","version":"1"}}}' \
    "http://127.0.0.1:$p/mcp") || true
  if [ "$mcp" = "200" ]; then echo "ok   matchrv.com/mcp initialize -> 200"; else echo "FAIL matchrv.com/mcp initialize -> $mcp"; bad=1; fi
  lux_mcp=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H 'Host: luxury.matchrv.com' -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"go-live-check","version":"1"}}}' \
    "http://127.0.0.1:$p/mcp/luxury") || true
  if [ "$lux_mcp" = "200" ]; then echo "ok   luxury.matchrv.com/mcp/luxury initialize -> 200"; else echo "FAIL luxury.matchrv.com/mcp/luxury initialize -> $lux_mcp"; bad=1; fi
  if [ "$bad" = 0 ]; then log "all checks passed on port $p"; else die "checks failed on port $p"; fi
}

case "${1:-}" in
  check-home) # offline fixture on stdin, no VM or credentials needed
    check_gateway "$(cat)"
    ;;
  stage)
    SHA=${2:?sha}; TAR=$UPLOAD/matchrv-src-$SHA.tar.gz; REL=$ROOT/releases/$SHA
    [ -f "$TAR" ] || die "missing $TAR"
    [ -e "$REL" ] && die "$REL already exists"
    TMP=$(mktemp -d)
    trap 'rm -rf "$TMP"' EXIT
    tar -xzf "$TAR" -C "$TMP"
    mkdir -p "$REL"
    # Handle GitHub codeload tarballs containing a single nested top-level directory.
    if [ ! -f "$TMP/package.json" ]; then
      top_dirs=$(find "$TMP" -mindepth 1 -maxdepth 1 -type d)
      top_count=$(printf '%s\n' "$top_dirs" | grep -c . || true)
      if [ "$top_count" = "1" ] && [ -f "$top_dirs/package.json" ]; then
        shopt -s dotglob nullglob
        mv "$top_dirs"/* "$REL"/
        shopt -u dotglob nullglob
      else
        die "archive layout unrecognized (expected package.json at root or inside single top-level directory)"
      fi
    else
      shopt -s dotglob nullglob
      mv "$TMP"/* "$REL"/
      shopt -u dotglob nullglob
    fi
    rm -rf "$TMP"; trap - EXIT
    chown -R matchrv:matchrv "$REL"
    # Vite inlines public publishable keys/hosts at build time. Never print values.
    vite_clerk=""; vite_clerk_proxy=""; vite_ph_key=""; vite_ph_host=""
    if [ -f /etc/matchrv/matchrv.env ]; then
      vite_clerk=$(sed -n 's/^VITE_CLERK_PUBLISHABLE_KEY=//p' /etc/matchrv/matchrv.env | tail -1)
      vite_clerk_proxy=$(sed -n 's/^VITE_CLERK_PROXY_URL=//p' /etc/matchrv/matchrv.env | tail -1)
      vite_ph_key=$(sed -n 's/^VITE_POSTHOG_KEY=//p' /etc/matchrv/matchrv.env | tail -1)
      vite_ph_host=$(sed -n 's/^VITE_POSTHOG_HOST=//p' /etc/matchrv/matchrv.env | tail -1)
    fi
    sudo -u matchrv -H env \
      VITE_CLERK_PUBLISHABLE_KEY="$vite_clerk" \
      VITE_CLERK_PROXY_URL="$vite_clerk_proxy" \
      VITE_POSTHOG_KEY="$vite_ph_key" \
      VITE_POSTHOG_HOST="$vite_ph_host" \
      bash -lc "cd '$REL' && CI=1 pnpm install --frozen-lockfile && pnpm run build:web && pnpm run build:api"
    # Preserve the verified production buyer app bundle instead of substituting a CI preview.
    if [ -d "$ROOT/current/artifacts/api-server/buyer-app" ]; then
      rm -rf "$REL/artifacts/api-server/buyer-app"
      cp -a "$ROOT/current/artifacts/api-server/buyer-app" "$REL/artifacts/api-server/buyer-app"
      chown -R matchrv:matchrv "$REL/artifacts/api-server/buyer-app"
      log "preserved production buyer-app bundle from current release"
    fi
    F=$REL/lib/agent-core/data/inventory.snapshot.json.gz
    [ -f "$F" ] && [ ! -L "$F" ] && mv "$F" "$F.repo"
    ln -sfn "$SNAP" "$F"; chown -h matchrv:matchrv "$F"
    install -d -o matchrv -g matchrv -m 750 /var/data/pulse
    log "staged $REL (snapshot linked to $SNAP)"
    ;;
  smoke)
    SHA=${2:?sha}; REL=$ROOT/releases/$SHA
    [ -d "$REL" ] || die "stage $SHA first"
    # A failed transient unit stays loaded until reset-failed; stop alone is not enough to re-run.
    systemctl stop matchrv-smoke 2>/dev/null || true
    systemctl reset-failed matchrv-smoke 2>/dev/null || true
    # Production matchrv.service MemoryMax=3400M. Node sizes the default V8 heap at about
    # half the cgroup cap: ~1748 MB on production, ~924 MB under the old smoke MemoryMax=1800M.
    # The live snapshot is ~638 MB decompressed and production RSS is ~1.1 GB, so a 924 MB
    # heap OOMs after listen. Give smoke a 2048 MB heap (above production's 1748 MB, Node's
    # large-machine default) and a 2560 MB cap so RSS can sit above the heap without the
    # smoke unit taking production's 3000M/3400M budget.
    SMOKE_HEAP_MB=${SMOKE_HEAP_MB:-2048}
    SMOKE_MEMORY_MAX_MB=${SMOKE_MEMORY_MAX_MB:-2560}
    # MemAvailable already excludes production's current RSS (~1.1 GB). Require the heap
    # plus 256 MB leftover so filling that heap cannot squeeze the live process into swap.
    SMOKE_MIN_FREE_MB=${SMOKE_MIN_FREE_MB:-2304}
    AVAIL_MB=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo)
    if [ "$AVAIL_MB" -lt "$SMOKE_MIN_FREE_MB" ]; then
      die "only ${AVAIL_MB} MB available (need ${SMOKE_MIN_FREE_MB} MB: ${SMOKE_HEAP_MB} MB smoke heap + 256 MB production headroom); refuse to start smoke so the live matchrv unit keeps its RAM. Try again after the inventory restart settles"
    fi
    # EnvironmentFile= beats Environment=, so these overrides go in a second, later file.
    # The smoke copy must never reach a person: dry-run inquiries, no safety sweep, and every
    # email/SMS/push/webhook setting blanked (the senders treat empty as "not configured").
    {
      printf 'PORT=10002\nPULSE_HISTORY_PATH=/var/data/pulse/pulse-history.json.gz\n'
      printf 'NODE_OPTIONS=--max-old-space-size=%s\n' "$SMOKE_HEAP_MB"
      printf 'INQUIRY_DRY_RUN=1\nINQUIRY_SAFETY_SWEEP=0\nLUXURY_OWNER_ALERTS=0\nLUXURY_OWNER_EMAIL=\n'
      for v in SMTP_HOST SMTP_FROM SMTP_USER SMTP_PASSWORD GMAIL_USER GMAIL_APP_PASSWORD NTFY_TOPIC NTFY_URL \
               TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN TWILIO_FROM_NUMBER LOTLINK_CRM_WEBHOOK_URL; do
        printf '%s=\n' "$v"
      done
    } > /run/matchrv-smoke.env
    chmod 600 /run/matchrv-smoke.env
    cleanup_smoke() {
      systemctl stop matchrv-smoke 2>/dev/null || true
      systemctl reset-failed matchrv-smoke 2>/dev/null || true
    }
    trap cleanup_smoke EXIT
    systemd-run --unit=matchrv-smoke --uid=matchrv --gid=matchrv \
      -p WorkingDirectory="$REL" -p EnvironmentFile=/etc/matchrv/matchrv.env -p EnvironmentFile=/run/matchrv-smoke.env \
      -p MemoryMax="${SMOKE_MEMORY_MAX_MB}M" -p MemorySwapMax=0 -p ReadOnlyPaths=/var/data -p PrivateTmp=yes -p NoNewPrivileges=yes \
      /usr/local/bin/node --max-old-space-size="$SMOKE_HEAP_MB" artifacts/api-server/dist/index.cjs
    wait_listings 10002 || { journalctl -u matchrv-smoke -n 40 --no-pager; die "smoke instance never served listings"; }
    verify 10002
    ;;
  switch)
    SHA=${2:?sha}; REL=$ROOT/releases/$SHA
    [ -d "$REL/artifacts/api-server/dist" ] || die "stage $SHA first"
    PREV=$(readlink -f "$ROOT/current")
    echo "$PREV" > "$PREV_FILE"
    BKDIR="$ROOT/backups/luxury-$(date +%Y%m%d-%H%M%S)"
    install -d -m 700 "$BKDIR"
    [ -f /etc/matchrv/matchrv.env ] && { cp -a /etc/matchrv/matchrv.env "$BKDIR/matchrv.env"; chmod 600 "$BKDIR/matchrv.env"; }
    [ -f /etc/caddy/Caddyfile ] && { cp -a /etc/caddy/Caddyfile "$BKDIR/Caddyfile"; chmod 600 "$BKDIR/Caddyfile"; }
    [ -f /var/data/luxury-requests.json ] && { cp -a /var/data/luxury-requests.json "$BKDIR/luxury-requests.json"; chmod 600 "$BKDIR/luxury-requests.json"; }
    log "backed up configuration and luxury leads to $BKDIR"
    grep -q '^PULSE_HISTORY_PATH=' /etc/matchrv/matchrv.env || echo 'PULSE_HISTORY_PATH=/var/data/pulse/pulse-history.json.gz' >> /etc/matchrv/matchrv.env
    ln -sfn "$REL" $ROOT/current.new && mv -Tf $ROOT/current.new $ROOT/current
    systemctl restart matchrv
    # verify() calls die/exit, so it must run in a subshell or a failed check would skip rollback.
    if ! wait_listings 10000 || ! (verify 10000); then
      log "ERROR: new release failed health/verify; automatically rolling back to $PREV"
      ln -sfn "$PREV" $ROOT/current.new && mv -Tf $ROOT/current.new $ROOT/current
      systemctl restart matchrv
      if wait_listings 10000; then
        log "auto-rollback healthy on $PREV"
      else
        log "WARNING: auto-rollback did not pass wait_listings; inspect journalctl -u matchrv"
      fi
      die "deployment failed and rolled back to $PREV"
    fi
    log "now serving $REL (previous: $PREV)"
    ;;
  rollback)
    PREV=$(cat "$PREV_FILE" 2>/dev/null) || die "no previous release recorded"
    [ -d "$PREV" ] || die "$PREV missing"
    ln -sfn "$PREV" $ROOT/current.new && mv -Tf $ROOT/current.new $ROOT/current
    systemctl restart matchrv
    if wait_listings 10000; then log "rolled back to $PREV"; else die "rollback release not serving; check journalctl -u matchrv"; fi
    ;;
  caddy)
    cp -a /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.pre-dealer-split"
    # Keep the ACME contact already on the server instead of committing it to git.
    EMAIL=$(awk '$1 == "email" { print $2; exit }' /etc/caddy/Caddyfile)
    [ -n "$EMAIL" ] || die "no ACME email in the current Caddyfile"
    sed "s|{\$ACME_EMAIL}|${EMAIL}|" "$HERE/Caddyfile" > /etc/caddy/Caddyfile.next
    caddy validate --config /etc/caddy/Caddyfile.next --adapter caddyfile
    mv -f /etc/caddy/Caddyfile.next /etc/caddy/Caddyfile
    systemctl reload caddy
    log "Caddy reloaded with dealer.matchrv.com; undo: $0 caddy-rollback"
    for _ in $(seq 1 30); do sleep 4; curl -s -o /dev/null -m 10 -w '%{http_code}' https://dealer.matchrv.com/ | grep -q 200 && { log "https://dealer.matchrv.com/ answers 200"; exit 0; }; done
    die "dealer.matchrv.com HTTPS not answering yet; check: journalctl -u caddy -n 50"
    ;;
  caddy-rollback)
    [ -f /etc/caddy/Caddyfile.pre-dealer-split ] || die "no saved Caddyfile"
    cp -a /etc/caddy/Caddyfile.pre-dealer-split /etc/caddy/Caddyfile
    systemctl reload caddy; log "Caddyfile restored"
    ;;
  pulse-install)
    install -m 755 "$HERE/matchrv-pulse-pull.mjs" /usr/local/sbin/matchrv-pulse-pull.mjs
    install -m 644 "$HERE/matchrv-pulse-pull.service" "$HERE/matchrv-pulse-pull.timer" /etc/systemd/system/
    install -d -o matchrv -g matchrv -m 750 /var/data/pulse
    systemctl daemon-reload
    systemctl start matchrv-pulse-pull.service
    systemctl enable --now matchrv-pulse-pull.timer
    log "Pulse history pull installed; undo: systemctl disable --now matchrv-pulse-pull.timer"
    ;;
  converters-install)
    install -m 644 "$HERE/matchrv-luxury-converters.service" "$HERE/matchrv-luxury-converters.timer" /etc/systemd/system/
    systemctl daemon-reload
    systemctl start matchrv-luxury-converters.service || log "WARNING: initial converter sync exited non-zero; inspect journalctl -u matchrv-luxury-converters"
    systemctl enable --now matchrv-luxury-converters.timer
    log "Luxury Prevost converter sync installed (every 6h); undo: systemctl disable --now matchrv-luxury-converters.timer"
    ;;
  converters-sync)
    sudo -u matchrv -H bash -lc "set -a; [ -f /etc/matchrv/matchrv.env ] && . /etc/matchrv/matchrv.env; set +a; cd '$ROOT/current' && pnpm --filter @workspace/api-server exec tsx ../../scripts/sync-luxury-converters.ts --source=all"
    ;;
  verify)
    verify "${2:-10000}"
    ;;
  *)
    sed -n '2,16p' "$0"; exit 2 ;;
esac

