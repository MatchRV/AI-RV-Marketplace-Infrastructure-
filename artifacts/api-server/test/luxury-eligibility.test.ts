import { afterEach, describe, expect, it } from "vitest";
import { request as httpRequest, type Server } from "node:http";
import { gzipSync } from "node:zlib";
import { normalizeRecord, publicListingId, type CanonicalUnit } from "@workspace/agent-core";
import app from "../src/app";
import {
  deduplicateLuxuryUnits,
  evaluateLuxuryEligibility,
  isSentinelPrice,
  LUXURY_MAX_PRICE_USD,
  sanitizeLuxuryDisplayModel,
} from "../src/lib/luxury-eligibility";
import {
  clearLuxuryPhotoValidatorCaches,
  isPrivateOrReservedIp,
  recordClientPhotoFailure,
} from "../src/services/luxury-photo-validator";
import { prepareSnapshot, swapInSnapshot } from "../src/services/agent-inventory";

const NOW_ISO = new Date().toISOString();
const STALE_ISO = new Date(Date.now() - 90 * 86_400_000).toISOString();

function makeUnit(overrides: Partial<CanonicalUnit> & { id: string; make: string; model: string }): CanonicalUnit {
  const year = overrides.year ?? 2024;
  const images = overrides.images ?? [
    `https://cdn.example-dealer.com/coaches/${encodeURIComponent(overrides.id)}-exterior-1.jpg`,
    `https://cdn.example-dealer.com/coaches/${encodeURIComponent(overrides.id)}-exterior-2.jpg`,
    `https://cdn.example-dealer.com/coaches/${encodeURIComponent(overrides.id)}-interior-kitchen.jpg`,
  ];
  return {
    id: overrides.id,
    vin: overrides.vin ?? null,
    stockNumber: overrides.stockNumber ?? `STK-${overrides.id}`,
    title: overrides.title ?? `${year} ${overrides.make} ${overrides.model}`,
    year,
    make: overrides.make,
    model: overrides.model,
    rvType: overrides.rvType ?? "class_a",
    condition: overrides.condition ?? "used",
    status: overrides.status ?? "available",
    priceUsd: overrides.priceUsd ?? { value: 485_000, source: "dealer_listing" },
    msrpUsd: overrides.msrpUsd ?? { value: null, source: "missing" },
    lengthFt: overrides.lengthFt ?? { value: 44, source: "dealer_listing" },
    slideouts: overrides.slideouts ?? { value: 3, source: "dealer_listing" },
    sleeps: overrides.sleeps ?? { value: 4, source: "dealer_listing" },
    dryWeightLbs: overrides.dryWeightLbs ?? { value: null, source: "missing" },
    gvwrLbs: overrides.gvwrLbs ?? { value: null, source: "missing" },
    hitchWeightLbs: overrides.hitchWeightLbs ?? { value: null, source: "missing" },
    freshWaterGal: overrides.freshWaterGal ?? { value: null, source: "missing" },
    grayWaterGal: overrides.grayWaterGal ?? { value: null, source: "missing" },
    blackWaterGal: overrides.blackWaterGal ?? { value: null, source: "missing" },
    powertrain: overrides.powertrain ?? {
      fuelType: { value: "diesel", source: "dealer_listing" },
      engine: { value: null, source: "missing" },
      chassis: { value: null, source: "missing" },
      horsepower: { value: null, source: "missing" },
    },
    description: overrides.description ?? "Luxury diesel pusher motorcoach on air-ride chassis with Aqua-Hot.",
    features: overrides.features ?? ["Diesel pusher", "All-electric"],
    images,
    dealer: overrides.dealer ?? {
      id: "dealer-a",
      name: "Premier Coach Gallery",
      city: "Bradenton",
      state: "FL",
      website: "https://premiercoach.example.com",
      phone: null,
      lat: null,
      lng: null,
    },
    provenance: overrides.provenance ?? {
      dealerDomain: "premiercoach.example.com",
      listingUrl: `https://premiercoach.example.com/inv/${overrides.id}`,
      firstSeenAt: NOW_ISO,
      lastSeenAt: NOW_ISO,
      harvestMethod: "dealer_feed",
    },
  } as CanonicalUnit;
}

afterEach(() => {
  clearLuxuryPhotoValidatorCaches();
});

describe("Strict Luxury eligibility policy", () => {
  it.each([
    ["Tiffin", "Zephyr 45PZ", 2023, 625_000],
    ["Tiffin", "Allegro Bus 45OP", 2022, 465_000],
    ["Tiffin", "Phaeton 40IH", 2021, 315_000],
    ["Tiffin", "Allegro RED 360 38KA", 2022, 249_000],
    ["Newmar", "King Aire 4595", 2024, 1_195_000],
    ["Newmar", "Essex 4551", 2023, 899_000],
    ["Newmar", "London Aire 4533", 2022, 685_000],
    ["Newmar", "Mountain Aire 4551", 2021, 515_000],
    ["Newmar", "New Aire 3541", 2022, 425_000],
    ["Newmar", "Dutch Star 4369", 2023, 479_000],
    ["Newmar", "Ventana 4369", 2021, 349_000],
    ["Foretravel", "REALM FS605", 2023, 1_150_000],
    ["Foretravel", "Presidential", 2019, 695_000],
    ["Foretravel", "IH-45", 2019, 399_999],
    ["Foretravel", "U320", 2004, 129_000],
    ["Entegra Coach", "Cornerstone Reserve 45B", 2025, 985_000],
    ["Entegra Coach", "Cornerstone 45B", 2023, 675_000],
    ["Entegra Coach", "Anthem 44B", 2022, 520_000],
    ["Entegra Coach", "Aspire 44R", 2021, 395_000],
    ["Entegra Coach", "Reatta 37K", 2020, 265_000],
    ["American Coach", "American Eagle 45E", 2022, 565_000],
    ["American Coach", "American Dream 45A", 2021, 445_000],
    ["American Coach", "American Heritage 45T", 2016, 295_000],
    ["Newell Coach", "Custom Coach", 1999, 175_000],
    ["Country Coach", "Magna 630", 2006, 165_000],
    ["Blue Bird Wanderlodge", "LXi", 2000, 145_000],
    ["Monaco", "Signature 45", 2008, 179_000],
    ["Beaver", "Marquis 45", 2007, 159_000],
  ])("admits qualifying %s %s (%d)", (make, model, year, price) => {
    const unit = makeUnit({
      id: `${make}-${model}-${year}`.toLowerCase().replace(/\s+/g, "-"),
      make,
      model,
      year,
      priceUsd: { value: price, source: "dealer_listing" },
    });
    const d = evaluateLuxuryEligibility(unit);
    expect(d.eligible, `${make} ${model} rejected: ${d.reasons.join(",")}`).toBe(true);
    expect(d.photos.leadExterior).toBeTruthy();
  });

  it("admits verified Prevost conversions and separates chassis from conversion builder", () => {
    const cases: Array<[string, string, number, string]> = [
      ["Prevost", "Marathon H3-45 Coach", 2_450_000, "Marathon Coach"],
      ["Prevost", "Liberty Coach Elegant Lady X3-45", 1_850_000, "Liberty Coach"],
      ["Prevost", "Millennium H3-45 Quad Slide", 1_450_000, "Millennium Luxury Coaches"],
      ["Prevost", "Featherlite H3-45", 399_999, "Featherlite Coaches"],
      ["Prevost", "Emerald Luxury Coaches H3-45", 1_350_000, "Emerald Luxury Coaches"],
      ["Prevost", "LOKI Coach H3-45 VIP", 3_200_000, "LOKI Coach"],
    ];
    for (const [make, model, price, expectedBuilder] of cases) {
      const unit = makeUnit({
        id: expectedBuilder.toLowerCase().replace(/\s+/g, "-"),
        make,
        model,
        year: 2024,
        priceUsd: { value: price, source: "dealer_listing" },
        description: `Completed ${expectedBuilder} conversion on Prevost diesel platform.`,
      });
      const d = evaluateLuxuryEligibility(unit);
      expect(d.eligible, `${expectedBuilder} rejected: ${d.reasons.join(",")}`).toBe(true);
      expect(d.isPrevostConversion).toBe(true);
      expect(d.conversionBuilder).toBe(expectedBuilder);
      expect(d.displayMake).toBe(expectedBuilder);
    }
    expect(LUXURY_MAX_PRICE_USD).toBe(10_000_000);
  });

  it("excludes Class B, B+, Class C, Super C, gas, towables, mislabeled, bare Prevost, commercial buses, Expedition/Basecamp, sold and stale", () => {
    const rejects: Array<[string, Partial<CanonicalUnit> & { id: string; make: string; model: string }]> = [
      ["Tiffin GH1 Class B", { id: "b1", make: "Tiffin", model: "GH1", rvType: "class_b" }],
      ["Tiffin Wayfarer Class C", { id: "c1", make: "Tiffin", model: "Wayfarer 25RW", rvType: "class_c" }],
      ["Tiffin Allegro Bay Super C mislabeled class_a", { id: "sc1", make: "Tiffin", model: "Allegro Bay 38AB", rvType: "class_a" }],
      ["Tiffin Allegro Open Road gas", { id: "g1", make: "Tiffin", model: "Allegro Open Road 36LA", rvType: "class_a", powertrain: { fuelType: { value: "gas", source: "dealer_listing" }, engine: { value: null, source: "missing" }, chassis: { value: null, source: "missing" }, horsepower: { value: null, source: "missing" } } }],
      ["Newmar Super Star Super C mislabeled class_a", { id: "sc2", make: "Newmar", model: "Super Star 4065", rvType: "class_a" }],
      ["Newmar Supreme Aire mislabeled class_a", { id: "sc3", make: "Newmar", model: "Supreme Aire 4575", rvType: "class_a" }],
      ["Newmar Bay Star gas", { id: "g2", make: "Newmar", model: "Bay Star 3014", rvType: "class_a", powertrain: { fuelType: { value: "gas", source: "dealer_listing" }, engine: { value: null, source: "missing" }, chassis: { value: null, source: "missing" }, horsepower: { value: null, source: "missing" } } }],
      ["Newmar Canyon Star gas", { id: "g3", make: "Newmar", model: "Canyon Star 3717", rvType: "class_a", powertrain: { fuelType: { value: "gas", source: "dealer_listing" }, engine: { value: null, source: "missing" }, chassis: { value: null, source: "missing" }, horsepower: { value: null, source: "missing" } } }],
      ["Newmar Cypress mislabeled fifth wheel", { id: "fw1", make: "Newmar", model: "Cypress", rvType: "class_a" }],
      ["Entegra Insignia 24B 2027 Class B", { id: "ei1", make: "Entegra Coach", model: "Insignia 24B", year: 2027, rvType: "class_a" }],
      ["American Coach Patriot Class B", { id: "ap1", make: "American Coach", model: "Patriot MD2", rvType: "class_a" }],
      ["Featherlite Stacker Trailer", { id: "ft1", make: "Featherlite", model: "Stacker Trailer", rvType: "travel_trailer" }],
      ["Bare Prevost chassis shell", { id: "bp1", make: "Prevost", model: "H3-45 Bare Shell", rvType: "class_a", description: "Bare chassis shell awaiting conversion." }],
      ["Commercial Star Bus", { id: "cb1", make: "Prevost", model: "H3-45 Star Bus", rvType: "class_a", description: "Executive / VIP Bus seated passenger bus." }],
      ["LOKI Expedition truck", { id: "le1", make: "LOKI Coach", model: "Expedition Icarus", rvType: "class_a" }],
      ["LOKI Basecamp", { id: "lb1", make: "LOKI Coach", model: "Basecamp Coach", rvType: "class_a" }],
      ["Sold Newmar King Aire", { id: "s1", make: "Newmar", model: "King Aire 4595", status: "sold" }],
      ["Stale Tiffin Zephyr", { id: "st1", make: "Tiffin", model: "Zephyr 45PZ", provenance: { dealerDomain: "d.com", listingUrl: "https://d.com/1", firstSeenAt: STALE_ISO, lastSeenAt: STALE_ISO, harvestMethod: "feed" } }],
      ["Non-luxury Winnebago", { id: "w1", make: "Winnebago", model: "Journey 40P", rvType: "class_a" }],
    ];
    for (const [label, spec] of rejects) {
      const d = evaluateLuxuryEligibility(makeUnit(spec));
      expect(d.eligible, `${label} should be rejected`).toBe(false);
    }
  });

  it("rejects photoless, placeholders, coming-soon, in-transit, logos, floorplan-only, interior-only, and SSRF URLs", () => {
    const badPhotoSets: Array<[string, string[]]> = [
      ["empty", []],
      ["coming soon", ["https://d17qgzvii7d4wm.cloudfront.net/1_3200_coming-soon.jpg"]],
      ["in transit", ["https://res.cloudinary.com/la-mesa-rv/image/upload/unit-in-transit_eutjhq.png"]],
      ["generic rvs.webp", ["https://images.poulsborv.com/cdn/prod/rvs.webp"]],
      ["sku stock graphic", ["https://cdn.dealer.com/sku/coach-placeholder.jpg"]],
      ["dealer logo", ["https://cdn.dealer.com/assets/dealer-logo.png"]],
      ["floorplan only", ["https://cdn.dealer.com/coaches/floorplan-4595.jpg"]],
      ["interior only", ["https://cdn.dealer.com/coaches/interior-kitchen.jpg", "https://cdn.dealer.com/coaches/interior-bedroom.jpg"]],
      ["loopback SSRF", ["http://127.0.0.1/photo.jpg"]],
      ["metadata SSRF", ["http://169.254.169.254/latest/meta-data/"]],
      ["javascript URL", ["javascript:alert(1)"]],
    ];
    for (const [label, images] of badPhotoSets) {
      const d = evaluateLuxuryEligibility(makeUnit({ id: `img-${label}`, make: "Newmar", model: "King Aire 4595", images }));
      expect(d.eligible, `photo case "${label}" should be excluded`).toBe(false);
    }
  });

  it("enforces sentinel & impossible new-flagship price rules without rejecting legitimate *99999 prices", () => {
    expect(isSentinelPrice(888_888)).toBe(true);
    expect(isSentinelPrice(999_999)).toBe(true);
    expect(isSentinelPrice(1_333_333)).toBe(true);
    expect(isSentinelPrice(399_999)).toBe(false);
    expect(isSentinelPrice(599_999)).toBe(false);
    expect(isSentinelPrice(1_599_999)).toBe(false);

    const badEssex = evaluateLuxuryEligibility(
      makeUnit({
        id: "essex-98900",
        make: "Newmar",
        model: "Essex 4551",
        year: 2027,
        condition: "new",
        priceUsd: { value: 98_900, source: "dealer_listing" },
      }),
    );
    expect(badEssex.eligible).toBe(false);

    const legit399k = evaluateLuxuryEligibility(
      makeUnit({
        id: "ih45-399999",
        make: "Foretravel",
        model: "IH-45",
        year: 2019,
        condition: "used",
        priceUsd: { value: 399_999, source: "dealer_listing" },
      }),
    );
    expect(legit399k.eligible).toBe(true);
  });

  it("deduplicates duplicate listings keeping richer gallery without merging distinct coaches", () => {
    const stub = makeUnit({
      id: "stk:themotorcoachstore.com:id-100",
      make: "Newmar",
      model: "King Aire 4595",
      vin: "4UZFCGFE8PCAB1234",
      images: ["https://cdn.example.com/exterior-1.jpg"],
    });
    const full = makeUnit({
      id: "stk:themotorcoachstore.com:bradenton:100",
      make: "Newmar",
      model: "King Aire 4595",
      vin: "4UZFCGFE8PCAB1234",
      images: [
        "https://cdn.example.com/exterior-1.jpg",
        "https://cdn.example.com/exterior-2.jpg",
        "https://cdn.example.com/interior-1.jpg",
      ],
    });
    const distinct = makeUnit({
      id: "stk:themotorcoachstore.com:bradenton:101",
      make: "Newmar",
      model: "King Aire 4595",
      vin: "4UZFCGFE8PCAB9999",
    });
    const evaluated = [stub, full, distinct].map((u) => ({ unit: u, decision: evaluateLuxuryEligibility(u) }));
    const res = deduplicateLuxuryUnits(evaluated);
    expect(res.kept).toHaveLength(2);
    expect(res.duplicateCount).toBe(1);
    expect(res.kept.some((e) => e.unit.id === full.id)).toBe(true);
    expect(res.kept.some((e) => e.unit.id === distinct.id)).toBe(true);
  });

  it("strips legacy truncated URL slugs while preserving genuine platform and floorplan codes", () => {
    expect(sanitizeLuxuryDisplayModel("Prevost H3-45 2024-PREVOST-H3-45-EMERA", "Prevost H3-45")).toBe("Prevost H3-45");
    expect(sanitizeLuxuryDisplayModel("2010-PREVOST-H3-45-FEATH", "Prevost H3-45")).toBe("Prevost H3-45");
    expect(sanitizeLuxuryDisplayModel("2024-FORETRAVEL-REALM-PR", "REALM")).toBe("REALM");
    expect(sanitizeLuxuryDisplayModel("Prevost X3-45 1273", "Prevost X3-45")).toBe("Prevost X3-45 1273");
    expect(sanitizeLuxuryDisplayModel("IH-45", "IH-45")).toBe("IH-45");
    expect(sanitizeLuxuryDisplayModel("Allegro Bus 36LA", "Allegro Bus")).toBe("Allegro Bus 36LA");
  });
});

describe("Luxury photo validator SSRF & client failure reporter", () => {
  it("blocks loopback, RFC1918, CGNAT, link-local, metadata, and IPv6 ULA/mapped addresses", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.0.1", "192.168.1.10", "100.64.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1", "fe80::1"]) {
      expect(isPrivateOrReservedIp(ip), ip).toBe(true);
    }
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });

  it("quarantines broken URLs only when they belong to the unit and hit threshold", () => {
    const allowed = ["https://cdn.example-dealer.com/good.jpg", "https://cdn.example-dealer.com/bad.jpg"];
    expect(recordClientPhotoFailure("https://evil.example.com/x.jpg", allowed)).toEqual({ recorded: false, quarantined: false });
    expect(recordClientPhotoFailure("https://cdn.example-dealer.com/bad.jpg", allowed)).toEqual({ recorded: true, quarantined: false });
    expect(recordClientPhotoFailure("https://cdn.example-dealer.com/bad.jpg", allowed)).toEqual({ recorded: true, quarantined: true });
  });
});

function sendReq(
  server: Server,
  path: string,
  opts: { method?: string; host?: string; origin?: string; accept?: string; json?: unknown } = {},
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: any; text: string }> {
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Server not listening");
  const payload = opts.json !== undefined ? JSON.stringify(opts.json) : undefined;
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path,
        method: opts.method ?? "GET",
        headers: {
          Host: opts.host ?? "luxury.matchrv.com",
          ...(opts.origin ? { Origin: opts.origin } : {}),
          ...(opts.accept ? { Accept: opts.accept } : {}),
          ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        let text = "";
        res.on("data", (chunk) => { text += chunk.toString(); });
        res.on("end", () => {
          let body: any = null;
          try { body = JSON.parse(text); } catch { /* non-JSON */ }
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body, text });
        });
      },
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe("Luxury HTTP consistency, bypass prevention, concierge agent, and /mcp/luxury", () => {
  it("enforces strict eligibility consistently across swipe, listings, detail, SSR, concierge, and /mcp/luxury without altering non-Luxury hosts", async () => {
    const buildUnit = (
      key: string,
      make: string,
      model: string,
      rv_type: string,
      price: number,
      fuel_type: string,
      slideouts?: number,
    ): CanonicalUnit => {
      const rec = normalizeRecord("lux-http:" + key, {
        dealer_name: "Premier Coach Gallery",
        dealer_domain: "premiercoach.example.com",
        dealer_location: "Bradenton, FL",
        _first_seen: NOW_ISO,
        _last_seen: NOW_ISO,
        inventory_status: "available",
        condition: "used",
        year: 2024,
        make,
        model,
        title: `2024 ${make} ${model}`,
        stock_number: key,
        rv_type,
        fuel_type,
        price,
        slideouts,
        length: rv_type === "class_b" ? 21 : 44,
        sleeps: 4,
        description: `2024 ${make} ${model} ${fuel_type} motorcoach.`,
        image_urls: [
          `https://cdn.example-dealer.com/coaches/${key}-exterior-1.jpg`,
          `https://cdn.example-dealer.com/coaches/${key}-exterior-2.jpg`,
          `https://cdn.example-dealer.com/coaches/${key}-interior-kitchen.jpg`,
        ],
      });
      if ("reject" in rec) throw new Error(`Invalid test unit ${key}: ${rec.reject.reason}`);
      return rec.unit;
    };

    const ok1 = buildUnit("lux-ok-1", "Newmar", "King Aire 4595", "class_a", 920_000, "diesel", 3);
    const ok2 = buildUnit("lux-ok-2", "Tiffin", "Zephyr 45PZ", "class_a", 640_000, "diesel", 4);
    const ok3 = buildUnit("lux-ok-3", "Prevost", "Marathon H3-45 Coach", "class_a", 2_650_000, "diesel", 2);
    const badB = buildUnit("bad-class-b", "Tiffin", "GH1", "class_b", 149_000, "diesel");
    const badOther = buildUnit("bad-winnebago", "Winnebago", "Journey 40P", "class_a", 250_000, "diesel");

    const units = [ok1, ok2, ok3, badB, badOther];
    const snapshot = {
      schemaVersion: 1,
      builtAt: NOW_ISO,
      datasetNote: "synthetic test",
      stats: { rawRecords: units.length, units: units.length, dealers: 1, rejections: {} },
      units,
    };
    const prepared = await prepareSnapshot({
      path: "mem:luxury-eligibility.snapshot.json.gz",
      raw: gzipSync(Buffer.from(JSON.stringify(snapshot), "utf8")),
    });
    swapInSnapshot(prepared);

    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    try {
      // Luxury catalog returns only the 3 eligible units; pagination has zero dupes/skips.
      const p1 = await sendReq(server, "/api/swipe/catalog?limit=2&offset=0", { host: "luxury.matchrv.com" });
      const p2 = await sendReq(server, "/api/swipe/catalog?limit=2&offset=2", { host: "luxury.matchrv.com" });
      expect(p1.status).toBe(200);
      expect(p1.body.total).toBe(3);
      const ids = [...p1.body.items, ...p2.body.items].map((c: { id: string }) => c.id);
      expect(new Set(ids).size).toBe(3);
      expect(ids).toContain(ok1.id);
      expect(ids).toContain(ok2.id);
      expect(ids).toContain(ok3.id);
      expect(ids).not.toContain(badB.id);
      expect(ids).not.toContain(badOther.id);

      // Summary matches total exactly.
      const sum = await sendReq(server, "/api/luxury/catalog/summary", { host: "luxury.matchrv.com" });
      expect(sum.status).toBe(200);
      expect(sum.body.total).toBe(3);

      // Query parameter & direct ID bypass attempts fail closed on luxury.matchrv.com.
      const bypassMake = await sendReq(server, "/api/swipe/catalog?make=Winnebago", { host: "luxury.matchrv.com" });
      expect(bypassMake.status).toBe(200);
      expect(bypassMake.body.total).toBe(0);

      const bypassUnit = await sendReq(server, `/api/swipe/units/${encodeURIComponent(badB.id)}`, { host: "luxury.matchrv.com" });
      expect(bypassUnit.status).toBe(404);

      const bypassListing = await sendReq(server, `/api/listings/${encodeURIComponent(badB.id)}`, { host: "luxury.matchrv.com" });
      expect(bypassListing.status).toBe(404);

      const bypassSsr = await sendReq(server, `/listing/${encodeURI(publicListingId(badB.id))}`, { host: "luxury.matchrv.com" });
      expect(bypassSsr.status).toBe(301);
      expect(String(bypassSsr.headers.location ?? "")).toContain("https://matchrv.com/listing/");

      // Regular matchrv.com & tiffin.matchrv.com keep Class B and Winnebago untouched.
      const apexAll = await sendReq(server, "/api/swipe/catalog?limit=10", { host: "matchrv.com" });
      expect(apexAll.status).toBe(200);
      expect(apexAll.body.total).toBe(5);

      const tiffinHost = await sendReq(server, "/api/swipe/catalog?make=Tiffin&motorhomes=1&limit=10", { host: "tiffin.matchrv.com" });
      expect(tiffinHost.status).toBe(200);
      expect(tiffinHost.body.items.some((i: { id: string }) => i.id === badB.id)).toBe(true);

      // Luxury Concierge agent enforces same eligibility pool.
      const concierge = await sendReq(server, "/api/luxury/agent/concierge", {
        method: "POST",
        host: "luxury.matchrv.com",
        origin: "https://luxury.matchrv.com",
        json: { query: "quad slide Tiffin Zephyr" },
      });
      expect(concierge.status).toBe(200);
      expect(concierge.body.coaches.map((c: { id: string }) => c.id)).toEqual([ok2.id]);

      // /mcp/luxury enforces strict eligibility while remaining isolated from /mcp.
      const mcpInit = await sendReq(server, "/mcp/luxury", {
        method: "POST",
        host: "luxury.matchrv.com",
        accept: "application/json, text/event-stream",
        json: {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } },
        },
      });
      expect(mcpInit.status).toBe(200);

      const mcpGetBad = await sendReq(server, "/mcp/luxury", {
        method: "POST",
        host: "luxury.matchrv.com",
        accept: "application/json, text/event-stream",
        json: {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "get_luxury_coach", arguments: { unit_id: badB.id } },
        },
      });
      expect(mcpGetBad.status).toBe(200);
      expect(mcpGetBad.text).toContain("unit_not_found");
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
