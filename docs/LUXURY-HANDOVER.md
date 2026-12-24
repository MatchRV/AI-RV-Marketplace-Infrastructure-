# MatchRV Luxury — Project Roll Tide Handover & Progress Report

**Last updated:** 2026-12-24  
**Active production release branch:** `cursor/tiffin-ritual-shopper-0695` (NOT `main`)  
**Previous production release commit (still live on VM):** `bdce9f3482b57e9327a3907ecd6768cb2da0b03f`  
**Merged fixes on `cursor/tiffin-ritual-shopper-0695`:** PR #152 (`9c405730acbcfb59c28f2b498041f33909cbc532`), PR #153 (`6cb01dd142b1822196c177221e39290492271b5a`)  
**Existing rollback release:** `8a51a8486feef3e6b81405bcefd18cbf779ee60f`  
**Current branch:** `feat/luxury-prevost-converters-and-sync` (based on `6cb01dd`)  
**Founder:** Jonathan Kitchel (`jonathan@matchrv.com`)

> This handover records **verified facts only**. Where an external action (GCE VM deployment, live Zoho inbox delivery confirmation, or external agent directory publication) has not been executed from this environment, it is marked clearly as **pending operator execution**.

---

## 1. Verified Live Production Findings & Root Causes (2026-12-23)

Live inspection of `https://luxury.matchrv.com/?view=swipe&make=Tiffin%2CNewmar%2CForetravel` and `https://luxury.matchrv.com/` confirmed:

1. **Class B vans dominated Luxury inventory**: `1,478` coaches were shown (`956` Tiffin + `490` Newmar + `32` Foretravel). **14 of the first 15 swipe cards (93.3%)** and **23 of 24 page-1 grid cards** were Tiffin Class B Sprinter camper vans (`GH1`, `GH1-SE`, `GT1`, `GT2`, `$139,995–$164,995`).
   - **Root cause**: `routes/swipe.ts` used a broad `motorhomesOnly` filter where `MOTORHOME_TYPES` included `class_b` and `class_c`, and `sortCatalogRows` sorted `best_match` as `year DESC, price ASC` with no location, pushing the cheapest 2027 Class B vans to position #1.
2. **Anomalous pricing & placeholder/broken photography**:
   - Card 1 was a `2027 Newmar Essex` priced at **`$98,900`** with an `"IMAGE COMING SOON"` graphic (`d17qgzvii7d4wm.cloudfront.net/.../1_3200_5096859_309192763.jpg`).
   - **7 of the first 15 swipe cards** had unusable/placeholder images: 5 `"THIS UNIT IS IN TRANSIT"` graphics (`la-mesa-rv/.../unit-in-transit_eutjhq.png`), 1 floorplan diagram (Card 2, `Conejo`), and 1 blank image box (Card 12), plus grid Card 14 blank (`grv-cdn.com/.../P1610606-1536x864.jpg`) and Card 19 generic fallback (`images.poulsborv.com/cdn/prod/rvs.webp`).
   - Homepage Tiffin collection card rendered a `2027 Tiffin GH1` Class B van; Newmar card rendered `"IMAGE COMING SOON"`.
3. **Non-luxury series exposed in filters**: The `Series` dropdown listed `Wayfarer`, `Allegro Bay`, `Allegro Open Road`, `Bay Star`, `Canyon Star`, `Super Star`, `Supreme Aire`, and `Grand Star`.
4. **Missing flagship brands & multimillion-dollar ceiling**: `luxury-scope.ts` restricted the combined catalog to 3 brands (`Tiffin`, `Newmar`, `Foretravel`), and normalization/frontend pricing caps sat at `$2,000,000`, blocking legitimate high-end Prevost conversions (`Marathon`, `Liberty`, `LOKI`, etc.).

### 2026-12-24 Live Production Probe (Why Bad Units Are Still Visible Right Now)
- `GET https://luxury.matchrv.com/api/luxury/catalog/summary` returned **HTTP `503`** (`{"error":"database_disabled", ...}`), proving the GCE VM (`matchrv-core-20261108`, `34.171.66.221`) is **still running pre-PR-#152 release `bdce9f3`**.
- `GET https://luxury.matchrv.com/api/swipe/catalog?limit=10&make=Tiffin` returned **`2027 Tiffin GH1 (class_b)`** and **`2027 Tiffin GT1 (class_b)`**.
- Merging PR #152 (`9c40573`) and PR #153 (`6cb01dd`) into `cursor/tiffin-ritual-shopper-0695` does **not** automatically deploy to the VM. `go-live.sh stage` + `go-live.sh switch` must be run on `matchrv-core-20261108` to replace the live catalog.
- Fresh audit of all admitted Tiffin snapshot rows confirmed **0** non-diesel, Class B, Class C, Wayfarer, GH1/GH2/GT1/GT2, Cahaba, Midas, Open Road, Allegro Bay, gas, or photoless rows (`Allegro Bus`: 140, `Phaeton`: 161, `Allegro RED`: 106, `Allegro Breeze`: 64, `Byway`: 21, `Zephyr`: 10). One admitted Tiffin Allegro Red had `stockNumber: "Sale Pending"` (`stk:gladesrv.net:fort-myers:Sale Pending`) and is now explicitly rejected by `SALE_PENDING_OR_SOLD_RX` (`sale_pending_or_sold_marker`).

---

## 2. Fresh Snapshot Inventory Audit (Post-`isSentinelPrice` Refinement)

Run against `lib/agent-core/data/inventory.snapshot.json.gz` (`132,525` total units from `1,605` dealers, built `2026-11-10T16:54:16.000Z`, `122,845` screened rows) via `MATCHRV_BRAND_AUDIT=1` using snapshot-anchored `nowMs`:

### Candidate Funnel (`4,267` luxury-brand candidates)

| Dimension | Breakdown |
|---|---|
| **RV class** | `class_a`: 2,304 · `class_c`: 1,452 · `class_b`: 495 · `travel_trailer`: 11 · `fifth_wheel`: 5 |
| **Availability** | `available`: 3,610 · `quarantined_stale_or_quality`: 588 · `unknown`: 69 |
| **Photo quality** | `usable_complete_gallery`: 2,477 · `usable_exterior_photo`: 1,686 · `placeholder_or_invalid_photos`: 68 · `floorplan_only`: 36 |
| **Price bucket (all candidates)** | `$25k-$149k`: 2,174 · `$150k-$249k`: 1,018 · `$250k-$499k`: 700 · `$500k-$999k`: 268 · `$1M-$2M`: 40 · `sentinel_placeholder`: 37 · `<$25k`: 28 · `>$2M`: 2 |

### Verified Unique Luxury Output: **`1,069`** coaches (`639` complete galleries · `347` flagship · `722` luxury · `0` duplicates collapsed in this snapshot)

*(Note: tightened `isSentinelPrice` rescued 16 legitimate `*99999` coaches — e.g. `$399,999` Featherlite H3-45 & Foretravel IH-45 — raising verified count from 1,053 to 1,069 while still blocking repeated-digit sentinels like `$888,888`, `$999,999`, `$1,333,333`.)*

| Manufacturer / Builder | Verified Count | Prevost Conversion Count |
|---|---|---|
| Tiffin | 504 | — |
| Newmar | 327 | — |
| Entegra Coach | 92 | — |
| American Coach | 68 | — |
| Foretravel | 45 | — |
| Country Coach | 11 | 1 |
| Monaco | 7 | — |
| Newell Coach | 5 | — |
| Liberty Coach | 4 | 4 |
| Featherlite Coaches | 2 | 2 |
| Marathon Coach | 2 | 2 |
| Millennium Luxury Coaches | 1 | 1 |
| Beaver | 1 | — |
| LOKI Coach | 0 (in snapshot; live adapter ready at `/loki`) | 0 |

| Year Bucket | Count | Price Bucket (Eligible) | Count |
|---|---|---|---|
| `pre-2000` | 7 | `$25k-$149k` | 295 |
| `2000-2009` | 104 | `$150k-$249k` | 269 |
| `2010-2014` | 133 | `$250k-$499k` | 311 |
| `2015-2019` | 285 | `$500k-$999k` | 173 |
| `2020-2024` | 173 | `$1M-$2M` | 21 |
| `2025+` | 367 | `>$2M` | 0 (2 raw `>$2M` Prevost H3-45 stubs lacked verified converter attribution) |

### Top Model Families
Tiffin Phaeton (161), Tiffin Allegro Bus (141), Newmar Dutch Star (113), Newmar Ventana (111), Tiffin Allegro RED (106), Tiffin Allegro Breeze (65), Entegra Aspire (39), Newmar Mountain Aire (27), American Eagle (25), Entegra Anthem (25), Tiffin Byway (21), American Dream (21), Newmar New Aire (18), Newmar Ventana LE (16), Newmar Kountry Star (14), Foretravel Presidential (14), Foretravel REALM (13), Entegra Cornerstone (13), Newmar Essex (12), American Revolution (10), Tiffin Zephyr (10), Entegra Reatta XL (8), Foretravel U-Series (6), American Tradition (6), Newmar London Aire (6), Newell Custom Coach (5), Newmar Northern Star (5), American Heritage (5), Entegra Reatta (5), Newmar King Aire (5), Liberty Prevost H3-45 (4), Monaco Signature (4), Country Coach Magna (4), Foretravel Nimbus (3), Foretravel Phenix (3), Foretravel IH-45 (3), Monaco Executive (3).

### Top Exclusion Reasons (candidates can match multiple reasons)
`entegra_nonqualifying_model`: 1,689 · `non_class_a_class_c`: 1,452 · `price_below_luxury_floor`: 1,041 · `tiffin_nonqualifying_or_gas_model`: 710 · `screen_stale_listing`: 588 · `stale_listing`: 588 · `excluded_gas_powertrain`: 508 · `non_class_a_class_b`: 495 · `newmar_nonqualifying_or_gas_model`: 355 · `excluded_class_c_or_super_c`: 145 · `excluded_class_b_or_expedition`: 95 · `status_unknown`: 81 · `placeholder_or_invalid_photos`: 68 · `monaco_nonqualifying_model`: 59 · `sentinel_placeholder_price`: 37 · `floorplan_only`: 36 · `missing_dealer_metadata`: 22 · `unverified_prevost_converter`: 22 · `excluded_commercial_or_bare_bus`: 16 · `excluded_towable`: 12 · `non_class_a_travel_trailer`: 11 · `manufacturer_not_in_luxury_allowlist`: 10 · `newmar_kountry_star_unverified_fuel`: 8 · `american_coach_nonqualifying_model`: 7 · `non_class_a_fifth_wheel`: 5 · `beaver_nonqualifying_model`: 4.

---

## 3. Architecture Implemented

### Strict Luxury Eligibility & Pricing Policy
- [`artifacts/api-server/src/lib/luxury-eligibility.ts`](../artifacts/api-server/src/lib/luxury-eligibility.ts): Fail-closed `evaluateLuxuryEligibility`, `deduplicateLuxuryUnits`, `isSentinelPrice`, `extractPrevostPlatform`, `LUXURY_MAX_PRICE_USD = 10_000_000`.
  - Cross-checks manufacturer, model family, model year, RV class, fuel/powertrain, chassis, title, status, `lastSeenAt` staleness (`STALE_LISTING_MAX_AGE_DAYS`, default 30 relative to `nowMs`), sentinel prices, impossible new-flagship prices (`$98,900` 2027 Essex rejected), and exterior photography.
  - Excludes Class B, B+, C, Super C, gas Class A, towables, mislabeled models (`Allegro Bay`, `Super Star`, `Supreme Aire`, `Cypress`, `Patriot`, 2027 `Insignia 24B`), bare Prevost shells, commercial/entertainer buses (`Star Bus`, `VIP Bus`), and LOKI Expedition/Basecamp.
  - Preserves classic/vintage luxury coaches (no arbitrary model-year cutoff — e.g. `1999 Newell` admitted).
  - General marketplace (`matchrv.com`), `tiffin.matchrv.com`, `newmar.matchrv.com`, and `dealer.matchrv.com` are completely untouched.
- [`lib/agent-core/src/brands.ts`](../lib/agent-core/src/brands.ts) & [`lib/agent-core/src/normalize.ts`](../lib/agent-core/src/normalize.ts): Canonical luxury brands added; `$10M` ceiling permitted for Class A luxury candidates while preserving `$2M` cap for general RVs.

### Photography Enforcement & SSRF Protection
- [`artifacts/api-server/src/lib/luxury-photos.ts`](../artifacts/api-server/src/lib/luxury-photos.ts): Request-safe URL screening (zero fetch/decode). Rejects unsafe/private URLs, placeholders, coming-soon, in-transit, sold graphics, logos, `/sku/`, `/rvs.webp`, floorplans, and interior-only galleries. Fixed regex bug so Drupal `/sites/default/files/` URLs are **not** falsely rejected.
- [`artifacts/api-server/src/services/luxury-photo-validator.ts`](../artifacts/api-server/src/services/luxury-photo-validator.ts): Offline/background-only DNS/IP SSRF guard (`isPrivateOrReservedIp`, `assertPublicHost`), `redirect: "error"`, 4s timeout, 2.5MB cap, JPEG/PNG decode via `photo-look.ts`, bounded cache, plus validated `recordClientPhotoFailure` endpoint (`POST /api/luxury/photo-failure`). Zero image decoding in HTTP request handlers (`listings-photo-request.test.ts` passes).
- Frontend fallback & broken-card suppression in `shop-explorer.tsx`, `swipe-card.tsx`, `detail-sheet.tsx`, `luxury.tsx`, and `luxury-loki.tsx`: cycles through verified exterior candidates on `onError`/`naturalWidth < 2`, reports failures to `/api/luxury/photo-failure`, removes broken cards cleanly, and adjusts displayed counts honestly.

### Unified Luxury Enforcement & Bypass Prevention
- Applied identically across `GET /api/swipe/catalog`, `GET /api/swipe/units/:id`, `GET /api/listings`, `GET /api/listings/:id`, SSR `/listing/:id` (301s non-Luxury slugs to `https://matchrv.com/listing/:id`), `GET /api/luxury/catalog/summary`, `GET /api/luxury/ops/registry/:id/matches`, `POST /api/luxury/agent/concierge`, and `/mcp/luxury`.
- General `/mcp` and `/mcp/v1` frozen 11-tool contracts are completely untouched (`mcp-refine-walkthrough.test.ts` and `inquiry-safety-net.test.ts` pass).

### LOKI Coach Live Inventory Integration & Multi-Converter Architecture
- **Live website audit (`https://www.lokicoach.com/`, 2026-12-23)**: Server-rendered Drupal 10 (`starkev` theme). `robots.txt` (HTTP 200) does **not** disallow `/featured-builds`, `/inventory`, `/builds/*`, `/node/*`, or `/sitemap.xml`. No Terms of Use page prohibiting indexing exists (`/privacy` only).
- **Live inventory observed**: 18 Prevost H3-45 VIP builds — **7 explicitly `AVAILABLE` / `AVAILABLE / PRE-OWNED`** (`LC039`, `LC036`, `LC032`, `LC030`, `LC029`, `LC026`, `LC014-1452`, all Price on Request), **11 `SOLD`**, plus excluded `-preview` sitemap URLs and `LC6295` (Basecamp Coach collaboration).
- **Modules**:
  - [`types.ts`](../artifacts/api-server/src/services/luxury-converters/types.ts): Reusable `ConverterInventoryAdapter` interface.
  - [`http-client.ts`](../artifacts/api-server/src/services/luxury-converters/http-client.ts): Host allowlist, SSRF guard, `robots.txt` Disallow/Crawl-delay parser, pacing, bounded retries, 5 MiB cap.
  - [`loki-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/loki-adapter.ts): Drupal `.views-row` & Blazy parser, strict availability gating, Expedition/Basecamp exclusion, `structureWarnings`, floorplan-only quarantine.
  - [`store.ts`](../artifacts/api-server/src/services/luxury-converters/store.ts): Atomic overlay store (no `form-leads` transitive import — clean for CI sandboxes), 7-day staleness guard, automatic removal on `SOLD`, ops health reporting (`GET /api/luxury/ops/converters/health`).
  - [`scripts/sync-luxury-converters.ts`](../scripts/sync-luxury-converters.ts): Scheduled CLI runner (`--dry-run`, `--source=loki`).
  - [`luxury-loki.tsx`](../artifacts/rv-marketplace/src/pages/luxury-loki.tsx): Dedicated `/loki` collection with Double/Triple/Quad slide filters, photo fallback, compare support, source attribution, and honest empty-state Factory Order / Registry experience.
- **6-Source Live Converter & Specialist Integration (`--source=all`, verified `2026-12-24`, `0` `structureWarnings`, `0` `errors`, all 6 `robotsAllowed: true`)**:

| Source | Adapter | Discovered | Available | Skipped / Sold | Quarantined | Verified Coaches |
|---|---|---:|---:|---:|---:|---|
| `loki` (`lokicoach.com`) | [`loki-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/loki-adapter.ts) | 18 | **7** | 11 | 0 | 7 LOKI Coach H3-45 VIP (Price on Request) |
| `liberty` (`libertycoach.com`) | [`liberty-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/liberty-adapter.ts) | 49 | **6** | 43 | 0 | 6 Liberty Coach Elegant Lady (26–50 photos + mileage) |
| `millennium` (`millenniumluxurycoaches.com`) | [`millennium-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/millennium-adapter.ts) | 102 | **12** | 90 | 0 | 12 Millennium H3-45 / X3-45 (30–52 photos) |
| `featherlite` (`featherlitecoaches.com`) | [`featherlite-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/featherlite-adapter.ts) | 36 | **6** | 27 | 3 (`missing_model_year`) | 6 Featherlite / Epic Prevost (`$589k–$1.97M` & POR) |
| `emerald` (`emeraldluxurycoaches.com`) | [`emerald-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/emerald-adapter.ts) | 20 | **1** | 19 | 0 | 1 Emerald `#29` (17 signed Glide photos) |
| `olympia` (`olympialuxurycoaches.com`) | [`olympia-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/olympia-adapter.ts) | 38 | **13** | 25 | 0 | 2 Marathon (`#1273` `$1.299M`, `#1143` `$599k`), 2 Liberty (`#726`, `#777`), 2 Emerald (`$2.199M`, `$1.449M`), 3 Featherlite, 2 Foretravel, 1 American Coach, 1 Country Coach |
| **Total** | | **263** | **45** | **215** | **3** | **41 Prevost conversions + 4 flagship non-Prevost coaches** |

  - **Hot-reload overlay & scheduled timer**: `store.ts` now uses an `mtimeMs`-keyed disk cache so `matchrv-luxury-converters.timer` (every 6 hours via `deploy/gce/go-live.sh converters-install`) updates `/var/data/luxury-converter-inventory.json` live with **no server restart**.
  - **Safe redirect & spec accuracy**: `http-client.ts` permits up to 2 same-allowlist HTTPS redirects with DNS/IP SSRF validation (returning `currentUrl`). `olympia-adapter.ts` extracts mileage, slideouts, and features strictly from the coach's own Webflow card (zero sibling carousel leakage) and filters 4-digit model years out of `buildNumber`. `luxury-eligibility.ts` scopes build-number & dealer-stock deduplication keys by `conversionBuilder`.
  - **Blocked / partner-feed-only sites (NOT bypassed)**: `www.marathoncoach.com` and `www.newellcoach.com` return Cloudflare Managed Challenges (`HTTP 403`). MatchRV does **not** bypass Cloudflare; Marathon Coach Prevost conversions are surfaced through the open `olympia` adapter and snapshot until authorized feeds are approved by Jonathan.

### Luxury Concierge Agent & `/mcp/luxury` (Not Yet Published Externally)
- [`luxury-concierge-agent.ts`](../artifacts/api-server/src/services/luxury-concierge-agent.ts) & [`mcp-luxury.ts`](../artifacts/api-server/src/mcp-luxury.ts) (using workspace `@modelcontextprotocol/server` + `@modelcontextprotocol/node` with `mcpSchema` shim matching `mcp-v1.ts`).
- 4 read-only tools: `search_luxury_coaches`, `get_luxury_coach`, `compare_luxury_coaches`, `luxury_concierge_guide`.
- Inline `ConciergeAdvisor` UI in [`luxury.tsx`](../artifacts/rv-marketplace/src/pages/luxury.tsx) wired to `POST /api/luxury/agent/concierge` with `data-ph-no-capture`.
- **Status**: Implemented and tested locally. **NOT published** to OpenAI / external agent directories.

### Storefront Experience, Attribution & Privacy
- Obsidian/graphite (`#0D0D0C`, `#141413`), champagne (`#D9BD86`), and ivory (`#F8F5ED`) editorial theme across [`luxury.tsx`](../artifacts/rv-marketplace/src/pages/luxury.tsx), [`luxury.css`](../artifacts/rv-marketplace/src/pages/luxury.css), and [`luxury-loki.tsx`](../artifacts/rv-marketplace/src/pages/luxury-loki.tsx).
- Verified `posthog-ssr.test.ts` disables session replay, autocapture, and exception payloads on `luxury.matchrv.com` (including `/loki`), `newmar.matchrv.com`, and `/luxury-registry`. All forms carry `data-ph-no-capture`.
- **Andrew Steele partnership & 5-campaign plan ($0 spend, no outreach)**: See [`docs/luxury-concierge-operations.md`](./luxury-concierge-operations.md). Campaigns: `luxury_inventory`, `luxury_factory_order`, `luxury_private_collection`, `luxury_registry`, `luxury_andrew_steele`.

---

## 4. Verification Results (Local)

- `tsc -b ../../tsconfig.json`, `typecheck:agent`, `api-server typecheck`, `rv-marketplace tsc --noEmit`: **PASS**
- `node --check deploy/gce/verify-luxury-leads.mjs && bash -n deploy/gce/go-live.sh scripts/ci-isolated-luxury-smoke.sh scripts/ci-luxury-brand-audit.sh`: **PASS**
- `pnpm build:web && pnpm build:api`: **PASS** (`dist/index.cjs` 3.0mb, 297ms)
- `@workspace/api-server` full suite: **68/68 test files, 642/642 tests PASS**
  - `DISABLE_DB=1 NODE_ENV=test pnpm test`: 66/68 files (640/642 tests) passed; the 2 `DISABLE_DB=1` env-mode mismatches (`test/advertising-redirect.test.ts`, `test/agent-leads.test.ts`) passed **2/2 files (10/10 tests)** when re-run in default PGlite/non-`DISABLE_DB` mode.
  - Includes `luxury-eligibility.test.ts` (36/36), `loki-adapter.test.ts` (5/5), `luxury-experience.test.ts` (3/3), `luxury-requests.test.ts` (7/7), `listings-photo-request.test.ts` (2/2), `mcp-refine-walkthrough.test.ts`, `inquiry-safety-net.test.ts` (23/23), `swipe-deck.test.ts` (24/24), `buyer-app.test.ts` (11/11).
- `@workspace/agent-core` full suite: **22/22 test files, 262/262 tests PASS**
- `@workspace/rv-marketplace` full suite: **19/19 test files, 128/128 tests PASS**
- `MATCHRV_SYNTHETIC_SMOKE=1 vitest run --config vitest.synthetic-luxury.config.ts test/synthetic-luxury.isolated.ts test/home-inventory-summary.test.ts`: **2/2 files, 5/5 tests PASS**
- `LUXURY_BROWSER_CHECK_LOCAL=1 pnpm --filter @workspace/scripts exec node src/luxury-browser-check.mjs`: **PASS** (desktop `1440x960` & mobile `390x844`, image fallback & broken-card removal, `/loki` slide tabs & empty state, 4 consent-gated forms, attribution, withdrawal, privacy notice opt-out, zero page errors, zero horizontal overflow)
- `MATCHRV_BRAND_AUDIT=1`: **PASS** (`1,069` verified unique coaches, exact tables in Section 2)

---

## 5. Pending Operator-Side Actions (GCE VM Deployment & Zoho Inbox Delivery)

Because `google-cloud-agy-remote-beta` / SSH access to `matchrv-core-20261108` (`34.171.66.221`) is not connected in this environment, the following steps must be executed by Jonathan/authorized VM operator after PR review & merge:

1. **Stage release (handles nested GitHub codeload tarball, preserves production buyer app bundle, passes `VITE_CLERK_*` & `VITE_POSTHOG_*` without printing secrets):**
   ```bash
   sudo /opt/matchrv/releases/<prev>/deploy/gce/go-live.sh stage <new-sha>
   ```
   *(Verify log prints `preserved production buyer-app bundle from current release`.)*
2. **Atomic switch + backup + auto-rollback verification:**
   ```bash
   sudo /opt/matchrv/releases/<new-sha>/deploy/gce/go-live.sh switch <new-sha>
   ```
   - Automatically backs up `/etc/matchrv/matchrv.env`, `/etc/caddy/Caddyfile`, and `/var/data/luxury-requests.json` to `/opt/matchrv/backups/luxury-<timestamp>` (`0600`).
   - Runs `wait_listings 10000` and `(verify 10000)` including `/loki` canonical, `class_a`-only scope checks, `Winnebago -> 0` bypass negative control, `/api/luxury/catalog/summary`, `/mcp`, and `/mcp/luxury` initialize.
   - **Automatically rolls back** `/opt/matchrv/current` if health or verification fails.
   - Do **not** run a second full-snapshot app beside production on the 3.8 GiB VM.
3. **Live lead storage & Zoho inbox delivery verification (synthetic probe, exact-ID cleanup):**
   ```bash
   sudo -u matchrv env LEADS_DASHBOARD_TOKEN="<from /etc/matchrv/matchrv.env>" \
     node /opt/matchrv/current/deploy/gce/verify-luxury-leads.mjs --verify-live --notify-owner
   ```
   - Confirm in Jonathan's Zoho inbox (`jonathan@matchrv.com`) that the single labeled synthetic test email actually arrived (SMTP acceptance alone is not inbox delivery proof).
4. **Install & run 6-source Prevost converter sync timer (updates `/var/data/luxury-converter-inventory.json` every 6 hours with zero restart via `mtimeMs` hot-reload):**
   ```bash
   sudo /opt/matchrv/releases/<new-sha>/deploy/gce/go-live.sh converters-install
   ```
   - Manual refresh anytime: `sudo /opt/matchrv/current/deploy/gce/go-live.sh converters-sync`
   - Dry-run check: `pnpm --filter @workspace/api-server exec tsx ../../scripts/sync-luxury-converters.ts --source=all --dry-run`
   - Check ops health: `GET /api/luxury/ops/converters/health` (Bearer `LEADS_DASHBOARD_TOKEN`).
5. **Decisions requiring Jonathan's approval:**
   - Approving & merging the PR into `cursor/tiffin-ritual-shopper-0695`, then running steps 1–3 on `matchrv-core-20261108`.
   - Any external outreach to Andrew Steele, LOKI Coach, Marathon, Liberty, Newell, Millennium, Featherlite, Emerald, or Motorhomes of Texas.
   - Any ad spend (`$0` approved currently), licensing/brokerage review for Private Collection commission models, or external directory publication of `/mcp/luxury`.
