import { describe, expect, it } from "vitest";
import type { CanonicalUnit } from "@workspace/agent-core";
import { collapseStockDuplicates } from "../src/services/stock-duplicates";
import { getScreenedInventory } from "../src/services/screened-inventory";
import { readyUnits, searchReadyInventory } from "../src/services/search-ready";
import { deckEligible, queryEligibleCatalog } from "../src/services/swipe-deck";

function u(id: string, over: Partial<CanonicalUnit> = {}): CanonicalUnit {
  const none = { value: null, source: null, confidence: null } as any;
  return {
    id, vin: id.startsWith("vin:") ? id.slice(4) : null, stockNumber: "44803", title: "2026 Grand Design Transcend Xplor 20MKX",
    year: 2026, make: "Grand Design", model: "Transcend Xplor", trim: null, floorplanCode: null, rvType: "travel_trailer",
    condition: "new", status: "available",
    priceUsd: { value: 27995, source: "dealer_listing", confidence: "high" },
    msrpUsd: none, lengthFt: none, dryWeightLbs: none, gvwrLbs: none, hitchWeightLbs: none, sleeps: none, slideouts: none,
    dealer: { id: "rvcountry.com:fife", name: "RV Country", city: "Fife", state: "WA", lat: 47.24, lng: -122.36, website: "https://rvcountry.com" },
    images: ["https://cdn.example.com/a.jpg"],
    ...over,
  } as unknown as CanonicalUnit;
}

describe("stock-number duplicates", () => {
  it("collapses a stk:/vin: pair with the same dealer and stock number, keeping the VIN record", () => {
    const stk = u("stk:rvcountry.com:fife:44803");
    const vin = u("vin:573TT2521T8841107", { lengthFt: { value: 24.92, source: "dealer_listing", confidence: "high" } as any });
    const out = collapseStockDuplicates([stk, vin]);
    expect(out.units.map((x) => x.id)).toEqual(["vin:573TT2521T8841107"]);
    expect(out.droppedToKept.get(stk.id)).toBe(vin.id);
  });

  it("matches stock numbers case-insensitively", () => {
    const out = collapseStockDuplicates([u("stk:rvcountry.com:fife:upauh9368", { stockNumber: "upauh9368" }), u("vin:1UJBC0AJ9R7ZJ0208", { stockNumber: "UPAUH9368" })]);
    expect(out.units).toHaveLength(1);
  });

  it("does not collapse different dealers, different stock numbers, conflicting VINs, or non stk/vin ids", () => {
    const a = u("stk:rvcountry.com:fife:44803");
    const otherDealer = u("vin:573TT2521T8841107", { dealer: { ...a.dealer, id: "rvcountry.com:sequim" } });
    expect(collapseStockDuplicates([a, otherDealer]).units).toHaveLength(2);
    expect(collapseStockDuplicates([a, u("vin:573TT2521T8841107", { stockNumber: "99999" })]).units).toHaveLength(2);
    const c1 = u("vin:AAAAAAAAAAAAAAAAA");
    const c2 = u("vin:BBBBBBBBBBBBBBBBB");
    const c3 = u("stk:rvcountry.com:fife:44803");
    expect(collapseStockDuplicates([c1, c2, c3]).units).toHaveLength(3);
    expect(collapseStockDuplicates([u("fixture:one"), u("fixture:two")]).units).toHaveLength(2);
    expect(collapseStockDuplicates([u("stk:x:1", { stockNumber: "" }), u("vin:Y", { stockNumber: "" })]).units).toHaveLength(2);
  });

  it("screened inventory lists each duplicated RV once but still resolves the dropped id", () => {
    const scr = getScreenedInventory();
    const groups = new Map<string, CanonicalUnit[]>();
    for (const x of [...scr.units, ...[...scr.byId.values()].filter((y) => !scr.units.includes(y))]) {
      const st = (x.stockNumber ?? "").trim().toUpperCase();
      if (!st) continue;
      const k = x.dealer.id + "|" + st;
      groups.set(k, [...(groups.get(k) ?? []), x]);
    }
    for (const g of groups.values()) {
      const prefixes = new Set(g.map((x) => x.id.split(":")[0]));
      const vins = new Set(g.map((x) => (x.vin ?? "").toUpperCase()).filter(Boolean));
      if (g.length > 1 && prefixes.has("stk") && prefixes.has("vin") && vins.size <= 1 && [...prefixes].every((p) => p === "stk" || p === "vin")) {
        const listed = g.filter((x) => scr.units.includes(x));
        expect(listed).toHaveLength(1);
        for (const x of g) expect(scr.byId.has(x.id)).toBe(true);
      }
    }
  });
});

describe("in-page search pool matches the shop grid", () => {
  it("draws on the same listable screened units as /shop, including units without a published length", () => {
    const shop = getScreenedInventory().units.filter(deckEligible).map((x) => x.id).sort();
    expect(readyUnits().map((x) => x.id).sort()).toEqual(shop);
    expect(readyUnits().some((x) => x.lengthFt.value === null)).toBe(true);
  });

  it("still does not recommend a unit whose requested spec is unknown", async () => {
    const noLength = readyUnits().find((x) => x.lengthFt.value === null && x.dealer.state === "WA");
    expect(noLength).toBeDefined();
    const out = await searchReadyInventory({ lengthMaxFt: 30 }, 12, [noLength!], async () => true);
    expect(out.results.map((m) => m.unit.id)).not.toContain(noLength!.id);
  });
});

describe("South Hill dealer unit id duplicates", () => {
  const prov = (url: string) => ({ listingUrl: url }) as any;
  it("collapses the two records for South Hill unit 5220146 even though the stock numbers differ", () => {
    const stk = u("stk:southhillrv.com:puyallup:7155", {
      stockNumber: "7155", vin: null,
      dealer: { id: "southhillrv.com:yelm", name: "South Hill RV Sales", city: "Yelm", state: "WA" } as any,
      provenance: prov("https://www.southhillrv.com/2027-forest-river-evo-factory-select-180ss-new-travel-trailer-yelm-wa-98597-i5220146"),
    });
    const vin = u("vin:4X4TSJT15VT002165", {
      stockNumber: "6955",
      dealer: { id: "southhillrv.com:yelm", name: "South Hill RV Sales", city: "Yelm", state: "WA" } as any,
      provenance: prov("https://www.southhillrv.com/2027-forest-river-evo-factory-select-180se-new-travel-trailer-yelm-wa-98597-i5220146"),
    });
    const out = collapseStockDuplicates([stk, vin]);
    expect(out.units.map((x) => x.id)).toEqual(["vin:4X4TSJT15VT002165"]);
    expect(out.droppedToKept.get(stk.id)).toBe(vin.id);
  });

  it("does not collapse South Hill records for different dealer unit ids", () => {
    const a = u("stk:southhillrv.com:yelm:1", { stockNumber: "1", vin: null, dealer: { id: "southhillrv.com:yelm" } as any, provenance: prov("https://www.southhillrv.com/a-i1111111") });
    const b = u("stk:southhillrv.com:yelm:2", { stockNumber: "2", vin: null, dealer: { id: "southhillrv.com:yelm" } as any, provenance: prov("https://www.southhillrv.com/b-i2222222") });
    expect(collapseStockDuplicates([a, b]).units).toHaveLength(2);
  });
});
