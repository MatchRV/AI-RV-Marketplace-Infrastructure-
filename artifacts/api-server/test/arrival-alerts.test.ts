import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { CanonicalUnit } from "@workspace/agent-core";
import {
  createArrivalAlertSubscription,
  matchUnitsForAlert,
  runArrivalAlertMatcher,
  unsubscribeArrivalAlert,
  type ArrivalAlertMatchSummary,
  type ArrivalAlertSubscription,
} from "../src/services/arrival-alerts";
import { apiPathAllowedWithoutDatabase } from "../src/app";

function makeUnit(overrides: Partial<CanonicalUnit> = {}): CanonicalUnit {
  const fact = <T,>(value: T | null) => ({ value, source: null, confidence: null });
  return {
    id: "vin:1234567890ABCDEFG",
    vin: "1234567890ABCDEFG",
    stockNumber: "STK-1",
    title: "2025 Tiffin Allegro Open Road 36UA",
    year: 2025,
    make: "Tiffin",
    model: "Allegro Open Road",
    trim: null,
    floorplanCode: "36UA",
    rvType: "class_a",
    condition: "new",
    status: "available",
    priceUsd: fact(215000),
    msrpUsd: fact(245000),
    lengthFt: fact(38),
    dryWeightLbs: fact(null),
    gvwrLbs: fact(26000),
    hitchWeightLbs: fact(null),
    sleeps: fact(6),
    slideouts: fact(3),
    freshWaterGal: fact(70),
    greyWaterGal: fact(66),
    blackWaterGal: fact(50),
    bunkhouse: fact(true),
    entryDoors: fact(1),
    solar: fact(null),
    lithiumBattery: fact(null),
    generator: fact(true),
    fourSeason: fact(null),
    outdoorKitchen: fact(null),
    boondocking: { score: null, knownInputs: [], missingInputs: [] },
    dealer: {
      id: "dealer:1",
      name: "Lone Star RV",
      city: "Austin",
      state: "TX",
      lat: 30.26,
      lng: -97.74,
      website: "https://example.com",
    },
    images: [],
    description: null,
    features: [],
    provenance: {
      sourceKind: "dealer_website_snapshot",
      dealerDomain: "example.com",
      firstSeenAt: "2026-12-01T00:00:00.000Z",
      lastSeenAt: "2026-12-08T00:00:00.000Z",
      listingUrl: "https://example.com/rv/1",
    },
    ...overrides,
  };
}

const tempDirs: string[] = [];
function tempStorePath(): string {
  const dir = mkdtempSync(join(tmpdir(), "matchrv-arrival-"));
  tempDirs.push(dir);
  return join(dir, "arrival-alerts.json");
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    rmSync(d, { recursive: true, force: true });
  }
});

describe("arrival-alerts service & matcher", () => {
  it("matches concatenated and spaced RV model queries, filtering price, location, and sold status", () => {
    const tiffin = makeUnit({ id: "vin:TIFFIN1" });
    const soldTiffin = makeUnit({ id: "vin:TIFFIN_SOLD", status: "sold" });
    const expensiveTiffin = makeUnit({
      id: "vin:TIFFIN_HIGH",
      priceUsd: { value: 320000, source: null, confidence: null },
    });
    const otherRv = makeUnit({
      id: "vin:OTHER",
      title: "2024 Winnebago Vista 29VE",
      make: "Winnebago",
      model: "Vista",
      floorplanCode: "29VE",
    });

    const inv = { units: [tiffin, soldTiffin, expensiveTiffin, otherRv] };

    const hits = matchUnitsForAlert(inv, {
      query: "tiffin allegro openroad 36ua",
      location: "Austin, TX",
      maxPriceUsd: 250000,
    });
    expect(hits.map((h) => h.unitId)).toEqual(["vin:TIFFIN1"]);
    expect(hits[0].url).toContain("/app/rv/vin%3ATIFFIN1");
  });

  it("notifies once when a watched RV arrives and avoids duplicate notifications", async () => {
    const filePath = tempStorePath();
    const emptyInv = { units: [] as CanonicalUnit[] };

    const { subscription, liveMatches } = createArrivalAlertSubscription(
      {
        query: "Tiffin Allegro Open Road 36UA",
        email: "Shopper@Example.com",
      },
      { filePath, inventory: emptyInv },
    );
    expect(liveMatches).toEqual([]);
    expect(subscription.email).toBe("shopper@example.com");

    const sent: Array<{ sub: ArrivalAlertSubscription; matches: ArrivalAlertMatchSummary[] }> = [];
    const sender = async (sub: ArrivalAlertSubscription, matches: ArrivalAlertMatchSummary[]) => {
      sent.push({ sub, matches });
      return { delivered: true, channel: "email" as const };
    };

    // First snapshot has no matching coach yet
    const run1 = await runArrivalAlertMatcher({ filePath, inventory: emptyInv, sender });
    expect(run1).toMatchObject({ checked: 1, matched: 0, notified: 0, errors: 0 });
    expect(sent).toHaveLength(0);

    // Coach hits the site
    const coach1 = makeUnit({ id: "vin:NEWCOACH1" });
    const run2 = await runArrivalAlertMatcher({ filePath, inventory: { units: [coach1] }, sender });
    expect(run2).toMatchObject({ checked: 1, matched: 1, notified: 1, errors: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].matches.map((m) => m.unitId)).toEqual(["vin:NEWCOACH1"]);

    // Same snapshot runs again -> no duplicate alert
    const run3 = await runArrivalAlertMatcher({ filePath, inventory: { units: [coach1] }, sender });
    expect(run3).toMatchObject({ checked: 1, matched: 0, notified: 0, errors: 0 });
    expect(sent).toHaveLength(1);

    // Second matching coach arrives -> notifies ONLY about the new unit
    const coach2 = makeUnit({ id: "vin:NEWCOACH2" });
    const run4 = await runArrivalAlertMatcher({ filePath, inventory: { units: [coach1, coach2] }, sender });
    expect(run4).toMatchObject({ checked: 1, matched: 1, notified: 1, errors: 0 });
    expect(sent).toHaveLength(2);
    expect(sent[1].matches.map((m) => m.unitId)).toEqual(["vin:NEWCOACH2"]);
  });

  it("stops notifying after unsubscribe with valid token", async () => {
    const filePath = tempStorePath();
    const { subscription } = createArrivalAlertSubscription(
      { query: "Tiffin Allegro Open Road 36UA", email: "buyer@example.com" },
      { filePath, inventory: { units: [] } },
    );

    expect(unsubscribeArrivalAlert(subscription.id, "wrong-token", { filePath })).toBe(false);
    expect(unsubscribeArrivalAlert(subscription.id, subscription.unsubscribeToken, { filePath })).toBe(true);

    let called = 0;
    const run = await runArrivalAlertMatcher({
      filePath,
      inventory: { units: [makeUnit({ id: "vin:ARRIVED_AFTER_UNSUB" })] },
      sender: async () => {
        called++;
        return { delivered: true, channel: "email" };
      },
    });
    expect(run.checked).toBe(0);
    expect(called).toBe(0);
  });

  it("allows /arrival-alerts routes in no-DB mode", () => {
    expect(apiPathAllowedWithoutDatabase("POST", "/arrival-alerts")).toBe(true);
    expect(apiPathAllowedWithoutDatabase("GET", "/arrival-alerts/unsubscribe/aa_123")).toBe(true);
  });
});
