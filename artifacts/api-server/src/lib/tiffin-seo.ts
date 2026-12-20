/**
 * Server-rendered head and live count for /tiffin.
 * Same HTML for humans and crawlers. The count comes from the Ritual catalog.
 */
import { escapeHtml } from "./listing-seo";
import { tiffinCatalogSummary } from "../services/swipe-deck";

export const TIFFIN_ORIGIN = "https://tiffin.matchrv.com";
export const TIFFIN_PATH = "/tiffin";
export const TIFFIN_TITLE = "Tiffin motorhomes for sale — MatchRV";
export const TIFFIN_DESCRIPTION =
  "Swipe or browse live Tiffin motorhome dealer listings on MatchRV. Filter by series, new or used, price, year, length, and location. MatchRV is independent and is not affiliated with Tiffin.";
export const TIFFIN_OG_IMAGE = `${TIFFIN_ORIGIN}/home-assets/hero-night.webp`;
export const TIFFIN_CANONICAL = `${TIFFIN_ORIGIN}/`;
const COUNT_PLACEHOLDER = "Counting live Tiffin dealer listings…";

function liveCountLabel(): string {
  try {
    const total = tiffinCatalogSummary().total;
    return `${total.toLocaleString("en-US")} Tiffin motorhomes from dealer listings`;
  } catch {
    return "Live Tiffin count is unavailable right now";
  }
}

function tiffinHeadTags(): string {
  return [
    `<title>${escapeHtml(TIFFIN_TITLE)}</title>`,
    `<meta name="description" content="${escapeHtml(TIFFIN_DESCRIPTION)}">`,
    `<link rel="canonical" href="${TIFFIN_CANONICAL}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="MatchRV">`,
    `<meta property="og:title" content="${escapeHtml(TIFFIN_TITLE)}">`,
    `<meta property="og:description" content="${escapeHtml(TIFFIN_DESCRIPTION)}">`,
    `<meta property="og:url" content="${TIFFIN_CANONICAL}">`,
    `<meta property="og:image" content="${TIFFIN_OG_IMAGE}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeHtml(TIFFIN_TITLE)}">`,
    `<meta name="twitter:description" content="${escapeHtml(TIFFIN_DESCRIPTION)}">`,
    `<meta name="twitter:image" content="${TIFFIN_OG_IMAGE}">`,
  ].join("\n");
}

/** Rewrite the SPA or prerendered shell so the Tiffin page is indexable with a live count. */
export function renderTiffinPage(html: string, basePath: "/" | "/tiffin" = "/"): string {
  let out = html.replace(/<title>[^<]*<\/title>/i, "");
  out = out.replace(/<meta\s+name="description"[^>]*>/i, "");
  out = out.replace(/<meta\s+property="og:description"[^>]*>/i, "");
  out = out.replace(/<meta\s+name="twitter:description"[^>]*>/i, "");
  out = out.replace(/<link\s+rel="canonical"[^>]*>/i, "");
  out = out.replace(/<meta\s+property="og:(?:url|image|title|type|site_name)"[^>]*>/gi, "");
  out = out.replace(/<meta\s+name="twitter:(?:card|title|image)"[^>]*>/gi, "");
  out = out.replace(/<\/head>/i, `${tiffinHeadTags()}\n</head>`);
  const count = liveCountLabel();
  if (out.includes(COUNT_PLACEHOLDER)) out = out.replaceAll(COUNT_PLACEHOLDER, count);
  else if (!out.includes("Tiffin motorhomes from dealer listings")) {
    out = out.replace(
      /<div id="root"><\/div>/i,
      `<div id="root"><main><h1>Tiffin motorhomes for sale</h1><p>${escapeHtml(count)}. These are dealer listings on MatchRV. MatchRV is independent and is not affiliated with Tiffin.</p><p><a href="${basePath === "/" ? "/?view=swipe" : "/tiffin?view=swipe"}">Swipe Tiffin motorhomes</a> · <a href="${basePath}">Browse the grid</a></p></main></div>`,
    );
  }
  return out;
}
