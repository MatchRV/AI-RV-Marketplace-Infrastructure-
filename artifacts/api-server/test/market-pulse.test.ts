import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CanonicalUnit } from "@workspace/agent-core";
import { getInventory } from "../src/services/agent-inventory";
import { priceComparables } from "../src/lib/unit-insights";
import {
  MIN_RATING_COMPS,
  MIN_RATING_DEALERS,
  buildMarketReport,
  buildUnitIntel,
  regionOf,
  resetPulseHistory,
} from "../src/services/market-pulse";
import app, { apiPathAllowedWithoutDatabase } from "../src/app";

const price = (u: CanonicalUnit) => (typeof u.priceUsd.value === "number" && u.priceUsd.value > 0 ? u.priceUsd.value : null);

/** A unit in the snapshot with enough comparables from enough dealers for a rating. */
function ratedUnit(): CanonicalUnit {
  for (const u of getInventory().units) {
    if (price(u) == null || u.condition === "unknown") continue;
    const comps = priceComparables(u);
    if (comps.length >= MIN_RATING_COMPS && new Set(comps.map((c) => c.dealer.id)).size >= MIN_RATING_DEALERS) return u;
  }
  throw new Error("fixture: no rated unit in snapshot");
}

let server: Server;
let base: string;
let unit: CanonicalUnit;

beforeAll(async () => {
  unit = ratedUnit();
  const dir = mkdtempSync(join(tmpdir(), "pulse-"));
  const path = join(dir, "pulse-history.json.gz");
  writeFileSync(
    path,
    gzipSync(
      JSON.stringify({
        schemaVersion: 1,
        builtAt: "2026-12-07T00:00:00Z",
        trackingSince: "2026-09-17",
        units: {
          [unit.id]: { f: "2026-10-01", l: "2026-12-06", p: [["2026-10-01", 50000], ["2026-11-01", 47000], ["2026-11-20", 48000], ["2026-12-01", 45000]], r: 1 },
          "vin:SOLDNODROP0000001": { f: "2026-09-17", l: "2026-10-01", p: [["2026-09-17", 30000]], s: 1 },
          "vin:SOLDDROP000000001": { f: "2026-09-17", l: "2026-10-01", p: [["2026-09-17", 30000], ["2026-09-20", 29000]], s: 1 },
        },
      }),
    ),
  );
  process.env.PULSE_HISTORY_PATH = path;
  resetPulseHistory();
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 240_000);

afterAll(() => {
  server?.close();
  delete process.env.PULSE_HISTORY_PATH;
  resetPulseHistory();
});

describe("unit intel", () => {
  it("rates against the listing page's comparables, with quartiles and no verified data", () => {
    const intel = buildUnitIntel({ unitId: unit.id });
    const comps = priceComparables(unit);
    expect(intel.comps.active_comp_count).toBe(comps.length);
    expect(intel.comps.distinct_dealers).toBeGreaterThanOrEqual(MIN_RATING_DEALERS);
    expect(["GREAT_DEAL", "FAIR_MARKET", "ABOVE_MARKET"]).toContain(intel.comps.deal_rating);
    const p = price(unit)!;
    if (intel.comps.deal_rating === "GREAT_DEAL") expect(p).toBeLessThanOrEqual(intel.comps.asking_p25!);
    if (intel.comps.deal_rating === "ABOVE_MARKET") expect(p).toBeGreaterThanOrEqual(intel.comps.asking_p75!);
    expect(intel.comps.verified_closing_median).toBeNull();
    expect(intel.comps.k_anonymity_met).toBe(false);
    expect(intel.comps.sample_comps.every((c) => c.id !== unit.id)).toBe(true);
  });

  it("reads price history, drops and relists from the export", () => {
    const intel = buildUnitIntel({ unitId: unit.id });
    expect(intel.price_history.map((h) => h.event_type)).toEqual(["first_seen", "price_drop", "price_increase", "price_drop"]);
    expect(intel.price_drop_count).toBe(2);
    expect(intel.total_price_drop_amount).toBe(3000 + 3000);
    expect(intel.original_price).toBe(50000);
    expect(intel.relist_count).toBe(1);
    expect(intel.listed_since).toBe("2026-10-01");
    expect(intel.dom_is_lower_bound).toBe(true);
    expect(intel.true_dom).toBeGreaterThan(0);
  });

  it("says insufficient data instead of rating a thin segment", () => {
    const intel = buildUnitIntel({ make: "Nobody", model: "Nothing", year: 2024, condition: "new", askingPrice: 40000 });
    expect(intel.matched_by).toBe("segment");
    expect(intel.comps.deal_rating).toBe("INSUFFICIENT_DATA");
    expect(intel.price_history).toEqual([]);
    expect(intel.true_dom).toBeNull();
  });

  it("calls a missing price call-for-price, never a deal", () => {
    const intel = buildUnitIntel({ make: unit.make, model: unit.model, floorplanCode: unit.floorplanCode, year: unit.year, condition: unit.condition, askingPrice: null });
    expect(intel.comps.deal_rating).toBe("CALL_FOR_PRICE");
  });
});

describe("market report", () => {
  it("counts only facts: no verified sales, sold-label share from the export", () => {
    const r = buildMarketReport("ALL") as ReturnType<typeof buildMarketReport> & Record<string, any>;
    expect(r.provenance_breakdown.verified_transactions).toBe(0);
    expect(r.headline_metrics.national_verified_closing_median).toBeNull();
    expect(r.provenance_breakdown.inferred_delistings).toBe(2);
    expect(r.headline_metrics.pct_sold_without_drop_inferred).toBe(50);
    expect(r.provenance_breakdown.active_listings).toBeGreaterThan(0);
    expect(r.by_class.length).toBeGreaterThan(0);
    expect(r.by_region.every((x: { macro_region: string }) => ["West", "South", "Midwest", "Northeast"].includes(x.macro_region))).toBe(true);
  });

  it("filters by condition", () => {
    const used = buildMarketReport("USED") as Record<string, any>;
    expect(used.used_vs_new.new.active_count).toBe(0);
  });

  it("maps states to Census regions", () => {
    expect(regionOf("wa")).toBe("West");
    expect(regionOf("TX")).toBe("South");
    expect(regionOf("ZZ")).toBeNull();
  });
});

describe("routes", () => {
  it("serve without a database and only the read-only shopper paths", async () => {
    expect(apiPathAllowedWithoutDatabase("GET", "/pulse")).toBe(true);
    expect(apiPathAllowedWithoutDatabase("GET", "/market-pulse/listings/match")).toBe(true);
    expect(apiPathAllowedWithoutDatabase("GET", "/market-pulse/dealer/aging")).toBe(false);
    expect(apiPathAllowedWithoutDatabase("POST", "/closing-verifications")).toBe(false);

    const r = await fetch(`${base}/api/market-pulse/listings/match?unit_id=${encodeURIComponent(unit.id)}`);
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.unit_id).toBe(unit.id);

    const p = await fetch(`${base}/api/pulse?condition=new`);
    expect(p.status).toBe(200);
    expect((await p.json()).condition_filter).toBe("NEW");

    const h = await (await fetch(`${base}/api/market-pulse/health`)).json();
    expect(h.history.units).toBe(3);
  }, 120_000);
});
