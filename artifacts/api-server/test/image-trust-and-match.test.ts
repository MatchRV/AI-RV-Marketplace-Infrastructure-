import { describe, expect, it } from "vitest";
import { photoLedLead } from "@workspace/agent-core";
import { queryEligibleCatalog } from "../src/services/swipe-deck";
import { searchReadyInventory } from "../src/services/search-ready";
import { presentPhotoLedLead, listingHasPhotoLedLead } from "../src/services/listing-photo-present";
import { sharedBannerUrlsFor } from "../src/services/shared-banner-photos";
import { deckEligible } from "../src/services/deck-eligibility";
import { getScreenedInventory } from "../src/services/screened-inventory";

const photo = "https://cdn.example.com/rv/exterior-front.jpg";
const drawing = "https://assets-cdn.interactcp.com/interactrv/unit_tech_drawing/unit_tech_drawing_1.png";
const banner = "https://cdn.example.com/dealer/rv-complete-membership-banner.jpg";
const fee = "https://cdn.example.com/dealer/dealer-fee-promo.jpg";

describe("invalid lead imagery", () => {
  it("does not treat a floorplan, banner, or fee promo as a photo-led lead", () => {
    expect(photoLedLead([drawing, photo])).toBe(photo);
    expect(photoLedLead([drawing])).toBeUndefined();
    expect(photoLedLead([banner])).toBeUndefined();
    expect(photoLedLead([fee, photo])).toBe(photo);
    expect(photoLedLead(["https://www.ridecdn.com/www.dhrvcenter.com/unit/1122/nodealerfeesbanners-118.jpeg", photo])).toBe(photo);
    expect(listingHasPhotoLedLead([drawing])).toBe(false);
  });

  it("treats a URL repeated across many units of one dealer as a banner", () => {
    const shared = "https://cdn.example.com/dealer/same-membership.jpg";
    const units = [1, 2, 3].map((n) => ({
      id: `vin:TEST${n}`,
      dealer: { id: "dealer-a" },
      images: [shared, `https://cdn.example.com/rv/unit-${n}.jpg`],
    }));
    const banners = sharedBannerUrlsFor(units as never);
    expect(banners.has(shared)).toBe(true);
    expect(banners.has("https://cdn.example.com/rv/unit-1.jpg")).toBe(false);
  });

  it("keeps a floorplan-only unit off photo-led cards", () => {
    const sample = getScreenedInventory().units.find((u) => deckEligible(u));
    expect(sample).toBeTruthy();
    expect(deckEligible({ ...sample!, images: [drawing] })).toBe(false);
    expect(presentPhotoLedLead([drawing, sample!.images[0]])).toBeTruthy();
  });
});

describe("wrong-class matches", () => {
  it("does not return Class C coaches for a travel-trailer shop search", () => {
    const result = queryEligibleCatalog({
      search: "family travel trailer that sleeps 6, under 30 feet, under $40,000",
      limit: 12,
    });
    expect(result.items.length).toBeGreaterThan(0);
    for (const item of result.items) {
      expect(item.rvType).toBe("travel_trailer");
      expect(item.priceUsd).toBeLessThanOrEqual(40000);
      if (item.sleeps != null) expect(item.sleeps).toBeGreaterThanOrEqual(6);
      if (item.lengthFt != null) expect(item.lengthFt).toBeLessThanOrEqual(30);
      expect(item.make.toLowerCase()).not.toContain("dynamax");
    }
  });

  it("does not return Isata 3 coaches for an Isata 6 shop search", () => {
    const result = queryEligibleCatalog({ search: "Dynamax Isata 6", limit: 12 });
    expect(result.items.length).toBeGreaterThan(0);
    const byId = new Map(getScreenedInventory().units.map((unit) => [unit.id, unit]));
    for (const item of result.items) {
      const unit = byId.get(item.id);
      const hay = `${item.make} ${item.model} ${unit?.title ?? ""}`.toLowerCase();
      expect(hay).toMatch(/isata\s*6/);
      expect(hay).not.toMatch(/isata\s*3/);
    }
  });

  it("does not return Class C coaches from agent search for the same prompt", async () => {
    const outcome = await searchReadyInventory({
      rvTypes: ["travel_trailer"],
      sleepsMin: 6,
      lengthMaxFt: 30,
      priceMaxUsd: 40000,
    }, 8);
    for (const match of outcome.results) {
      expect(match.unit.rvType).toBe("travel_trailer");
      expect(match.hardStatus).toBe("pass");
      expect(match.unit.priceUsd.value ?? 0).toBeLessThanOrEqual(40000);
    }
  });
});
