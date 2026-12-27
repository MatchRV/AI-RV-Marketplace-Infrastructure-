import { describe, expect, it } from "vitest";
import { listingQualityErrors, scoreListingQuality } from "../src/listing-quality.js";
import type { CanonicalUnit, Fact } from "../src/types.js";

const builtAt = "2026-11-10T00:00:00.000Z";

function fact<T>(value: T | null, source: Fact<T>["source"] = "dealer_listing"): Fact<T> {
  return { value, source: value == null ? null : source, confidence: value == null ? null : "high" };
}

function unit(overrides: Partial<CanonicalUnit> = {}): CanonicalUnit {
  return {
    id: "vin:TEST",
    vin: "1TESTVIN000000001",
    stockNumber: "A1",
    title: "2024 Example Trailer 26BH",
    year: 2024,
    make: "Example",
    model: "Trailer",
    trim: null,
    floorplanCode: "26BH",
    rvType: "travel_trailer",
    condition: "used",
    status: "available",
    priceUsd: fact(24995),
    msrpUsd: fact(29995),
    lengthFt: fact(28),
    dryWeightLbs: fact(5200),
    gvwrLbs: fact(7000),
    hitchWeightLbs: fact(600),
    sleeps: fact(6),
    slideouts: fact(1),
    freshWaterGal: fact(40),
    greyWaterGal: fact(30),
    blackWaterGal: fact(30),
    bunkhouse: fact(true),
    entryDoors: fact(1),
    solar: fact("none"),
    lithiumBattery: fact(false),
    generator: fact(false),
    fourSeason: fact(false),
    outdoorKitchen: fact(false),
    boondocking: { score: null, knownInputs: [], missingInputs: [] },
    dealer: { id: "example:tacoma", name: "Example RV", city: "Tacoma", state: "WA", lat: 47.2, lng: -122.4, website: null },
    images: [
      "https://cdn.example.com/rv/exterior-front.jpg",
      "https://cdn.example.com/rv/interior-kitchen.jpg",
      "https://cdn.example.com/rv/unit-side.jpg",
      "https://cdn.example.com/rv/floorplan.png",
    ],
    description: "This 2024 Example Trailer sleeps six and is 28 feet long. The floorplan has a rear bunk, one slide, and a front kitchen for family trips.",
    features: ["Rear bunk", "Outdoor kitchen", "Power awning"],
    provenance: {
      sourceKind: "dealer_website_snapshot",
      dealerDomain: "example.com",
      firstSeenAt: "2026-11-01T00:00:00.000Z",
      lastSeenAt: "2026-11-09T00:00:00.000Z",
    },
    ...overrides,
  };
}

describe("listing quality score", () => {
  it("awards a full score only from verified fields and a real photo gallery", () => {
    const score = scoreListingQuality(unit(), { builtAt });
    expect(score.total).toBe(100);
    expect(score.photoLedEligible).toBe(true);
    expect(score.evidence).toHaveLength(6);
  });

  it("gives no credit for missing or unverified specs and price", () => {
    const score = scoreListingQuality(unit({
      sleeps: fact(6, "derived_text"),
      lengthFt: fact(null),
      priceUsd: fact(19995, "derived_text"),
      msrpUsd: fact(null),
      condition: "unknown",
    }), { builtAt });
    expect(score.specificationCompleteness).toBe(5 + 3 + 2 + 2);
    expect(score.pricingTransparency).toBe(0);
    expect(listingQualityErrors(unit({ sleeps: fact(6, "derived_text"), priceUsd: fact(null) }), score)).toEqual(
      expect.arrayContaining(["missing_sleeps", "missing_price"]),
    );
  });

  it("keeps an invalid lead photo as a hard exclusion even when other fields score", () => {
    const floorplanOnly = unit({
      images: ["https://cdn.example.com/rv/floorplan.png"],
    });
    const score = scoreListingQuality(floorplanOnly, { builtAt });
    expect(score.photoLedEligible).toBe(false);
    expect(score.photoQuality).toBe(3);
    expect(score.total).toBeGreaterThan(50);
    expect(listingQualityErrors(floorplanOnly, score)).toContain("invalid_lead_photo");
  });

  it("does not mutate the source image list", () => {
    const source = unit();
    const images = source.images.slice();
    scoreListingQuality(source, { builtAt, photos: ["https://cdn.example.com/rv/exterior-front.jpg"] });
    expect(source.images).toEqual(images);
  });

  it("scores stale listings as zero freshness", () => {
    const score = scoreListingQuality(unit({
      provenance: {
        sourceKind: "dealer_website_snapshot",
        dealerDomain: "example.com",
        firstSeenAt: "2026-01-01T00:00:00.000Z",
        lastSeenAt: "2026-01-01T00:00:00.000Z",
      },
    }), { builtAt });
    expect(score.inventoryFreshness).toBe(0);
  });
});
