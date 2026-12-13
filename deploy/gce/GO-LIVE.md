# Go-live: shopper app on matchrv.com, dealer site on dealer.matchrv.com, Market Pulse

Production runs on Google Compute Engine. Check the active release and environment before any switch.
Merging a PR does not refresh the bundled Expo app or change the live VM.

## Shopper release checks

1. Build and test MatchRV-APP [PR 5](https://github.com/MatchRV/MatchRV-APP/pull/5) with any later UX changes preserved. Compare the existing buyer-app/SOURCE_COMMIT against the intended app commit. From mobile, run `EXPO_WEB_BASE_URL=/app npm run export:web` in a clean Linux checkout. Package the verified dist contents as artifacts/api-server/buyer-app and record the exact app commit in SOURCE_COMMIT. Never use a partial export.
2. Leave HOME_APP_FILTERS unset for the swipe fallback. Only set HOME_APP_FILTERS=1 after the packaged app honors /app/?from=home&type=class_a&zip=98444&max=75000 on first load. Verify filters and a 250 mile radius with a fresh session. Unset and restart to roll back that integration.
3. In isolated staging with synthetic data, disabled external transports and a test inbox, verify one authorized contact, queue, failure, duplicate and dry run. Verify that saves and price alerts produce no dealer contact. Check /ops/leads and /ops/leads-dashboard/forms separately. Never replay historical forms automatically. Verify LEAD_TRACKING_ENABLED and receipt settings separately without printing keys.
4. Verify /mcp using type, price and location without skip flags. Confirm a shortlist, preserved price ceiling, no implied tow approval, then a vague request that still asks one question. Refresh installed client guidance when publishing the MCP change.
5. Compare non-bot website_inquiry_step actions (inquiry_open, preview_ready, preview_error, confirm_click, send_error) to server inquiry_outcome. Count unique canonical inquiry IDs for leads. Keep dealer clicks, tests, anonymous requests, queued submissions and dealer acknowledgments separate. Exclude staging and monitoring.

## What changes for visitors

| URL | Original baseline | Intended behavior |
| --- | --- | --- |
| `https://matchrv.com/` | Dealer AI-visibility homepage | 200 gateway with inventory search by default, 302 to `/app/` only for CONSUMER_HOME=app |
| `https://matchrv.com/app` | Not deployed (main only) | 301 to `/app/`, then shopper app with Market Pulse on each RV and a `/app/pulse` overview |
| `https://dealer.matchrv.com/` | Before Caddy setup | Dealer homepage, same content as today's matchrv.com homepage |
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
   (00:30, 05:30, 10:30, 15:30, 20:30 UTC): the VM has ~2.4 GB free and the smoke copy needs ~1.5 GB.
4. **Switch** — `go-live.sh switch <sha>`: points `/opt/matchrv/current` at the release and restarts.
   Same ~35 s pause as the 5-hourly inventory restart (Caddy holds requests up to 30 s).
   Undo: `go-live.sh rollback` (previous release `fdc9facf…` stays on disk).
5. **Dealer HTTPS** — `go-live.sh caddy`: adds the `dealer.matchrv.com` site, keeps the `/api/admin` 404 rule,
   reloads Caddy (no restart), waits for the certificate. Undo: `go-live.sh caddy-rollback`.
6. **Check from outside** — `curl -sI https://matchrv.com/`, `https://dealer.matchrv.com/`,
   `https://matchrv.com/lotai`, and an MCP `initialize` against `https://matchrv.com/mcp`; open the ChatGPT
   plugin and run one search.

Instant partial undo without a redeploy: set `CONSUMER_HOME=site` in `/etc/matchrv/matchrv.env` and restart;
matchrv.com/ serves the previous shopper homepage again while everything else stays.

## Checks `go-live.sh verify` runs

matchrv.com `/` 200 with the search form in gateway mode, 302 to `/app/` in app mode or 200 in site mode. `/app` 301 and `/app/` 200; `/lotai`, `/visibility-solution`, `/dealers/login` 301 → dealer host;
`/swipe` 200; `/api/pulse` and `/api/market-pulse/health` 200; sitemap 200; dealer `/`, `/lotai`, `/book`,
`/for-dealers` 200; dealer `/shop` 301 → apex; `/mcp` initialize 200 (not a redirect).

## Market Pulse: what is and is not shown

- Deal tag (Great Deal / Fair Market / Above Market): the unit's asking price against the 25th and 75th
  percentile of comparable asking prices — same make, model and floorplan, model year within 1, same
  condition — needing at least 5 listings from 3 different dealers. Otherwise "not enough data".
- Price history and "listed at least N days": from BigQuery `unit_facts`/`unit_events`; tracking began
  2026-09-17, so days listed are a floor.
- Not shown: verified sale prices (MatchRV has none), market-wide days-on-market medians (they would describe
  when MatchRV added each dealer), buyer closing uploads with the $50 credit, and emailed price alerts. The last
  two are built in the app but switched off until approved.
