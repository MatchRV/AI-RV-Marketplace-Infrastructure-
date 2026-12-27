# Listing quality score

Deterministic score out of 100. The rules match the Washington listing-standard rubric from Dec 27, 2026. `scoreListingQuality` reads a canonical unit and does not change stored images, prices, specs, or descriptions.

## Photo quality — 30

| Part | Points | Rule |
| --- | ---: | --- |
| Lead | 20 | 20 when the lead label is `exterior`, otherwise 0 |
| Gallery | 10 | Extra usable gallery images after the lead: 6+ = 10, 3–5 = 7, 1–2 = 4, 0 = 0 |

Invalid lead labels, which hard-exclude the unit from photo-led views regardless of score: `broken`, `placeholder_building`, `placeholder_logo`, `placeholder_noimage`, `ad`, `floorplan`, `interior`, `stock_photo`, `unrelated`, `covered`. An empty image list is `broken`.

A gallery image is usable unless its URL is a floorplan or a known placeholder or ad.

This pipeline labels leads from the URL. It does not fetch or decode images. A visual-review label can be passed in and then overrides the URL label. An unlabeled unit photo that is not an interior, floorplan, ad, or placeholder is scored as `exterior`. That is a limitation: the URL does not show the camera angle. The Washington audit labeled leads by visual review, so a URL-only score will not match every visual label.

Concern kept as the rubric states it: an invalid lead does not by itself zero the gallery points. The hard exclusion stays separate.

## Specification completeness — 25

Credit only a value whose source is `dealer_listing` or `manufacturer_spec` and whose confidence is `high` or `medium`. `derived_text` earns no credit. A public default is not a sourced value: missing sleeps is not 2, and a missing slide count is not 0.

| Field | Points |
| --- | ---: |
| Sleeps | 6 |
| Length | 5 |
| Dry weight or GVWR | 5 |
| Slides | 4 |
| Type | 3 |
| Condition new or used | 2 |

Listing detail returns `specProvenance` for length, sleeps, dry weight, GVWR, and slides: the source and the listing page when one is stored.

## AI-search readability — 20

| Field | Points |
| --- | ---: |
| Year, make, model, and type | 4 |
| Verified sleeps | 4 |
| Verified length | 3 |
| Verified dry weight or GVWR | 3 |
| Verified slides | 2 |
| Numeric price of at least $1,000 | 2 |
| Dealer listing URL in provenance | 2 |

## Pricing transparency — 10

| Rule | Points |
| --- | ---: |
| Numeric price of at least $1,000 | 7 |
| Price source is `dealer_listing` | 1 |
| No price-mismatch flag | 2 |

## Inventory freshness — 10

Age is days from `verifiedAt`, or `lastSeenAt` if verified is missing, to the as-of time.

| Rule | Points |
| --- | ---: |
| Within 7 days | 10 |
| 8–14 days | 7 |
| 15–30 days | 4 |
| Over 30 days, no date, unknown status, or sold/gone | 0 |

The Washington audit measured age to the Dec 27, 2026, 12:47 PM PT API pull. Snapshot scorecards measure age to the snapshot `builtAt`, so the same snapshot always scores the same way. That as-of choice is the one difference from the audit clock.

## Description quality — 5

HTML is stripped first. A customer-review description earns 0 and is not shown as the listing description.

| Rule | Points |
| --- | ---: |
| Description present and not a customer review | 1 |
| First 220 characters include the year, the make, the model, and a type word | 2 |
| At least 140 characters, not a stock template line, and not the same text on 3 or more units | 1 |
| Same non-thin text, and at least 160 characters | 1 |

## Hard exclusion

`hardExcluded` is true when the lead is invalid, including an empty image list. Photo-led cards, featured, swipe, and MCP/AI results stay closed to that unit. The score can still be computed. Direct listing pages still open.
