import { comparison, entryScript } from "./lib/shopper-comparison";
import { homeInventory } from "./lib/home-inventory";
import { advertisablePrice } from "./lib/unit-insights";
import express, { type Express, type Request, type Response, type NextFunction } from "express";
import { existsSync, readFileSync } from "node:fs";
import { recheckForRecommend } from "./services/inventory-state-freshness";
import { resolve as resolvePath } from "node:path";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import { CLERK_PROXY_PATH, clerkProxyMiddleware } from "./middlewares/clerkProxyMiddleware";
import router from "./routes";
import { matchRvMcpNodeHandler } from "./mcp";
import { matchRvMcpV1NodeHandler } from "./mcp-v1";
import { getMcpDocsHtml } from "./lib/mcp-docs";
import opsLeadsPage from "./routes/ops-leads-page";
import leadPages from "./routes/lead-pages";
import formLeadsRouter from "./routes/form-leads";
import { DB_MODE } from "@workspace/db";
import { getInventory } from "./services/agent-inventory";
import { injectListingIntoShell } from "./lib/listing-seo";
import { decideListingRequest } from "./lib/listing-public-id";
import { prerenderFileFor } from "./lib/prerender-pages";
import {
  renderSitemapIndex,
  renderCoreSitemap,
  renderUnitSitemapPage,
  renderHubSitemap,
} from "./lib/sitemap";
import { classifyHost, migrationTarget, type SiteSurface } from "./lib/site-host";
import { hubPageData, parseHubPath, renderHubDirectory, renderHubDirectoryMarkdown, renderHubPage } from "./lib/inventory-hubs";
import { listingCanonicalUrl } from "./lib/listing-seo";
import { MARKDOWN_CONTENT_TYPE, prefersMarkdown, renderHubMarkdown, renderListingMarkdown, renderNotFoundMarkdown } from "./lib/agent-markdown";
import { getLiveInventoryCounts, renderLiveLlmsTxt, withLiveInventory } from "./lib/live-inventory";
import internalRoutes from "./routes/internal";
import { stampAnalyticsClientIp } from "./services/analytics-client";

const app: Express = express();
// Render terminates TLS one proxy hop ahead of this service. Use the real
// visitor IP for the free-report budget limit without trusting arbitrary hops.
app.set("trust proxy", 1);

// Muse MCP domain verification. The checker GETs this exact path over HTTPS
// with no cookies or Authorization header and requires HTTP 200, no redirect,
// and a text/plain body of `muse-challenge=<token>`. Registered before CORS,
// Clerk, body parsers, rate limits, and the SPA fallback so none of them can
// rewrite the response. MUSE_CHALLENGE (the token only, not the
// `muse-challenge=` prefix) replaces the baked-in
// value for the next verification; unset, the default below is served.
const DEFAULT_MUSE_CHALLENGE =
  "8833f5f9e4a467193678ff2dfde7ceedfe4c069628542403bf97123beb5c2930";

function museChallengeToken(): string {
  const fromEnv = process.env.MUSE_CHALLENGE?.trim();
  return fromEnv ? fromEnv : DEFAULT_MUSE_CHALLENGE;
}

app.get("/.well-known/muse-challenge/:token", (req: Request, res: Response) => {
  const expected = museChallengeToken();
  const raw = req.params.token;
  const token = Array.isArray(raw) ? raw[0] : raw;
  res.setHeader("Content-Type", "text/plain");
  res.setHeader("Cache-Control", "no-store");
  if (token !== expected) {
    res.status(404).end("not found");
    return;
  }
  res.status(200).end(`muse-challenge=${expected}`);
});

// Localhost-only snapshot reload/status (routes/internal.ts). Before CORS, Clerk, body
// parsers and the SPA fallback; refuses any proxied or non-loopback request with a 404.
app.use(internalRoutes);

app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());

const BROWSER_ORIGINS = new Set([
  "https://matchrv.com",
  "https://www.matchrv.com",
  "https://dealer.matchrv.com",
]);
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    if (BROWSER_ORIGINS.has(origin) || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|matchrv\.local|dealer\.matchrv\.local)(:\d+)?$/.test(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
}));
// MCP must receive the raw request body; mount it before Express JSON parsing.
// stampAnalyticsClientIp resolves the client IP (X-Forwarded-For only from the local
// Caddy) into a private header for product analytics; any inbound copy is dropped.
app.all("/mcp", stampAnalyticsClientIp, matchRvMcpNodeHandler);
// Keyed endpoint for third-party agents. A separate server: nothing here changes /mcp. 404 until AGENT_V1_ENABLED is set.
app.all("/mcp/v1", matchRvMcpV1NodeHandler);
// Public MCP documentation (static, server-rendered HTML; no JS). Registered
// before express.static and the SPA catch-all so crawlers get real content.
app.get(["/mcp-docs", "/mcp-docs/"], async (_req: Request, res: Response) => {
  try {
    const html = await getMcpDocsHtml();
    res.set("Cache-Control", "public, max-age=3600").type("html").send(html);
  } catch (err) {
    console.error("[mcp-docs] render failed:", err);
    res.status(503).type("text/plain").send("MCP docs temporarily unavailable");
  }
});

// Private MatchRV lead inbox (noindex; data comes from /api/inquiries/ops with the ops key).
app.use(opsLeadsPage);

// Preserve old links with real HTTP redirects before serving the SPA shell.
app.get("/terms-and-conditions", (_req: Request, res: Response) => res.redirect(301, "/terms"));
app.get("/tow-match", (_req: Request, res: Response) => res.redirect(301, "/tow-guide"));
app.get("/buyer-guides", (_req: Request, res: Response) => res.redirect(301, "/guides"));
// /advertising was replaced by /visibility-solution. Permanent, before the SPA
// shell, so clients that do not run JavaScript still leave the old URL.
app.get(["/advertising", "/advertising/"], (req: Request, res: Response) => {
  const search = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
  const target = migrationTarget(req.hostname, req.path, search);
  res.redirect(301, target ?? `/visibility-solution${search}`);
});

// llms.txt names the live listings total. Registered before express.static so
// the built file's placeholder is not served as-is.
app.get("/robots.txt", (req: Request, res: Response) => {
  const origin = classifyHost(req.hostname) === "dealer" ? "https://dealer.matchrv.com" : "https://matchrv.com";
  const body = `User-agent: GPTBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Perplexity-User
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Claude-Web
Allow: /

User-agent: anthropic-ai
Allow: /

User-agent: Applebot-Extended
Allow: /

User-agent: CCBot
Allow: /

User-agent: *
Allow: /

Sitemap: ${origin}/sitemap.xml
`;
  res.setHeader("Vary", "Host");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.type("text/plain; charset=utf-8").send(body);
});

app.get("/llms.txt", async (_req: Request, res: Response) => {
  try {
    const body = await renderLiveLlmsTxt();
    if (body == null) {
      res.status(404).type("text/plain").send("llms.txt not found");
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=60");
    const buyerLinks = requestSite(_req)==="consumer" ? "\n\n## Compare dealer listings\n- [Guest comparisons](https://matchrv.com/compare-rvs)\n- [Tiffin vs. Newmar Class A](https://matchrv.com/compare-rvs/tiffin-vs-newmar)\n- [Tiffin motorhomes](https://matchrv.com/compare-rvs/tiffin)\n- [Newmar motorhomes](https://matchrv.com/compare-rvs/newmar)\n" : "";
    res.type("text/plain; charset=utf-8").send(body + buyerLinks);
  } catch (err) {
    console.error("[llms] render failed:", err);
    res.status(503).type("text/plain").send("llms.txt unavailable");
  }
});

// OpenAI plugin-directory domain verification. The submission portal supplies
// a token; set OPENAI_APPS_CHALLENGE on the production MCP service to that
// exact value. Return only the token, never JSON or multiple values.
app.get("/.well-known/openai-apps-challenge", (_req: Request, res: Response) => {
  const token = process.env.OPENAI_APPS_CHALLENGE?.trim();
  if (!token) {
    res.status(404).type("text/plain").send("not configured");
    return;
  }
  res.type("text/plain").send(token);
});
// sendBeacon may post text/plain — accept it for the WebMCP event endpoint only.
app.use(
  "/api/webmcp/event",
  express.text({ type: ["text/plain", "application/json", "*/*"], limit: "16kb" }),
  (req: Request, _res: Response, next: NextFunction) => {
    if (typeof req.body === "string") {
      try {
        req.body = JSON.parse(req.body);
      } catch {
        /* leave as string; route will 400 */
      }
    }
    next();
  },
);
// Shopper funnel events (routes/lead-funnel.ts): small bodies only. 404 until LEAD_TRACKING_ENABLED.
app.use("/api/funnel/events", express.json({ limit: "8kb" }));
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));
// Dealer lead receipts and the owner leads dashboard (routes/lead-pages.ts). Receipts 404 until
// LEAD_TRACKING_ENABLED; the dashboard 404s until LEADS_DASHBOARD_TOKEN is set.
app.use(leadPages);

// Security headers — applied to all API responses
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader(
    "Content-Security-Policy-Report-Only",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https:",
      "connect-src 'self' https://www.google-analytics.com",
    ].join("; "),
  );
  next();
});

// Clerk auth is optional: without keys the app runs in anonymous mode
// (mirrors the frontend's local-auth fallback). Clerk-gated routes
// (/api/user/*, /api/trips/*) return 503 instead of crashing every request.
const isClerkConfigured = Boolean(process.env.CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
if (isClerkConfigured) {
  app.use(clerkMiddleware());
} else {
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (/^\/api\/(user|trips)(\/|$)/.test(req.path) || /^\/api\/listings\/[^/]+\/save/.test(req.path)) {
      res.status(503).json({ error: "auth_not_configured", detail: "Clerk keys are not set in this environment; account features are disabled." });
      return;
    }
    next();
  });
}

const AI_CRAWLERS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User",
  "PerplexityBot", "Perplexity-User",
  "Google-Extended", "ClaudeBot", "Claude-Web", "anthropic-ai",
  "Applebot-Extended", "CCBot",
];

app.use((req: Request, _res: Response, next: NextFunction) => {
  const ua = req.get("user-agent") || "";
  const matched = AI_CRAWLERS.find(bot => ua.toLowerCase().includes(bot.toLowerCase()));
  if (matched) {
    console.log(`[ai-crawler] ${matched} — ${req.method} ${req.path} — ${new Date().toISOString()}`);
  }
  next();
});

// Without a database (DISABLE_DB=1), snapshot-backed agent/outfitter/webmcp
// routes work, and classic /api/listings + /api/search/filters are also served
// from the same inventory snapshot. Other marketplace endpoints that need a
// real DB still answer 503 rather than a generic 500.
/** Paths that answer when DISABLE_DB=1. The write-freeze route must stay up in that mode. */
export function apiPathAllowedWithoutDatabase(method: string, path: string): boolean {
  if (path === "/admin/data-dir") return true;
  if (/^\/(agent|healthz|outfitter|webmcp|listings|listing-insights|search|inquiries|swipe|out|attribution|hubs|pulse)(\/|$)/.test(path)) return true;
  if (method === "GET" && /^\/market-pulse\/(health|listings\/match)$/.test(path)) return true;
  if (method === "POST" && (path === "/funnel/events" || path === "/analytics/event" || path === "/analytics/product" || path === "/dealer-tools/quick-report" || path === "/dealer-tools/quick-report/email")) return true;
  if (method === "GET" && (path === "/dealer-tools/quick-report/status" || path.startsWith("/dealer-tools/quick-report/pdf/"))) return true;
  return false;
}

if (DB_MODE === "none") {
  // Website lead forms keep working without a database: saved to the data disk and pushed to ops
  // (routes/form-leads.ts). Must stay ahead of the 503 guard below.
  app.use("/api", formLeadsRouter);
  // listings + search/filters: served from inventory snapshot when DB is off
  // (see routes/listings.ts + services/snapshot-listings.ts).
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    if (apiPathAllowedWithoutDatabase(req.method, req.path)) return next();
    res.status(503).json({
      error: "database_disabled",
      message:
        "This demo deployment runs without a database. The WebMCP agent tools " +
        "at /api/agent/* serve from the inventory snapshot and are fully " +
        "functional; classic marketplace endpoints are not available here.",
    });
  });
}

app.use("/api", router);

function requestSite(req: Request): SiteSurface {
  return classifyHost(req.hostname) === "dealer" ? "dealer" : "consumer";
}

function requestSearch(req: Request): string {
  return req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
}

// Host split for HTML pages. Registered after /api, /mcp, /.well-known and /ops
// so those contracts never redirect. Only the public production hostnames 301.
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    next();
    return;
  }
  const target = migrationTarget(req.hostname, req.path, requestSearch(req));
  if (!target) {
    next();
    return;
  }
  res.redirect(301, target);
});

app.get("/inventory-summary.json", async (req: Request, res: Response) => {
  if (requestSite(req) !== "consumer") { res.sendStatus(404); return; }
  res.set("Cache-Control","no-store").json({count: await liveListingCount()});
});

let comparisonCache: { at: number; index: ReturnType<typeof getInventory>; units: ReturnType<typeof recheckForRecommend>["units"] } | undefined;
app.get(/^\/compare-rvs(?:\/([a-z0-9-]+))?\/?$/, (req: Request, res: Response, next: NextFunction) => {
  if (requestSite(req) !== "consumer") return next();
  try {
    const params = new URL(req.originalUrl, "https://matchrv.com").searchParams;
    const index = getInventory();
    if (!comparisonCache || comparisonCache.index !== index || Date.now() - comparisonCache.at > 120_000) {
      comparisonCache = { index, at: Date.now(), units: recheckForRecommend().units };
    }
    const html = comparison(comparisonCache.units, req.params[0] ?? "", params);
    if (!html) { res.status(404).send("Comparison not found"); return; }
    res.set("Cache-Control", params.size ? "no-store" : "public, max-age=120").type("html").send(html);
  } catch {
    res.set("Retry-After", "120").status(503).send("Inventory temporarily unavailable");
  }
});

// ── Buyer app at /app ───────────────────────────────────────────────────────
// The MatchRV phone app (MatchRV/MatchRV-APP, Expo) exported for the web, so
// buyers can use the exact app in a browser before the store launch. The files
// in artifacts/api-server/buyer-app are a build output: regenerate them with
// scripts/sync-buyer-app.sh, never edit them by hand. Served from matchrv.com so
// the app's calls to /mcp are same-origin. Kept out of search indexes like the
// /swipe pilot until launch.
const buyerAppDir = resolvePath(import.meta.dirname, "../buyer-app");
const buyerAppIndex = resolvePath(buyerAppDir, "index.html");

/**
 * What matchrv.com/ shows. The dealer host's "/" is never touched.
 *   gateway (default) — the "Unlock the New Way" landing page in ../home, whose buttons enter /app/ (Jonathan, 2026-12-07)
 *   app               — 302 straight into the shopper app at /app/ (2026-12-06 launch)
 *   site              — the old consumer homepage
 * Switching is one env change (CONSUMER_HOME) and a restart.
 */
export type ConsumerHome = "gateway" | "app" | "site";
export function consumerHomeMode(env: NodeJS.ProcessEnv = process.env): ConsumerHome {
  const v = (env.CONSUMER_HOME ?? "gateway").trim().toLowerCase();
  return v === "app" || v === "site" ? v : "gateway";
}
/** True when the homepage leads into the shopper app (gateway or app), so the app entry is indexable. */
export function consumerHomeIsApp(env: NodeJS.ProcessEnv = process.env): boolean {
  return consumerHomeMode(env) !== "site";
}

const homeDir = resolvePath(import.meta.dirname, "../home");
const homeIndex = resolvePath(homeDir, "index.html");

/**
 * Site-wide RV count for the landing page: the same total as GET /api/listings.
 * Sample cards still come from the screened recommendable set. Re-checked at
 * most every five minutes; null (generic wording) if the listings total is unavailable.
 */
let homeCount: { n: number | null; at: number } = { n: null, at: 0 };
let homeSamples = "";
async function liveListingCount(): Promise<number | null> {
  if (Date.now() - homeCount.at < 5 * 60_000) return homeCount.n;
  try {
    homeSamples = homeInventory(recheckForRecommend().units, advertisablePrice);
  } catch (err) {
    homeSamples = "";
    console.warn("[home] inventory samples unavailable:", err instanceof Error ? err.message : "error");
  }
  let n: number | null = null;
  try {
    const total = (await getLiveInventoryCounts())?.total;
    n = typeof total === "number" && Number.isFinite(total) && total > 0 ? total : null;
  } catch (err) {
    console.warn("[home] live count unavailable:", err instanceof Error ? err.message : "error");
  }
  homeCount = { n, at: Date.now() };
  return n;
}

let homeHtml: string | null = null;
export function renderConsumerHome(count: number | null): string {
  homeHtml ??= readFileSync(homeIndex, "utf8");
  return count == null
    ? homeHtml
    : homeHtml.replaceAll("data-live-count>live dealer RVs<", `data-live-count>${count.toLocaleString("en-US")} live dealer RVs<`);
}

if (existsSync(homeIndex)) {
  app.use("/home-assets", express.static(resolvePath(homeDir, "assets"), { maxAge: "7d", index: false }));
}

/** The app shell with a description and canonical for its entry page, which is now the homepage. */
let buyerAppEntryHtml: string | null = null;
function buyerAppEntry(): string {
  if (buyerAppEntryHtml == null) {
    const html = readFileSync(buyerAppIndex, "utf8");
    const head =
      '<meta name="description" content="Shop RVs from real dealer inventory with MatchRV: search, swipe, compare and see how each asking price stacks up against comparable listings.">' +
      '<link rel="canonical" href="https://matchrv.com/app">';
    buyerAppEntryHtml = html.includes('name="description"') ? html : html.replace("</head>", `${head}</head>`);
  }
  return buyerAppEntryHtml;
}

if (existsSync(buyerAppIndex)) {
  app.get("/", async (req: Request, res: Response, next: NextFunction) => {
    const mode = consumerHomeMode();
    if (mode === "site" || requestSite(req) !== "consumer") {
      next();
      return;
    }
    if (mode === "gateway" && existsSync(homeIndex)) {
      res.setHeader("Cache-Control", "no-cache");
      let html = renderConsumerHome(await liveListingCount());
      // Older baked Expo bundles ignore gateway filters. Use the existing swipe
      // search contract until the /app export supports the new query parameters.
      if (process.env.HOME_APP_FILTERS !== "1") {
        html = html.replace('action="/app/"', 'action="/swipe"')
          .replace('name="max"', 'name="price_max"')
          .replace('name="from" value="home"', 'name="from" value="home"><input type="hidden" name="radius_miles" value="250"');
      }
      res.type("html").send(html.replace("<!-- inventory-samples -->", () => homeSamples).replace("</body>", entryScript + "</body>"));
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    // Straight to /app/ — /app itself answers with a slash redirect, which would cost a second hop.
    res.redirect(302, `/app/${requestSearch(req)}`);
  });
  app.use("/app", (req: Request, res: Response, next: NextFunction) => {
    // The entry page is the homepage now, so it is indexable; inner app screens are not.
    if (!(consumerHomeIsApp() && (req.path === "/" || req.path === ""))) res.setHeader("X-Robots-Tag", "noindex, nofollow");
    next();
  });
  // Hashed bundles never change, so they can be cached for a long time.
  app.use("/app/_expo", express.static(resolvePath(buyerAppDir, "_expo"), { maxAge: "365d", immutable: true, index: false }));
  app.use("/app/assets", express.static(resolvePath(buyerAppDir, "assets"), { maxAge: "365d", immutable: true, index: false }));
  app.use("/app", express.static(buyerAppDir, { maxAge: "1h", index: false }));
  // Client-side routes (/app, /app/rv/:id, /app/ask, …) all load the app shell.
  app.get(/^\/app(\/.*)?$/, (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-cache");
    if (req.path === "/app" || req.path === "/app/") {
      res.type("html").send(buyerAppEntry().replace("</body>", entryScript + "</body>"));
      return;
    }
    res.sendFile(buyerAppIndex);
  });
}

// ── Dynamic sitemaps (must be registered BEFORE express.static so a leftover
//    public/sitemap.xml cannot shadow them) ─────────────────────────────────
app.get("/sitemap.xml", (req: Request, res: Response) => {
  try {
    res.setHeader("Vary", "Host");
    res.type("application/xml").send(renderSitemapIndex(requestSite(req)));
  } catch (err) {
    console.error("[sitemap] index failed:", err);
    res.status(503).type("text/plain").send("sitemap unavailable");
  }
});
app.get("/sitemaps/core.xml", (req: Request, res: Response) => {
  res.setHeader("Vary", "Host");
  const site = requestSite(req);
  let xml = renderCoreSitemap(site);
  if (site === "consumer") {
    try {
      const index = getInventory();
      if (!comparisonCache || comparisonCache.index !== index || Date.now() - comparisonCache.at > 120_000) {
        comparisonCache = {index, at:Date.now(),units:recheckForRecommend().units};
      }
      const units = comparisonCache.units;
      const entries = ["","tiffin","newmar","tiffin-vs-newmar"].map(slug => {
        const page = comparison(units,slug,new URLSearchParams());
        if (!page || page.includes('content="noindex,follow"')) return "";
        return "<url><loc>https://matchrv.com/compare-rvs"+(slug ? "/"+slug : "")+"</loc></url>";
      }).join("\n");
      xml = xml.replace("</urlset>",entries+"\n</urlset>");
    } catch { /* Keep core navigation crawlable during an inventory outage. */ }
  }
  res.set("Cache-Control","public, max-age=120").type("application/xml").send(xml);
});
app.get("/sitemaps/units-:page.xml", (req: Request, res: Response) => {
  if (requestSite(req) === "dealer") {
    res.status(404).type("text/plain").send("sitemap page not found");
    return;
  }
  const page = Number(req.params.page);
  try {
    const xml = renderUnitSitemapPage(page);
    if (!xml) {
      res.status(404).type("text/plain").send("sitemap page not found");
      return;
    }
    res.type("application/xml").send(xml);
  } catch (err) {
    console.error("[sitemap] units page failed:", err);
    res.status(503).type("text/plain").send("sitemap unavailable");
  }
});

app.get("/sitemaps/hubs.xml", (req: Request, res: Response) => {
  if (requestSite(req) === "dealer") {
    res.status(404).type("text/plain").send("sitemap page not found");
    return;
  }
  try {
    res.setHeader("Vary", "Host");
    res.type("application/xml").send(renderHubSitemap());
  } catch (err) {
    console.error("[sitemap] hubs failed:", err);
    res.status(503).type("text/plain").send("sitemap unavailable");
  }
});

// ── Markdown for agents ─────────────────────────────────────────────────────
// Unit pages and inventory hubs as clean Markdown when the request prefers
// text/markdown (q-value aware) or uses the ".md" variant of the URL.
// Everything else falls through untouched to the HTML handlers below; those
// responses only gain `Vary: Accept` so caches keep the two apart.
function sendMarkdown(res: Response, status: number, body: string, canonical: string | null): void {
  res.status(status);
  res.vary("Accept");
  res.setHeader("Content-Type", MARKDOWN_CONTENT_TYPE);
  if (canonical) res.setHeader("Link", `<${canonical}>; rel="canonical"`);
  res.setHeader("Cache-Control", status === 200 ? "public, max-age=300" : "no-store");
  res.send(body);
}

app.get(/^\/listing\/(.+)$/, (req: Request, res: Response, next: NextFunction) => {
  const raw = req.path.slice("/listing/".length);
  const variant = raw.endsWith(".md") && raw.length > 3;
  if (!variant && !prefersMarkdown(req.get("accept"))) {
    res.vary("Accept");
    next();
    return;
  }
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  let decision: ReturnType<typeof decideListingRequest>;
  try {
    decision = decideListingRequest(decode(variant ? raw.slice(0, -3) : raw));
    // A stored id that really ends in ".md" is a unit page, not a variant.
    if (variant && !decision.unitId && decideListingRequest(decode(raw)).unitId) {
      res.vary("Accept");
      next();
      return;
    }
  } catch (err) {
    console.warn("[listing-md] inventory unavailable:", err);
    res.status(503).vary("Accept").type("text/plain").send("temporarily unavailable");
    return;
  }
  if (decision.redirect) {
    res.vary("Accept");
    res.redirect(301, variant ? `${decision.redirect}.md` : decision.redirect);
    return;
  }
  const unit = decision.unitId ? getInventory().byId.get(decision.unitId) ?? null : null;
  if (!unit) {
    sendMarkdown(res, 404, renderNotFoundMarkdown("listing"), null);
    return;
  }
  sendMarkdown(res, 200, renderListingMarkdown(unit), listingCanonicalUrl(unit.id));
});

app.get(/^\/rvs(\.md|\/.*)?$/, (req: Request, res: Response, next: NextFunction) => {
  const variant = req.path.endsWith(".md");
  if (!variant && !prefersMarkdown(req.get("accept"))) {
    res.vary("Accept");
    next();
    return;
  }
  const path = variant ? req.path.slice(0, -3) : req.path;
  if (path === "/rvs" || path === "/rvs/") {
    try {
      const md = renderHubDirectoryMarkdown();
      if (!md) {
        sendMarkdown(res, 404, renderNotFoundMarkdown("page"), null);
        return;
      }
      sendMarkdown(res, 200, md, "https://matchrv.com/rvs");
    } catch (err) {
      console.error("[hubs-md] directory failed:", err);
      res.status(503).vary("Accept").type("text/plain").send("temporarily unavailable");
    }
    return;
  }
  const rawPage = typeof req.query.page === "string" ? req.query.page : undefined;
  const page = rawPage === undefined ? 1 : /^[1-9]\d{0,3}$/.test(rawPage) ? Number(rawPage) : NaN;
  try {
    const data = Number.isFinite(page) ? hubPageData(path, page) : null;
    if (!data) {
      sendMarkdown(res, 404, renderNotFoundMarkdown("page"), null);
      return;
    }
    sendMarkdown(res, 200, renderHubMarkdown(data), data.url);
  } catch (err) {
    console.error("[hubs-md] render failed:", err);
    res.status(503).vary("Accept").type("text/plain").send("temporarily unavailable");
  }
});

// Shopping hubs (/rvs directory and /rvs/{state}[/{type}[/under-{price}]]):
// server-rendered standalone HTML. A known hub shape with too few units is a real 404.
const HUB_NOT_FOUND =
  '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Not found | MatchRV</title><p>No listings here yet. <a href="/rvs">Browse active states</a> or <a href="/shop">shop RVs on MatchRV</a>.</p>';
app.get(/^\/rvs(\/.*)?$/, (req: Request, res: Response) => {
  if (req.path === "/rvs/") {
    res.redirect(301, "/rvs");
    return;
  }
  if (req.path === "/rvs") {
    try {
      const html = renderHubDirectory();
      if (!html) {
        res.status(404).type("html").send(HUB_NOT_FOUND);
        return;
      }
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.type("html").send(html);
    } catch (err) {
      console.error("[hubs] directory render failed:", err);
      res.status(503).type("text/plain").send("temporarily unavailable");
    }
    return;
  }
  // The SPA has no /rvs routes, so anything that isn't a hub is a real 404
  // rather than the shell's soft 404.
  if (!parseHubPath(req.path)) {
    res.status(404).type("html").send(HUB_NOT_FOUND);
    return;
  }
  if (req.path.length > 1 && req.path.endsWith("/")) {
    res.redirect(301, req.path.slice(0, -1));
    return;
  }
  const rawPage = typeof req.query.page === "string" ? req.query.page : undefined;
  const page = rawPage === undefined ? 1 : /^[1-9]\d{0,3}$/.test(rawPage) ? Number(rawPage) : NaN;
  if (!Number.isFinite(page)) {
    res.status(404).type("html").send(HUB_NOT_FOUND);
    return;
  }
  if (rawPage === "1") {
    res.redirect(301, req.path);
    return;
  }
  try {
    const html = renderHubPage(req.path, page);
    if (!html) {
      res.status(404).type("html").send(HUB_NOT_FOUND);
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.type("html").send(html);
  } catch (err) {
    console.error("[hubs] render failed:", err);
    res.status(503).type("text/plain").send("temporarily unavailable");
  }
});

// Single-process deploys: when the web app has been built
// (pnpm build:web), serve it from here with an SPA fallback so one Node
// process is a complete live deployment.
const webDist = resolvePath(import.meta.dirname, "../../rv-marketplace/dist/public");
if (existsSync(resolvePath(webDist, "index.html"))) {
  const indexPath = resolvePath(webDist, "index.html");
  // Cache the shell template in memory (O(1) per request after first read).
  const shellTemplate = readFileSync(indexPath, "utf-8");
  // On a database-free deployment the classic marketplace pages cannot
  // render, so the root becomes the agent-native /shop experience and the
  // SPA is told it is in demo mode (the layout trims links that would lead
  // to disabled pages). Everything else is byte-identical.
  const demo = DB_MODE === "none";
  const indexHtml = demo
    ? shellTemplate.replace(
        "</head>",
        '  <meta name="matchrv-mode" content="demo">\n  </head>',
      )
    : shellTemplate;
  // The dealer visibility homepage works with both database and snapshot deployments.
  app.use(express.static(webDist, { maxAge: "1h", index: false }));

  const liveCountPaths = new Set([
    "/",
    "/shop",
    "/mcp-setup",
    "/rvs-for-sale",
    "/travel-trailers-for-sale",
    "/fifth-wheels-for-sale",
    "/class-a-rvs-for-sale",
    "/class-b-rvs-for-sale",
    "/class-c-rvs-for-sale",
    "/toy-haulers-for-sale",
  ]);
  app.get(/^\/(?!api\/).*/, async (req: Request, res: Response) => {
    const sendPage = async (html: string, status = 200) => {
      res.vary("Host");
      if (liveCountPaths.has(req.path)) res.setHeader("Cache-Control", "public, max-age=60");
      const body = await withLiveInventory(html);
      res.status(status).type("html").send(body);
    };

    const prerenderedName = prerenderFileFor(req.path, requestSite(req));
    if (prerenderedName) {
      const prerenderedPath = resolvePath(webDist, "..", "prerender", `${prerenderedName}.html`);
      if (existsSync(prerenderedPath)) {
        await sendPage(readFileSync(prerenderedPath, "utf-8"));
        return;
      }
    }
    // MAT-32: inject unit-specific title/meta/JSON-LD/summary for /listing/:id
    // Same HTML for humans and bots — no UA sniffing.
    const listingMatch = req.path.match(/^\/listing\/(.+)$/);
    if (listingMatch) {
      let unitId = listingMatch[1];
      try {
        unitId = decodeURIComponent(unitId);
      } catch {
        /* keep raw */
      }
      let decision: ReturnType<typeof decideListingRequest> = { unitId: null, redirect: null };
      try {
        decision = decideListingRequest(unitId);
      } catch (err) {
        console.warn("[listing-seo] inventory unavailable:", err);
      }
      if (decision.redirect) {
        res.redirect(301, decision.redirect);
        return;
      }
      let unit = null;
      if (decision.unitId) {
        try {
          unit = getInventory().byId.get(decision.unitId) ?? null;
        } catch (err) {
          console.warn("[listing-seo] inventory unavailable:", err);
        }
      }
      const html = injectListingIntoShell(indexHtml, unit, decision.unitId ?? unitId);
      // Unknown id: still return the SPA shell (client route works) with noindex;
      // use 404 status so crawlers don't index ghosts.
      await sendPage(html, unit ? 200 : 404);
      return;
    }

    // The swipe deck is a pilot surface: keep it out of search indexes for now.
    if (req.path === "/swipe" || req.path.startsWith("/swipe/")) res.setHeader("X-Robots-Tag", "noindex, nofollow");
    await sendPage(demo ? indexHtml : shellTemplate);
  });
  console.log(`[startup] serving built web app from ${webDist}${demo ? " (snapshot mode)" : ""}`);
}

export default app;
