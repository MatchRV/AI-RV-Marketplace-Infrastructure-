import { expect, it } from "vitest";
import type { CanonicalUnit } from "@workspace/agent-core";
import { recoverListingFacts, fillLabeledSpecs } from "../src/services/listing-recovery";
import { collapseStockDuplicates } from "../src/services/stock-duplicates";
import { specFacts } from "../src/services/swipe-deck";
import { buildSpecs } from "../src/lib/unit-insights";

const published = <T>(value: T) => ({ value, source: "dealer_listing" as const, confidence: "high" as const });
function record(id: string, text: string) {
  const none = { value: null, source: null, confidence: null };
  return {
    id, year: 2022, make: "Genesis Supreme", rvType: "toy_hauler", status: "available",
    stockNumber: "PC2215", vin: id.startsWith("vin:") ? id.slice(4) : null,
    provenance: { listingUrl: "https://dealer.example/inventory/prime-2114-pc2215-94772", dealerDomain: "dealer.example" },
    dealer: { id, city: id }, description: text, priceUsd: published(24910), lengthFt: none,
    sleeps: none, slideouts: none, greyWaterGal: none, images: [],
  } as unknown as CanonicalUnit;
}

it("restores a real description and zero slides on alternate links without changing the dealer or price", () => {
  const vin = record("vin:ONE", "This site uses cookies to improve your browsing experience");
  const stock = record("stk:OTHER", "This toy hauler sleeps up to 4.");
  vin.slideouts = published(0);
  stock.priceUsd = published(26000);
  recoverListingFacts([vin, stock]);
  expect(vin.description).toBe(stock.description);
  expect(vin.priceUsd.value).toBe(24910);
  expect(stock.dealer.city).toBe("stk:OTHER");
  expect(stock.slideouts.value).toBe(0);
  expect(specFacts(stock)).toContainEqual({ label: "Slide-outs", value: "0", source: "dealer_listing" });
  expect(buildSpecs(stock)).toContainEqual({ label: "Slide-outs", value: "0", source: "Dealer listing" });
  expect(collapseStockDuplicates([stock, vin]).units).toEqual([vin]);
});

it("leaves units with different VINs separate even if the stock and link match", () => {
  const a = record("vin:ONE", "");
  const b = record("stk:TWO", "A real description.");
  b.vin = "TWO";
  recoverListingFacts([a, b]);
  expect(a.description).toBe("");
  expect(collapseStockDuplicates([a,b]).units).toHaveLength(2);
});

it("retains structured values and rejects ambiguous or conflicting sleeping capacity", () => {
  for (const text of ["Sleeps 4-6", "Sleeps 3 or 4", "Sleeps 3. Sleeps 7.", "Sleeps 24"]) {
    const u = record("vin:ONE", text);
    fillLabeledSpecs(u);
    expect(u.sleeps.value).toBeNull();
  }
  const u = record("vin:ONE", "Sleeps up to 6. Slide outs: 0. Gray water capacity: 40 gallons.");
  u.sleeps = published(4);
  fillLabeledSpecs(u);
  expect(u.sleeps.value).toBe(4);
  expect(u.greyWaterGal).toMatchObject({ value: 40, source: "derived_text" });
  expect(u.slideouts.value).toBe(0);
});

it("does not publish unsupported manufacturer engine facts", () => {
  const u = record("vin:ONE", "");
  u.powertrain = { engine: { ...published("V8"), source: "manufacturer_spec" }, horsepower: published(350) } as CanonicalUnit["powertrain"];
  for (const rows of [buildSpecs(u), specFacts(u)]) {
    expect(rows.some(r => r.label === "Engine")).toBe(false);
    expect(rows.find(r => r.label === "Horsepower")?.value).toBe("350 hp");
  }
});

it("distinguishes a toy hauler's garage measurement from overall length and door height", () => {
  const unit = record("vin:G", "A 13'11\" cargo garage and a 7'6\" garage door.");
  for (const rows of [buildSpecs(unit), specFacts(unit)]) {
    expect(rows.find(r => r.label.startsWith("Garage"))?.value).toBe("13 ft 11 in");
    expect(rows.some(r => r.label === "Length")).toBe(false);
  }
});
