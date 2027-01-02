import express from "express";
import { once } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CanonicalUnit } from "@workspace/agent-core";
import {
  ALLEGRO_HD_SPECS,
  isAllegroHd32UdUnit,
  listPublicAllegroHdUnits,
  renderAllegroHdPage,
} from "../src/lib/allegro-hd";
import { migrationTarget, LUXURY_SERVICE_PATHS } from "../src/lib/site-host";
import { coreUrlsFor } from "../src/lib/sitemap-core-urls";
import {
  opsRequests,
  recordAllegroHdDelivery,
  recordAllegroHdSale,
  submitAllegroHd,
} from "../src/services/luxury-requests";
import { __setTransport } from "../src/services/dealer-inquiries";
import { __resetDataDirFreezeForTests } from "../src/services/data-dir-freeze";

const SHELL = '<html><head><title>Old</title><link rel="canonical" href="https://matchrv.com/"></head><body><div id="root"></div></body></html>';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "allegro-hd-test-"));
  vi.stubEnv("LUXURY_REQUESTS_PATH", join(dir, "requests.json"));
  vi.stubEnv("LUXURY_OWNER_ALERTS", "");
  vi.stubEnv("LUXURY_OWNER_EMAIL", "");
  vi.stubEnv("INQUIRY_DRY_RUN", "1");
  __resetDataDirFreezeForTests();
});
afterEach(() => {
  __setTransport(null);
  __resetDataDirFreezeForTests();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

function unit(partial: Partial<CanonicalUnit> & Pick<CanonicalUnit, "id" | "make" | "model" | "title" | "images">): CanonicalUnit {
  return {
    year: 2027,
    trim: null,
    floorplanCode: "32UD",
    ...partial,
  } as CanonicalUnit;
}

describe("Allegro HD 32 UD landing facts and discovery", () => {
  it("renders SSR copy with only verified specs and no price or stock", () => {
    const html = renderAllegroHdPage(SHELL);
    expect(html).toContain("2027 Tiffin Allegro HD 32 UD");
    expect(html).toContain('href="https://luxury.matchrv.com/tiffin/allegro-hd-32-ud"');
    for (const spec of ALLEGRO_HD_SPECS) expect(html).toContain(spec.value.replace(/"/g, "&quot;"));
    expect(html).not.toMatch(/\$[0-9]|MSRP|in stock|available now|asking price/i);
    const match = /<script type="application\/ld\+json" id="matchrv-luxury-ssr-jsonld">([\s\S]*?)<\/script>/i.exec(html);
    expect(match).not.toBeNull();
    const schema = JSON.parse(match![1]) as { "@graph": Array<Record<string, unknown>> };
    const product = schema["@graph"].find((node) => Array.isArray(node["@type"]) && (node["@type"] as string[]).includes("Vehicle"));
    expect(product).toBeDefined();
    expect(JSON.stringify(product)).not.toMatch(/offers|price|availability|sku/i);
    expect(html).toContain("https://matchrv.com/privacy");
    expect(html).toContain("https://matchrv.com/terms");
  });

  it("keeps the Luxury path on luxury.matchrv.com and in the Luxury sitemap", () => {
    expect(LUXURY_SERVICE_PATHS).toContain("/tiffin/allegro-hd-32-ud");
    expect(migrationTarget("luxury.matchrv.com", "/tiffin/allegro-hd-32-ud")).toBeNull();
    expect(migrationTarget("matchrv.com", "/tiffin/allegro-hd-32-ud")).toBe("https://luxury.matchrv.com/tiffin/allegro-hd-32-ud");
    expect(coreUrlsFor("luxury")).toContain("https://luxury.matchrv.com/tiffin/allegro-hd-32-ud");
  });

  it("shows a matching unit only when that same unit has a verified exterior photo", () => {
    const exterior = unit({
      id: "stk:demo:hd1",
      make: "Tiffin",
      model: "Allegro HD",
      title: "2027 Tiffin Allegro HD 32UD",
      images: ["https://cdn.example.com/units/hd1-exterior-front.jpg"],
    });
    const interiorOnly = unit({
      id: "stk:demo:hd2",
      make: "Tiffin",
      model: "Allegro HD 32 UD",
      title: "2026 Tiffin Allegro HD 32 UD",
      images: ["https://cdn.example.com/units/hd2-interior-cabin.jpg"],
    });
    const other = unit({
      id: "stk:demo:bus",
      make: "Tiffin",
      model: "Allegro Bus",
      title: "2024 Tiffin Allegro Bus 45OPP",
      floorplanCode: "45OPP",
      images: ["https://cdn.example.com/units/bus-exterior.jpg"],
    });
    expect(isAllegroHd32UdUnit(exterior)).toBe(true);
    expect(isAllegroHd32UdUnit(other)).toBe(false);
    const items = listPublicAllegroHdUnits([exterior, interiorOnly, other]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "stk:demo:hd1", photo: "https://cdn.example.com/units/hd1-exterior-front.jpg" });
    expect(JSON.stringify(items)).not.toMatch(/price|msrp|stock/i);
  });
});

describe("Allegro HD lead capture", () => {
  const alert = { form: "price-alert", email: "shopper@example.test", consent: true };
  const interest = {
    form: "purchase-interest",
    email: "shopper@example.test",
    zip: "33602",
    timeline: "Within 90 days",
    tradeIn: "no",
    consent: true,
  };

  it("requires consent and validates the local-search fields", () => {
    expect(() => submitAllegroHd({ ...alert, consent: false })).toThrow(/consent/i);
    expect(() => submitAllegroHd({ ...interest, zip: "33602-1234" })).toThrow(/ZIP/);
    expect(() => submitAllegroHd({ ...interest, timeline: "" })).toThrow(/timeline/);
    expect(() => submitAllegroHd({ ...interest, tradeIn: "" })).toThrow(/trade-in/);
    expect(() => submitAllegroHd({ ...alert, mrv_hp: "bot" })).toThrow();
  });

  it("dedupes on email + model + form + UTC day and persists attribution without sending mail", async () => {
    const sendEmail = vi.fn(async () => {});
    __setTransport({ sendEmail, notifyOps: vi.fn(async () => {}), emailConfigured: () => true, opsPushConfigured: () => false });
    vi.stubEnv("LUXURY_OWNER_ALERTS", "1");
    vi.stubEnv("LUXURY_OWNER_EMAIL", "owner@matchrv.com");
    const first = submitAllegroHd({
      ...interest,
      attribution: {
        client: "website",
        platform: "web",
        utm_source: "tampa_show",
        utm_medium: "qr",
        utm_campaign: "allegro_hd_32_ud",
        utm_term: "super_c",
        utm_content: "booth",
        referrer: "https://news.example/story",
        landing_page: "/tiffin/allegro-hd-32-ud",
        source_host: "luxury.matchrv.com",
        session_id: "sess_allegrohd01",
      },
    }, Date.parse("2027-01-02T15:00:00.000Z"));
    expect(first.duplicate).toBe(false);
    expect(first.leadId).toMatch(/^lead_/);
    const again = submitAllegroHd({ ...interest, email: "Shopper@example.test" }, Date.parse("2027-01-02T22:00:00.000Z"));
    expect(again).toMatchObject({ id: first.id, leadId: first.leadId, duplicate: true });
    const nextDay = submitAllegroHd(interest, Date.parse("2027-01-03T01:00:00.000Z"));
    expect(nextDay.duplicate).toBe(false);
    expect(nextDay.id).not.toBe(first.id);
    const row = opsRequests().find((item) => item.id === first.id);
    expect(row).toMatchObject({
      kind: "allegro-hd-interest",
      model: "Allegro HD 32 UD",
      zip: "33602",
      timeline: "Within 90 days",
      tradeIn: "no",
      leadId: first.leadId,
      deliveryStatus: "unverified",
      saleAttribution: null,
      ownerAlert: "suppressed",
      attribution: {
        source: "tampa_show",
        medium: "qr",
        campaign: "allegro_hd_32_ud",
        utm_term: "super_c",
        utm_content: "booth",
        referrer: "news.example",
        landing_page: "/tiffin/allegro-hd-32-ud",
        source_host: "luxury.matchrv.com",
      },
    });
    expect(recordAllegroHdDelivery(first.id, "verified")).toMatchObject({ deliveryStatus: "verified", leadId: first.leadId });
    expect(recordAllegroHdSale(first.id, { source: "tampa_show", saleId: "sale_demo_1" }).saleAttribution).toMatchObject({
      source: "tampa_show",
      saleId: "sale_demo_1",
    });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(readFileSync(join(dir, "requests.json"), "utf8")).toContain("tampa_show");
  });

  it("accepts an isolated HTTP save and never calls /api/out", async () => {
    const { default: router } = await import("../src/routes/luxury-requests");
    const app = express();
    app.use(express.json());
    app.use("/api/luxury", router);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("No test listener");
    const url = `http://127.0.0.1:${addr.port}/api/luxury/requests/allegro-hd`;
    try {
      const denied = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...alert, consent: false }),
      });
      expect(denied.status).toBe(400);
      const saved = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(alert),
      });
      expect(saved.status).toBe(200);
      const receipt = await saved.json() as { id: string; leadId: string; duplicate: boolean };
      expect(receipt.id).toMatch(/^lx_/);
      expect(receipt.duplicate).toBe(false);
      const dup = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(alert),
      });
      expect(await dup.json()).toMatchObject({ id: receipt.id, duplicate: true });
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
