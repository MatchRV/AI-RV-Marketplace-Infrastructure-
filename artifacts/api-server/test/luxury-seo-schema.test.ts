import { describe, expect, it } from "vitest";
import { renderLuxuryPage, renderLuxuryServicePage } from "../src/lib/luxury-seo";

const SHELL = '<html><head><title>Old</title><link rel="canonical" href="https://matchrv.com/"></head><body><div id="root"></div></body></html>';

function extractSsrJsonLd(html: string): Record<string, unknown> {
  const match = /<script type="application\/ld\+json" id="matchrv-luxury-ssr-jsonld">([\s\S]*?)<\/script>/i.exec(html);
  expect(match).not.toBeNull();
  const raw = match![1];
  expect(raw).not.toContain("</script>");
  return JSON.parse(raw) as Record<string, unknown>;
}

describe("Luxury SSR JSON-LD schema markup", () => {
  it("injects Organization schema on Luxury home and omits it on Newmar", () => {
    const luxHtml = renderLuxuryPage(SHELL, "luxury");
    const luxSchema = extractSsrJsonLd(luxHtml);
    expect(luxSchema["@type"]).toBe("Organization");
    expect(luxSchema.name).toBe("MatchRV Luxury");
    expect(luxSchema.url).toBe("https://luxury.matchrv.com/");
    expect((luxSchema.founder as { name?: string })?.name).toBe("Jonathan Kitchel");

    const newmarHtml = renderLuxuryPage(SHELL, "newmar");
    expect(newmarHtml).not.toContain('id="matchrv-luxury-ssr-jsonld"');
  });

  it("injects Article + BreadcrumbList on all 4 buyer guides", () => {
    const guides = [
      "/luxury-guides/prevost-conversion-comparison",
      "/luxury-guides/marathon-vs-liberty-vs-millennium",
      "/luxury-guides/luxury-motorcoach-ownership-costs",
      "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    ];
    for (const path of guides) {
      const html = renderLuxuryServicePage(SHELL, path);
      const parsed = extractSsrJsonLd(html);
      const graph = parsed["@graph"] as Array<Record<string, unknown>>;
      expect(Array.isArray(graph)).toBe(true);
      const article = graph.find((n) => n["@type"] === "Article");
      const crumbs = graph.find((n) => n["@type"] === "BreadcrumbList");
      expect(article).toBeDefined();
      expect(article?.mainEntityOfPage).toBe(`https://luxury.matchrv.com${path}`);
      expect((article?.author as { name?: string })?.name).toBe("Jonathan Kitchel");
      expect(crumbs).toBeDefined();
      expect((crumbs?.itemListElement as unknown[]).length).toBe(3);
    }
  });

  it("injects CollectionPage + BreadcrumbList on campaign/LOKI pages and WebPage + BreadcrumbList on service pages", () => {
    for (const path of ["/loki", "/prevost", "/tiffin-diesel", "/marathon", "/newell"]) {
      const parsed = extractSsrJsonLd(renderLuxuryServicePage(SHELL, path));
      const graph = parsed["@graph"] as Array<Record<string, unknown>>;
      expect(graph.some((n) => n["@type"] === "CollectionPage" && n.url === `https://luxury.matchrv.com${path}`)).toBe(true);
      expect(graph.some((n) => n["@type"] === "BreadcrumbList")).toBe(true);
    }

    for (const path of ["/factory-order", "/private-collection", "/seller-application", "/luxury-registry", "/luxury-guides"]) {
      const parsed = extractSsrJsonLd(renderLuxuryServicePage(SHELL, path));
      const graph = parsed["@graph"] as Array<Record<string, unknown>>;
      expect(graph.some((n) => n["@type"] === "WebPage" && n.url === `https://luxury.matchrv.com${path}`)).toBe(true);
      expect(graph.some((n) => n["@type"] === "BreadcrumbList")).toBe(true);
    }
  });
});
