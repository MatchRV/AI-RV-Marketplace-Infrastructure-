import { describe, expect, it } from "vitest";
import { looksLikeCustomerReview } from "../src/customer-review.js";
import { scoreListingQuality, urlLeadLabel } from "../src/listing-quality.js";
import type { CanonicalUnit, Fact } from "../src/types.js";

const asOf = "2026-12-27T20:47:00.000Z";

function fact(value: number | null, source: Fact<number>["source"] = "dealer_listing"): Fact<number> {
  return { value, source: value == null ? null : source, confidence: value == null ? null : "high" };
}

function unit(overrides: Partial<CanonicalUnit> = {}): CanonicalUnit {
  return {
    id: "vin:TEST",
    vin: "1TESTVIN000000001",
    stockNumber: "A1",
    title: "2024 Example Trailer",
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
    bunkhouse: { value: true, source: "dealer_listing", confidence: "high" },
    entryDoors: fact(1),
    solar: { value: "none", source: "dealer_listing", confidence: "high" },
    lithiumBattery: { value: false, source: "dealer_listing", confidence: "high" },
    generator: { value: false, source: "dealer_listing", confidence: "high" },
    fourSeason: { value: false, source: "dealer_listing", confidence: "high" },
    outdoorKitchen: { value: false, source: "dealer_listing", confidence: "high" },
    boondocking: { score: null, knownInputs: [], missingInputs: [] },
    dealer: { id: "example:tacoma", name: "Example RV", city: "Tacoma", state: "WA", lat: 47.2, lng: -122.4, website: null },
    images: [
      "https://cdn.example.com/rv/exterior-front.jpg",
      "https://cdn.example.com/rv/unit-side.jpg",
      "https://cdn.example.com/rv/unit-rear.jpg",
      "https://cdn.example.com/rv/unit-other.jpg",
    ],
    description: "2024 Example Trailer travel trailer with a rear bunk, a front kitchen, and a full bath for weekend trips. The living area has a convertible dinette and overhead cabinets along both walls.",
    features: ["Rear bunk"],
    provenance: {
      sourceKind: "dealer_website_snapshot",
      dealerDomain: "example.com",
      firstSeenAt: "2026-12-20T00:00:00.000Z",
      lastSeenAt: "2026-12-26T00:00:00.000Z",
      listingUrl: "https://example.com/rv/1",
    },
    ...overrides,
  };
}

describe("listing quality score", () => {
  it("follows the Washington rubric point table", () => {
    const score = scoreListingQuality(unit(), { asOf });
    expect(score.photoQuality).toBe(27);
    expect(score.specificationCompleteness).toBe(25);
    expect(score.aiSearchReadability).toBe(20);
    expect(score.pricingTransparency).toBe(10);
    expect(score.inventoryFreshness).toBe(10);
    expect(score.descriptionQuality).toBe(5);
    expect(score.total).toBe(97);
    expect(score.hardExcluded).toBe(false);
  });

  it("gives no spec credit for derived or missing values, including a displayed default", () => {
    const score = scoreListingQuality(unit({
      sleeps: fact(2, "derived_text"),
      slideouts: fact(null),
      lengthFt: fact(null),
    }), { asOf });
    expect(score.specificationCompleteness).toBe(5 + 3 + 2);
    expect(score.errors).toEqual(expect.arrayContaining(["sleeps_unverified", "slides_unverified", "length_missing"]));
  });

  it("hard-excludes an empty image list and a floorplan lead without changing the score math", () => {
    const empty = scoreListingQuality(unit({ images: [] }), { asOf });
    expect(empty.hardExcluded).toBe(true);
    expect(empty.leadLabel).toBe("broken");
    expect(empty.photoQuality).toBe(0);

    const floorplan = scoreListingQuality(unit({ images: ["https://cdn.example.com/rv/floorplan.png"] }), { asOf });
    expect(floorplan.hardExcluded).toBe(true);
    expect(floorplan.photoQuality).toBe(0);
    expect(floorplan.total).toBeGreaterThan(40);
  });

  it("scores a customer-review description as zero and does not treat it as unit copy", () => {
    expect(looksLikeCustomerReview("We bought this trailer and highly recommend the salesman.")).toBe(true);
    const score = scoreListingQuality(unit({
      description: "We bought this trailer and highly recommend the salesman. Great experience.",
    }), { asOf });
    expect(score.descriptionQuality).toBe(0);
    expect(score.errors).toContain("description_is_review");
  });

  it("does not mutate the source record", () => {
    const source = unit();
    const images = source.images.slice();
    scoreListingQuality(source, { asOf });
    expect(source.images).toEqual(images);
    expect(source.sleeps.value).toBe(6);
  });

  it("labels an empty lead URL as broken", () => {
    expect(urlLeadLabel(undefined)).toBe("broken");
  });
});
