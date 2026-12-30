import { withoutSharedBanners } from "../src/services/shared-banner-photos";
import { describe, expect, it, beforeEach, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { CanonicalUnit } from "@workspace/agent-core";
import { reviewedCardPhotos, buildDeckPool, deckConstraints, deckCoverage, deckEligible, deckRadius, queryEligibleCatalog, toCard, unitDetail, withUtm, DECK_PER_DEALER_CAP, NATIONWIDE_RADIUS_MILES } from "../src/services/swipe-deck";
import { getScreenedInventory } from "../src/services/screened-inventory";
import { inventoryQualityIssues } from "../src/services/mcp-inventory-quality";
import { outboundSummary, resetOutboundClicks } from "../src/services/outbound-clicks";
import { lookupZipCentroid, nearestZip } from "../src/services/zip-centroids";
import * as searchReady from "../src/services/search-ready";
import swipeRouter from "../src/routes/swipe";

const inv = () => getScreenedInventory();
const sample = () => inv().units.find((u) => deckEligible(u) && u.dealer.lat !== null)!;
const ok = async () => true;

describe("swipe deck eligibility (same screen as MCP search_rvs)", () => {
  it("only drops failed images, not every listing with the same model", () => {
    const urls = ["https://dealer.example/img/1.jpg", "https://dealer.example/img/2.jpg"];
    expect(reviewedCardPhotos(urls, new Map([[urls[0], false]]))).toEqual([urls[1]]);
    expect(reviewedCardPhotos(urls, new Map())).toEqual(urls);
  });

  it("excludes Continental Cargo without dropping a camper with cargo storage", () => {
    const rv = sample();
    const cargo = { ...rv, make: "Continental Cargo", model: "VSeries BP Cargo VHWB.520TA3" };
    expect(deckEligible(cargo)).toBe(false);
    expect(inventoryQualityIssues(cargo).join(" ")).toContain("category_conflict");
    expect(deckEligible({ ...rv, title: rv.title + " with cargo storage" })).toBe(true);
  });

  it("removes verified broken and placeholder assets without blocking replacement images", () => {
    const bad = "https://assets-cdn.interactcp.com/wehrrvs/unit_photo/a/unit_photo_202609170346415559764421.jpg";
    const placeholder = "https://d17qgzvii7d4wm.cloudfront.net/s3/img.rv/3200/i/5096859/o/1_3200_5096859_309192763.jpg";
    const good = bad.replace("421.jpg", "422.jpg");
    expect(withoutSharedBanners([bad, bad.replace("/a/", "/b/"), placeholder + "?w=820", good], new Set())).toEqual([good]);
  });

  it("withholds commercial Sprinter cargo stock but keeps identified camper conversions", () => {
    const van = { ...sample(), make: "Mercedes-Benz", model: "Sprinter 2500", title: "2027 Mercedes-Benz Sprinter 2500",
      images: ["https://cdn-ds.com/stock/2027-Mercedes-Benz-Sprinter-2500-Cargo-144-WB-West-Valley-City-UT/seo/1.jpg"] };
    expect(deckEligible(van)).toBe(false);
    expect(deckEligible({ ...van, title: van.title + " camper conversion" })).toBe(true);
  });

  it("checks motorhome identity and asking price together", () => {
    const base = sample();
    const coach: CanonicalUnit = { ...base, id: "coach", year: 2026, make: "Newmar", model: "Bay Star",
      title: "2026 Newmar Bay Star", rvType: "class_a",
      priceUsd: { ...base.priceUsd, value: 250000 } };
    const corpus: CanonicalUnit[] = [
      coach,
      { ...coach, id: "expensive", priceUsd: { ...coach.priceUsd, value: 250001 } },
      { ...coach, id: "conflict", title: "2028 IROK Trailers FS" },
      { ...coach, id: "towable", rvType: "travel_trailer" },
    ];
    const result = queryEligibleCatalog({ rvTypes: ["class_a", "class_b", "class_c"], motorhomesOnly: true, priceMaxUsd: 250000 }, { corpus });
    expect(result.items.map(card => card.id)).toEqual(["coach"]);
  });

  it("excludes held, unpriced, MSRP-only, unavailable and photo-less units", () => {
    const u = sample();
    expect(deckEligible(u)).toBe(true);
    expect(deckEligible({ ...u, status: "pending" })).toBe(false);
    expect(deckEligible({ ...u, status: "unknown" })).toBe(false);
    expect(deckEligible({ ...u, priceUsd: { value: null, source: null, confidence: null } })).toBe(false);
    // MSRP is never an asking price: a unit with only an MSRP has no deck price.
    expect(deckEligible({ ...u, priceUsd: { value: null, source: null, confidence: null }, msrpUsd: { value: 99999, source: "dealer_listing", confidence: "high" } })).toBe(false);
    expect(deckEligible({ ...u, priceUsd: { value: 50000, source: "computed", confidence: "low" } })).toBe(false);
    expect(deckEligible({ ...u, images: [] })).toBe(false);
    expect(deckEligible({ ...u, images: ["https://dealer.example.com/no-image.jpg", "https://dealer.example.com/logo.png"] })).toBe(false);
  });
  it("uses the MCP-screened view: quarantined (held) units are not in the deck corpus", () => {
    const held = [...inv().quarantined.keys()].slice(0, 50);
    expect(held.length).toBeGreaterThan(0);
    for (const id of held) {
      expect(inv().byId.has(id)).toBe(false);
      expect(unitDetail(id)).toBeNull();
    }
    // A price below the class floor is held by the screen, so it never reaches the deck.
    const u = sample();
    expect(inventoryQualityIssues({ ...u, priceUsd: { value: 900, source: "dealer_listing", confidence: "high" } }).length).toBeGreaterThan(0);
  });
  it("never uses the dealer's name as the make (it would leak the dealer onto the card)", () => {
    const u = sample();
    expect(deckEligible({ ...u, make: u.dealer.name, title: `${u.year} ${u.dealer.name} ${u.model}` })).toBe(false);
  });
});

describe("swipe cards", () => {
  it("carry no dealer name and omit unknown specs", () => {
    const u = sample();
    const c = toCard({ ...u, lengthFt: { value: null, source: null, confidence: null }, sleeps: { value: 4, source: "computed", confidence: "low" }, condition: "unknown" }, 12.4);
    expect(c).not.toHaveProperty("lengthFt");
    expect(c).not.toHaveProperty("sleeps");
    expect(c).not.toHaveProperty("condition");
    expect(c.distanceMiles).toBe(12);
    expect(JSON.stringify(c)).not.toContain(u.dealer.name);
    // The card id is the unit id, which for stock-number units (stk:<domain>:<city>:<stock>) contains the dealer id.
    // Known follow-up: switch cards to an opaque id (needs /swipe/units, /out and inquiry lookups to resolve it).
    // Until then, check every other card field.
    const { id: _cardId, ...fields } = c;
    expect(JSON.stringify(fields)).not.toContain(u.dealer.id);
    expect(c.priceUsd).toBe(u.priceUsd.value);
  });
  it("builds a fit+distance pool near Tacoma with a per-dealer cap and only photo-checked units", async () => {
    const pool = await buildDeckPool({ zip: "98444" }, { photoCheck: ok });
    expect(pool.cards.length).toBeGreaterThan(20);
    const per = new Map<string, number>();
    for (const c of pool.cards) per.set(c.dealerKey, (per.get(c.dealerKey) ?? 0) + 1);
    expect(Math.max(...per.values())).toBeLessThanOrEqual(DECK_PER_DEALER_CAP);
    for (const c of pool.cards) {
      expect(c.distanceMiles).toBeLessThanOrEqual(150);
      expect(c.photo).toMatch(/^https:/);
      expect(c.priceUsd).toBeGreaterThan(0);
    }
    const none = await buildDeckPool({ zip: "98444" }, { photoCheck: async () => false });
    expect(none.cards).toEqual([]);
  });
  it("offers distinct units after a small number of dealers reach the diversity target", async () => {
    const base = sample();
    const corpus = Array.from({ length: 11 }, (_, i) => ({
      ...base, id: "vin:sample" + i, vin: "sample" + i, stockNumber: "STK" + i,
      provenance: { ...base.provenance, listingUrl: "https://example.com/rv/" + i },
    }));
    const result = await buildDeckPool({ rvTypes: [base.rvType] }, { corpus, photoCheck: ok, perDealerCap: 2 });
    expect(new Set(result.cards.map(c => c.id)).size).toBe(11);
    expect(deckConstraints({ fuelType: "diesel", makes: ["Thor"] })).toMatchObject({ fuelType: "diesel", makes: ["Thor"] });
  });
  it("applies the type and budget pre-filter", async () => {
    const pool = await buildDeckPool({ zip: "98444", rvTypes: ["fifth_wheel"], priceMaxUsd: 60000 }, { photoCheck: ok });
    expect(pool.cards.length).toBeGreaterThan(0);
    for (const c of pool.cards) { expect(c.rvType).toBe("fifth_wheel"); expect(c.priceUsd).toBeLessThanOrEqual(60000); }
  });
  it("enforces a price floor without turning it into a ceiling, and does not invent Parkland", async () => {
    const { deckConstraints } = await import("../src/services/swipe-deck");
    expect(deckConstraints({ priceMinUsd: 200000 }).location).toBeUndefined();
    expect(deckConstraints({ priceMinUsd: 200000 }).priceMinUsd).toBe(200000);
    expect(deckConstraints({ priceMinUsd: 200000 }).priceMaxUsd).toBeUndefined();
    const pool = await buildDeckPool({ zip: "98444", rvTypes: ["class_a"], priceMinUsd: 200000, priceMaxUsd: 350000 }, { photoCheck: ok });
    expect(pool.cards.length).toBeGreaterThan(0);
    for (const c of pool.cards) {
      expect(c.rvType).toBe("class_a");
      expect(c.priceUsd).toBeGreaterThanOrEqual(200000);
      expect(c.priceUsd).toBeLessThanOrEqual(350000);
    }
  });
  it("reports coverage: eligible (price + photo) out of searchable", () => {
    const cov = deckCoverage();
    expect(cov.eligible).toBeGreaterThan(0);
    expect(cov.eligible).toBeLessThanOrEqual(cov.searchable);
  });
});

describe("near me and outbound redirect", () => {
  it("maps a coordinate to the nearest ZIP", () => {
    expect(nearestZip(47.17, -122.43)).toMatch(/^984\d\d$/);
    expect(nearestZip(0, 0)).toBeNull();
  });
  it("adds utm_source=matchrv without dropping the dealer's query", () => {
    const out = new URL(withUtm("https://dealer.example.com/unit/123?stock=A1"));
    expect(out.searchParams.get("stock")).toBe("A1");
    expect(out.searchParams.get("utm_source")).toBe("matchrv");
    expect(out.searchParams.get("utm_campaign")).toBe("swipe_deck");
  });

  let base = "";
  beforeEach(async () => {
    resetOutboundClicks();
    if (base) return;
    const app = express(); app.use(express.json()); app.use("/api", swipeRouter);
    const server = app.listen(0);
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  it("previews at most three real Class C units and keeps ordinary decks local", async () => {
    const photo = vi.spyOn(searchReady, "checkPhoto").mockResolvedValue(true);
    const post = (body: object) => fetch(base + "/api/swipe/deck", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rvType: "class_c", priceMaxUsd: 110000, ...body }),
    });
    try {
      expect((await post({})).status).toBe(422);
      expect((await post({ preview: true, zip: "invalid" })).status).toBe(422);
      for (const location of [{}, { zip: "98444", radiusMiles: 150 }]) {
        const response = await post({ preview: true, ...location });
        expect(response.status).toBe(200);
        const { cards } = await response.json() as { cards: Array<{ rvType: string; priceUsd: number; distanceMiles: number }> };
        expect(cards.length).toBeGreaterThan(0);
        expect(cards.length).toBeLessThanOrEqual(3);
        for (const card of cards) {
          expect(card.rvType).toBe("class_c");
          expect(card.priceUsd).toBeLessThanOrEqual(110000);
          if (location.zip) expect(card.distanceMiles).toBeLessThanOrEqual(150);
        }
      }
    } finally {
      photo.mockRestore();
    }
  }, 120000);
  it("GET /api/out logs the click and 302s to the dealer page with utm_source=matchrv", async () => {
    const u = inv().units.find((x) => deckEligible(x) && x.provenance.listingUrl)!;
    const r = await fetch(`${base}/api/out?unit=${encodeURIComponent(u.id)}&from=swipe`, { redirect: "manual" });
    expect(r.status).toBe(302);
    const loc = new URL(r.headers.get("location")!);
    expect(loc.searchParams.get("utm_source")).toBe("matchrv");
    expect(r.headers.get("x-robots-tag")).toMatch(/noindex/);
    const s = outboundSummary();
    expect(s.total).toBe(1);
    expect(s.recent[0]).toMatchObject({ unitId: u.id, dealerId: u.dealer.id, from: "swipe" });
    // Only unit/dealer facts (dealerState = dealer's location, for local-day ties); nothing about the shopper.
    expect(Object.keys(s.recent[0]).sort()).toEqual(["at", "dealerId", "dealerName", ...(u.dealer.state ? ["dealerState"] : []), "from", "host", "unitId"]);
  });
  it("GET /api/out for an unknown or held unit goes back to /swipe and logs nothing", async () => {
    const held = [...inv().quarantined.keys()][0];
    for (const id of ["nope", held]) {
      const r = await fetch(`${base}/api/out?unit=${encodeURIComponent(id)}`, { redirect: "manual" });
      expect(r.status).toBe(302);
      expect(r.headers.get("location")).toBe("/swipe");
    }
    expect(outboundSummary().total).toBe(0);
  });
  it("GET /api/swipe/units/:id reveals the dealer name and lot for the detail view", async () => {
    const u = sample();
    const r = await fetch(`${base}/api/swipe/units/${encodeURIComponent(u.id)}`);
    const d = await r.json();
    expect(d.dealer).toEqual({ name: u.dealer.name, city: u.dealer.city, state: u.dealer.state });
    expect(typeof d.hasDealerPage).toBe("boolean");
  });
});

describe("detail view: description, options, specs, video (only what our data has)", () => {
  const all = () => inv().units.filter(deckEligible);
  it("returns the stored description as-is and flags a shortened one", () => {
    const u = all().find((x) => x.description && x.description.trim().length > 80)!;
    const d = unitDetail(u.id)!;
    expect(d.description).not.toBeNull();
    expect(u.description!.replace(/\s+/g, " ")).toContain(d.description!.replace(/\s+/g, " ").slice(0, 60));
    const s = all().find((x) => x.description && /(\u2026|\.\.\.)\s*$/.test(x.description))!;
    expect(unitDetail(s.id)!.descriptionShortened).toBe(true);
  });
  it("no description → null (never filled from the title), still a dealer link and spec facts", () => {
    const u = all().find((x) => !x.description && x.provenance.listingUrl)!;
    const d = unitDetail(u.id)!;
    expect(d.description).toBeNull();
    expect(d.hasDealerPage).toBe(true);
    for (const s of d.specs) expect(["dealer_listing", "derived_text", "manufacturer_spec"]).toContain(s.source);
  });
  it("a customer testimonial stored as the description is withheld, not shown as the dealer's description", async () => {
    const { cleanDescriptionText } = await import("../src/services/swipe-deck");
    expect(cleanDescriptionText("I had such an awesome experience with my purchase. My salesman was Mike, he brought us to the rv.")).toBeNull();
    expect(cleanDescriptionText("We purchased a new Jayco a week ago and the team was great.")).toBeNull();
    const real = "2023 Grand Design Imagine 2500RL with rear living, theater seating and a 15K BTU A/C.";
    expect(cleanDescriptionText(real)).toBe(real);
  });
  it("features drop page chrome (tabs, share buttons) and keep the dealer's own options", async () => {
    const { cleanFeatures } = await import("../src/services/swipe-deck");
    expect(cleanFeatures(["Description", "Similar RVs", "Share", "Pin It", "Power Awning w/ LED lights", "power awning w/ led lights", "  15K BTU AC "])).toEqual(["Power Awning w/ LED lights", "15K BTU AC"]);
    expect(cleanFeatures(null)).toEqual([]);
    expect(cleanFeatures(["Contact Sales", "Black Tank Flush"])).toEqual(["Black Tank Flush"]);
  });
  it("video only from the dealer's own listing data (YouTube), else null", () => {
    const withVid = all().filter((x) => unitDetail(x.id)!.video);
    for (const x of withVid) {
      const v = unitDetail(x.id)!.video!;
      expect(v.youtubeId).toMatch(/^[A-Za-z0-9_-]{11}$/);
      expect(v.url).toMatch(/youtu/);
    }
    expect(unitDetail(sample().id)!.video === null || typeof unitDetail(sample().id)!.video!.youtubeId === "string").toBe(true);
  });
});

describe("deck refetch for check-in edits", () => {
  it("excludes already-shown ids and applies sleepsMin", async () => {
    const first = await buildDeckPool({ zip: "98444" }, { photoCheck: ok });
    const exclude = new Set(first.cards.slice(0, 10).map((c) => c.id));
    const again = await buildDeckPool({ zip: "98444", sleepsMin: 6 }, { photoCheck: ok, exclude });
    expect(again.cards.length).toBeGreaterThan(0);
    for (const c of again.cards) { expect(exclude.has(c.id)).toBe(false); expect(c.sleeps ?? 0).toBeGreaterThanOrEqual(6); }
  });
});

describe("travel distance", () => {
  it("takes any whole number of miles from 5 up to nationwide, and nothing else", () => {
    for (const r of [5, 10, 75, 150, 300, NATIONWIDE_RADIUS_MILES]) expect(deckRadius(r)).toBe(r);
    for (const r of [0, 4, 7.5, 3001, "50", null, undefined]) expect(deckRadius(r)).toBeUndefined();
    expect(deckConstraints({ place: "Bremerton, WA", radiusMiles: 5 }).location).toEqual({ place: "Bremerton, WA", radiusMiles: 5 });
    expect(deckConstraints({ place: "Bremerton, WA" }).location?.radiusMiles).toBe(150);
  });
  it("a wider distance reaches more RVs, and every card stays inside it", async () => {
    const near = await buildDeckPool({ place: "Bremerton, WA", radiusMiles: 25 }, { photoCheck: ok });
    const wide = await buildDeckPool({ place: "Bremerton, WA", radiusMiles: NATIONWIDE_RADIUS_MILES }, { photoCheck: ok });
    expect(near.cards.length).toBeGreaterThan(0);
    for (const c of near.cards) expect(c.distanceMiles ?? 0).toBeLessThanOrEqual(25);
    expect(wide.stats.matched).toBeGreaterThan(near.stats.matched);
  });
  it("does not widen past an explicit radius when the nearby lot is sparse", async () => {
    const zip = "98337";
    const here = lookupZipCentroid(zip);
    expect(here).not.toBeNull();
    const base = sample();
    const unitAt = (id: string, lat: number, lng: number): CanonicalUnit => ({
      ...base,
      id,
      priceUsd: { value: 220000, source: "dealer_listing", confidence: "high" },
      title: `${base.title} ${id}`,
      dealer: { ...base.dealer, id, name: `${base.dealer.name} ${id}`, city: "Bremerton", state: "WA", lat, lng },
    });
    const pool = await buildDeckPool({
      zip, radiusMiles: 25, priceMinUsd: 200000,
    }, {
      photoCheck: ok,
      corpus: [unitAt("near-1", here!.lat, here!.lng), unitAt("far-1", here!.lat, here!.lng + 0.8)],
    });
    expect(pool.appliedConstraints.location?.radiusMiles).toBe(25);
    expect(pool.cards.map((c) => c.id)).toContain("near-1");
    expect(pool.cards.map((c) => c.id)).not.toContain("far-1");
    for (const c of pool.cards) expect(c.distanceMiles ?? 0).toBeLessThanOrEqual(25);
  }, 60000);
});

describe("paged eligible catalog (GET /api/swipe/catalog)", () => {
  it("pages every matching eligible row without duplicates or skips across deterministic sorts", () => {
    // Pick a filtered slice large enough to span multiple pages (e.g. popup_camper)
    const first = queryEligibleCatalog({ rvTypes: ["popup_camper"], sort: "price_asc", offset: 0, limit: 25 });
    expect(first.total).toBeGreaterThan(25);

    const collected: string[] = [];
    const prices: number[] = [];
    let offset = 0;
    let pages = 0;
    while (true) {
      const page = queryEligibleCatalog({ rvTypes: ["popup_camper"], sort: "price_asc", offset, limit: 25 });
      expect(page.total).toBe(first.total);
      for (const item of page.items) {
        collected.push(item.id);
        prices.push(item.priceUsd);
      }
      pages++;
      if (!page.hasMore) {
        expect(page.nextOffset).toBeNull();
        break;
      }
      expect(page.nextOffset).toBe(offset + page.items.length);
      offset = page.nextOffset!;
      expect(pages).toBeLessThan(100);
    }

    // Zero duplicates and zero skips against the full eligible popup_camper set
    const expectedIds = new Set(inv().units.filter((u) => deckEligible(u) && u.rvType === "popup_camper").map((u) => u.id));
    expect(collected.length).toBe(expectedIds.size);
    expect(new Set(collected).size).toBe(expectedIds.size);
    for (const id of collected) expect(expectedIds.has(id)).toBe(true);
    // Monotonic non-decreasing prices
    for (let i = 1; i < prices.length; i++) {
      expect(prices[i]).toBeGreaterThanOrEqual(prices[i - 1]);
    }
  });

  it("serves GET /api/swipe/catalog with public cache headers and rejects invalid ranges", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api", swipeRouter);
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const base = `http://127.0.0.1:${port}`;

      const res1 = await fetch(`${base}/api/swipe/catalog?type=popup_camper&limit=12&offset=0&sort=price_desc`);
      expect(res1.status).toBe(200);
      expect(res1.headers.get("cache-control")).toBe("public, max-age=60");
      expect(res1.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      const page1 = (await res1.json()) as { items: Array<{ id: string; priceUsd: number }>; total: number; hasMore: boolean; nextOffset: number | null };
      expect(page1.items.length).toBe(12);
      expect(page1.total).toBeGreaterThan(12);
      expect(page1.hasMore).toBe(true);
      expect(page1.nextOffset).toBe(12);

      const res2 = await fetch(`${base}/api/swipe/catalog?type=popup_camper&limit=12&offset=12&sort=price_desc`);
      expect(res2.status).toBe(200);
      const page2 = (await res2.json()) as { items: Array<{ id: string; priceUsd: number }> };
      const page1Ids = new Set(page1.items.map((x) => x.id));
      for (const item of page2.items) {
        expect(page1Ids.has(item.id)).toBe(false);
        expect("dealerName" in item).toBe(false);
      }

      const badRange = await fetch(`${base}/api/swipe/catalog?price_min=80000&price_max=40000`);
      expect(badRange.status).toBe(422);
    } finally {
      server.close();
    }
  });
});
