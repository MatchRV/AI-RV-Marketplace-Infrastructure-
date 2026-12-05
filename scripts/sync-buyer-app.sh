#!/usr/bin/env bash
# Rebuild the buyer website at matchrv.com/app from the MatchRV phone app.
#
# The website IS the phone app (MatchRV/MatchRV-APP, folder mobile/), exported
# for the web with Expo, so screens, swipe deck, colors and fonts stay identical.
# Run this after the app changes, then commit artifacts/api-server/buyer-app.
#
# Usage: scripts/sync-buyer-app.sh [path-to-MatchRV-APP checkout]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_REPO="${1:-}"
TMP=""
if [ -z "$APP_REPO" ]; then
  TMP="$(mktemp -d)"
  git clone --depth 1 https://github.com/MatchRV/MatchRV-APP "$TMP/MatchRV-APP"
  APP_REPO="$TMP/MatchRV-APP"
fi

OUT="$ROOT/artifacts/api-server/buyer-app"
cd "$APP_REPO/mobile"
npm ci --no-audit --no-fund
# EXPO_WEB_BASE_URL makes every asset URL start with /app.
# Inventory comes from the app's default endpoint, https://matchrv.com/mcp.
EXPO_WEB_BASE_URL=/app npx expo export --platform web --output-dir "$OUT.new"
rm -rf "$OUT"
mv "$OUT.new" "$OUT"
git -C "$APP_REPO" rev-parse HEAD > "$OUT/SOURCE_COMMIT"
[ -n "$TMP" ] && rm -rf "$TMP"
echo "Buyer app exported to $OUT (from MatchRV-APP $(cat "$OUT/SOURCE_COMMIT"))"
