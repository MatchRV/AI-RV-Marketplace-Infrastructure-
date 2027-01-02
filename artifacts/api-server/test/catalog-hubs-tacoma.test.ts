import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import app from "../src/app";
import { getInventory } from "../src/services/agent-inventory";
import { MIN_INDEXABLE_HUB_UNITS, renderHubDirectory, renderHubPage } from "../src/lib/inventory-hubs";
import { renderHubSitemap } from "../src/lib/sitemap";
import { injectListingIntoShell } from "../src/lib/listing-seo";
import { isIndexableUnit } from "../src/lib/unit-insights";
import {
  TACOMA_RADIUS_MILES,
  TACOMA_SHOP_HREF,
  TACOMA_ZIP,
  catalogHubsForUnit,
  isTacomaRadiusUnit,
  listCatalogHubUrls,
  listIndexableCatalogHubUrls,
  meetsListingStandard,
  parseCatalogPath,
  renderCatalogHubPage,
  renderMakesDirectory,
  tacomaRadiusStats,
} from "../src/lib/catalog-hubs";

let server: Server;
let base = "";
beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const listingCount = (html: string) =>
  Number((html.match(/<div class="stat"><b>([0-9,]+)<\/b>listings/) || [])[1]?.replace(/,/g, "") || 0);

describe("catalog hub paths", () => {
  it("parses make, model, floorplan and Tacoma paths and rejects junk", () => {
    expect(parseCatalogPath("/rvs/makes")).toEqual({ kind: "makes" });
    expect(parseCatalogPath("/rvs/make/grand-design")).toEqual({ kind: "make", make: "grand-design" });
    expect(parseCatalogPath("/rvs/make/grand-design/imagine")).toEqual({ kind: "model", make: "grand-design", model: "imagine" });
    expect(parseCatalogPath("/rvs/make/grand-design/imagine/2800bh")).toEqual({
      kind: "floorplan",
      make: "grand-design",
      model: "imagine",
      floorplan: "2800bh",
    });
    expect(parseCatalogPath("/rvs/near-tacoma")).toEqual({ kind: "tacoma" });
    expect(parseCatalogPath("/rvs/make/")).toBeNull();
    expect(parseCatalogPath("/rvs/washington")).toBeNull();
    expect(parseCatalogPath("/rvs/make/Grand-Design")).toBeNull();
  });
});

describe("make, model and floorplan pages", () => {
  it("renders unique titles, H1s, canonicals, ItemList Vehicle data and hub links", () => {
    const directory = renderMakesDirectory()!;
    expect(directory).toContain("<title>RVs for Sale by Make | MatchRV</title>");
    expect(directory).toContain("<h1>RVs for Sale by Make</h1>");
    expect(directory).toContain('<link rel="canonical" href="https://matchrv.com/rvs/makes">');
    expect(directory).toContain("over 150,000");
    expect(directory.replace(/over 150,000/g, "")).not.toMatch(/\b\d{1,3}(?:,\d{3})+ RVs/);

    const urls = listCatalogHubUrls().map((u) => new URL(u).pathname);
    const make = urls.find((p) => /^\/rvs\/make\/[a-z0-9-]+$/.test(p) && listingCount(renderCatalogHubPage(p)!) >= MIN_INDEXABLE_HUB_UNITS)!;
    const model = urls.find((p) => /^\/rvs\/make\/[a-z0-9-]+\/[a-z0-9-]+$/.test(p) && listingCount(renderCatalogHubPage(p)!) >= MIN_INDEXABLE_HUB_UNITS);
    const floorplan = urls.find((p) => /^\/rvs\/make\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/.test(p));
    expect(make).toBeTruthy();
    const makeHtml = renderCatalogHubPage(make)!;
    expect(makeHtml).toMatch(/<title>[^<]+ RVs for Sale \| MatchRV<\/title>/);
    expect(makeHtml).toMatch(/<h1>[^<]+ RVs for Sale<\/h1>/);
    expect(makeHtml).toContain(`<link rel="canonical" href="https://matchrv.com${make}">`);
    expect(makeHtml).toContain('"@type":"ItemList"');
    expect(makeHtml).toContain('"@type":"Vehicle"');
    expect(makeHtml).toContain('"@type":"BreadcrumbList"');
    expect(makeHtml).toContain('href="/rvs/makes"');
    expect(makeHtml).not.toContain("noindex,follow");
    expect(makeHtml).not.toMatch(/fetch\(|decode/);

    if (model) {
      const modelHtml = renderCatalogHubPage(model)!;
      expect(modelHtml).toContain(`<link rel="canonical" href="https://matchrv.com${model}">`);
      expect(modelHtml).toContain(`href="${make}"`);
    }
    if (floorplan) {
      const fpHtml = renderCatalogHubPage(floorplan)!;
      expect(fpHtml).toContain("stored floorplan code");
      expect(fpHtml).toContain(`href="${floorplan.split("/").slice(0, 5).join("/")}"`);
    }

    const titles = [directory, makeHtml, model ? renderCatalogHubPage(model)! : makeHtml]
      .map((html) => /<title>([^<]+)<\/title>/.exec(html)![1]);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("noindexes thin catalog hubs and keeps them out of the sitemap", () => {
    const thin = listCatalogHubUrls()
      .map((u) => new URL(u).pathname)
      .find((p) => {
        if (p === "/rvs/makes" || p === "/rvs/near-tacoma") return false;
        const html = renderCatalogHubPage(p);
        if (!html) return false;
        const n = listingCount(html);
        return n > 0 && n < MIN_INDEXABLE_HUB_UNITS;
      });
    expect(thin).toBeTruthy();
    const thinHtml = renderCatalogHubPage(thin!)!;
    expect(thinHtml).toContain('<meta name="robots" content="noindex,follow">');
    const sitemap = renderHubSitemap();
    expect(sitemap).toContain("https://matchrv.com/rvs/makes");
    expect(sitemap).not.toContain(`https://matchrv.com${thin}`);
    for (const url of listIndexableCatalogHubUrls()) expect(sitemap).toContain(url);
  });
});

describe("local hubs and unit links", () => {
  it("links state and city hubs to nationwide make pages", () => {
    const directory = renderHubDirectory()!;
    expect(directory).toContain('href="/rvs/makes"');
    expect(directory).toContain('href="/rvs/near-tacoma"');
    const wa = renderHubPage("/rvs/washington")!;
    expect(wa).toContain("<h2>By make</h2>");
    expect(wa).toMatch(/href="\/rvs\/washington\/brand\/[a-z0-9-]+"/);
    expect(wa).not.toContain("/rvs/washington/city/gap\"");
    expect(wa).toContain('href="/rvs/near-tacoma"');
    expect(wa).toContain('href="/shop?zip=98444&amp;radius_miles=40"');
    expect(wa).toContain('"@type":"Vehicle"');
  });

  it("adds make, model and city links on an indexable unit page", () => {
    const unit = getInventory().units.find((u) => isIndexableUnit(u) && catalogHubsForUnit(u).some((h) => h.url.includes("/rvs/make/")))!;
    expect(unit).toBeTruthy();
    const related = catalogHubsForUnit(unit);
    expect(related.some((h) => /\/rvs\/make\//.test(h.url))).toBe(true);
    const shell = `<!doctype html><html><head><title>Old</title></head><body><div id="root"></div></body></html>`;
    const html = injectListingIntoShell(shell, unit, unit.id);
    expect(html).toContain('id="related-hubs"');
    expect(html).toContain(related[0]!.url);
    expect(html).toContain('aria-label="Breadcrumb"');
  });
});

describe("Tacoma 40-mile inventory", () => {
  it("counts Washington units within 40 miles of ZIP 98444 from the snapshot", () => {
    const stats = tacomaRadiusStats();
    console.log(`[tacoma] zip=${stats.zip} radius=${stats.radiusMiles} waInRadius=${stats.washingtonInRadius} listingStandard=${stats.listingStandard} missingCoords=${stats.missingCoordinates} dealers=${stats.dealers} snapshotUnits=${stats.snapshotUnits} builtAt=${stats.snapshotBuiltAt}`);
    expect(stats.zip).toBe(TACOMA_ZIP);
    expect(stats.radiusMiles).toBe(TACOMA_RADIUS_MILES);
    expect(stats.washingtonInRadius).toBeGreaterThan(0);
    expect(stats.listingStandard).toBeGreaterThan(0);
    expect(stats.listingStandard).toBeLessThanOrEqual(stats.washingtonInRadius);
    expect(TACOMA_SHOP_HREF).toBe("/shop?zip=98444&radius_miles=40");

    const html = renderCatalogHubPage("/rvs/near-tacoma")!;
    expect(html).toContain("<title>RVs for Sale near Tacoma | MatchRV</title>");
    expect(html).toContain("<h1>RVs for Sale near Tacoma</h1>");
    expect(html).toContain('<link rel="canonical" href="https://matchrv.com/rvs/near-tacoma">');
    expect(html).toContain("January 21–24, 2027");
    expect(html).toContain("ZIP 98444");
    expect(html).toContain("40 miles");
    expect(html).toContain(TACOMA_SHOP_HREF.replace(/&/g, "&amp;"));
    expect(html).toContain('"@type":"Vehicle"');
    expect(listingCount(html)).toBeGreaterThan(0);

    const firstCards = [...html.matchAll(/<li class="card">[\s\S]*?<\/li>/g)].slice(0, 8).map((m) => m[0]);
    const byId = getInventory().byId;
    const ids = [...html.matchAll(/href="https:\/\/matchrv\.com\/listing\/([^"]+)"/g)].map((m) => decodeURI(m[1]));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const u = byId.get(id);
      expect(u).toBeTruthy();
      expect(isTacomaRadiusUnit(u!)).toBe(true);
      expect((u!.dealer.state ?? "").toUpperCase()).toBe("WA");
    }
    const firstId = ids[0]!;
    expect(meetsListingStandard(byId.get(firstId)!)).toBe(true);
    expect(firstCards[0]).toContain("Listing standard");
  });

  it("serves catalog and Tacoma routes, markdown and 404s", async () => {
    const makes = await fetch(`${base}/rvs/makes`);
    expect(makes.status).toBe(200);
    expect(await makes.text()).toContain("RVs for Sale by Make");

    const tacoma = await fetch(`${base}/rvs/near-tacoma`);
    expect(tacoma.status).toBe(200);
    expect(await tacoma.text()).toContain("RVs for Sale near Tacoma");

    const slash = await fetch(`${base}/rvs/near-tacoma/`, { redirect: "manual" });
    expect(slash.status).toBe(301);
    expect(slash.headers.get("location")).toBe("/rvs/near-tacoma");

    const md = await fetch(`${base}/rvs/near-tacoma`, { headers: { Accept: "text/markdown" } });
    expect(md.status).toBe(200);
    expect(await md.text()).toContain("# RVs for Sale near Tacoma");

    const makePath = listCatalogHubUrls().map((u) => new URL(u).pathname).find((p) => /^\/rvs\/make\/[a-z0-9-]+$/.test(p))!;
    expect((await fetch(`${base}${makePath}`)).status).toBe(200);
    expect((await fetch(`${base}/rvs/make/not-a-real-make-xyz`)).status).toBe(404);
    expect((await fetch(`${base}/rvs/make/`)).status).toBe(404);

    const insightsUnit = getInventory().units.find((u) => isIndexableUnit(u) && catalogHubsForUnit(u).length)!;
    const insights = await fetch(`${base}/api/listing-insights/${encodeURIComponent(insightsUnit.id)}`);
    expect(insights.status).toBe(200);
    const body = (await insights.json()) as { relatedHubs: Array<{ url: string }> };
    expect(body.relatedHubs.length).toBeGreaterThan(0);

    const catalog = await fetch(`${base}/api/swipe/catalog?zip=98444&radius_miles=40&limit=5`);
    expect(catalog.status).toBe(200);
    const catalogBody = (await catalog.json()) as { items?: unknown[]; total?: number };
    expect((catalogBody.items?.length ?? catalogBody.total ?? 0)).toBeGreaterThan(0);
  });
});
