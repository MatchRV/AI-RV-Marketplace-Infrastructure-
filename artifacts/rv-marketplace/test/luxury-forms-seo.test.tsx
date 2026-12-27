import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HelmetProvider, type HelmetServerState } from "react-helmet-async";
import { Router as WouterRouter } from "wouter";
import { LuxuryServices } from "@/pages/luxury-services";
import { LuxuryLoki } from "@/pages/luxury-loki";
import { LuxuryCampaignLanding } from "@/pages/luxury-campaign-landing";
import { LuxuryGuides } from "@/pages/luxury-guides";

function renderWithHelmet(ssrPath: string, node: JSX.Element): { html: string; schemas: Array<Record<string, unknown>> } {
  const helmetContext: { helmet?: HelmetServerState } = {};
  const html = renderToStaticMarkup(
    <HelmetProvider context={helmetContext}>
      <WouterRouter ssrPath={ssrPath}>{node}</WouterRouter>
    </HelmetProvider>,
  );
  const scriptHtml = `${html}\n${helmetContext.helmet?.script.toString() ?? ""}`;
  const schemas: Array<Record<string, unknown>> = [];
  for (const m of scriptHtml.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'");
    schemas.push(JSON.parse(raw) as Record<string, unknown>);
  }
  return { html, schemas };
}

const decodeHtml = (s: string) =>
  s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

describe("Luxury form optimization (zero premature aria-invalid, noValidate, privacy guard)", () => {
  for (const path of ["/factory-order", "/private-collection", "/seller-application", "/luxury-registry"] as const) {
    it(`renders ${path} with zero premature aria-invalid and privacy capture disabled`, () => {
      const { html } = renderWithHelmet(path, <LuxuryServices ssrPath={path} />);
      expect(html).not.toContain('aria-invalid="true"');
      if (path !== "/private-collection") {
        expect(html).toMatch(/novalidate/i);
        expect(html).toContain("data-ph-no-capture");
      }
      if (path === "/luxury-registry") {
        expect(html).toContain("Withdraw your enrollment");
      }
    });
  }
});

describe("Luxury buyer guides, campaign landing pages, and visible FAQPage JSON-LD parity", () => {
  it("renders /loki with primary CTA and visible FAQs matching FAQPage JSON-LD", () => {
    const { html, schemas } = renderWithHelmet("/loki", <LuxuryLoki />);
    const decoded = decodeHtml(html);
    expect(decoded).toContain("LOKI Coach Collection");
    expect(decoded).toContain("Start my coach search");
    const faqSchema = schemas.find((s) => s["@type"] === "FAQPage");
    expect(faqSchema).toBeDefined();
    const entities = faqSchema!.mainEntity as Array<{ name: string }>;
    expect(entities.length).toBeGreaterThanOrEqual(2);
    for (const q of entities) {
      expect(decoded).toContain(q.name);
    }
    expect(schemas.some((s) => s["@type"] === "BreadcrumbList")).toBe(true);
  });

  const campaigns: Array<{
    path:
      | "/prevost"
      | "/tiffin-diesel"
      | "/newmar-diesel"
      | "/foretravel"
      | "/entegra"
      | "/american-coach"
      | "/marathon"
      | "/liberty"
      | "/millennium"
      | "/featherlite"
      | "/emerald"
      | "/newell";
    headline: string;
  }> = [
    { path: "/prevost", headline: "Verified Prevost Conversions for Sale" },
    { path: "/tiffin-diesel", headline: "Tiffin Class A Diesel Pushers for Sale" },
    { path: "/newmar-diesel", headline: "Newmar Class A Diesel Pushers for Sale" },
    { path: "/foretravel", headline: "Foretravel Motorcoaches for Sale" },
    { path: "/entegra", headline: "Entegra Coach Diesel Pushers for Sale" },
    { path: "/american-coach", headline: "American Coach Diesel Motorhomes for Sale" },
    { path: "/marathon", headline: "Marathon Coach Conversions for Sale" },
    { path: "/liberty", headline: "Liberty Coach Prevost Conversions for Sale" },
    { path: "/millennium", headline: "Millennium Luxury Coaches for Sale" },
    { path: "/featherlite", headline: "Featherlite Coaches Prevost Conversions for Sale" },
    { path: "/emerald", headline: "Emerald Luxury Coaches for Sale" },
    { path: "/newell", headline: "Newell Coach Motorcoaches for Sale" },
  ];

  for (const c of campaigns) {
    it(`renders ${c.path} with unique headline, CTA, and visible FAQs matching FAQPage JSON-LD`, () => {
      const { html, schemas } = renderWithHelmet(c.path, <LuxuryCampaignLanding ssrPath={c.path} />);
      const decoded = decodeHtml(html);
      expect(decoded).toContain(c.headline);
      expect(decoded).toContain("Start my coach search");
      const faqSchema = schemas.find((s) => s["@type"] === "FAQPage");
      expect(faqSchema).toBeDefined();
      const entities = faqSchema!.mainEntity as Array<{ name: string }>;
      expect(entities.length).toBeGreaterThanOrEqual(2);
      for (const q of entities) {
        expect(decoded).toContain(q.name);
      }
      expect(schemas.some((s) => s["@type"] === "BreadcrumbList")).toBe(true);
    });
  }

  const guides = [
    "/luxury-guides/prevost-conversion-comparison",
    "/luxury-guides/marathon-vs-liberty-vs-millennium",
    "/luxury-guides/luxury-motorcoach-ownership-costs",
    "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
  ];

  it("renders /luxury-guides index linking all 4 buyer guides", () => {
    const { html, schemas } = renderWithHelmet("/luxury-guides", <LuxuryGuides ssrPath="/luxury-guides" />);
    expect(html).toContain("Luxury Motorcoach Buyer Guides");
    for (const g of guides) {
      expect(html).toContain(`href="${g}"`);
    }
    expect(schemas.some((s) => s["@type"] === "BreadcrumbList")).toBe(true);
  });

  for (const g of guides) {
    it(`renders ${g} with Article, BreadcrumbList, and visible FAQs matching FAQPage JSON-LD`, () => {
      const { html, schemas } = renderWithHelmet(g, <LuxuryGuides ssrPath={g} />);
      const decoded = decodeHtml(html);
      expect(schemas.some((s) => s["@type"] === "Article")).toBe(true);
      expect(schemas.some((s) => s["@type"] === "BreadcrumbList")).toBe(true);
      const faqSchema = schemas.find((s) => s["@type"] === "FAQPage");
      expect(faqSchema).toBeDefined();
      const entities = faqSchema!.mainEntity as Array<{ name: string }>;
      expect(entities.length).toBeGreaterThanOrEqual(2);
      for (const q of entities) {
        expect(decoded).toContain(q.name);
      }
    });
  }
});
