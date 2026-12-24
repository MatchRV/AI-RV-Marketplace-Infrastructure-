import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  isPathAllowedByRobots,
  parseRobotsTxt,
} from "../src/services/luxury-converters/http-client";
import {
  parseAvailabilityText,
  parseLokiDetailHtml,
  parseLokiIndexHtml,
} from "../src/services/luxury-converters/loki-adapter";
import {
  getVerifiedConverterCoaches,
  getVerifiedConverterUnits,
  resetConverterOverlayCache,
  saveConverterSyncResult,
} from "../src/services/luxury-converters/store";
import { evaluateLuxuryEligibility } from "../src/lib/luxury-eligibility";

const INDEX_HTML = `
<div class="view-content">
  <div class="views-row">
    <h3><a href="/builds/LC036">LC036 — 2027 Triple Slide</a></h3>
    <div class="field--name-field-status">AVAILABLE</div>
  </div>
  <div class="views-row">
    <h3><a href="/builds/LC032">LC032 — 2027 Triple Slide</a></h3>
    <div class="field--name-field-status">AVAILABLE</div>
  </div>
  <div class="views-row">
    <h3><a href="/builds/lc-1452">LC014-1452 — 2026 Quad Slide</a></h3>
    <div class="field--name-field-status">AVAILABLE / PRE-OWNED</div>
  </div>
  <div class="views-row">
    <h3><a href="/builds/lc035-preview">LC035 Preview</a></h3>
    <div class="field--name-field-status">AVAILABLE</div>
  </div>
  <div class="views-row">
    <h3><a href="/builds/lc020">LC020 — 2025 Double Slide</a></h3>
    <div class="field--name-field-status">SOLD</div>
  </div>
  <div class="views-row">
    <h3><a href="/builds/lc6295">LC6295 — Basecamp Coach Collaboration</a></h3>
  </div>
  <div class="views-row">
    <h3><a href="/expedition/icarus">LOKI Expedition Icarus</a></h3>
    <div class="field--name-field-status">AVAILABLE</div>
  </div>
</div>
`;

const DETAIL_AVAILABLE_HTML = `
<html><body>
  <h1>LC036 — 2027 LOKI Coach Prevost H3-45 VIP Triple Slide</h1>
  <div class="field--name-field-status">AVAILABLE</div>
  <p>2027 conversion on a 2026 Prevost H3-45 VIP chassis. Contact us for pricing. Located at The Motorcoach Store, Bradenton, FL.</p>
  <p>40kWh lithium battery system, 2,400W solar, Volvo D13 500 HP, 12 kW Cummins Onan generator, Starlink, Garmin VMS, 1.5 bath.</p>
  <ul class="blazy--grid blazy--slick-lightbox">
    <li><a href="/sites/default/files/2026-10/lc036-exterior-front.jpg"><img src="/sites/default/files/2026-10/lc036-exterior-front.jpg" alt="LC036 exterior front" /></a></li>
    <li><a href="/sites/default/files/2026-10/lc036-interior-salon.jpg"><img src="/sites/default/files/2026-10/lc036-interior-salon.jpg" alt="LC036 interior salon" /></a></li>
    <li><a href="/sites/default/files/2026-10/lc036-floorplan.png"><img src="/sites/default/files/2026-10/lc036-floorplan.png" alt="LC036 floorplan" /></a></li>
  </ul>
</body></html>
`;

const DETAIL_FLOORPLAN_ONLY_HTML = `
<html><body>
  <h1>LC039 — 2027 LOKI Coach Prevost H3-45 VIP Quad Slide</h1>
  <div class="field--name-field-status">AVAILABLE</div>
  <ul class="blazy--grid blazy--slick-lightbox">
    <li><a href="/sites/default/files/2026-11/lc039-floorplan.png"><img src="/sites/default/files/2026-11/lc039-floorplan.png" alt="floorplan" /></a></li>
  </ul>
</body></html>
`;

let tmpDir: string | null = null;
afterEach(() => {
  delete process.env.LUXURY_CONVERTER_INVENTORY_PATH;
  resetConverterOverlayCache();
  if (tmpDir) {
    rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  }
});

describe("LOKI Coach adapter and reusable converter store", () => {
  it("parses Drupal 10 .views-row cards, admitting only AVAILABLE/PRE-OWNED and excluding SOLD, -preview, Basecamp, and Expedition", () => {
    const parsed = parseLokiIndexHtml(INDEX_HTML);
    expect(parsed.structureWarnings).toHaveLength(0);
    expect(parsed.cards.map((c) => c.buildNumber)).toEqual(["LC036", "LC032", "LC014", "LC020"]);
    expect(parsed.cards.find((c) => c.buildNumber === "LC036")?.availability).toBe("available");
    expect(parsed.cards.find((c) => c.buildNumber === "LC014")?.condition).toBe("used");
    expect(parsed.cards.find((c) => c.buildNumber === "LC020")?.availability).toBe("sold");
    expect(parseAvailabilityText("RESERVED").status).toBe("reserved");
    expect(parseAvailabilityText("DELIVERED").status).toBe("delivered");
  });

  it("emits structure warning when .views-row markup disappears", () => {
    const parsed = parseLokiIndexHtml("<html><body><main>Redesigned layout</main></body></html>");
    expect(parsed.cards).toHaveLength(0);
    expect(parsed.structureWarnings.length).toBeGreaterThan(0);
  });

  it("normalizes available H3-45 VIP detail page, preserves Price on Request, separates floorplan, and quarantines floorplan-only builds", () => {
    const idx = parseLokiIndexHtml(INDEX_HTML);
    const lc036Card = idx.cards.find((c) => c.buildNumber === "LC036")!;
    const nowIso = new Date().toISOString();
    const coach = parseLokiDetailHtml(DETAIL_AVAILABLE_HTML, lc036Card, nowIso);
    expect(coach.buildNumber).toBe("LC036");
    expect(coach.chassisPlatform).toContain("H3-45");
    expect(coach.slideouts).toBe(3);
    expect(coach.priceUsd).toBeNull();
    expect(coach.priceOnRequest).toBe(true);
    expect(coach.availability).toBe("available");
    expect(coach.quarantineReasons).toHaveLength(0);
    expect(coach.exteriorImages.length).toBeGreaterThan(0);
    expect(coach.floorplanImages.length).toBe(1);
    expect(coach.originalListingUrl).toBe("https://www.lokicoach.com/builds/LC036");

    const quarantined = parseLokiDetailHtml(
      DETAIL_FLOORPLAN_ONLY_HTML,
      {
        url: "https://www.lokicoach.com/builds/lc039",
        title: "LC039 — 2027 Quad Slide",
        badgeText: "AVAILABLE",
        availability: "available",
        condition: "new",
        buildNumber: "LC039",
      },
      nowIso,
    );
    expect(quarantined.quarantineReasons.length).toBeGreaterThan(0);
  });

  it("respects robots.txt Disallow and Crawl-delay rules", () => {
    const rules = parseRobotsTxt(`
User-agent: *
Crawl-delay: 2
Disallow: /admin/
Allow: /featured-builds
`);
    expect(rules.crawlDelayMs).toBe(2000);
    expect(isPathAllowedByRobots(rules, "/featured-builds")).toBe(true);
    expect(isPathAllowedByRobots(rules, "/admin/config")).toBe(false);
  });

  it("persists verified coaches into Luxury eligibility and removes them automatically when recheck marks SOLD", () => {
    tmpDir = mkdtempSync(join(tmpdir(), "matchrv-loki-store-"));
    process.env.LUXURY_CONVERTER_INVENTORY_PATH = join(tmpDir, "overlay.json");
    resetConverterOverlayCache();

    const nowIso = new Date().toISOString();
    const lc036Card = parseLokiIndexHtml(INDEX_HTML).cards.find((c) => c.buildNumber === "LC036")!;
    const liveCoach = parseLokiDetailHtml(DETAIL_AVAILABLE_HTML, lc036Card, nowIso);
    expect(liveCoach.quarantineReasons).toEqual([]);
    expect(liveCoach.exteriorImages.length).toBeGreaterThan(0);

    saveConverterSyncResult({
      sourceId: "loki",
      sourceName: "LOKI Coach",
      syncedAt: nowIso,
      robotsAllowed: true,
      robotsNote: "ok",
      discoveredCount: 1,
      availableCount: 1,
      soldOrSkippedCount: 0,
      quarantinedCount: 0,
      coaches: [liveCoach],
      quarantined: [],
      structureWarnings: [],
      errors: [],
    });

    expect(getVerifiedConverterCoaches("loki")).toHaveLength(1);
    const units = getVerifiedConverterUnits();
    expect(units).toHaveLength(1);
    const elig = evaluateLuxuryEligibility(units[0], { allowPriceOnRequest: true });
    expect(elig.eligible, elig.reasons.join(",")).toBe(true);
    expect(elig.conversionBuilder).toBe("LOKI Coach");
    expect(elig.isPriceOnRequest).toBe(true);

    // Recheck sees LC036 sold -> removed from verified active inventory automatically.
    saveConverterSyncResult({
      sourceId: "loki",
      sourceName: "LOKI Coach",
      syncedAt: new Date(Date.now() + 1000).toISOString(),
      robotsAllowed: true,
      robotsNote: "ok",
      discoveredCount: 1,
      availableCount: 0,
      soldOrSkippedCount: 1,
      quarantinedCount: 0,
      coaches: [{ ...liveCoach, availability: "sold" }],
      quarantined: [],
      structureWarnings: [],
      errors: [],
    });
    expect(getVerifiedConverterCoaches("loki")).toHaveLength(0);
    expect(getVerifiedConverterUnits()).toHaveLength(0);
  });
});
