# MatchRV Luxury — Project Roll Tide Handover & Progress Report

**Last updated:** 2026-12-25  
**Active production release branch:** `cursor/tiffin-ritual-shopper-0695` (NOT `main`)  
**Live production release on VM (`matchrv-core-20261108`):** `73937dde54bfb63e385ad6681f7a4838a1fa276a` (PRs #152, #153, #154 deployed live on `2026-12-24`; PR #155 merged at `2b8da30` for shopper sign-in)  
**Previous rollback releases:** `bdce9f3482b57e9327a3907ecd6768cb2da0b03f`, `8a51a8486feef3e6b81405bcefd18cbf779ee60f`  
**Current branch:** `feat/luxury-cro-trust-seo-upgrade` (based on `2b8da30`)  
**Founder:** Jonathan Kitchel (`jonathan@matchrv.com`, `(253) 330-8317`)

> This handover records **verified facts only**. No invented testimonials, fake sales, fabricated prices, or unverified claims are published anywhere on MatchRV Luxury.

---

## 1. Confirmed Live Milestones (`2026-12-24` – `2026-12-25`)

### Priority Zero — Live Inventory Quality & Prevost Conversions (LIVE on `73937dd`)
- Exhaustive sweep of all **`922`** live listings on `https://luxury.matchrv.com/`:
  - **`0`** non-Class A listings
  - **`0`** photoless listings
  - **`0`** excluded models (`Wayfarer`, `GH1/GT1`, gas models, bare shells, expedition trucks)
  - **`0`** placeholder graphics
  - **`48`** live verified Prevost conversions (`Liberty: 12`, `Millennium: 12`, `Featherlite: 10`, `LOKI: 7`, `Marathon: 4`, `Emerald: 3`)
- All 5 domains, buyer app, `/mcp`, and `/mcp/luxury` returned HTTP `200`; `tiffin.matchrv.com` (`981`) and `newmar.matchrv.com` (`480`) remained unaffected.
- Minor visual QA polish items identified live (fixed in `feat/luxury-cro-trust-seo-upgrade`):
  1. `Featherlite 2872` (`2872.png`) render-only graphic excluded from exterior gallery in [`featherlite-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/featherlite-adapter.ts).
  2. `LOKI LC039` interior header (`LOKI-Coach-LC039-header.jpg`) moved to interior so exterior photography leads in [`loki-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/loki-adapter.ts).

### Priority One — Live Lead Capture & Zoho Inbox Delivery (CONFIRMED LIVE)
- Executed on `matchrv-core-20261108` via `deploy/gce/verify-luxury-leads.mjs --verify-live --notify-owner`:
  - Factory test ref: `lx_b40beccebcd5d5bc7254a69fa8a3051a` (SMTP accepted, readback verified, cleaned up)
  - Seller test ref: `lx_c21873dc6938a9f11d18e45653696418` (verified & cleaned up)
  - Registry test ref: `lx_9ab2e9c8c51d8b4159c794b6be05189b` (verified & cleaned up)
- Public non-leakage, campaign attribution, consent gating, and authenticated owner queue passed.
- **Jonathan explicitly confirmed Zoho inbox receipt on `2026-12-25` (`"i did get the zoho reciept."`)**.

---

## 2. Campaign-Readiness Upgrade (`feat/luxury-cro-trust-seo-upgrade`, 9 Priorities)

1. **Pricing Transparency**:
   - Backend computes verified per-builder `brandPriceRanges` in [`swipe-deck.ts`](../artifacts/api-server/src/services/swipe-deck.ts) from live priced eligible coaches only (never inventing a coach's asking price).
   - Price-on-request cards display `priceRangeHint` (e.g. `$1,449,000–$2,199,000`) when builder data exists, plus a **`Request price`** button with one-line reason and 1-business-day response promise opening `<LuxuryPriceRequestModal />`.
   - Added `price_disclosed=1` filter and `priced_first` (`Price disclosed first`) sort across [`routes/swipe.ts`](../artifacts/api-server/src/routes/swipe.ts), [`swipe-deck.ts`](../artifacts/api-server/src/services/swipe-deck.ts), [`shop-state.ts`](../artifacts/rv-marketplace/src/lib/shop-state.ts), and [`shop-explorer.tsx`](../artifacts/rv-marketplace/src/components/shop-explorer.tsx).
   - Hid `<PaymentCalculator />` inside [`detail-sheet.tsx`](../artifacts/rv-marketplace/src/components/swipe/detail-sheet.tsx) for undisclosed Luxury coaches so `$0` estimates never appear.
2. **Navigation Simplification**:
   - Replaced the 13-link header with shared [`<LuxuryHeader />`](../artifacts/rv-marketplace/src/components/luxury-chrome.tsx): **Buy** (Inventory, Collections, Prevost Conversions, LOKI Coach), **Build** (Factory Order), **Sell** (Sell your coach, Private Collection), **Tools** (Compare, Buyer Guides, Concierge Advisor) + phone link + one persistent primary CTA **`Start my coach search`**, plus accessible mobile drawer.
3. **Consolidated Lead Paths**:
   - Merged homepage Personal Search and Luxury Registry into one **`Find my coach`** flow (`#find-my-coach`, alias `#wanted`) while preserving `/luxury-registry` and its withdrawal form.
   - Added interactive **"Which option is right for me?"** selector at the top of the services section in [`luxury.tsx`](../artifacts/rv-marketplace/src/pages/luxury.tsx) and consolidated 4 overlapping cards into 3 clean paths (preserving `"A more personal way to buy or sell."` and `"Plan a build"`).
4. **Unified Filters**:
   - Created [`luxury-catalog-options.ts`](../artifacts/rv-marketplace/src/lib/luxury-catalog-options.ts) as single source of truth (`New & pre-owned`, `New`, `Pre-owned`, budget tiers, slide counts, sort options).
   - Created shared [`luxury-filter-fields.tsx`](../artifacts/rv-marketplace/src/components/luxury-filter-fields.tsx) (`LuxuryFilterFields`, `LuxuryBrandSelect`, `LuxurySeriesSelect`, `LuxuryConditionSelect`, `LuxuryBudgetSelect`, `LuxuryPriceDisclosedToggle`, and `useShopUrlSearch`) consumed by both [`<LuxuryHeroFinder />`](../artifacts/rv-marketplace/src/components/luxury-hero-finder.tsx) and [`<ShopExplorer />`](../artifacts/rv-marketplace/src/components/shop-explorer.tsx) (via `useLuxuryLabels`, leaving `tiffin.matchrv.com` and `matchrv.com/shop` labels untouched).
   - Added pure `preserveAttributionParams()` in [`shop-state.ts`](../artifacts/rv-marketplace/src/lib/shop-state.ts) so `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, and `utm_term` survive hero submissions, catalog filters, sorts, pagination, view switches, and resets.
   - Scoped `cardFacts(..., { luxuryMode })` so regular `matchrv.com` keeps `"Used"` while Luxury displays `"Pre-owned"`.
5. **Listing Data Quality**:
   - Added `isRealBuildNumber()` and `builderSlug()` in [`types.ts`](../artifacts/api-server/src/services/luxury-converters/types.ts) so converter IDs match the actual coachbuilder (`conv:emerald:...`, `conv:marathon:...`) instead of `conv:olympia:...`, and raw truncated slugs (`2024-PREVOST-H3-45-EMERA`) are never written to `model`/`stockNumber`/`floorplanCode`.
   - Removed slug fallback in [`olympia-adapter.ts`](../artifacts/api-server/src/services/luxury-converters/olympia-adapter.ts) and added `sanitizeLuxuryDisplayModel()` in [`luxury-eligibility.ts`](../artifacts/api-server/src/lib/luxury-eligibility.ts) so cached overlays render clean titles immediately.
   - Guarded `cardPlace()` against empty city/state strings and hide empty location rows cleanly.
   - Excluded Featherlite render-only `2872.png` and demoted LOKI `-header` images (`LC039`).
6. **Trust Signals**:
   - Added factual **"What 'verified' means"** section detailing the 6 exact backend checks.
   - Added shared [`<LuxuryAdvisorContactStrip />`](../artifacts/rv-marketplace/src/components/luxury-chrome.tsx) with **Jonathan Kitchel, Founder** (`/images/site/jonathan-kitchel.webp`), clickable Call (`tel:+12533308317`) and Text (`sms:+12533308317`), and `"Personal response within 1 business day"`.
   - Added **"About MatchRV"** section (10+ years RV industry sales experience, RVBusiness coverage mention, live catalog proof metrics — **zero fabricated testimonials or sales**), preserving independent non-manufacturer-affiliated disclosures.
7. **Form Optimization**:
   - Shortened homepage `Find my coach` form to Step 1 (Brand, Budget, Email + explicit Consent) with optional expandable Step 2 (Name, Model/Build, ZIP, Timeline, **`Your ideal coach` optional**).
   - Added blur/submit-only inline validation (`aria-invalid` is strictly omitted before user input) and a 3-step `"What happens next"` confirmation state with Registry reference and withdrawal code inside `data-ph-no-capture`.
   - Added `"Any qualifying luxury brand"` to `BRANDS` and 7 new campaign attribution slugs to [`luxury-requests.ts`](../artifacts/api-server/src/services/luxury-requests.ts).
8. **Content & SEO**:
   - Added [`luxury-guides.tsx`](../artifacts/rv-marketplace/src/pages/luxury-guides.tsx) (`/luxury-guides` index + 4 guides: Prevost conversion comparison, Marathon vs. Liberty vs. Millennium, ownership costs, how to buy a pre-owned coach) with `Article`, `BreadcrumbList`, and `FAQPage` JSON-LD.
   - Added [`luxury-campaign-landing.tsx`](../artifacts/rv-marketplace/src/pages/luxury-campaign-landing.tsx) (`/prevost`, `/tiffin-diesel`, `/marathon`, `/newell`) + upgraded [`luxury-loki.tsx`](../artifacts/rv-marketplace/src/pages/luxury-loki.tsx) (reading initial `?slides=2|3|4` from URL) with `ItemList` (`Vehicle`), `BreadcrumbList`, and `FAQPage` JSON-LD.
   - Updated both `site-host.ts` twins (redirecting `/guides` -> `/luxury-guides` strictly on `luxury.matchrv.com`), [`luxury-seo.ts`](../artifacts/api-server/src/lib/luxury-seo.ts) (OG/Twitter tags + 9 SSR pages), and `sitemap` (`coreUrlsFor("luxury")`).
9. **Performance & Analytics**:
   - Hero image uses `loading="eager" fetchPriority="high" decoding="async"`; all catalog/card/collection/guide/avatar images use `loading="lazy" decoding="async"` with fixed `aspect-[4/3]` or explicit dimensions.
   - Added compact numbered pagination (`Prev`, `1 … p-1 p p+1 … N`, `Next`) for efficient navigation across 39+ pages.
   - Created [`luxury-analytics.ts`](../artifacts/rv-marketplace/src/lib/luxury-analytics.ts) honoring `trackingAllowed()` (GPC/opt-out), stripping all PII, and emitting allowlisted events (`luxury_form_submit`, `luxury_price_request_open`, `luxury_call_click`, `luxury_text_click`, `luxury_compare_toggle`, `luxury_save_search`, `luxury_filter_change`, `luxury_cta_click`).
   - Verified `posthog-ssr.test.ts` keeps session replay, autocapture, and exception payloads disabled across all new Luxury guide and campaign paths.

---

## 3. Deploy Procedure on `matchrv-core-20261108` (After PR Merge)

1. Stage the merged commit SHA on `cursor/tiffin-ritual-shopper-0695` (preserves production buyer app bundle & `VITE_*` config):
   ```bash
   sudo /opt/matchrv/current/deploy/gce/go-live.sh stage <merged-sha>
   ```
2. Atomically switch with automatic backup & health-gated rollback:
   ```bash
   sudo /opt/matchrv/releases/<merged-sha>/deploy/gce/go-live.sh switch <merged-sha>
   ```
3. Run a fresh converter sync so clean `conv:<builderSlug>:...` IDs and photo filters replace the disk overlay immediately:
   ```bash
   sudo /opt/matchrv/current/deploy/gce/go-live.sh converters-sync
   ```
4. Re-verify `https://luxury.matchrv.com/`, `/prevost`, `/tiffin-diesel`, `/loki`, `/luxury-guides`, `/api/luxury/catalog/summary`, and all 5 domains return HTTP `200`.

---

## 4. Open Approvals Needed from Jonathan
- Merge the PR targeting `cursor/tiffin-ritual-shopper-0695` and run the VM deploy commands above.
- Supply any real, approved client quotes/testimonials (with permission) to display in the About / Trust section.
- Approve any external outreach (Andrew Steele, Marathon, Newell, LOKI, etc.) or ad spend (`$0` spent / zero external outreach performed).
