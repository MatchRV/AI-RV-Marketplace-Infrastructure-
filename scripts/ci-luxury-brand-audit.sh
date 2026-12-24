#!/usr/bin/env bash
# Separate, read-only aggregate audit of the committed repo snapshot;
# the synthetic capacity test does not mount it.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "$(docker context show)" = default
test -z "${DOCKER_HOST:-}"
cd "$(dirname "$0")/.."
work="$(mktemp -d)"
name="matchrv-brand-audit-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT
mkdir -p "$work/artifacts/api-server/src/services/luxury-converters" "$work/artifacts/api-server/src/lib" "$work/artifacts/api-server/test" "$work/lib/agent-core/data"
cp package.json "$work/"
cp artifacts/api-server/package.json "$work/artifacts/api-server/"
cp -a node_modules "$work/"
cp -a artifacts/api-server/node_modules "$work/artifacts/api-server/"
cp lib/agent-core/package.json "$work/lib/agent-core/"
cp -a lib/agent-core/src lib/agent-core/node_modules "$work/lib/agent-core/"
cp lib/agent-core/data/inventory.snapshot.json.gz "$work/lib/agent-core/data/"
for f in agent-inventory zip-centroids mcp-inventory-quality screened-inventory search-ready swipe-deck luxury-photo-validator data-dir-freeze; do
  cp "artifacts/api-server/src/services/$f.ts" "$work/artifacts/api-server/src/services/"
done
for f in store types; do
  cp "artifacts/api-server/src/services/luxury-converters/$f.ts" "$work/artifacts/api-server/src/services/luxury-converters/"
done
for f in description-boilerplate luxury-scope luxury-eligibility luxury-photos photo-look jpeg-decode png-decode; do
  cp "artifacts/api-server/src/lib/$f.ts" "$work/artifacts/api-server/src/lib/"
done
cp artifacts/api-server/test/luxury-brand-coverage-audit.ts "$work/artifacts/api-server/test/"
test ! -e "$work/.git"
test ! -e "$work/.env"
image=node:22.22.0-bookworm
docker pull "$image"
docker create --name "$name" --network none --memory 3200m --memory-swap 3200m --pids-limit 256 \
  --read-only --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" \
  --tmpfs /tmp:rw,nosuid,nodev,size=128m --mount "type=bind,src=$work,dst=/work,readonly" --workdir /work \
  --env HOME=/tmp --env CI=true --env NODE_ENV=test --env DISABLE_DB=1 --env MATCHRV_BRAND_AUDIT=1 \
  --env INVENTORY_SNAPSHOT_PATH=/work/lib/agent-core/data/inventory.snapshot.json.gz \
  "$image" node --max-old-space-size=2304 artifacts/api-server/node_modules/tsx/dist/cli.mjs artifacts/api-server/test/luxury-brand-coverage-audit.ts >/dev/null
test "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$name")" = none
test "$(docker inspect --format '{{.HostConfig.Memory}}' "$name")" = 3355443200
test "$(docker inspect --format '{{.HostConfig.MemorySwap}}' "$name")" = 3355443200
test "$(docker inspect --format '{{.HostConfig.Privileged}}' "$name")" = false
test "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$name")" = true
test "$(docker inspect --format '{{len .HostConfig.Mounts}}' "$name")" = 1
timeout --signal=TERM --kill-after=10s 150s docker start -a "$name"
test "$(docker inspect --format '{{.State.ExitCode}}' "$name")" = 0
