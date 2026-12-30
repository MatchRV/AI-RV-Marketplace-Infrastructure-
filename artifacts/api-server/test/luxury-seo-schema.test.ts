import { once } from "node:events";
import { describe, expect, it } from "vitest";
import app from "../src/app";
import { injectListingIntoShell } from "../src/lib/listing-seo";
import {
  LUXURY_SERVICE_PAGES,
  renderLuxuryLlmsFullTxt,
  renderLuxuryLlmsTxt,
  renderLuxuryMarkdown,
  renderLuxuryNotFoundPage,
  renderLuxuryPage,
  renderLuxuryServicePage,
} from "../src/lib/luxury-seo";
import { LUXURY_SERVICE_PATHS, migrationTarget } from "../src/lib/site-host";
import { renderCoreSitemap, renderLuxuryUnitSitemap, renderSitemapIndex } from "../src/lib/sitemap";
import { getLuxuryCatalogPool } from "../src/services/swipe-deck";

const REALISTIC_SHELL = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>MatchRV — Search, Swipe &amp; Compare Live RV Inventory</title>
    <meta data-rh="true" name="description" content="Search live dealer RV inventory in your own words. Swipe or browse by type, state, and budget, check tow fit, compare specs side by side, and ask the dealer directly." />
    <meta data-rh="true" property="og:description" content="Search live dealer RV inventory in your own words. Swipe or browse by type, state, and budget, check tow fit, compare specs side by side, and ask the dealer directly." />
    <meta data-rh="true" name="twitter:description" content="Search live dealer RV inventory in your own words. Swipe or browse by type, state, and budget, check tow fit, compare specs side by side, and ask the dealer directly." />
    <meta property="og:site_name" content="MatchRV" />
    <link rel="canonical" href="https://matchrv.com/" />
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "name": "MatchRV",
      "url": "https://matchrv.com",
      "description": "check tow fit"
    }
    </script>
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "name": "MatchRV",
      "url": "https://matchrv.com"
    }
    </script>
  </head>
  <body><div id="root"></div></body>
</html>`;

function extractSsrJsonLd(html: string): Record<string, unknown> {
  const match = /<script type="application\/ld\+json" id="matchrv-luxury-ssr-jsonld">([\s\S]*?)<\/script>/i.exec(html);
  expect(match).not.toBeNull();
  const raw = match![1];
  expect(raw).not.toContain("</script>");
  return JSON.parse(raw) as Record<string, unknown>;
}

function visibleWordsAndLinks(html: string): { words: number; links: number } {
  const body = (/<body[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ?? html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const links = [...body.matchAll(/<a\b[^>]*href=["'][^"']+["']/gi)].length;
  const text = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const words = text ? text.split(" ").length : 0;
  return { words, links };
}

describe("Luxury SSR JSON-LD schema markup & pre-JS AEO/GEO parity", () => {
  it("injects Organization + WebSite + FAQPage schema on Luxury home, strips data-rh tow-fit meta, and omits Organization on Newmar", () => {
    const luxHtml = renderLuxuryPage(REALISTIC_SHELL, "luxury");
    const luxSchema = extractSsrJsonLd(luxHtml);
    expect(luxSchema["@type"]).toBe("Organization");
    expect(luxSchema.name).toBe("MatchRV Luxury");
    expect(luxSchema.url).toBe("https://luxury.matchrv.com/");
    expect((luxSchema.founder as { name?: string })?.name).toBe("Jonathan Kitchel");

    expect([...luxHtml.matchAll(/<meta\b[^>]*name=["']description["'][^>]*>/gi)]).toHaveLength(1);
    expect([...luxHtml.matchAll(/<meta\b[^>]*property=["']og:description["'][^>]*>/gi)]).toHaveLength(1);
    expect([...luxHtml.matchAll(/<meta\b[^>]*name=["']twitter:description["'][^>]*>/gi)]).toHaveLength(1);
    expect(luxHtml).not.toContain("check tow fit");
    expect(luxHtml).toContain('id="matchrv-luxury-website-jsonld"');
    expect(luxHtml).toContain('id="matchrv-luxury-faq-jsonld"');

    const stats = visibleWordsAndLinks(luxHtml);
    expect(stats.words).toBeGreaterThanOrEqual(300);
    expect(stats.links).toBeGreaterThanOrEqual(20);

    const newmarHtml = renderLuxuryPage(REALISTIC_SHELL, "newmar");
    expect(newmarHtml).not.toContain('id="matchrv-luxury-ssr-jsonld"');
    expect([...newmarHtml.matchAll(/<meta\b[^>]*name=["']description["'][^>]*>/gi)]).toHaveLength(1);
    expect(newmarHtml).not.toContain("check tow fit");
  });

  it("injects Article + BreadcrumbList + FAQPage and full pre-JS guide copy on all 4 buyer guides", () => {
    const guides = [
      "/luxury-guides/prevost-conversion-comparison",
      "/luxury-guides/marathon-vs-liberty-vs-millennium",
      "/luxury-guides/luxury-motorcoach-ownership-costs",
      "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    ];
    for (const path of guides) {
      const html = renderLuxuryServicePage(REALISTIC_SHELL, path);
      expect([...html.matchAll(/<meta\b[^>]*name=["']description["'][^>]*>/gi)]).toHaveLength(1);
      expect(html).not.toContain("check tow fit");

      const parsed = extractSsrJsonLd(html);
      const graph = parsed["@graph"] as Array<Record<string, unknown>>;
      expect(Array.isArray(graph)).toBe(true);
      const article = graph.find((n) => n["@type"] === "Article");
      const crumbs = graph.find((n) => n["@type"] === "BreadcrumbList");
      const faq = graph.find((n) => n["@type"] === "FAQPage");
      expect(article).toBeDefined();
      expect(article?.mainEntityOfPage).toBe(`https://luxury.matchrv.com${path}`);
      expect((article?.author as { name?: string })?.name).toBe("Jonathan Kitchel");
      expect(crumbs).toBeDefined();
      expect((crumbs?.itemListElement as unknown[]).length).toBe(3);
      expect(faq).toBeDefined();

      const stats = visibleWordsAndLinks(html);
      expect(stats.words).toBeGreaterThanOrEqual(350);
      expect(stats.links).toBeGreaterThanOrEqual(18);
    }
  });

  it("injects CollectionPage/WebPage + BreadcrumbList + FAQPage and rich pre-JS HTML across all 13 collections and 5 service/guide-hub pages", () => {
    const collections = [
      "/loki",
      "/prevost",
      "/tiffin-diesel",
      "/newmar-diesel",
      "/foretravel",
      "/entegra",
      "/american-coach",
      "/marathon",
      "/liberty",
      "/millennium",
      "/featherlite",
      "/emerald",
      "/newell",
    ];
    for (const path of collections) {
      const html = renderLuxuryServicePage(REALISTIC_SHELL, path);
      expect([...html.matchAll(/<meta\b[^>]*name=["']description["'][^>]*>/gi)]).toHaveLength(1);
      expect(html).not.toContain("check tow fit");
      const parsed = extractSsrJsonLd(html);
      const graph = parsed["@graph"] as Array<Record<string, unknown>>;
      expect(graph.some((n) => n["@type"] === "CollectionPage" && n.url === `https://luxury.matchrv.com${path}`)).toBe(true);
      expect(graph.some((n) => n["@type"] === "BreadcrumbList")).toBe(true);
      expect(graph.some((n) => n["@type"] === "FAQPage")).toBe(true);

      const stats = visibleWordsAndLinks(html);
      expect(stats.words).toBeGreaterThanOrEqual(250);
      expect(stats.links).toBeGreaterThanOrEqual(18);
    }

    for (const path of ["/factory-order", "/private-collection", "/seller-application", "/luxury-registry", "/luxury-guides"]) {
      const html = renderLuxuryServicePage(REALISTIC_SHELL, path);
      expect([...html.matchAll(/<meta\b[^>]*name=["']description["'][^>]*>/gi)]).toHaveLength(1);
      expect(html).not.toContain("check tow fit");
      const parsed = extractSsrJsonLd(html);
      const graph = parsed["@graph"] as Array<Record<string, unknown>>;
      expect(graph.some((n) => n["@type"] === "WebPage" && n.url === `https://luxury.matchrv.com${path}`)).toBe(true);
      expect(graph.some((n) => n["@type"] === "BreadcrumbList")).toBe(true);
      expect(graph.some((n) => n["@type"] === "FAQPage")).toBe(true);

      const stats = visibleWordsAndLinks(html);
      expect(stats.words).toBeGreaterThanOrEqual(280);
      expect(stats.links).toBeGreaterThanOrEqual(18);
    }
  });

  it("self-canonicalizes Luxury unit pages to luxury.matchrv.com and lists luxury-units.xml in the Luxury sitemap", () => {
    const coreXml = renderCoreSitemap("luxury");
    expect(coreXml.match(/<loc>/g)).toHaveLength(1 + LUXURY_SERVICE_PATHS.length);
    for (const p of Object.keys(LUXURY_SERVICE_PAGES)) {
      expect(coreXml).toContain(`<loc>https://luxury.matchrv.com${p}</loc>`);
    }

    const pool = getLuxuryCatalogPool();
    const sample = pool.entries[0]?.unit;
    if (sample) {
      const idxXml = renderSitemapIndex("luxury");
      expect(idxXml).toContain("https://luxury.matchrv.com/sitemaps/luxury-units.xml");
      const unitXml = renderLuxuryUnitSitemap();
      expect(unitXml).toContain("https://luxury.matchrv.com/listing/");
      expect(unitXml).not.toMatch(/Primary Menu|REQUEST MORE INFORMATION/i);

      const unitHtml = injectListingIntoShell(REALISTIC_SHELL, sample, sample.id, {
        origin: "https://luxury.matchrv.com",
        siteName: "MatchRV Luxury",
        stripSitewideJsonLd: true,
      });
      expect(unitHtml).toContain(`rel="canonical" href="https://luxury.matchrv.com/listing/`);
      expect(unitHtml).not.toContain('rel="canonical" href="https://matchrv.com/listing/');
      expect(unitHtml).not.toContain("check tow fit");
      expect([...unitHtml.matchAll(/<meta\b[^>]*name=["']description["'][^>]*>/gi)]).toHaveLength(1);
    }
  });

  it("serves Luxury-specific /llms.txt, /llms-full.txt, Markdown mirrors, and real 404s on unknown paths", async () => {
    const llms = renderLuxuryLlmsTxt();
    expect(llms).toContain("# MatchRV Luxury");
    expect(llms).toContain("https://luxury.matchrv.com/mcp/luxury");
    expect(llms).toContain("matchrv-luxury-concierge");
    expect(llms).toContain("search_luxury_coaches");
    expect(llms).not.toContain("outfitter_discovery");

    const full = renderLuxuryLlmsFullTxt();
    expect(full).toContain("# Complete Buyer Guides");
    expect(full).toContain("Marathon vs. Liberty vs. Millennium");

    const md = renderLuxuryMarkdown("/luxury-guides/prevost-conversion-comparison.md");
    expect(md).not.toBeNull();
    expect(md!.canonical).toBe("https://luxury.matchrv.com/luxury-guides/prevost-conversion-comparison");
    expect(md!.body).toContain("H3-45 vs. X3-45");

    const notFoundHtml = renderLuxuryNotFoundPage(REALISTIC_SHELL, "luxury");
    expect(notFoundHtml).toContain('content="noindex, follow"');
    expect(migrationTarget("luxury.matchrv.com", "/does-not-exist-404-check")).toBeNull();
    expect(migrationTarget("luxury.matchrv.com", "/luxury-guides/unknown-guide")).toBeNull();
    expect(migrationTarget("luxury.matchrv.com", "/privacy")).toBe("https://matchrv.com/privacy");

    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;

      const llmsRes = await fetch(`http://127.0.0.1:${port}/llms.txt`, {
        headers: { "X-Forwarded-Host": "luxury.matchrv.com" },
      });
      expect(llmsRes.status).toBe(200);
      expect(llmsRes.headers.get("vary")).toContain("Host");
      expect(await llmsRes.text()).toContain("https://luxury.matchrv.com/mcp/luxury");

      const fullRes = await fetch(`http://127.0.0.1:${port}/llms-full.txt`, {
        headers: { "X-Forwarded-Host": "luxury.matchrv.com" },
      });
      expect(fullRes.status).toBe(200);
      expect(fullRes.headers.get("content-type")).toContain("text/plain");
      expect(await fullRes.text()).toContain("# Complete Buyer Guides");

      const mdRes = await fetch(`http://127.0.0.1:${port}/luxury-guides/prevost-conversion-comparison.md`, {
        headers: { "X-Forwarded-Host": "luxury.matchrv.com" },
      });
      expect(mdRes.status).toBe(200);
      expect(mdRes.headers.get("content-type")).toContain("text/markdown");
      expect(mdRes.headers.get("link")).toContain(
        '<https://luxury.matchrv.com/luxury-guides/prevost-conversion-comparison>; rel="canonical"',
      );

      const missingTxt = await fetch(`http://127.0.0.1:${port}/nonexistent-file.txt`, {
        headers: { "X-Forwarded-Host": "luxury.matchrv.com" },
      });
      expect(missingTxt.status).toBe(404);

      const missingPage = await fetch(`http://127.0.0.1:${port}/luxury-guides/unknown-guide`, {
        headers: { "X-Forwarded-Host": "luxury.matchrv.com" },
        redirect: "manual",
      });
      expect(missingPage.status).toBe(404);
      expect(missingPage.headers.get("x-robots-tag")).toBe("noindex");
    } finally {
      server.close();
    }
  });
});
