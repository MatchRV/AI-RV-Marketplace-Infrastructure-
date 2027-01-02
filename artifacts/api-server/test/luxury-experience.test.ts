import { once } from "node:events";
import { afterAll, describe, expect, it } from "vitest";
import app from "../src/app";
import { luxuryMakeScope, isLuxuryCatalogBrand } from "../src/lib/luxury-scope";
import { renderLuxuryPage, renderLuxuryServicePage } from "../src/lib/luxury-seo";
import { coreUrlsFor } from "../src/lib/sitemap-core-urls";
import { classifyHost, migrationTarget, LUXURY_SERVICE_PATHS } from "../src/lib/site-host";
import { resetConverterOverlayCache } from "../src/services/luxury-converters/store";

const shell = '<html><head><title>Old</title><link rel="canonical" href="https://matchrv.com/"></head><body><div id="root"></div></body></html>';

afterAll(() => {
  resetConverterOverlayCache();
});

describe("Tiffin & Newmar shopping experience", () => {
  it("allows the fixed pair and three-brand scopes only", () => {
    expect(luxuryMakeScope("Tiffin,Newmar")).toEqual(["Tiffin", "Newmar"]);
    expect(luxuryMakeScope("Tiffin,Newmar,Foretravel")).toEqual(["Tiffin", "Newmar", "Foretravel"]);
    expect(isLuxuryCatalogBrand("Foretravel")).toBe(true);
    expect(isLuxuryCatalogBrand("Newell")).toBe(true);
    expect(isLuxuryCatalogBrand("Winnebago")).toBe(false);
    expect(isLuxuryCatalogBrand("Jayco")).toBe(false);
    for (const make of ["Tiffin", "Newmar", "Foretravel", "Tiffin,Jayco", "Tiffin,Newmar,Prevost", "Tiffin,Newmar,Foretravel,Jayco", ""]) expect(luxuryMakeScope(make)).toBeUndefined();
  });
  it("serves independent native canonical metadata and direct links", () => {
    const html = renderLuxuryPage(shell, "luxury");
    expect(html).toContain('href="https://luxury.matchrv.com/"');
    expect(html).toContain('href="/?make=Tiffin"');
    expect(html).toContain('href="/?make=Newmar"');
    expect(html).toContain('href="/?make=Foretravel"');
    for (const label of ["Zephyr", "Allegro Bus", "Phaeton", "King Aire", "Essex", "London Aire", "Mountain Aire", "New Aire", "REALM", "Presidential", "Newell", "Entegra Coach (Cornerstone Reserve, Cornerstone, Anthem, Aspire", "American Eagle", "American Dream", "Marathon Coach", "Liberty Coach", "Millennium Luxury Coaches", "LOKI Coach", "Featherlite Coaches", "Emerald Luxury Coaches", "conversion year"]) expect(html).toContain(label);
    expect(html).toContain("not a claim of current availability");
    expect(html).toContain('href="/?view=swipe"');
    expect(html).toContain("not affiliated with these manufacturers");
    expect(html).not.toContain("<title>Old</title>");
    const newmar = renderLuxuryPage(shell, "newmar");
    expect(newmar).toContain('href="https://newmar.matchrv.com/"');
    expect(newmar).not.toContain('href="/?make=Tiffin"');
    expect(newmar).not.toContain('href="/?make=Foretravel"');
    expect(newmar).not.toContain("Specialty motorcoach searches");
    expect(newmar).not.toContain("Cornerstone");
    expect(newmar).not.toContain("Marathon Coach");
    expect(newmar).toContain('href="/?make=Newmar"');
    expect(renderLuxuryPage(shell)).toContain('href="/luxury?make=Tiffin"');
    expect(coreUrlsFor("luxury")).toEqual(["https://luxury.matchrv.com/", ...LUXURY_SERVICE_PATHS.map((p) => `https://luxury.matchrv.com${p}`)]);
    expect(coreUrlsFor("luxury")).toContain("https://luxury.matchrv.com/prevost");
    expect(coreUrlsFor("luxury")).toContain("https://luxury.matchrv.com/tiffin-diesel");
    expect(coreUrlsFor("luxury")).toContain("https://luxury.matchrv.com/tiffin/allegro-hd-32-ud");
    expect(coreUrlsFor("luxury")).toContain("https://luxury.matchrv.com/luxury-guides");
    expect(coreUrlsFor("newmar")).toEqual(["https://newmar.matchrv.com/"]);
    expect(coreUrlsFor("consumer")).not.toContain("https://matchrv.com/luxury");

    const prevostHtml = renderLuxuryServicePage(shell, "/prevost");
    expect(prevostHtml).toContain("https://luxury.matchrv.com/prevost");
    expect(prevostHtml).toContain('property="og:title"');
    const guideHtml = renderLuxuryServicePage(shell, "/luxury-guides/prevost-conversion-comparison");
    expect(guideHtml).toContain("Prevost Conversion Comparison Guide");
  });
  it("keeps native search, unit details, compare and API on their own host", () => {
    for (const brand of ["luxury", "newmar"] as const) {
      const host = brand + ".matchrv.com";
      expect(classifyHost(host)).toBe(brand);
      for (const path of ["/", "/compare", "/listing/unit-id", "/api/swipe/catalog", "/sign-in", "/saved", "/sitemap.xml"]) expect(migrationTarget(host, path)).toBeNull();
      expect(migrationTarget(host, "/shop", "?make=Newmar")).toBe("/?make=Newmar");
      expect(migrationTarget(host, "/luxury", "?view=swipe")).toBe("/?view=swipe");
      expect(migrationTarget(host, "/swipe", "?make=Newmar")).toBe("/?make=Newmar&view=swipe");
      expect(migrationTarget(host, "/lotai")).toBe("https://dealer.matchrv.com/lotai");
    }
    expect(migrationTarget("luxury.matchrv.com", "/guides")).toBe("/luxury-guides");
    expect(migrationTarget("matchrv.com", "/guides")).toBeNull();
    expect(migrationTarget("tiffin.matchrv.com", "/")).toBeNull();
    expect(migrationTarget("matchrv.com", "/luxury")).toBeNull();
  });

  it("sanitizes raw slug titles and omits fake 0 slides/sleeps on GET /api/listings/:id?luxury=1", async () => {
    const nowIso = new Date().toISOString();
    resetConverterOverlayCache({
      version: 1,
      updatedAt: nowIso,
      sources: {
        olympia: {
          sourceId: "olympia",
          sourceName: "Olympia Luxury Coaches",
          syncedAt: nowIso,
          robotsAllowed: true,
          robotsNote: "test",
          discoveredCount: 1,
          availableCount: 1,
          soldOrSkippedCount: 0,
          quarantinedCount: 0,
          coaches: [
            {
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
              originalListingUrl: "https://www.olympialuxurycoaches.com/coaches/2024-prevost-h3-45-emerald",
              exteriorImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/em1.jpg"],
              interiorImages: [],
              floorplanImages: [],
              allImages: ["https://cdn.prod.website-files.com/5f8931fef45fc6ae8699189f/em1.jpg"],
              vin: null,
              features: [],
              description: null,
              lastVerifiedAt: nowIso,
              quarantineReasons: [],
            },
          ],
          quarantined: [],
          structureWarnings: [],
          errors: [],
        },
      },
    });

    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      const catRes = await fetch(`http://127.0.0.1:${port}/api/swipe/catalog?luxury=1&make=Emerald%20Luxury%20Coaches`);
      expect(catRes.status).toBe(200);
      const cat = (await catRes.json()) as { items: Array<{ id: string }> };
      const unitId = cat.items[0]?.id;
      expect(unitId).toMatch(/^conv:emerald:/);
      expect(unitId).not.toContain("olympia");

      const res = await fetch(`http://127.0.0.1:${port}/api/listings/${encodeURIComponent(unitId!)}?luxury=1`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, unknown>;
      expect(String(body.title)).not.toContain("2024-PREVOST-H3-45-EMERA");
      expect(String(body.model)).not.toContain("EMERA");
      expect(body.slides).toBeUndefined();
      expect(body.sleeps).toBeUndefined();
      expect(body.length).toBe(45);
      expect(body.location).toBe("Murfreesboro, TN");
      expect(body.priceOnRequest).toBe(true);
    } finally {
      server.close();
      resetConverterOverlayCache();
    }
  });
});
