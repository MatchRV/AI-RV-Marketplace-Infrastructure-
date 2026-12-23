#!/usr/bin/env bash
# Hosted-CI-only. No production VM, credentials, inventory or config.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "$(docker context show)" = default
test -z "${DOCKER_HOST:-}"
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
work="$(mktemp -d)"
name="matchrv-capacity-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT
mkdir -p "$work/artifacts/api-server/test" "$work/artifacts/rv-marketplace" "$work/lib/agent-core/src" "$work/scripts" "$work/fixture/state"
# Exact built server plus web shells; no source snapshot or live storage.
cp -a artifacts/api-server/dist artifacts/api-server/home artifacts/api-server/buyer-app artifacts/api-server/package.json "$work/artifacts/api-server/"
cp -a artifacts/rv-marketplace/dist "$work/artifacts/rv-marketplace/"
cp package.json "$work/"
cp -a node_modules "$work/"
cp -a artifacts/api-server/node_modules "$work/artifacts/api-server/"
cp lib/agent-core/package.json "$work/lib/agent-core/"
cp -a lib/agent-core/node_modules "$work/lib/agent-core/"
# Generator sources: replace reference tables with empty synthetic stubs. The
# exact compiled server retains its ordinary bundled public reference tables;
# none of its real inventory data directories are mounted.
for f in lib/agent-core/src/*.ts; do
  case "$(basename "$f")" in dealer-registry.ts|dealer-city-coords.ts|vin-sleeps.ts|manufacturer-spec-records.ts) continue;; esac
  cp "$f" "$work/lib/agent-core/src/"
done
for f in dealer-registry dealer-city-coords vin-sleeps manufacturer-spec-records; do
  printf 'export * from "../../../artifacts/api-server/test/synthetic-luxury-empty.js";\n' > "$work/lib/agent-core/src/$f.ts"
done
cp artifacts/api-server/test/synthetic-luxury-{empty,fixture,capacity-fixture}.ts "$work/artifacts/api-server/test/"
cp scripts/ci-luxury-runtime-probe.mjs "$work/scripts/"
test ! -e "$work/lib/agent-core/data"
test ! -e "$work/.git"
test ! -e "$work/.env"
image=node:22.22.0-bookworm
docker pull "$image"
create() {
  local memory="$1"; shift
  docker create --name "$name" --network none --memory "${memory}m" --memory-swap "${memory}m" --pids-limit 256 \
    --read-only --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" \
    --tmpfs /tmp:rw,nosuid,nodev,size=128m --mount "type=bind,src=$work,dst=/work" --workdir /work \
    --env HOME=/tmp --env CI=true --env MATCHRV_CAPACITY_SMOKE=1 \
    --env DISABLE_DB=1 --env NODE_ENV=production --env PORT=10002 \
    --env INQUIRY_DRY_RUN=1 --env INQUIRY_SAFETY_SWEEP=0 --env LEAD_TRACKING_ENABLED=0 \
    --env INQUIRIES_PATH=/work/fixture/state/inquiries.json --env LEARNED_FACTS_PATH=/work/fixture/state/facts.json \
    --env PULSE_HISTORY_PATH=/work/fixture/no-history.gz \
    --env INVENTORY_SNAPSHOT_PATH=/work/fixture/synthetic.snapshot.json.gz "$image" "$@" >/dev/null
  test "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$name")" = none
  test "$(docker inspect --format '{{.HostConfig.Memory}}' "$name")" = "$((memory * 1024 * 1024))"
  test "$(docker inspect --format '{{.HostConfig.MemorySwap}}' "$name")" = "$((memory * 1024 * 1024))"
  test "$(docker inspect --format '{{.HostConfig.Privileged}}' "$name")" = false
  test "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$name")" = true
  test "$(docker inspect --format '{{len .HostConfig.Mounts}}' "$name")" = 1
  test "$(docker inspect --format '{{.HostConfig.PidMode}}' "$name")" != host
}
create 1536 node artifacts/api-server/node_modules/tsx/dist/cli.mjs artifacts/api-server/test/synthetic-luxury-capacity-fixture.ts /work/fixture/synthetic.snapshot.json.gz
timeout --signal=TERM --kill-after=10s 180s docker start -a "$name"
test "$(docker inspect --format '{{.State.ExitCode}}' "$name")" = 0
docker rm "$name" >/dev/null
test -s "$work/fixture/synthetic.snapshot.json.gz"
# First test a standalone-service budget comparable to the last reported
# production service limit, not side-by-side on the constrained VM.
create 3200 node scripts/ci-luxury-runtime-probe.mjs 3200
set +e
timeout --signal=TERM --kill-after=10s 300s docker start -a "$name"
rc=$?
set -e
docker inspect --format 'Standalone runtime: exit={{.State.ExitCode}} oomKilled={{.State.OOMKilled}}' "$name"
test "$rc" = 0
test "$(docker inspect --format '{{.State.ExitCode}}' "$name")" = 0
docker rm "$name" >/dev/null
# The historical co-resident smoke limit is a diagnostic, not a gate. Even
# if it passes here, never launch a second full process on the 4 GB live VM
# based on synthetic results.
rm -rf "$work/fixture/state"
mkdir "$work/fixture/state"
create 1800 node scripts/ci-luxury-runtime-probe.mjs 1800
set +e
timeout --signal=TERM --kill-after=10s 300s docker start -a "$name"
rc=$?
set -e
docker inspect --format 'Historical smoke budget: exit={{.State.ExitCode}} oomKilled={{.State.OOMKilled}}' "$name"
if [ "$rc" != 0 ]; then echo "::warning::Historical 1800 MiB smoke budget failed on fictional corpus. Do not repeat that smoke on production."; fi
