# GCP inventory freshness pipeline

Source for the Cloud Run jobs that re-read dealer listing pages and write
`inventory.units` in BigQuery project `main-business-514122`.

This tree was imported from the deployed images on 2026-12-25. The per-image
folders are the as-deployed snapshots. `app/` is the working copy used for
the next image build.

## What runs today (until Jonathan deploys)

- `freshness-checker` (`inventory:v12`) reads one unit page per Cloud Tasks POST.
- `freshness-enqueue` (`inventory:v15`) is the daily scheduler.
- `inventory-export` (`inventory:v16`) merges `freshness_results` into `units`
  and writes the shoppable snapshot.

## Root cause of the unchecked units

`freshness-enqueue` dropped every host with `result='bot_wall'` in the last
7 days. About 400 dealer hosts return HTTP 403 to Google Cloud egress. Those
hosts were retried about every 8 days, got 403 again, and were skipped again
(Nov 18, 26, Dec 4, 12, 20). On the retry day the checker also skipped the
rest of the host after the first wall **without writing** `freshness_results`,
so most units on those hosts never received a `lastCheckedAt`. MCP search
holds a unit whose `lastSeenAt` is more than 30 days before the snapshot
build, so those units left the shoppable catalog.

A second bug: a unit URL that redirected to a search, brand, or index page
was classified `unconfirmed` with no `newStatus`. Export took the newest
`freshness_results` row in a 4-day window, so that `unconfirmed` hid an
earlier `gone`.

## Fix in `app/` (not deployed)

- Walled hosts stay on the daily enqueue. The checker still stops fetching a
  host after the first wall that day, and now records `skipped_bot_wall` so
  every unit gets a `lastCheckedAt`.
- Redirect off the unit URL onto a search/brand/index page is `gone`.
- Export prefers a decisive result (`live`/`gone`/`sold`/held) over a newer
  `unconfirmed` in the same window.
- Export writes `exports/freshness-coverage.json` and warns when units are
  never checked, last checked more than 30 days ago, or still unverified on a
  walled host past that window.

Honest user agent `MatchRV-collector/1.0`, robots.txt, and per-host delay are
unchanged. No CAPTCHA solving, spoofed browser headers, or proxy rotation.

## Tests (no BigQuery, no dealer fetches)

```sh
python3 gcp-inventory/dry_run_walled_hosts.py
python3 -m unittest discover -s gcp-inventory/tests -v
```

## Infra Jonathan would need to approve to roll out

1. Review and merge this PR. Do not deploy from the PR itself.
2. Build a new image from `gcp-inventory/` (`Dockerfile` copies `app/`) and
   update `freshness-checker`, `freshness-enqueue`, and `inventory-export`.
3. Decide egress. Retrying from default Cloud Run IPs will still 403 if the
   wall is aimed at Google Cloud. Options:
   - Enable Serverless VPC Access + Cloud NAT with a static IP, then ask
     dealers to allowlist that IP and `MatchRV-collector/1.0`.
   - Run the same checker from a non-Google-Cloud runner that keeps the
     honest UA, robots.txt, and 1.6 s per-host spacing.
4. After the first post-deploy freshness run, read
   `exports/freshness-coverage.json`. Hosts that stay walled should be listed
   there. Units still unverified past 30 days stay flagged; they are not
   treated as live.
5. Optional later: the undeployed crawl-delay queue change in
   `local-repo-undeployed/enqueue.py` is unrelated and still not deployed.
