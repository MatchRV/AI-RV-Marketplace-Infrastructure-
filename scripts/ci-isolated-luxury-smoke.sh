#!/usr/bin/env bash
# CI-only synthetic test. Never invoke on the live VM. Dependencies must
# already be installed by the disposable CI runner. No live config or data.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "$(docker context show)" = default
test -z "${DOCKER_HOST:-}"
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
name="matchrv-luxury-smoke-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
cd "$root"
# Explicit allowlist. No repository inventory, logs, env files, .git, test
# snapshots, data directories, or real dealer/spec/VIN registries are copied.
mkdir -p "$work/artifacts/api-server/src/services/luxury-converters" "$work/artifacts/api-server/src/lib" \
  "$work/artifacts/api-server/test" "$work/lib/agent-core/src"
cp package.json "$work/"
cp artifacts/api-server/package.json artifacts/api-server/vitest.synthetic-luxury.config.ts "$work/artifacts/api-server/"
cp lib/agent-core/package.json "$work/lib/agent-core/"
for f in lib/agent-core/src/*.ts; do
  case "$(basename "$f")" in
    dealer-registry.ts|dealer-city-coords.ts|vin-sleeps.ts|manufacturer-spec-records.ts) continue ;;
  esac
  cp "$f" "$work/lib/agent-core/src/"
done
# Alias modules resolve only to the synthetic stub; no actual tables are
# placed in the sandbox. Provide stub re-exports for normal TS resolution.
for f in dealer-registry dealer-city-coords vin-sleeps manufacturer-spec-records; do
  printf 'export * from "../../../artifacts/api-server/test/synthetic-luxury-empty";\n' > "$work/lib/agent-core/src/$f.ts"
done
for f in agent-inventory listing-recovery mcp-inventory-quality screened-inventory search-ready swipe-deck deck-eligibility listing-photo-present shared-banner-photos dealer-photo-index luxury-photo-validator data-dir-freeze stock-duplicates; do
  cp "artifacts/api-server/src/services/$f.ts" "$work/artifacts/api-server/src/services/"
done
for f in store types; do
  cp "artifacts/api-server/src/services/luxury-converters/$f.ts" "$work/artifacts/api-server/src/services/luxury-converters/"
done
printf 'export {};\n' > "$work/artifacts/api-server/src/services/zip-centroids.ts"
for f in description-boilerplate published-specs luxury-scope luxury-eligibility luxury-photos photo-look jpeg-decode png-decode home-inventory-summary site-host; do
  cp "artifacts/api-server/src/lib/$f.ts" "$work/artifacts/api-server/src/lib/"
done
for f in synthetic-luxury-empty.ts synthetic-luxury-fixture.ts synthetic-luxury.isolated.ts home-inventory-summary.test.ts; do
  cp "artifacts/api-server/test/$f" "$work/artifacts/api-server/test/"
done
# pnpm's relative symlinks depend on the original subtree layout. No host
# package store mount, no credentials or Docker socket are passed.
cp -a node_modules "$work/"
cp -a artifacts/api-server/node_modules "$work/artifacts/api-server/"
cp -a lib/agent-core/node_modules "$work/lib/agent-core/"
test ! -e "$work/lib/agent-core/data"
test ! -e "$work/.git"
test ! -e "$work/.env"
# Pull on the disposable runner before the isolated container exists.
image=node:22.22.0-bookworm
docker pull "$image"
docker create --name "$name" --network none --memory 1536m --memory-swap 1536m \
  --pids-limit 256 --read-only --cap-drop ALL --security-opt no-new-privileges \
  --user "$(id -u):$(id -g)" --tmpfs /tmp:rw,nosuid,nodev,size=128m \
  --mount "type=bind,src=$work,dst=/work" --workdir /work/artifacts/api-server \
  --env HOME=/tmp --env CI=true --env MATCHRV_SYNTHETIC_SMOKE=1 \
  "$image" bash -euc '
    test ! -e /work/lib/agent-core/data
    node node_modules/vitest/vitest.mjs run --config vitest.synthetic-luxury.config.ts test/synthetic-luxury.isolated.ts
    node node_modules/vitest/vitest.mjs run --config vitest.synthetic-luxury.config.ts test/home-inventory-summary.test.ts
  ' >/dev/null
# Verify the limits and network isolation before executing any project code.
test "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$name")" = none
test "$(docker inspect --format '{{.HostConfig.Memory}}' "$name")" = 1610612736
test "$(docker inspect --format '{{.HostConfig.MemorySwap}}' "$name")" = 1610612736
test "$(docker inspect --format '{{.HostConfig.Privileged}}' "$name")" = false
test "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$name")" = true
test "$(docker inspect --format '{{len .HostConfig.Mounts}}' "$name")" = 1
test "$(docker inspect --format '{{.HostConfig.PidMode}}' "$name")" != host
timeout --signal=TERM --kill-after=10s 120s docker start -a "$name"
test "$(docker inspect --format '{{.State.ExitCode}}' "$name")" = 0
