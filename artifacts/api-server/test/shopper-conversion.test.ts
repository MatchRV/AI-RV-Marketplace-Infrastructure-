import { describe, expect, it } from "vitest";
import { canBrowseNow } from "../src/services/search-intent";
import { homeInventory } from "../src/lib/home-inventory";

describe("shopper conversion", () => {
  it("preserves guided discovery for vague requests and never needs a synthetic waiver", () => {
    expect(canBrowseNow({ rvTypes: ["class_a"] })).toBe(false);
    expect(canBrowseNow({ budgetMaxUsd: 75000 })).toBe(false);
    expect(canBrowseNow({ rvTypes: ["class_a"], budgetMaxUsd: 75000 })).toBe(true);
    expect(canBrowseNow({ makes: ["Tiffin"], models: ["Phaeton"] })).toBe(true);
    expect(canBrowseNow({ rvTypes: ["class_a"], place: "Tacoma" })).toBe(true);
    expect(canBrowseNow({ rvTypes: ["class_a"], place: " ", budgetMaxUsd: 0 })).toBe(false);
  });

  it("escapes inventory text, limits duplicate dealers and excludes unpriced units", () => {
    const unit = { id: "vin:1", rvType: "class_a", title: "<script>", dealer: { id: "one", city: "A&B" } };
    expect(homeInventory([unit], () => null)).toBe("");
    const html = homeInventory([unit, { ...unit, rvType: "class_b" }], () => 55000);
    expect(html).toContain("vin%3A1");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("A&amp;B");
    expect(html.match(/<a href/g)).toHaveLength(1);
  });


});
