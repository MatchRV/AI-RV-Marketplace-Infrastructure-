import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { CanonicalUnit } from "@workspace/agent-core";
import {
  deduplicateLuxuryUnits,
  evaluateLuxuryEligibility,
} from "../src/lib/luxury-eligibility";
import { ConverterHttpClient } from "../src/services/luxury-converters/http-client";
import { parseEmeraldDetailHtml, parseEmeraldIndexHtml } from "../src/services/luxury-converters/emerald-adapter";
import { parseFeatherliteDetailHtml, parseFeatherliteIndexHtml } from "../src/services/luxury-converters/featherlite-adapter";
import { parseLibertyDetailHtml, parseLibertyIndexHtml } from "../src/services/luxury-converters/liberty-adapter";
import { parseMillenniumDetailHtml, parseMillenniumIndexHtml } from "../src/services/luxury-converters/millennium-adapter";
import { parseOlympiaDetailHtml, parseOlympiaIndexHtml } from "../src/services/luxury-converters/olympia-adapter";
import { extractLengthFt } from "../src/services/luxury-converters/parse-utils";
import {
  getConverterHealthReports,
  getVerifiedConverterUnits,
  resetConverterOverlayCache,
  saveConverterSyncResult,
} from "../src/services/luxury-converters/store";
import { converterCoachToCanonicalUnit, type ConverterSyncResult } from "../src/services/luxury-converters/types";
import { luxuryCatalogSummary, queryEligibleCatalog } from "../src/services/swipe-deck";

const NOW_ISO = "2026-12-24T04:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

function makeBaseUnit(overrides: Partial<CanonicalUnit> = {}): CanonicalUnit {
  const nullFact = { value: null, source: null, confidence: null } as const;
  return {
    id: "stk:test:unit-1",
    vin: null,
    stockNumber: "1001",
    title: "2024 Tiffin Allegro RED 37PA",
    year: 2024,
    make: "Tiffin",
    model: "Allegro RED",
    trim: "37PA",
    floorplanCode: "37PA",
    rvType: "class_a",
    condition: "used",
    status: "available",
    priceUsd: { value: 325_000, source: "dealer_listing", confidence: "high" },
    msrpUsd: nullFact,
    lengthFt: { value: 38, source: "dealer_listing", confidence: "high" },
    dryWeightLbs: nullFact,
    gvwrLbs: nullFact,
    hitchWeightLbs: nullFact,
    sleeps: nullFact,
    slideouts: { value: 4, source: "dealer_listing", confidence: "high" },
    freshWaterGal: nullFact,
    greyWaterGal: nullFact,
    blackWaterGal: nullFact,
    bunkhouse: nullFact,
    entryDoors: nullFact,
    solar: nullFact,
    lithiumBattery: nullFact,
    generator: nullFact,
    fourSeason: nullFact,
    outdoorKitchen: nullFact,
    powertrain: {
      fuelType: { value: "diesel", source: "dealer_listing", confidence: "high" },
      engine: nullFact,
      horsepower: nullFact,
      horsepowerRpm: nullFact,
      torqueLbFt: nullFact,
      torqueRpm: nullFact,
      transmission: nullFact,
      chassis: nullFact,
      engineBrake: nullFact,
    },
    boondocking: { score: null, knownInputs: [], missingInputs: [] },
    dealer: {
      id: "dealer.example.com",
      name: "Premier Coach Sales",
      city: "Bradenton",
      state: "FL",
      lat: null,
      lng: null,
      website: "https://dealer.example.com",
    },
    images: [
      "https://cdn.example.com/coach-exterior-1.jpg",
      "https://cdn.example.com/coach-exterior-2.jpg",
      "https://cdn.example.com/coach-interior-1.jpg",
    ],
    description: null,
    features: [],
    provenance: {
      sourceKind: "dealer_website_snapshot",
      dealerDomain: "dealer.example.com",
      firstSeenAt: NOW_ISO,
      lastSeenAt: NOW_ISO,
      listingUrl: "https://dealer.example.com/coaches/1",
      harvestMethod: "test",
      lastSeenBasis: "test",
      verifiedAt: NOW_ISO,
      verifiedVia: "listing_page",
    },
    ...overrides,
  };
}

describe("Luxury sale-pending/sold guard and builder-scoped dedup", () => {
  it("rejects units with Sale Pending in stockNumber even if status=available", () => {
    const unit = makeBaseUnit({
      id: "stk:gladesrv.net:fort-myers:Sale Pending",
      stockNumber: "Sale Pending",
      title: "2020 Tiffin Allegro Red 33 AA",
    });
    const decision = evaluateLuxuryEligibility(unit, { nowMs: NOW_MS });
    expect(decision.eligible).toBe(false);
    expect(decision.reasons).toContain("sale_pending_or_sold_marker");
  });

  it("collapses same Liberty Coach build across Liberty & Olympia but keeps Marathon #777 distinct", () => {
    const libertyDirect = makeBaseUnit({
      id: "conv:liberty:777",
      stockNumber: "777",
      make: "Liberty Coach",
      model: "Prevost H3-45 777",
      title: "2015 Liberty Coach Elegant Lady #777",
      year: 2015,
      priceUsd: { value: null, source: "dealer_listing", confidence: "high", note: "Price on request from verified converter listing." },
      images: ["https://libertycoach.com/wp-content/uploads/777-exterior-1.jpg", "https://libertycoach.com/wp-content/uploads/777-exterior-2.jpg"],
      powertrain: { ...makeBaseUnit().powertrain, chassis: { value: "Prevost H3-45", source: "dealer_listing", confidence: "high" } },
      provenance: { ...makeBaseUnit().provenance, dealerDomain: "libertycoach.com", listingUrl: "https://libertycoach.com/coach/2015-elegant-lady-777/", harvestMethod: "luxury_converter_adapter:liberty" },
    });
    const libertyViaOlympia = makeBaseUnit({
      id: "conv:olympia:777",
      stockNumber: "777",
      make: "Liberty Coach",
      model: "Prevost H3-45 777",
      title: "2015 Prevost H3-45 Liberty Coach Elegant Lady 777",
      year: 2015,
      priceUsd: { value: 985_000, source: "dealer_listing", confidence: "high" },
      images: [
        "https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/lib777-ext1.jpg",
        "https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/lib777-ext2.jpg",
        "https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/lib777-int1.jpg",
      ],
      powertrain: { ...makeBaseUnit().powertrain, chassis: { value: "Prevost H3-45", source: "dealer_listing", confidence: "high" } },
      provenance: { ...makeBaseUnit().provenance, dealerDomain: "olympialuxurycoaches.com", listingUrl: "https://www.olympialuxurycoaches.com/coaches/2015-prevost-h3-45-liberty-coach-777", harvestMethod: "luxury_converter_adapter:olympia" },
    });
    const marathonSameNumber = makeBaseUnit({
      id: "conv:olympia:marathon-777",
      stockNumber: "777",
      make: "Marathon Coach",
      model: "Prevost H3-45 777",
      title: "2014 Prevost H3-45 Marathon Coach 777",
      year: 2014,
      priceUsd: { value: 799_000, source: "dealer_listing", confidence: "high" },
      images: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/mar777-ext1.jpg"],
      powertrain: { ...makeBaseUnit().powertrain, chassis: { value: "Prevost H3-45", source: "dealer_listing", confidence: "high" } },
      provenance: { ...makeBaseUnit().provenance, dealerDomain: "olympialuxurycoaches.com", listingUrl: "https://www.olympialuxurycoaches.com/coaches/2014-prevost-h3-45-marathon-coach-777", harvestMethod: "luxury_converter_adapter:olympia" },
    });

    const evaluated = [libertyDirect, libertyViaOlympia, marathonSameNumber].map((unit) => ({
      unit,
      decision: evaluateLuxuryEligibility(unit, { nowMs: NOW_MS }),
    }));
    expect(evaluated.every((e) => e.decision.eligible)).toBe(true);

    const deduped = deduplicateLuxuryUnits(evaluated);
    expect(deduped.kept).toHaveLength(2);
    expect(deduped.duplicateCount).toBe(1);
    const builders = deduped.kept.map((k) => k.decision.conversionBuilder).sort();
    expect(builders).toEqual(["Liberty Coach", "Marathon Coach"]);
  });

  it("classifies non-Prevost Foretravel from Olympia through manufacturer rules", () => {
    const unit = converterCoachToCanonicalUnit({
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
      conversionBuilder: "Foretravel",
      buildNumber: "LV2",
      title: "2024 Foretravel Realm Presidential LV2",
      condition: "used",
      conversionYear: 2024,
      chassisYear: null,
      chassisPlatform: null,
      model: "Realm Presidential LV2",
      slideouts: 4,
      priceUsd: 1_450_000,
      priceOnRequest: false,
      mileage: 11_576,
      availability: "available",
      locationCity: "Murfreesboro",
      locationState: "TN",
      dealerName: "Olympia Luxury Coaches",
      dealerDomain: "olympialuxurycoaches.com",
      originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/2024-foretravel-realm-presidential-lv2",
      exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/ft1.jpg"],
      interiorImages: [],
      floorplanImages: [],
      allImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/ft1.jpg"],
      vin: null,
      features: ["Quad slide"],
      description: null,
      lastVerifiedAt: NOW_ISO,
      quarantineReasons: [],
    });
    const decision = evaluateLuxuryEligibility(unit, { nowMs: NOW_MS });
    expect(decision.eligible).toBe(true);
    expect(decision.manufacturer).toBe("Foretravel");
    expect(decision.isPrevostConversion).toBe(false);
    expect(decision.modelFamily).toBe("Presidential");
  });
});

describe("ConverterHttpClient safe redirect handling", () => {
  it("follows same-allowlist HTTPS redirects and blocks off-host or non-HTTPS redirects", async () => {
    const publicDns = async () => [{ address: "93.184.216.34" }];
    const okClient = new ConverterHttpClient(["www.example.com", "example.com"], {
      dnsResolver: publicDns,
      minDelayMs: 0,
      fetchImpl: (async (input: string | URL | Request) => {
        const url = String(input);
        if (url === "https://www.example.com/old") {
          return new Response("", { status: 301, headers: { location: "https://example.com/new" } });
        }
        return new Response("hello coach", { status: 200 });
      }) as typeof fetch,
    });
    const ok = await okClient.fetchText("https://www.example.com/old", 0);
    expect(ok.ok).toBe(true);
    expect(ok.text).toBe("hello coach");
    expect(ok.url).toBe("https://example.com/new");

    const blockedClient = new ConverterHttpClient(["www.example.com"], {
      dnsResolver: publicDns,
      minDelayMs: 0,
      fetchImpl: (async () => new Response("", { status: 302, headers: { location: "https://evil.other/steal" } })) as typeof fetch,
    });
    const blocked = await blockedClient.fetchText("https://www.example.com/old", 0);
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(302);
  });
});

describe("Converter HTML parsers (Liberty, Millennium, Featherlite, Emerald, Olympia)", () => {
  it("Liberty excludes Sold cards and strips WordPress resize suffixes & promo banners", () => {
    const idxHtml = `
      <div class="ads-container"><div class="item"><a href="https://libertycoach.com/coach/2018-elegant-lady-5491/">Ad</a></div></div>
      <div class="item"><div class="classname">Sold</div><a href="https://libertycoach.com/coach/2022-elegant-lady-878/"><img alt="Sold coach"/></a></div>
      <div class="item"><div class="classname">Just Listed</div><a href="https://libertycoach.com/coach/2024-elegant-lady-5496/"><img alt="2024 Elegant Lady #5496 Ravello-B"/></a></div>
    `;
    const parsed = parseLibertyIndexHtml(idxHtml, "used");
    expect(parsed.structureWarnings).toEqual([]);
    expect(parsed.cards).toHaveLength(2);
    expect(parsed.cards.filter((c) => c.availability === "available")).toHaveLength(1);

    const card = parsed.cards.find((c) => c.availability === "available")!;
    const detail = parseLibertyDetailHtml(
      `<h1>2024 Elegant Lady #5496</h1><p>Prevost H3-45 Triple Slide 18,500 miles Volvo D13</p>
       <img src="https://libertycoach.com/wp-content/uploads/2024/07/Liberty-910-Exterior-300x169.jpg?ver=123"/>
       <img src="https://libertycoach.com/wp-content/uploads/2024/07/logon.png"/>`,
      card,
      NOW_ISO,
    );
    expect(detail.quarantineReasons).toEqual([]);
    expect(detail.buildNumber).toBe("5496");
    expect(detail.conversionYear).toBe(2024);
    expect(detail.slideouts).toBe(3);
    expect(detail.mileage).toBe(18_500);
    expect(detail.priceOnRequest).toBe(true);
    expect(detail.exteriorImages).toEqual(["https://libertycoach.com/wp-content/uploads/2024/07/Liberty-910-Exterior.jpg"]);
  });

  it("Millennium excludes Sold items and extracts The Motorcoach Store location", () => {
    const idxHtml = `
      <div class="inventory-item"><p>2020 H3-45 SOLD</p><a href="https://www.millenniumluxurycoaches.com/used-prevost-motorhomes-for-sale/2020-sold/">View</a></div>
      <div class="inventory-item"><p>2026 H3-45 Stock No. 3042 Condition: Certified Pre-Owned</p><a href="https://www.millenniumluxurycoaches.com/used-prevost-motorhomes-for-sale/2026-millennium-h3-45-stock-3042/">View Coach</a></div>
    `;
    const parsed = parseMillenniumIndexHtml(idxHtml);
    expect(parsed.cards.filter((c) => c.availability === "available")).toHaveLength(1);
    const card = parsed.cards.find((c) => c.availability === "available")!;
    const detail = parseMillenniumDetailHtml(
      `<h1>2026 Millennium H3-45</h1><p>Stock #: 3042 Slides: Quad Slide Engine: Volvo D13 Located at: The Motorcoach Store 5821 24th St E, Bradenton, FL</p>
       <img src="https://www.millenniumluxurycoaches.com/wp-content/uploads/2026-Millennium-Exterior-101-700x467.jpg"/>
       <img src="https://www.millenniumluxurycoaches.com/wp-content/uploads/10201-FloorPlan.jpg"/>`,
      card,
      NOW_ISO,
    );
    expect(detail.quarantineReasons).toEqual([]);
    expect(detail.slideouts).toBe(4);
    expect(detail.dealerName).toBe("The Motorcoach Store");
    expect(detail.locationCity).toBe("Bradenton");
    expect(detail.exteriorImages).toEqual(["https://www.millenniumluxurycoaches.com/wp-content/uploads/2026-Millennium-Exterior-101.jpg"]);
    expect(detail.floorplanImages).toHaveLength(1);
  });

  it("Featherlite unwraps timthumb URLs, drops SOLD/in-production/trailers, and parses price", () => {
    const idxHtml = `
      <div class="inventory-item-label">SOLD</div><a href="https://featherlitecoaches.com/inventory/old-sold-1234/"></a>
      <div class="inventory-item-label">NEW</div><a href="https://featherlitecoaches.com/inventory/new-featherlite-prevost-in-production/"></a>
      <div class="inventory-item-label">NEW</div><a href="https://featherlitecoaches.com/inventory/stacker-trailer-9999/"></a>
      <div class="inventory-item-label">NEW</div><a href="https://featherlitecoaches.com/inventory/2027-featherlite-coaches-4164/"></a>
      <a href="https://featherlitecoaches.com/inventory/page/2/">Next</a>
    `;
    const parsed = parseFeatherliteIndexHtml(idxHtml);
    expect(parsed.nextPagePath).toBe("/inventory/page/2/");
    expect(parsed.cards.filter((c) => c.availability === "available")).toHaveLength(1);
    const card = parsed.cards.find((c) => c.availability === "available")!;
    const detail = parseFeatherliteDetailHtml(
      `<h1>2027 Featherlite Coaches Prevost X3 - #4164</h1><p>$1,968,742.00 Double slide conversion</p>
       <img src="https://featherlitecoaches.com/wp-content/themes/featherlite/includes/timthumb.php?src=https://featherlitecoaches.com/wp-content/uploads/2026/04/4164-ext.jpg&w=449"/>
       <img src="https://featherlitecoaches.com/wp-content/uploads/2016/02/newlogo.png"/>`,
      card,
      NOW_ISO,
    );
    expect(detail.quarantineReasons).toEqual([]);
    expect(detail.priceUsd).toBe(1_968_742);
    expect(detail.priceOnRequest).toBe(false);
    expect(detail.slideouts).toBe(2);
    expect(detail.chassisPlatform).toBe("Prevost X3-45");
    expect(detail.exteriorImages).toEqual(["https://featherlitecoaches.com/wp-content/uploads/2026/04/4164-ext.jpg"]);
  });

  it("Emerald rejects Sold coaches, admits Contact Us coaches, and preserves signed Glide URLs", () => {
    const idxHtml = `
      <main>
        <li class="card-generic" data-model-type="H3-45" data-slide-outs="3"><a class="card-generic__link" href="https://www.emeraldluxurycoaches.com/coaches/33">View</a></li>
        <li class="card-generic" data-model-type="H3-45" data-slide-outs="2"><a class="card-generic__link" href="https://www.emeraldluxurycoaches.com/coaches/29">View</a></li>
      </main>
    `;
    const parsed = parseEmeraldIndexHtml(idxHtml, "new");
    expect(parsed.cards).toHaveLength(2);
    const soldDetail = parseEmeraldDetailHtml(
      `<title>Emerald #33</title><p>Emerald #33 (888) 675-8612 Sold Model year 2027 Prevost shell H3-45 Slide outs 3 Condition NEW</p>`,
      parsed.cards[0],
      NOW_ISO,
    );
    expect(soldDetail.availability).toBe("sold");
    const availDetail = parseEmeraldDetailHtml(
      `<title>Emerald #29</title><p>Emerald #29 (888) 675-8612 Contact Us Model year 2027 Prevost shell H3-45 Slide outs 2 Condition NEW</p>
       <img srcset="/img/coach/abc.png?w=480&amp;fm=webp&amp;s=sig1 480w" src="/img/coach/abc.png?w=1920&amp;fm=jpg&amp;s=sig2"/>`,
      parsed.cards[1],
      NOW_ISO,
    );
    expect(availDetail.quarantineReasons).toEqual([]);
    expect(availDetail.conversionYear).toBe(2027);
    expect(availDetail.exteriorImages).toEqual(["https://www.emeraldluxurycoaches.com/img/coach/abc.png?w=1920&fm=jpg&s=sig2"]);
  });

  it("Olympia admits Available Marathon Coach, excludes Coming Soon / Sale Pending / Allegro Bay, and dedupes CDN thumbs", () => {
    const idxHtml = `
      <div class="listing-item w-dyn-item"><a href="/coaches/2018-prevost-h3-45-marathon-coach-1273">Marathon 2018 Prevost H3-45 Marathon Coach 1273 59,450 Miles Double Slide <div class="listing-type">Just Arrived</div><div class="item-label-text">Available</div></a></div>
      <div class="listing-item w-dyn-item"><a href="/coaches/2005-prevost-xlii-liberty-coach"><div class="listing-type">Sale Pending</div><div class="item-label-text">Available</div></a></div>
      <div class="listing-item w-dyn-item"><a href="/coaches/2024-tiffin-allegro-bay-38-bb"><div class="listing-type">Just Arrived</div><div class="item-label-text">Available</div></a></div>
      <div class="listing-item w-dyn-item"><a href="/coaches/2009-prevost-h3-45-marathon-coach-1156"><div class="listing-type">Incoming Trade</div><div class="item-label-text">Coming Soon</div></a></div>
    `;
    const parsed = parseOlympiaIndexHtml(idxHtml);
    expect(parsed.cards.filter((c) => c.availability === "available")).toHaveLength(2);
    const marathonCard = parsed.cards[0];
    const marathon = parseOlympiaDetailHtml(
      `<h1>2018 Prevost H3-45 Marathon Coach 1273</h1><div class="price">$1,299,000</div>
       <div class="related">Other coach: Quad Slide 999,999 Miles</div>
       <script>{"url":"https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/6b0_IMG_0348.jpg"}</script>
       <img src="https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/6b0_IMG_0348-p-500.jpg"/>`,
      marathonCard,
      NOW_ISO,
    );
    expect(marathonCard.buildNumber).toBe("1273");
    expect(marathon.quarantineReasons).toEqual([]);
    expect(marathon.buildNumber).toBe("1273");
    expect(marathon.conversionBuilder).toBe("Marathon Coach");
    expect(marathon.priceUsd).toBe(1_299_000);
    expect(marathon.mileage).toBe(59_450);
    expect(marathon.slideouts).toBe(2);
    expect(marathon.exteriorImages).toEqual(["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/6b0_IMG_0348.jpg"]);

    const bayCard = parsed.cards[2];
    const bay = parseOlympiaDetailHtml(`<h1>2024 Tiffin Allegro Bay 38 BB</h1>`, bayCard, NOW_ISO);
    expect(bay.quarantineReasons).toContain("nonqualifying_brand_or_model");
  });
});

describe("Converter store hot-reload & Prevost summary/filters", () => {
  let tempDir: string | null = null;
  const origEnv = process.env.LUXURY_CONVERTER_INVENTORY_PATH;

  afterEach(() => {
    resetConverterOverlayCache(null);
    if (origEnv === undefined) delete process.env.LUXURY_CONVERTER_INVENTORY_PATH;
    else process.env.LUXURY_CONVERTER_INVENTORY_PATH = origEnv;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("hot-reloads updated overlay file when mtimeMs changes and includes olympia health report", () => {
    tempDir = mkdtempSync(join(tmpdir(), "matchrv-conv-test-"));
    const overlayFile = join(tempDir, "luxury-converter-inventory.json");
    process.env.LUXURY_CONVERTER_INVENTORY_PATH = overlayFile;
    resetConverterOverlayCache(null);

    const baseSync: ConverterSyncResult = {
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
      syncedAt: NOW_ISO,
      robotsAllowed: true,
      robotsNote: "Allowed",
      discoveredCount: 1,
      availableCount: 1,
      soldOrSkippedCount: 0,
      quarantinedCount: 0,
      coaches: [
        {
          sourceId: "olympia",
          sourceName: "Olympia Luxury Coaches",
          conversionBuilder: "Marathon Coach",
          buildNumber: "1273",
          title: "2018 Prevost H3-45 Marathon Coach 1273",
          condition: "used",
          conversionYear: 2018,
          chassisYear: null,
          chassisPlatform: "Prevost H3-45",
          slideouts: 2,
          priceUsd: 1_299_000,
          priceOnRequest: false,
          mileage: 59_450,
          availability: "available",
          locationCity: "Murfreesboro",
          locationState: "TN",
          dealerName: "Olympia Luxury Coaches",
          dealerDomain: "olympialuxurycoaches.com",
          originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/2018-prevost-h3-45-marathon-coach-1273",
          exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/1273.jpg"],
          interiorImages: [],
          floorplanImages: [],
          allImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/1273.jpg"],
          vin: null,
          features: [],
          description: null,
          lastVerifiedAt: NOW_ISO,
          quarantineReasons: [],
        },
      ],
      quarantined: [],
      structureWarnings: [],
      errors: [],
    };
    saveConverterSyncResult(baseSync);
    resetConverterOverlayCache(null);
    expect(getVerifiedConverterUnits(NOW_MS)).toHaveLength(1);
    expect(getConverterHealthReports(NOW_MS).some((r) => r.sourceId === "olympia" && r.activeCount === 1)).toBe(true);

    // Simulate external systemd sync updating file with empty coaches (sold).
    const raw = JSON.parse(readFileSync(overlayFile, "utf8"));
    raw.sources.olympia.coaches = [];
    raw.sources.olympia.availableCount = 0;
    writeFileSync(overlayFile, JSON.stringify(raw));
    const future = new Date(Date.now() + 5000);
    utimesSync(overlayFile, future, future);

    expect(getVerifiedConverterUnits(NOW_MS)).toHaveLength(0);
  });

  it("supports converter=prevost filter, chassis=Prevost filter, and converter showcase photos", () => {
    const marathon = converterCoachToCanonicalUnit({
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
      conversionBuilder: "Marathon Coach",
      buildNumber: "1273",
      title: "2018 Prevost H3-45 Marathon Coach 1273",
      condition: "used",
      conversionYear: 2018,
      chassisYear: null,
      chassisPlatform: "Prevost H3-45",
      slideouts: 2,
      priceUsd: 1_299_000,
      priceOnRequest: false,
      mileage: 59_450,
      availability: "available",
      locationCity: "Murfreesboro",
      locationState: "TN",
      dealerName: "Olympia Luxury Coaches",
      dealerDomain: "olympialuxurycoaches.com",
      originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/2018-prevost-h3-45-marathon-coach-1273",
      exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/1273-a.jpg", "https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/1273-b.jpg"],
      interiorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/1273-interior-1.jpg"],
      floorplanImages: [],
      allImages: [],
      vin: null,
      features: [],
      description: null,
      lastVerifiedAt: new Date().toISOString(),
      quarantineReasons: [],
    });
    const tiffin = makeBaseUnit({
      provenance: { ...makeBaseUnit().provenance, lastSeenAt: new Date().toISOString() },
    });

    const byConverter = queryEligibleCatalog({ luxuryOnly: true, converter: "prevost" }, { corpus: [tiffin, marathon] });
    expect(byConverter.total).toBe(1);
    expect(byConverter.items[0]?.make).toBe("Marathon Coach");

    const byChassis = queryEligibleCatalog({ luxuryOnly: true, chassis: "Prevost" }, { corpus: [tiffin, marathon] });
    expect(byChassis.total).toBe(1);

    const summary = luxuryCatalogSummary();
    expect(typeof summary.prevostTotal).toBe("number");
  });

  it("emits brand-matched converter IDs, excludes raw slug IDs, and supports pricing transparency filters/hints", () => {
    const emeraldPriced = converterCoachToCanonicalUnit({
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
      conversionBuilder: "Emerald Luxury Coaches",
      buildNumber: "",
      title: "2024 Prevost H3-45 Emerald",
      condition: "used",
      conversionYear: 2024,
      chassisYear: null,
      chassisPlatform: "Prevost H3-45",
      slideouts: 4,
      priceUsd: 2_199_000,
      priceOnRequest: false,
      mileage: 12_000,
      availability: "available",
      locationCity: "Murfreesboro",
      locationState: "TN",
      dealerName: "Olympia Luxury Coaches",
      dealerDomain: "olympialuxurycoaches.com",
      originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/2024-prevost-h3-45-emerald",
      exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/em-1.jpg"],
      interiorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/em-int-1.jpg"],
      floorplanImages: [],
      allImages: [],
      vin: null,
      features: [],
      description: null,
      lastVerifiedAt: new Date().toISOString(),
      quarantineReasons: [],
    });
    expect(emeraldPriced.id.startsWith("conv:emerald:")).toBe(true);
    expect(emeraldPriced.id).not.toContain("olympia");
    expect(emeraldPriced.model).toBe("Prevost H3-45");
    expect(emeraldPriced.stockNumber).toBeNull();

    const emeraldPor = converterCoachToCanonicalUnit({
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
      conversionBuilder: "Emerald Luxury Coaches",
      buildNumber: "2024-PREVOST-H3-45-EMERA",
      title: "2025 Prevost H3-45 Emerald",
      condition: "used",
      conversionYear: 2025,
      chassisYear: null,
      chassisPlatform: "Prevost H3-45",
      slideouts: 4,
      priceUsd: null,
      priceOnRequest: true,
      mileage: 4_000,
      availability: "available",
      locationCity: "Murfreesboro",
      locationState: "TN",
      dealerName: "Olympia Luxury Coaches",
      dealerDomain: "olympialuxurycoaches.com",
      originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/2025-prevost-h3-45-emerald-build",
      exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/em-2.jpg"],
      interiorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/em-int-2.jpg"],
      floorplanImages: [],
      allImages: [],
      vin: null,
      features: [],
      description: null,
      lastVerifiedAt: new Date().toISOString(),
      quarantineReasons: [],
    });
    expect(emeraldPor.model).not.toContain("EMERA");

    const pricedOnly = queryEligibleCatalog(
      { luxuryOnly: true, priceDisclosed: true },
      { corpus: [emeraldPor, emeraldPriced] },
    );
    expect(pricedOnly.total).toBe(1);
    expect(pricedOnly.items[0]?.id).toBe(emeraldPriced.id);

    const pricedFirst = queryEligibleCatalog(
      { luxuryOnly: true, sort: "priced_first" },
      { corpus: [emeraldPor, emeraldPriced] },
    );
    expect(pricedFirst.items[0]?.id).toBe(emeraldPriced.id);
    expect(pricedFirst.items[1]?.priceOnRequest).toBe(true);
    expect(pricedFirst.items[1]?.priceRangeHint?.label).toBe("Starting at $2,199,000");

    const featherHtml = `
      <h1>2026 Featherlite Prevost H3-45 #2872</h1>
      <img src="https://featherlitecoaches.com/wp-content/uploads/2026/04/2872.png" />
    `;
    const parsedFeather = parseFeatherliteDetailHtml(
      featherHtml,
      {
        url: "https://featherlitecoaches.com/inventory/2026-prevost-h3-45-2872/",
        label: "NEW",
        availability: "available",
        condition: "new",
        buildNumber: "2872",
      },
      "2026-12-25T00:00:00.000Z",
    );
    expect(parsedFeather.exteriorImages).toHaveLength(0);
    expect(parsedFeather.quarantineReasons).toContain("no_usable_exterior_photo");
  });

  it("extracts explicit lengths, sanitizes legacy slug titles, and emits brand-matched conv: IDs", () => {
    expect(extractLengthFt("2024 Foretravel Realm 42 ft quad slide")).toBe(42);
    expect(extractLengthFt("1999 Prevost XL40 Liberty")).toBe(40);
    expect(extractLengthFt("45' Marathon Coach")).toBe(45);
    expect(extractLengthFt("2024 Luxury Coach no length stated")).toBeNull();

    const emerald = converterCoachToCanonicalUnit({
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
      conversionBuilder: "Emerald Luxury Coaches",
      buildNumber: "2024-PREVOST-H3-45-EMERA",
      title: "2024-PREVOST-H3-45-EMERA",
      condition: "used",
      conversionYear: 2024,
      chassisYear: null,
      chassisPlatform: "Prevost H3-45",
      slideouts: null,
      priceUsd: null,
      priceOnRequest: true,
      mileage: null,
      availability: "available",
      locationCity: "Murfreesboro",
      locationState: "TN",
      dealerName: "Olympia Luxury Coaches",
      dealerDomain: "olympialuxurycoaches.com",
      originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/2024-prevost-h3-45-emerald-test",
      exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/em1.jpg"],
      interiorImages: [],
      floorplanImages: [],
      allImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/em1.jpg"],
      vin: null,
      features: [],
      description: null,
      lastVerifiedAt: NOW_ISO,
      quarantineReasons: [],
    });
    expect(emerald.id).toMatch(/^conv:emerald:/);
    expect(emerald.id).not.toContain("olympia");
    expect(emerald.title).not.toContain("2024-PREVOST-H3-45-EMERA");
    expect(emerald.title).toContain("Emerald Luxury Coaches");
    expect(emerald.lengthFt.value).toBe(45);

    const xl40 = converterCoachToCanonicalUnit({
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
      conversionBuilder: "Liberty Coach",
      buildNumber: "400",
      title: "1999 Liberty Coach Prevost XL40",
      condition: "used",
      conversionYear: 1999,
      chassisYear: null,
      chassisPlatform: "Prevost XL40",
      slideouts: null,
      priceUsd: 250_000,
      priceOnRequest: false,
      mileage: null,
      availability: "available",
      locationCity: "Murfreesboro",
      locationState: "TN",
      dealerName: "Olympia Luxury Coaches",
      dealerDomain: "olympialuxurycoaches.com",
      originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/1999-prevost-xl40-liberty-400",
      exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/lib400.jpg"],
      interiorImages: [],
      floorplanImages: [],
      allImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/lib400.jpg"],
      vin: null,
      features: [],
      description: null,
      lastVerifiedAt: NOW_ISO,
      quarantineReasons: [],
    });
    expect(xl40.lengthFt.value).toBe(40);

    const foretravel = converterCoachToCanonicalUnit({
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
      conversionBuilder: "Foretravel",
      buildNumber: "LV9",
      title: "2024 Foretravel Realm 42 ft",
      condition: "used",
      conversionYear: 2024,
      chassisYear: null,
      chassisPlatform: null,
      model: "Realm",
      lengthFt: 42,
      slideouts: 4,
      priceUsd: 1_250_000,
      priceOnRequest: false,
      mileage: null,
      availability: "available",
      locationCity: "Murfreesboro",
      locationState: "TN",
      dealerName: "Olympia Luxury Coaches",
      dealerDomain: "olympialuxurycoaches.com",
      originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/2024-foretravel-realm-lv9",
      exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/ft42.jpg"],
      interiorImages: [],
      floorplanImages: [],
      allImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/ft42.jpg"],
      vin: null,
      features: [],
      description: null,
      lastVerifiedAt: NOW_ISO,
      quarantineReasons: [],
    });
    expect(foretravel.lengthFt.value).toBe(42);
  });
});
