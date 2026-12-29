#!/bin/bash
# Static checks for deploy/gce/go-live.sh. Does not start services or read secrets.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT=$HERE/go-live.sh
HOME_HTML=$HERE/../../artifacts/api-server/home/index.html
fail=0

ok() { echo "ok   $*"; }
bad() { echo "FAIL $*"; fail=1; }

if bash -n "$SCRIPT"; then ok "bash -n go-live.sh"; else bad "bash -n go-live.sh"; fi

if command -v shellcheck >/dev/null; then
  if shellcheck -x "$SCRIPT"; then ok "shellcheck go-live.sh"; else bad "shellcheck go-live.sh"; fi
else
  echo "skip shellcheck (not installed)"
fi

need() { # substring description
  if grep -Fq -- "$1" "$SCRIPT"; then ok "$2"; else bad "$2 (missing: $1)"; fi
}

need 'systemctl reset-failed matchrv-smoke' "reset-failed before smoke start"
need 'cleanup_smoke()' "smoke exit cleanup helper"
need 'trap cleanup_smoke EXIT' "smoke stops and resets the unit on exit"
need '--max-old-space-size=' "explicit smoke V8 heap"
# Literal ${VAR:-default} strings in the script; single quotes are intentional.
# shellcheck disable=SC2016
need 'SMOKE_HEAP_MB=${SMOKE_HEAP_MB:-2048}' "smoke heap default 2048 MB"
# shellcheck disable=SC2016
need 'SMOKE_MEMORY_MAX_MB=${SMOKE_MEMORY_MAX_MB:-2560}' "smoke MemoryMax default 2560 MB"
# shellcheck disable=SC2016
need 'SMOKE_MIN_FREE_MB=${SMOKE_MIN_FREE_MB:-2304}' "smoke MemAvailable preflight 2304 MB"
need 'MemAvailable:' "preflight reads MemAvailable"
need 'Find your next RV.' "gateway homepage content check"
need 'over 150,000' "gateway homepage inventory wording check"
need 'automatically rolling back' "switch auto-rollback"
need 'matchrv.com/mcp initialize' "MCP initialize check kept"
need 'dealer.matchrv.com' "dealer host checks kept"
need 'luxury.matchrv.com' "luxury host checks kept"
need 'newmar.matchrv.com' "newmar host checks kept"
need 'sitemap.xml' "sitemap checks kept"

if grep -Fq 'Unlock the New Way' "$SCRIPT"; then
  bad "gateway check still looks for the old Unlock the New Way copy"
else
  ok "old gateway slogan is gone from verify"
fi

if grep -Fq -- '-p MemoryMax=1800M' "$SCRIPT"; then
  bad "smoke still uses MemoryMax=1800M"
else
  ok "old 1800M smoke cap is gone"
fi

if [ -f "$HOME_HTML" ]; then
  if grep -Fq 'Find your next RV.' "$HOME_HTML"; then ok "homepage HTML has Find your next RV."; else bad "homepage HTML missing Find your next RV."; fi
  if grep -Fq 'over 150,000' "$HOME_HTML"; then ok "homepage HTML has over 150,000"; else bad "homepage HTML missing over 150,000"; fi
else
  bad "missing $HOME_HTML"
fi

# Gateway verify must stay a content check, not only HTTP 200.
if grep -A20 'home_mode=' "$SCRIPT" | grep -Fq 'Find your next RV.'; then
  ok "gateway branch checks homepage content"
else
  bad "gateway branch does not check homepage content"
fi

if [ "$fail" = 0 ]; then
  echo "all go-live static checks passed"
else
  echo "go-live static checks failed"
  exit 1
fi
