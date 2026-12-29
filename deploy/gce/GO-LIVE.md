# Go-live: shopper app on matchrv.com, dealer site on dealer.matchrv.com, Market Pulse

Nothing here has been run against production. Each step needs Jonathan's go, has a check, and has an undo.
DNS is already in place: `matchrv.com` and `dealer.matchrv.com` both resolve to `34.171.66.221` (checked 2026-12-06).

**Replace the VM copy of this script before the next release.** `/opt/matchrv/golive/go-live.sh` on matchrv-core is older than `deploy/gce/go-live.sh` in this repo. Back up the VM file, then install the repo copy (from the staged release or a checkout of this branch). Do not run stage, smoke, or switch with the older VM script.

```sh
sudo cp -a /opt/matchrv/golive/go-live.sh /opt/matchrv/golive/go-live.sh.bak-$(date +%Y%m%d-%H%M%S)
sudo install -m 755 deploy/gce/go-live.sh /opt/matchrv/golive/go-live.sh
```

## What changes for visitors

| URL | Today | After |
| --- | --- | --- |
| `https://matchrv.com/` | Dealer AI-visibility homepage | 302 to `/app`, the shopper app (same app as the phone app) |
| `https://matchrv.com/app` | Not deployed (main only) | Shopper app with Market Pulse on each RV and a `/app/pulse` overview |
| `https://dealer.matchrv.com/` | HTTPS fails (no Caddy site) | Dealer homepage, same content as today's matchrv.com homepage |
| `matchrv.com/lotai`, `/visibility-report`, `/visibility-solution`, `/for-dealers`, `/book`, `/dealer-tools`, `/dealers/chatgpt-advertising`, `/dealers`, `/dealers/login`, `/dealer-login`, `/advertising` | Dealer pages on the apex | 301 to the same page on `dealer.matchrv.com` |
| `matchrv.com/about`, `/contact` | Dealer copy | Shopper copy on the apex; dealer copy on the dealer host |
| `/mcp`, `/mcp/v1`, `/api/*`, `/.well-known/*`, `/ops/*`, `/swipe`, `/listing/*`, `/rvs/*` | Apex | Unchanged. Never redirected. |

Every dealer page on today's homepage and sitemap was compared block by block against the new dealer
build: all page content is present. The only differences are the shared header/footer (shopper links removed;
phone and email kept).

## Steps (run as root on matchrv-core, from a checkout of this branch at `deploy/gce/`)

0. **Upload the release** (from a workstation): `git archive --format=tar.gz -o matchrv-src-<sha>.tar.gz <sha>`,
   then copy it to `/opt/matchrv/staging-upload/`.
1. **Stage** — `go-live.sh stage <sha>`: unpack, install, build, link the live inventory snapshot. Live site untouched.
   Undo: `rm -rf /opt/matchrv/releases/<sha>`.
2. **Pulse data** — run the export once (`deploy/gce/pulse-export-job.sh deploy && … run`, or locally
   `node scripts/pulse/export-pulse-history.mjs --upload` with a token), then `go-live.sh pulse-install`.
   Adds `exports/pulse/*` to the bucket and `/var/data/pulse/`. Undo: `pulse-export-job.sh remove`;
   `systemctl disable --now matchrv-pulse-pull.timer`. Without this file Pulse still rates prices; history and
   days listed are blank.
3. **Smoke** — `go-live.sh smoke <sha>`: runs the new release on `127.0.0.1:10002` with `/var/data` read-only
   and runs every check below. Live site untouched. Pick a time away from the inventory restarts
   (00:30, 05:30, 10:30, 15:30, 20:30 UTC).
   Production `MemoryMax=3400M` gives Node a default V8 heap of about 1748 MB. The old smoke
   `MemoryMax=1800M` gave only about 924 MB, which OOMs after the ~638 MB snapshot loads.
   Smoke now starts with `--max-old-space-size=2048` and `MemoryMax=2560M`. The script reads
   `MemAvailable` and refuses to start unless at least 2304 MB is free (2048 MB heap + 256 MB
   production headroom). A leftover `matchrv-smoke` unit is stopped and `reset-failed` before
   start and again on exit.
4. **Switch** — `go-live.sh switch <sha>`: points `/opt/matchrv/current` at the release and restarts.
   Same ~35 s pause as the 5-hourly inventory restart (Caddy holds requests up to 30 s).
   If `wait_listings` or `verify` fails after the restart, switch rolls back to the previous
   release automatically and exits non-zero. Manual undo: `go-live.sh rollback`
   (previous release `fdc9facf…` stays on disk).
5. **Dealer HTTPS** — `go-live.sh caddy`: adds the `dealer.matchrv.com` site, keeps the `/api/admin` 404 rule,
   reloads Caddy (no restart), waits for the certificate. Undo: `go-live.sh caddy-rollback`.
6. **Check from outside** — `curl -sI https://matchrv.com/`, `https://dealer.matchrv.com/`,
   `https://matchrv.com/lotai`, and an MCP `initialize` against `https://matchrv.com/mcp`; open the ChatGPT
   plugin and run one search.

Instant partial undo without a redeploy: set `CONSUMER_HOME=site` in `/etc/matchrv/matchrv.env` and restart;
matchrv.com/ serves the previous shopper homepage again while everything else stays.

## Checks `go-live.sh verify` runs

matchrv.com `/` depends on `CONSUMER_HOME`: `gateway` (default) is 200 and the body must contain
`Find your next RV.` and `over 150,000`; `app` is 302 → `/app/`; `site` is 200.
`/app` 200; `/lotai`, `/visibility-solution`, `/dealers/login` 301 → dealer host;
`/swipe` 200; `/api/pulse` and `/api/market-pulse/health` 200; sitemap 200; dealer `/`, `/lotai`, `/book`,
`/for-dealers` 200; dealer `/shop` 301 → apex; `/mcp` initialize 200 (not a redirect).
Luxury and Newmar host, sitemap, catalog, lead-form, and `/mcp/luxury` checks stay in the script.

## Market Pulse: what is and is not shown

- Deal tag (Great Deal / Fair Market / Above Market): the unit's asking price against the 25th and 75th
  percentile of comparable asking prices — same make, model and floorplan, model year within 1, same
  condition — needing at least 5 listings from 3 different dealers. Otherwise "not enough data".
- Price history and "listed at least N days": from BigQuery `unit_facts`/`unit_events`; tracking began
  2026-09-17, so days listed are a floor.
- Not shown: verified sale prices (MatchRV has none), market-wide days-on-market medians (they would describe
  when MatchRV added each dealer), buyer closing uploads with the $50 credit, and emailed price alerts. The last
  two are built in the app but switched off until approved.
