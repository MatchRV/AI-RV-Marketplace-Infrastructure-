import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { unitMakeModel } from "@workspace/agent-core";
import { isMotorhomeUnit, queryEligibleCatalog, tiffinCatalogSummary, deckEligible } from "../src/services/swipe-deck";
import { getScreenedInventory } from "../src/services/screened-inventory";
import { renderTiffinPage, TIFFIN_CANONICAL, TIFFIN_DESCRIPTION, TIFFIN_TITLE } from "../src/lib/tiffin-seo";
import { CORE_SITEMAP_URLS, TIFFIN_CORE_URLS } from "../src/lib/sitemap-core-urls";
import swipeRouter from "../src/routes/swipe";

describe("Tiffin Ritual catalog", () => {
  it("returns only Tiffin motorhomes from the eligible catalog", () => {
    const page = queryEligibleCatalog({ makes: ["Tiffin"], motorhomesOnly: true, limit: 24, offset: 0 });
    expect(page.total).toBeGreaterThan(20);
    const byId = getScreenedInventory().byId;
    for (const card of page.items) {
      const unit = byId.get(card.id);
      expect(unit).toBeTruthy();
      expect(unitMakeModel(unit!).brand).toBe("Tiffin");
      expect(isMotorhomeUnit(unit!)).toBe(true);
      expect(["class_a", "class_b", "class_c"]).toContain(card.rvType);
    }
  });

  it("excludes a Tiffin-branded fifth wheel even if the title says Open Road", () => {
    const sample = getScreenedInventory().units.find((u) => deckEligible(u) && unitMakeModel(u).brand === "Tiffin")!;
    const fifth = {
      ...sample,
      id: "tiffin-open-road-305rl-fixture",
      rvType: "fifth_wheel" as const,
      model: "Open Road 305RL",
      title: "2018 Tiffin Open Road 305RL Fifth Wheel",
    };
    const page = queryEligibleCatalog(
      { makes: ["Tiffin"], motorhomesOnly: true, limit: 10, offset: 0 },
      { corpus: [sample, fifth] },
    );
    expect(page.items.map((c) => c.id)).toEqual([sample.id]);
    expect(page.total).toBe(1);
  });

  it("filters by series, year, and condition", () => {
    const phaeton = queryEligibleCatalog({
      makes: ["Tiffin"],
      models: ["Phaeton"],
      motorhomesOnly: true,
      yearMin: 2018,
      condition: "used",
      limit: 12,
      offset: 0,
    });
    expect(phaeton.total).toBeGreaterThan(0);
    const byId = getScreenedInventory().byId;
    for (const card of phaeton.items) {
      const unit = byId.get(card.id)!;
      expect(unitMakeModel(unit).series).toBe("Phaeton");
      expect(unit.year).toBeGreaterThanOrEqual(2018);
      expect(card.condition).toBe("used");
    }
  });

  it("reports a live Tiffin summary from the same catalog", () => {
    const summary = tiffinCatalogSummary();
    const catalog = queryEligibleCatalog({ makes: ["Tiffin"], motorhomesOnly: true, limit: 1, offset: 0 });
    expect(summary.total).toBe(catalog.total);
    expect(summary.total).toBeGreaterThan(20);
    expect(summary.series.some((row) => row.name === "Phaeton" && row.count > 0)).toBe(true);
    expect(JSON.stringify(summary)).not.toContain("129,000");
  });

  it("serves GET /api/swipe/catalog?make=Tiffin and GET /api/swipe/tiffin", async () => {
    const app = express();
    app.use("/api", swipeRouter);
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const base = `http://127.0.0.1:${port}`;
      const catalog = await fetch(`${base}/api/swipe/catalog?make=Tiffin&limit=6`);
      expect(catalog.status).toBe(200);
      const body = (await catalog.json()) as { items: Array<{ make: string; rvType: string }>; total: number };
      expect(body.total).toBeGreaterThan(20);
      for (const item of body.items) {
        expect(item.make).toMatch(/tiffin/i);
        expect(["class_a", "class_b", "class_c"]).toContain(item.rvType);
      }
      const summaryRes = await fetch(`${base}/api/swipe/tiffin`);
      expect(summaryRes.status).toBe(200);
      const summary = (await summaryRes.json()) as { total: number };
      expect(summary.total).toBe(body.total);
    } finally {
      server.close();
    }
  });
});

describe("Tiffin page SEO", () => {
  it("injects indexable title, description, canonical, and share tags", () => {
    const html = renderTiffinPage(`<!doctype html><html><head><title>MatchRV</title></head><body><div id="root"></div></body></html>`);
    expect(html).toContain(`<title>${TIFFIN_TITLE}</title>`);
    expect(html).toContain(TIFFIN_DESCRIPTION);
    expect(html).toContain(`rel="canonical" href="${TIFFIN_CANONICAL}"`);
    expect(html).toContain('property="og:url" content="https://tiffin.matchrv.com/"');
    expect(html).toContain('property="og:image" content="https://tiffin.matchrv.com/home-assets/hero-night.webp"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).not.toMatch(/noindex/i);
    expect(html).not.toContain("129,000");
    expect(html).not.toMatch(/Discount RV/i);
    expect(html).toMatch(/Tiffin motorhomes from dealer listings|Live Tiffin count is unavailable/);
    expect(CORE_SITEMAP_URLS).not.toContain("https://matchrv.com/tiffin");
    expect(TIFFIN_CORE_URLS).toEqual(["https://tiffin.matchrv.com/"]);
  });
});
