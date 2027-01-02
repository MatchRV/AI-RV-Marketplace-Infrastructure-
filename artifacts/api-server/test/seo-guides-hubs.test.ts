import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import app, { renderConsumerHome } from "../src/app";
import { getInventory } from "../src/services/agent-inventory";
import { injectListingIntoShell, stripShellSeoTags } from "../src/lib/listing-seo";
import { buildUnitInsights } from "../src/lib/unit-insights";
import {
  MIN_INDEXABLE_HUB_UNITS,
  hubIndexStats,
  listHubUrls,
  listIndexableHubUrls,
  renderHubPage,
} from "../src/lib/inventory-hubs";
import { renderHubSitemap, renderCoreSitemap } from "../src/lib/sitemap";
import { SHOPPER_GUIDES } from "../src/lib/shopper-guide-config";
import { renderShopperGuide } from "../src/lib/shopper-guides";
import { publicSnapshotStats } from "../src/lib/public-snapshot";

const HARDCODED_COUNTS = ["129,000", "129000", "157,251", "161,757", "99,174", "174,594"];

let server: Server;
let base = "";
beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("unique unit and hub meta", () => {
  it("strips the SPA boilerplate description and writes unit-specific tags", () => {
    const unit = getInventory().units.find((u) => u.year === 2021 && /coachmen/i.test(`${u.make} ${u.title}`))
      ?? getInventory().units.find((u) => /coachmen/i.test(`${u.make} ${u.title}`))!;
    const shell = `<!doctype html><html><head>
<title>MatchRV — Search, Swipe &amp; Compare Live RV Inventory</title>
<meta data-rh="true" name="description" content="Search live dealer RV inventory in your own words. Swipe or browse by type, state, and budget, check tow fit, compare specs side by side, and ask the dealer directly." />
<meta data-rh="true" property="og:description" content="Search live dealer RV inventory in your own words." />
<link rel="canonical" href="https://matchrv.com/" />
</head><body><div id="root"></div></body></html>`;
    const html = injectListingIntoShell(shell, unit, unit.id);
    const descriptions = [...html.matchAll(/<meta\b[^>]*name=["']description["'][^>]*>/gi)].map((m) => m[0]);
    expect(descriptions).toHaveLength(1);
    expect(html).not.toContain("Search live dealer RV inventory in your own words");
    expect(html).toContain(`<title>`);
    expect(html).toContain(String(unit.year));
    expect(html).toMatch(/coachmen/i);
    const desc = buildUnitInsights(unit).seo.description;
    expect(desc.length).toBeLessThanOrEqual(156);
    expect(html).toContain(desc.replace(/&/g, "&amp;").replace(/"/g, "&quot;"));
    expect(desc).toMatch(/\$/);
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('rel="canonical"');
    expect(stripShellSeoTags(shell)).not.toContain("Search live dealer RV inventory");
  });

  it("gives hubs their own title, description, count and price range", () => {
    const html = renderHubPage("/rvs/washington/travel-trailers")!;
    expect(html).toContain("<title>Travel Trailers for Sale in Washington | MatchRV</title>");
    const desc = /<meta name="description" content="([^"]+)">/.exec(html)![1];
    expect(desc).toMatch(/\d/);
    expect(desc.length).toBeLessThanOrEqual(156);
    expect(html).toContain('property="og:description"');
    expect(html).not.toContain("Search live dealer RV inventory in your own words");
  });
});

describe("thin hubs", () => {
  it("noindexes hubs below the named threshold and keeps deeper hubs indexed", () => {
    expect(MIN_INDEXABLE_HUB_UNITS).toBe(12);
    const stats = hubIndexStats();
    expect(stats.indexed + stats.noindexed).toBe(stats.total);
    expect(stats.total).toBe(listHubUrls().length);
    expect(stats.indexed).toBe(listIndexableHubUrls().length);

    const listingCount = (html: string) =>
      Number((html.match(/<div class="stat"><b>([0-9,]+)<\/b>listings/) || [])[1]?.replace(/,/g, "") || 0);

    const thin = listHubUrls()
      .map((u) => new URL(u).pathname)
      .find((p) => {
        const html = renderHubPage(p);
        if (!html) return false;
        const n = listingCount(html);
        return n > 0 && n < MIN_INDEXABLE_HUB_UNITS;
      });
    expect(thin).toBeTruthy();
    const thinHtml = renderHubPage(thin!)!;
    expect(listingCount(thinHtml)).toBeLessThan(12);
    expect(thinHtml).toContain('<meta name="robots" content="noindex,follow">');

    const mid = listHubUrls()
      .map((u) => new URL(u).pathname)
      .find((p) => {
        const html = renderHubPage(p);
        if (!html) return false;
        const n = listingCount(html);
        return n >= 8 && n < 12;
      });
    expect(mid).toBeTruthy();
    expect(renderHubPage(mid!)!).toContain('<meta name="robots" content="noindex,follow">');

    const deep = "/rvs/washington/travel-trailers";
    const deepHtml = renderHubPage(deep)!;
    expect(listingCount(deepHtml)).toBeGreaterThanOrEqual(12);
    expect(deepHtml).not.toContain("noindex,follow");

    const sitemap = renderHubSitemap();
    expect(sitemap).toContain("https://matchrv.com/rvs/washington/travel-trailers");
    expect(sitemap).not.toContain(`https://matchrv.com${thin}`);
    expect(sitemap).not.toContain(`https://matchrv.com${mid}`);
    console.log(`[hubs] indexed=${stats.indexed} noindexed=${stats.noindexed} total=${stats.total} threshold=${MIN_INDEXABLE_HUB_UNITS}`);
  });
});

describe("shopper guides", () => {
  it("renders each seeded guide with a direct answer, live data, FAQ schema and unique meta", () => {
    expect(SHOPPER_GUIDES.length).toBeGreaterThanOrEqual(12);
    const sitemap = renderCoreSitemap("consumer");
    for (const guide of SHOPPER_GUIDES) {
      const html = renderShopperGuide(guide.slug)!;
      expect(html).toContain(`<title>${guide.title} | MatchRV</title>`);
      expect(html).toContain(guide.answer.slice(0, 40).replace(/&/g, "&amp;").replace(/'/g, "&#39;"));
      expect(html).toContain("matching units");
      expect(html).toContain('"@type":"FAQPage"');
      expect(html).toContain(`<link rel="canonical" href="https://matchrv.com/guides/${guide.slug}">`);
      expect(sitemap).toContain(`https://matchrv.com/guides/${guide.slug}`);
      if (guide.towSources) {
        expect(html).toContain("door-jamb sticker");
        for (const src of guide.towSources) {
          expect(html).toContain(src.sourceUrl);
          expect(html).toContain(src.maxLbs.toLocaleString("en-US"));
        }
      }
    }
  });

  it("serves a guide in the initial HTML", async () => {
    const res = await fetch(`${base}/guides/best-travel-trailers-under-30000`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Best travel trailers under $30,000");
    expect(html).not.toContain("lowest asking price first");
    expect(html).toContain("median asking price");
    expect(html).toContain('name="description"');
    expect(html).not.toContain("Search live dealer RV inventory in your own words");
  });
});

describe("public counts", () => {
  it("uses one dated snapshot and never prints a hardcoded inventory total", async () => {
    const stats = publicSnapshotStats();
    const home = renderConsumerHome(stats.units, stats.builtAt);
    expect(home).toContain("over 150,000");
    expect(home).not.toContain(`${stats.units.toLocaleString("en-US")} live dealer RVs`);
    if (stats.builtOn) expect(home).toContain(`Inventory updated ${stats.builtOn}`);
    expect(home).not.toMatch(/Oracle|Ritual|Altar/);
    expect(home).not.toMatch(/accounts are not open yet/i);
    expect(home).toContain("free RV shopping site");

    const llms = await (await fetch(`${base}/llms.txt`)).text();
    expect(llms).toContain(`${stats.units.toLocaleString("en-US")} RVs`);
    expect(llms).toContain(`${stats.dealers.toLocaleString("en-US")} dealers`);
    if (stats.builtOn) expect(llms).toContain(stats.builtOn);

    const pages = [
      home,
      llms,
      renderHubPage("/rvs/washington")!,
      renderShopperGuide("how-much-does-an-rv-cost")!,
      readFileSync(new URL("../home/index.html", import.meta.url), "utf8"),
      readFileSync(new URL("../../rv-marketplace/public/llms.txt", import.meta.url), "utf8"),
    ];
    if (existsSync(new URL("../../rv-marketplace/index.html", import.meta.url))) {
      pages.push(readFileSync(new URL("../../rv-marketplace/index.html", import.meta.url), "utf8"));
    }
    for (const html of pages) {
      for (const n of HARDCODED_COUNTS) expect(html).not.toContain(n);
    }

    const staticHome = readFileSync(new URL("../home/index.html", import.meta.url), "utf8");
    const staticLlms = readFileSync(new URL("../../rv-marketplace/public/llms.txt", import.meta.url), "utf8");
    const visibleHome = staticHome
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<svg[\s\S]*?<\/svg>/gi, "");
    expect(visibleHome.replace(/over 150,000/g, "").replace(/\$\d{1,3}(?:,\d{3})+/g, "")).not.toMatch(/\b\d{1,3}(?:,\d{3})+\b/);
    expect(staticLlms).not.toMatch(/\b\d{1,3}(?:,\d{3})+\s+(?:RVs|dealers|live)/i);
    expect(staticLlms).toContain("{{LIVE_RV_COUNT}}");
    expect(staticLlms).toContain("{{LIVE_DEALER_COUNT}}");
  });
});
