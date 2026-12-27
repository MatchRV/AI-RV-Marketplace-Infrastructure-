# MatchRV Permanent Listing Standard

Approved by Jonathan Kitchel, Dec 27, 2026, 12:44 PM PT.

## 1. Photos

- The lead image must be a real exterior photo of the same listed unit, ideally a clean front-corner hero angle.
- Never use ads, logos, floorplans, unrelated images or broken URLs as the lead. Pick a valid gallery alternative, or keep the unit out of photo-led views.
- Never invent or borrow photos. Floorplans go in a labeled detail gallery.
- Show which photos are verified and which are unavailable.
- This applies to browsing, featured, swipe and MCP/AI results.
- Guidance for dealers:
  - bright, clean interiors with the slides out where safe
  - show the kitchen, bath, beds, bunks, dinette, storage and outdoor kitchen where they apply
  - be honest about used-unit condition: mileage on motorized units, roof, tire date codes, slides
  - an optional walkthrough video

How this is enforced: see `docs/listing-quality-score.md` and the photo-led rules in `lib/agent-core/src/listing-photos.ts`. Request paths classify URLs only. They never fetch or decode an image, so a front-corner angle is preferred when the URL labels it and is not required when the dealer URL is an unlabeled unit photo.

## 2. Descriptions and data

- Lead with year, make, model and type.
- Explain the floorplan in plain words, using shopper language.
- Use only verified sleeps, length, weight/GVWR, amenities, condition, mileage and the dealer's actual inclusions.
- Write clear full sentences with concise features, plus optional unit-specific Q&A.
- Describe plausible buyer fit without promising tow compatibility or campsite eligibility.
- Never invent features, prices, availability or warranty.
- Key data must be machine-readable text or structured fields, not only photos.
- Reconcile price, specs and availability with authoritative sources. Mark stale or unknown data, and remove sold units from active search promptly.
- Keep exact dealer listing provenance and freshness.
- Never change dealer-owned source pages without authorization.
- No misleading payment estimates, and no thin or duplicated SEO copy.

## 3. Quality score (out of 100)

- Points: real photo quality 30, specification completeness 25, AI-search readability 20, pricing transparency 10, inventory freshness 10, description quality 5.
- Scoring is deterministic and documented with evidence. Missing or unverified fields earn no credit.
- An invalid primary photo is a separate hard exclusion from photo-led results, regardless of score.
- Use the existing pipeline and tests, fix ingestion and display, and preserve source records. No new spending, no duplicate dashboard, no agent restructuring.
- Do Washington first, then nationwide, without disrupting OpenBot.
- A dealer-level quality audit is a possible free lead-in or paid monitoring idea. It is never a launched offer without Jonathan's approval.

Scoring rules and evidence: `docs/listing-quality-score.md`.
