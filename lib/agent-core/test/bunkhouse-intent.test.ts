import { describe, expect, it } from "vitest";
import {
  constraintsFromShopperQuery,
  normalizeRecord,
  parseShopperText,
  profileFactsFromText,
  runSearch,
  type CanonicalUnit,
  type RawScrapeRecord,
} from "../src/index.js";

const base: RawScrapeRecord = {
  dealer_name: "Poulsbo RV",
  dealer_domain: "poulsborv.com",
  dealer_location: "Sumner",
  _first_seen: "2026-04-21T01:53:12.167Z",
  _last_seen: "2026-05-12T18:45:52.378Z",
  inventory_status: "available",
  condition: "new",
  year: 2026,
  make: "Keystone",
  model: "Hideout 263BH",
  title: "2026 Keystone Hideout 263BH Travel Trailer",
  stock_number: "T1",
  vin: "BUNKVIN0001",
  rv_type: "Travel Trailer",
  price: 32995,
  length: "29",
  dry_weight: 5400,
  sleeps: 8,
  bunkhouse: null,
  description: "A family travel trailer.",
  image_urls: ["https://example.com/a.jpg"],
};

function unit(overrides: Partial<RawScrapeRecord>): CanonicalUnit {
  const result = normalizeRecord(`vin:${overrides.vin ?? base.vin}`, { ...base, ...overrides });
  if ("reject" in result) throw new Error(result.reject.reason);
  return result.unit;
}

describe("bunkhouse intent from free text", () => {
  it("treats a bunkhouse query like desired_features bunkhouse, and keeps BH motorhomes out", () => {
    const query = "bunkhouse travel trailer near Tacoma";
    expect(parseShopperText(query).constraints.mustHave).toEqual(["bunkhouse"]);
    expect(constraintsFromShopperQuery(query).mustHave).toEqual(["bunkhouse"]);
    expect(profileFactsFromText(query).wantsBunks).toBe(true);
    expect(parseShopperText("Tiffin Phaeton 37BH near Tacoma").constraints.mustHave).toBeUndefined();
    expect(parseShopperText("not a bunkhouse, couples trailer").constraints.mustHave).toBeUndefined();

    const towableBh = unit({
      vin: "BH263",
      model: "Hideout 263BH",
      title: "2026 Keystone Hideout 263BH",
      rv_type: "Travel Trailer",
      description: "Rear kitchen and a dinette.",
    });
    const motorhomeBh = unit({
      vin: "PHA37",
      make: "Tiffin",
      model: "Phaeton 37BH",
      title: "2024 Tiffin Phaeton 37BH",
      rv_type: "Class A",
      price: 189000,
      description: "Bath and a half, king bed.",
    });
    const couples = unit({
      vin: "RL29",
      make: "Jayco",
      model: "White Hawk 29RL",
      title: "2024 Jayco White Hawk 29RL",
      rv_type: "Travel Trailer",
      description: "Rear living, queen bed.",
    });

    expect(towableBh.bunkhouse.value).toBe(true);
    expect(motorhomeBh.bunkhouse.value).toBeNull();

    const fromQuery = constraintsFromShopperQuery("bunkhouse");
    const out = runSearch([towableBh, motorhomeBh, couples], { mustHave: fromQuery.mustHave });
    const verified = out.results.filter((m) => m.hardStatus === "pass").map((m) => m.unit.title);
    expect(verified).toEqual(["2026 Keystone Hideout 263BH"]);
    expect(verified.join(" ")).not.toMatch(/37BH/);
    expect(verified.join(" ")).not.toMatch(/29RL/);
  });
});
