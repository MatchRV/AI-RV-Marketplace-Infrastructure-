import { expect, test } from "vitest";
import type { CanonicalUnit } from "./types.js";
import { guardRvCountry } from "./rv-country.js";

function record(city: string, dealerDomain = "rvcountry.com") {
  return {
    dealer: { city, state: "WA", name: "RV Country - Mt. Vernon", id: "rvcountry.com:wa", lat: null, lng: null, website: null },
    description: "Used 2023 Forest River FR3 32DS for sale at RV Country - $99,995 in Fife WA.",
    provenance: { dealerDomain } as CanonicalUnit["provenance"],
  };
}

test("drops the generated price blurb without changing a located dealer", () => {
  const u = record("Fife");
  const before = { ...u.dealer };
  guardRvCountry(u);
  expect(u.description).toBeNull();
  expect(u.dealer).toEqual(before);
});

test("a default label alone never establishes a city or state", () => {
  const u = record("");
  u.description = "Rear bunks and $2,000 in upgrades.";
  guardRvCountry(u);
  guardRvCountry(u);
  expect(u.dealer).toMatchObject({ name: "RV Country", state: "", city: "", lat: null, lng: null });
  expect(u.description).toContain("$2,000");
});

test("leaves unrelated similarly named stores untouched", () => {
  const u = record("", "another-rvcountry.com");
  const before = JSON.stringify(u);
  guardRvCountry(u);
  expect(JSON.stringify(u)).toBe(before);
});
