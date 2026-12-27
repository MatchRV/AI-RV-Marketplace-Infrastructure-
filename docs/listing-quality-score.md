# Listing quality score

Deterministic score out of 100, computed by `scoreListingQuality` in `lib/agent-core/src/listing-quality.ts`. The function reads a canonical unit and does not change stored images, prices, or specs.

An invalid primary photo stays a hard exclusion from photo-led results (cards, featured, swipe, homepage, and MCP/AI results) even when the score is high. Direct listing pages still open, with honest photo status.

## Verified fields

A fact earns credit only when `value` is present and `source` is:

- `dealer_listing`, or
- `manufacturer_spec` with a `sourceUrl`

These sources earn no credit: `derived_text`, `derived_model_code`, `computed`, `learned`, `reference_table`, or a null source. Missing values earn no credit.

Freshness uses the snapshot `builtAt` time, not the current clock, so the same snapshot always scores the same way.

## Real photo quality — 30

URL classification only. No image is fetched or decoded.

| Evidence | Points |
| --- | --- |
| Photo-led lead is an exterior or unlabeled unit photo of this listing | 16 |
| That lead URL is labeled exterior | +6 |
| That lead is an unlabeled unit photo (angle not stated in the URL) | +3 |
| At least 3 usable unit photos (exterior, unlabeled, or interior) | 5 |
| At least one floorplan kept in the gallery | 3 |

No lead photo scores 0 for the lead rows. Floorplan-only galleries can still earn the floorplan point. Ads, logos, banners, placeholders, shared dealer banners, and known-broken URLs are not usable photos.

Dealer URLs rarely label a front-corner hero. An unlabeled unit photo can lead. A URL-labeled interior, floorplan, ad, or banner cannot.

## Specification completeness — 25

| Verified field | Points |
| --- | --- |
| Sleeps | 5 |
| Length | 5 |
| GVWR or dry weight | 5 |
| Slideouts | 3 |
| Condition `new` or `used` | 3 |
| Fresh water | 2 |
| Hitch weight on towables, or fuel type on motorhomes | 2 |

## AI-search readability — 20

| Evidence | Points |
| --- | --- |
| Year, make, model, and type present as structured fields | 6 |
| VIN or stock number present | 4 |
| Dealer name, city, and state present | 4 |
| Title includes year and make | 3 |
| Description or features available as text | 3 |

## Pricing transparency — 10

| Evidence | Points |
| --- | --- |
| Asking price verified and greater than 0 | 7 |
| MSRP verified and greater than 0 | 3 |

No payment estimate is scored or invented.

## Inventory freshness — 10

Measured from `provenance.lastSeenAt` to the snapshot `builtAt`.

| Age | Points |
| --- | --- |
| 14 days or newer, or last-seen after the build time | 10 |
| 45 days or newer | 6 |
| 90 days or newer | 3 |
| Older, missing, unreadable, sold, or removed | 0 |

## Description quality — 5

| Evidence | Points |
| --- | --- |
| Description at least 120 characters | 2 |
| At least two sentences of 12+ characters | 1 |
| At least three feature strings | 1 |
| Description mentions floorplan, sleeps, length, bunk, or slide | 1 |

## Photo status on the listing page

The listing API returns the presented gallery and a `photoStatus` object:

- `verified`: usable unit photos shown
- `floorplans`: floorplans shown and labeled
- `unavailable`: source image URLs that were excluded
- `leadValid`: whether a photo-led lead exists

Source image arrays on the unit record are left unchanged.

## Scorecards

`pnpm --filter @workspace/api-server exec tsx scripts/listing-quality-scorecard.ts` writes:

- `docs/scorecards/wa-98444-listing-quality.md`
- `docs/scorecards/wa-98444-listing-quality.csv`
- `docs/scorecards/nationwide-listing-quality.md`

Washington covers dealers within 40 miles of ZIP 98444, using dealer coordinates and the Census ZCTA centroid. Dealers with no coordinates are counted and left out of the radius.
