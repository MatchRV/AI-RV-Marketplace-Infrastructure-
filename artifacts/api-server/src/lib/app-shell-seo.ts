/**
 * Search policy and server-rendered head for the buyer app at /app.
 *
 * The app is a client-rendered Expo export, so without this every /app URL is
 * the same bare shell titled "MatchRV". Here each route gets its own title,
 * description, canonical and robots policy, and a unit page also gets the same
 * crawler-readable summary as /listing/<id> (React replaces it on mount).
 *
 * Policy (one place, so it is easy to review):
 *   /app/                  index   the shopper app's entry
 *   /app/pulse             index   public market data
 *   /app/ask               index   the AI shopping assistant's landing screen (no user data)
 *   /app/rv/<id>           follows the listing: canonical to /listing/<id>, noindex when the listing is
 *   /app/inquiries, /app/inquiry/*, /app/account, /app/saved, /app/compare, /app/tow-fit/*
 *                          noindex — personal or per-session screens, never in a search index
 */
import type { CanonicalUnit } from "@workspace/agent-core";
import { buildListingBodySummary, buildListingHeadInjection, escapeHtml, isGoneListing } from "./listing-seo";
import { buildUnitInsights } from "./unit-insights";

const SITE = "https://matchrv.com";

export interface AppRoutePolicy {
  /** Value for X-Robots-Tag, or null to send none. */
  robots: string | null;
  title: string;
  description: string;
  canonical: string | null;
}

const PUBLIC_ROUTES: Record<string, Omit<AppRoutePolicy, "robots">> = {
  "/": {
    title: "MatchRV App: Search, Swipe and Compare RVs from Real Dealer Inventory",
    description: "Shop RVs from real dealer inventory with MatchRV: search, swipe, compare and see how each asking price stacks up against comparable listings.",
    canonical: `${SITE}/app`,
  },
  "/pulse": {
    title: "RV Market Pulse: Asking Prices and Inventory Trends | MatchRV",
    description: "RV asking-price and inventory trends from dealer listings MatchRV tracks, by RV type and region. Updated from each inventory snapshot.",
    canonical: `${SITE}/app/pulse`,
  },
  "/ask": {
    title: "Ask MatchRV: AI Help Choosing an RV | MatchRV",
    description: "Ask questions about RV types, towing, floorplans and budgets, and get matched to RVs from real dealer inventory.",
    canonical: `${SITE}/app/ask`,
  },
};

const PRIVATE_PREFIXES = ["/inquiries", "/inquiry/", "/inquiry", "/account", "/saved", "/compare", "/tow-fit/", "/tow-fit"];

/** The route inside /app ("/app/pulse" → "/pulse"; "/app" and "/app/" → "/"). */
export function appSubpath(path: string): string {
  const sub = path.replace(/^\/app/, "");
  return sub === "" ? "/" : sub.length > 1 ? sub.replace(/\/+$/, "") : sub;
}

/** Unit id from /app/rv/<id>, decoded; null for any other route. */
export function appUnitIdFromPath(path: string): string | null {
  const m = appSubpath(path).match(/^\/rv\/(.+)$/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

export function appRoutePolicy(path: string): AppRoutePolicy {
  const sub = appSubpath(path);
  const pub = PUBLIC_ROUTES[sub];
  if (pub) return { robots: null, ...pub };
  if (PRIVATE_PREFIXES.some((p) => sub === p || (p.endsWith("/") && sub.startsWith(p)))) {
    return { robots: "noindex, nofollow", title: "MatchRV", description: "", canonical: null };
  }
  // Anything else (including /rv/<id>, handled by the caller with the unit) stays out until it has a policy.
  return { robots: "noindex, follow", title: "MatchRV", description: "", canonical: null };
}

/** Replace the shell's <title>, add description/canonical/OG, and optionally fill #root. */
function rewriteShell(shell: string, headTags: string, rootHtml: string | null): string {
  let html = shell.replace(/<title>[^<]*<\/title>/i, "");
  html = html.replace(/<meta\s+name="description"[^>]*>/i, "");
  html = html.replace(/<link\s+rel="canonical"[^>]*>/i, "");
  html = html.replace(/<\/head>/i, `${headTags}\n</head>`);
  if (rootHtml != null) {
    // body has overflow:hidden in the Expo reset; let the server summary scroll until the app mounts.
    html = html.replace(/<div id="root"><\/div>/i, `<div id="root"><div style="flex:1;overflow:auto;padding:16px;font-family:system-ui,sans-serif">${rootHtml}</div></div>`);
  }
  return html;
}

export function renderAppRouteShell(shell: string, path: string): string {
  const p = appRoutePolicy(path);
  const tags = [`<title>${escapeHtml(p.title)}</title>`];
  if (p.description) tags.push(`<meta name="description" content="${escapeHtml(p.description)}">`);
  if (p.robots) tags.push(`<meta name="robots" content="${escapeHtml(p.robots)}">`);
  if (p.canonical) {
    tags.push(
      `<link rel="canonical" href="${escapeHtml(p.canonical)}">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:site_name" content="MatchRV">`,
      `<meta property="og:title" content="${escapeHtml(p.title)}">`,
      `<meta property="og:description" content="${escapeHtml(p.description)}">`,
      `<meta property="og:url" content="${escapeHtml(p.canonical)}">`,
      `<meta property="og:image" content="${SITE}/opengraph.jpg">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    );
  }
  return rewriteShell(shell, tags.join("\n"), null);
}

/**
 * /app/rv/<id>: the listing's own head (canonical to /listing/<id>, so the two URLs never compete)
 * and its crawler summary. Unknown unit → noindex shell; the app still loads and can say "not found".
 */
export function renderAppUnitShell(shell: string, unit: CanonicalUnit | null): { html: string; status: number } {
  if (!unit) {
    const tags = `<title>Listing not found | MatchRV</title>\n<meta name="robots" content="noindex">`;
    return { html: rewriteShell(shell, tags, null), status: 404 };
  }
  const insights = buildUnitInsights(unit);
  return {
    html: rewriteShell(shell, buildListingHeadInjection(unit, insights), buildListingBodySummary(unit, insights)),
    status: isGoneListing(unit) ? 410 : 200,
  };
}
