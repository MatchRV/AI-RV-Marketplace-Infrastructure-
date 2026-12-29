import { expect, it } from "vitest";
import { handoff } from "../src/lib/outfitter-handoff";

it("keeps a plain-text invitation on site and carries only shopper filters", () => {
  const p = { rvType: "class_c", maxBudget: 90000, buyerZip: "98444", radiusMiles: 30, monthlyPayment: 770, towVehicle: "truck" };
  const result = handoff("Try https://matchrv.com/swipe.", p);
  expect(result.href).toBe("/swipe?type=class_c&zip=98444&radius_miles=30&price_max=90000");
  expect(result.invitation).toBe(true);
  expect(result.message).not.toContain("https:");
});
it("handles markdown, explicit brands, fuel and a flexible target", () => {
  const result = handoff("[Swipe](https://matchrv.com/swipe?type=class_a&fuel=diesel&make=Tiffin&make=Newmar&price_target=100000&token=secret)", { maxBudget: 50000 });
  expect(result.filters).toMatchObject({ fuelType: "diesel", makes: ["Tiffin","Newmar"], priceTargetUsd: 100000, priceMaxUsd: null });
  expect(result.href).not.toContain("secret");
  expect(result.message).not.toContain("[Swipe]");
});
it("does not navigate to an arbitrary host or turn a minimum into a cap", () => {
  const result = handoff("https://matchrv.com.evil.example/swipe?zip=98444", { minBudget: 100000 });
  expect(result.invitation).toBe(false);
  expect(result.href).toBe("/swipe?price_min=100000");
});
