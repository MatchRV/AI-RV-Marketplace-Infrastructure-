import express, { type Express, type Request, type Response, type NextFunction } from "express";
import { existsSync, readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import { CLERK_PROXY_PATH, clerkProxyMiddleware } from "./middlewares/clerkProxyMiddleware";
import router from "./routes";
import { matchRvMcpNodeHandler } from "./mcp";
import { matchRvMcpV1NodeHandler } from "./mcp-v1";
import { matchRvLuxuryMcpNodeHandler } from "./mcp-luxury";
import { getMcpDocsHtml } from "./lib/mcp-docs";
import opsLeadsPage from "./routes/ops-leads-page";
import leadPages from "./routes/lead-pages";
import formLeadsRouter from "./routes/form-leads";
import luxuryRequestsRouter from "./routes/luxury-requests";
import { DB_MODE } from "@workspace/db";
import { getInventory } from "./services/agent-inventory";
import { escapeHtml, injectListingIntoShell, isGoneListing } from "./lib/listing-seo";
import { unitWithLeadPhotos } from "./lib/photo-look";
import { unitMakeModel } from "@workspace/agent-core";
import { getLuxuryCatalogPool, isMotorhomeUnit } from "./services/swipe-deck";
import { formatUpdated, homeFaq, homeJsonLd, renderFaqHtml } from "./lib/home-seo";
import { appRoutePolicy, appUnitIdFromPath, renderAppRouteShell, renderAppUnitShell } from "./lib/app-shell-seo";
import { decideListingRequest } from "./lib/listing-public-id";
import { prerenderFileFor } from "./lib/prerender-pages";
import { guideHtml, guidePath, guideUrls } from "./lib/tiffin-guides";
import { renderTiffinPage, TIFFIN_PATH } from "./lib/tiffin-seo";
import {
  renderLuxuryPage,
  renderLuxuryServicePage,
  renderLuxuryNotFoundPage,
  renderLuxuryLlmsTxt,
  renderLuxuryLlmsFullTxt,
  renderLuxuryMarkdown,
  luxuryBrandHubForUnit,
  LUXURY_SERVICE_PAGES,
} from "./lib/luxury-seo";
import {
  renderSitemapIndex,
  renderCoreSitemap,
  renderUnitSitemapPage,
  renderLuxuryUnitSitemap,
  renderHubSitemap,
} from "./lib/sitemap";
import { classifyHost, isLuxuryMarkdownPath, LUXURY_ORIGIN, migrationTarget, type SiteSurface } from "./lib/site-host";
import { createLiveListingCount, inventorySummaryForHost } from "./lib/home-inventory-summary";
import type { SitemapSite } from "./lib/sitemap-core-urls";
import { hubPageData, parseHubPath, renderHubDirectory, renderHubDirectoryMarkdown, renderHubPageVisual } from "./lib/inventory-hubs";
import { isShopperGuidePath, renderShopperGuide, renderShopperGuideIndex } from "./lib/shopper-guides";
import { publicSnapshotStats, publicUnitCount } from "./lib/public-snapshot";
import { listingCanonicalUrl } from "./lib/listing-seo";
import { MARKDOWN_CONTENT_TYPE, prefersMarkdown, renderHubMarkdown, renderListingMarkdown, renderNotFoundMarkdown } from "./lib/agent-markdown";
import { renderLiveLlmsTxt, withLiveInventory } from "./lib/live-inventory";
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
  "https://tiffin.matchrv.com",
  "https://luxury.matchrv.com",
  "https://newmar.matchrv.com",
]);
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    if (BROWSER_ORIGINS.has(origin) || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|matchrv\.local|dealer\.matchrv\.local|tiffin\.localhost|tiffin\.matchrv\.local|luxury\.localhost|luxury\.matchrv\.local|newmar\.localhost|newmar\.matchrv\.local)(:\d+)?$/.test(origin)) {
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
// Dedicated Luxury Concierge MCP server (strictly isolated from frozen /mcp contract).
app.all("/mcp/luxury", stampAnalyticsClientIp, matchRvLuxuryMcpNodeHandler);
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
  const hostKind = classifyHost(req.hostname);
  const origin = hostKind === "dealer" ? "https://dealer.matchrv.com" : hostKind === "tiffin" ? "https://tiffin.matchrv.com" : hostKind === "luxury" ? "https://luxury.matchrv.com" : hostKind === "newmar" ? "https://newmar.matchrv.com" : "https://matchrv.com";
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

app.get("/llms.txt", async (req: Request, res: Response) => {
  res.setHeader("Vary", "Host");
  try {
    const hostKind = classifyHost(req.hostname);
    if (hostKind === "luxury") {
      res.setHeader("Cache-Control", "public, max-age=60");
      res.type("text/plain; charset=utf-8").send(renderLuxuryLlmsTxt());
      return;
    }
    const body = await renderLiveLlmsTxt();
    if (body == null) {
      res.status(404).type("text/plain").send("llms.txt not found");
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=60");
    const guides = hostKind === "dealer" ? "" : "\n## Tiffin shopping on MatchRV\n- [Find a Tiffin](https://tiffin.matchrv.com/)\n- [Model directory](https://tiffin.matchrv.com/models)\n- [Compare Tiffin and Newmar](https://tiffin.matchrv.com/compare/tiffin-vs-newmar)\n- [Luxury motorhome shopping](https://luxury.matchrv.com/)\n- [Newmar motorhomes](https://newmar.matchrv.com/)\n";
    res.type("text/plain; charset=utf-8").send(body + guides);
  } catch (err) {
    console.error("[llms] render failed:", err);
    res.status(503).type("text/plain").send("llms.txt unavailable");
  }
});

app.get("/llms-full.txt", (req: Request, res: Response) => {
  res.setHeader("Vary", "Host");
  if (classifyHost(req.hostname) !== "luxury") {
    res.setHeader("X-Robots-Tag", "noindex");
    res.status(404).type("text/plain; charset=utf-8").send("llms-full.txt not found");
    return;
  }
  try {
    res.setHeader("Cache-Control", "public, max-age=120");
    res.type("text/plain; charset=utf-8").send(renderLuxuryLlmsFullTxt());
  } catch (err) {
    console.error("[llms-full] render failed:", err);
    res.status(503).type("text/plain").send("llms-full.txt unavailable");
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
      // Vitest mocks a Clerk session with this header. Production ignores it.
      if (process.env.VITEST && req.header("x-account-test-user")) {
        next();
        return;
      }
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
  // Saved searches and saved RVs persist on the data disk when there is no database.
  if (/^\/user\/(searches|saved|saved-ids)(\/|$)/.test(path)) return true;
  if (/^\/listings\/[^/]+\/save$/.test(path)) return true;
  if (/^\/(agent|healthz|outfitter|webmcp|listings|listing-insights|search|inquiries|swipe|out|attribution|hubs|pulse)(\/|$)/.test(path)) return true;
  if (method === "GET" && /^\/market-pulse\/(health|listings\/match)$/.test(path)) return true;
  if (method === "POST" && (path === "/funnel/events" || path === "/analytics/event" || path === "/analytics/product" || path === "/dealer-tools/quick-report" || path === "/dealer-tools/quick-report/email")) return true;
  if (method === "GET" && (path === "/dealer-tools/quick-report/status" || path.startsWith("/dealer-tools/quick-report/pdf/"))) return true;
  return false;
}

app.use("/api/luxury", luxuryRequestsRouter);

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

function requestSitemapSite(req: Request): SitemapSite {
  const kind = classifyHost(req.hostname);
  if (kind === "dealer" || kind === "tiffin" || kind === "luxury" || kind === "newmar") return kind;
  return "consumer";
}

function luxuryHost(req: Request): "luxury" | "newmar" | null {
  const kind = classifyHost(req.hostname);
  return kind === "luxury" || kind === "newmar" ? kind : null;
}

function isTiffinHost(req: Request): boolean {
  return classifyHost(req.hostname) === "tiffin";
}

function requestSearch(req: Request): string {
  return req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
}

// Resolve the legacy buyer links before the generic site split or SPA fallback.
app.get(/^\/compare-rvs(?:\/(tiffin-vs-newmar|tiffin|newmar))?\/?$/, (req, res, next) => {
  if (classifyHost(req.hostname)==="dealer") return next();
  if (!req.params[0]) { res.redirect(302, "/compare"+requestSearch(req)); return; }
  const dest = req.params[0]==="tiffin-vs-newmar" ? "/compare/tiffin-vs-newmar" : req.params[0]==="newmar" ? "/newmar" : "/";
  res.redirect(302,"https://tiffin.matchrv.com"+dest+requestSearch(req));
});
app.use((req, res, next) => {
  if (!isTiffinHost(req) || !["GET","HEAD"].includes(req.method)) return next();
  const key=guidePath(req.path);
  if (!key) return next();
  try {
    res.setHeader("Cache-Control","public, max-age=120");
    res.type("html").send(guideHtml(key));
  } catch (err) {
    console.error("[tiffin] guide unavailable",err);
    res.status(503).send("Inventory temporarily unavailable");
  }
});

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
 *   gateway (default) — the "Unlock the New Way" landing page in ../home, whose shopper buttons enter /shop and /sign-in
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
 * Live listing count for the landing page: the same screened, recommendable set that search_rvs
 * reports as eligibleUnits, which the app shows as "N live dealer RVs", so the two always agree.
 * Re-checked at most every five minutes; null (generic wording) if the check fails.
 */
const liveListingCount = createLiveListingCount(
  () => publicUnitCount() ?? 0,
  Date.now,
  5 * 60_000,
  () => console.warn("[home] live count unavailable"),
);

// Same screened count as the gateway, never a branded or dealer count.
// Register before any static/SPA fallback; .json is an infrastructure path.
app.get("/inventory-summary.json", (req, res) => {
  res.vary("Host");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const summary = inventorySummaryForHost(req.hostname, liveListingCount);
  res.status(summary.status).json({ count: summary.count });
});

/** When the inventory now being served was built (the snapshot's own builtAt), or null. */
function inventoryBuiltAt(): string | null {
  try {
    return getInventory().snapshot?.builtAt ?? null;
  } catch {
    return null;
  }
}

let homeHtml: string | null = null;
export function renderConsumerHome(count: number | null, builtAt: string | null = null): string {
  homeHtml ??= readFileSync(homeIndex, "utf8");
  const updated = formatUpdated(builtAt);
  const faq = homeFaq(updated);
  let html = homeHtml
    .replace("<!--MATCHRV_HOME_JSONLD-->", homeJsonLd(faq))
    .replace("<!--MATCHRV_HOME_FAQ-->", renderFaqHtml(faq));
  if (updated) html = html.replace("<p class=\"fresh\" data-live-updated hidden></p>", `<p class="fresh" data-live-updated>Inventory updated ${escapeHtml(updated)}. Prices and availability come from dealer websites; confirm with the dealership.</p>`);
  return count == null
    ? html
    : html.replaceAll("data-live-count>live dealer RVs<", `data-live-count>${count.toLocaleString("en-US")} live dealer RVs<`);
}

if (existsSync(homeIndex)) {
  app.use("/home-assets", express.static(resolvePath(homeDir, "assets"), { maxAge: "7d", index: false }));
}

/** The exported app shell, read once. Each route gets its own head from lib/app-shell-seo.ts. */
let buyerAppShellHtml: string | null = null;
function buyerAppShell(): string {
  buyerAppShellHtml ??= readFileSync(buyerAppIndex, "utf8");
  return buyerAppShellHtml;
}

/** Old buyer-app account URLs now land on the Clerk-backed main site. Other /app routes stay. */
const BUYER_APP_MAIN_SITE_REDIRECTS: Record<string, string> = {
  "/app/account": "/sign-in",
  "/app/saved": "/saved",
  "/app/inquiries": "/messages",
};

app.get(["/app/account", "/app/account/", "/app/saved", "/app/saved/", "/app/inquiries", "/app/inquiries/"], (req: Request, res: Response) => {
  const path = req.path.length > 1 && req.path.endsWith("/") ? req.path.slice(0, -1) : req.path;
  const dest = BUYER_APP_MAIN_SITE_REDIRECTS[path];
  res.redirect(302, `${dest}${requestSearch(req)}`);
});

if (existsSync(buyerAppIndex)) {
  app.get("/", (req: Request, res: Response, next: NextFunction) => {
    const mode = consumerHomeMode();
    if (mode === "site" || requestSite(req) !== "consumer" || isTiffinHost(req) || luxuryHost(req)) {
      next();
      return;
    }
    if (mode === "gateway" && existsSync(homeIndex)) {
      res.setHeader("Cache-Control", "no-cache");
      const snap = (() => {
        try {
          return publicSnapshotStats();
        } catch {
          return null;
        }
      })();
      res.type("html").send(renderConsumerHome(snap?.units ?? liveListingCount(), snap?.builtAt ?? inventoryBuiltAt()));
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    // Straight to /app/ — /app itself answers with a slash redirect, which would cost a second hop.
    res.redirect(302, `/app/${requestSearch(req)}`);
  });
  app.use("/app", (req: Request, res: Response, next: NextFunction) => {
    // Robots policy per app route lives in lib/app-shell-seo.ts. Unit pages decide in the handler below.
    if (appUnitIdFromPath(`/app${req.path}`) == null) {
      const robots = appRoutePolicy(`/app${req.path}`).robots;
      const entry = req.path === "/" || req.path === "";
      if (entry && !consumerHomeIsApp()) res.setHeader("X-Robots-Tag", "noindex, nofollow");
      else if (robots) res.setHeader("X-Robots-Tag", robots);
    }
    next();
  });
  // Hashed bundles never change, so they can be cached for a long time.
  app.use("/app/_expo", express.static(resolvePath(buyerAppDir, "_expo"), { maxAge: "365d", immutable: true, index: false }));
  app.use("/app/assets", express.static(resolvePath(buyerAppDir, "assets"), { maxAge: "365d", immutable: true, index: false }));
  app.use("/app", express.static(buyerAppDir, { maxAge: "1h", index: false }));
  // Client-side routes (/app, /app/rv/:id, /app/ask, …) all load the app shell.
  app.get(/^\/app(\/.*)?$/, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-cache");
    const unitId = appUnitIdFromPath(req.path);
    if (unitId != null) {
      let unit = null;
      try {
        const decision = decideListingRequest(unitId);
        unit = decision.unitId ? (getInventory().byId.get(decision.unitId) ?? null) : null;
      } catch (err) {
        console.warn("[app-seo] inventory unavailable:", err);
      }
      const { html, status } = renderAppUnitShell(buyerAppShell(), unit ? unitWithLeadPhotos(unit) : unit);
      res.status(status).type("html").send(html);
      return;
    }
    res.type("html").send(renderAppRouteShell(buyerAppShell(), req.path));
  });
}

// ── Dynamic sitemaps (must be registered BEFORE express.static so a leftover
//    public/sitemap.xml cannot shadow them) ─────────────────────────────────
app.get("/sitemap.xml", (req: Request, res: Response) => {
  try {
    res.setHeader("Vary", "Host");
    res.type("application/xml").send(renderSitemapIndex(requestSitemapSite(req)));
  } catch (err) {
    console.error("[sitemap] index failed:", err);
    res.status(503).type("text/plain").send("sitemap unavailable");
  }
});
app.get("/sitemaps/core.xml", (req: Request, res: Response) => {
  res.setHeader("Vary", "Host");
  const site=requestSitemapSite(req);
  let xml=renderCoreSitemap(site);
  if(site==="tiffin") {
    try {
      const links=guideUrls().map(url=>"<url><loc>"+escapeHtml(url)+"</loc></url>").join("\n");
      xml=xml.replace("</urlset>",links+"\n</urlset>");
    } catch { res.status(503).send("Inventory temporarily unavailable"); return; }
  }
  res.type("application/xml").send(xml);
});
app.get("/sitemaps/units-:page.xml", (req: Request, res: Response) => {
  if (requestSitemapSite(req) !== "consumer") {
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

app.get("/sitemaps/luxury-units.xml", (req: Request, res: Response) => {
  res.setHeader("Vary", "Host");
  if (requestSitemapSite(req) !== "luxury") {
    res.status(404).type("text/plain").send("sitemap page not found");
    return;
  }
  try {
    res.type("application/xml").send(renderLuxuryUnitSitemap());
  } catch (err) {
    console.error("[sitemap] luxury units failed:", err);
    res.status(503).type("text/plain").send("sitemap unavailable");
  }
});

app.get("/sitemaps/hubs.xml", (req: Request, res: Response) => {
  if (requestSitemapSite(req) !== "consumer") {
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
  const luxHost = luxuryHost(req);
  const targetId = decision.unitId ?? decode(variant ? raw.slice(0, -3) : raw);
  if (luxHost === "luxury") {
    let luxuryEntry = null;
    try {
      luxuryEntry = getLuxuryCatalogPool().byId.get(targetId) ?? null;
    } catch {
      /* fall through */
    }
    if (!luxuryEntry) {
      res.vary("Accept");
      res.redirect(301, `https://matchrv.com${req.path}${requestSearch(req)}`);
      return;
    }
    sendMarkdown(res, 200, renderListingMarkdown(luxuryEntry.unit), listingCanonicalUrl(luxuryEntry.unit.id, LUXURY_ORIGIN));
    return;
  }
  const unit = decision.unitId ? getInventory().byId.get(decision.unitId) ?? null : null;
  if (!unit) {
    sendMarkdown(res, 404, renderNotFoundMarkdown("listing"), null);
    return;
  }
  sendMarkdown(res, 200, renderListingMarkdown(unit), listingCanonicalUrl(unit.id));
});

// Clean Markdown mirrors for MatchRV Luxury pages (.md paths or Accept: text/markdown).
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    next();
    return;
  }
  const isLuxHost = classifyHost(req.hostname) === "luxury";
  const mdVariant = isLuxuryMarkdownPath(req.path) || (isLuxHost && req.path === "/index.md");
  const normalized = req.path.replace(/\/+$/, "") || "/";
  const wantsLuxMd =
    mdVariant ||
    (isLuxHost &&
      prefersMarkdown(req.get("accept")) &&
      (normalized === "/" || Object.prototype.hasOwnProperty.call(LUXURY_SERVICE_PAGES, normalized)));
  if (!wantsLuxMd) {
    if (isLuxHost && (normalized === "/" || Object.prototype.hasOwnProperty.call(LUXURY_SERVICE_PAGES, normalized))) {
      res.vary("Accept");
    }
    next();
    return;
  }
  const rendered = renderLuxuryMarkdown(req.path);
  if (!rendered) {
    sendMarkdown(res, 404, renderNotFoundMarkdown("page"), null);
    return;
  }
  res.vary("Host");
  sendMarkdown(res, 200, rendered.body, rendered.canonical);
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

// Shopper question pages: server-rendered from the inventory snapshot.
app.get(["/guides", "/guides/"], (req: Request, res: Response) => {
  if (req.path === "/guides/") {
    res.redirect(301, "/guides");
    return;
  }
  try {
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.type("html").send(renderShopperGuideIndex());
  } catch (err) {
    console.error("[guides] index render failed:", err);
    res.status(503).type("text/plain").send("temporarily unavailable");
  }
});
app.get(/^\/guides\/([a-z0-9-]+)\/?$/, (req: Request, res: Response, next: NextFunction) => {
  if (!isShopperGuidePath(req.path)) {
    next();
    return;
  }
  if (req.path.endsWith("/")) {
    res.redirect(301, req.path.slice(0, -1));
    return;
  }
  const slug = req.path.slice("/guides/".length);
  try {
    const html = renderShopperGuide(slug);
    if (!html) {
      next();
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.type("html").send(html);
  } catch (err) {
    console.error("[guides] render failed:", err);
    res.status(503).type("text/plain").send("temporarily unavailable");
  }
});

// Shopping hubs (/rvs directory and /rvs/{state}[/{type}[/under-{price}]]):
// server-rendered standalone HTML. A known hub shape with too few units is a real 404.
const HUB_NOT_FOUND =
  '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Not found | MatchRV</title><p>No listings here yet. <a href="/rvs">Browse active states</a> or <a href="/shop">shop RVs on MatchRV</a>.</p>';
app.get(/^\/rvs(\/.*)?$/, async (req: Request, res: Response) => {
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
    const html = await renderHubPageVisual(req.path, page);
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
        '  <meta name="matchrv-mode" content="snapshot">\n  </head>',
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
    "/tiffin",
    "/luxury",
  ]);
  app.get(/^\/(?!api\/).*/, async (req: Request, res: Response) => {
    const sendPage = async (html: string, status = 200) => {
      res.vary("Host");
      if (liveCountPaths.has(req.path)) res.setHeader("Cache-Control", "public, max-age=60");
      const body = await withLiveInventory(html);
      res.status(status).type("html").send(body);
    };

    const luxury = luxuryHost(req);
    const servicePath = req.path.replace(/\/+$/, "");
    if (Object.prototype.hasOwnProperty.call(LUXURY_SERVICE_PAGES, servicePath)) {
      await sendPage(renderLuxuryServicePage(indexHtml, servicePath));
      return;
    }
    if ((req.path === "/" && luxury) || (req.path === "/luxury" && requestSite(req) === "consumer" && !isTiffinHost(req))) {
      await sendPage(renderLuxuryPage(demo ? indexHtml : shellTemplate, luxury ?? "apex"));
      return;
    }
    const tiffinRoot = isTiffinHost(req) && req.path === "/";
    const prerenderedName = tiffinRoot ? "tiffin" : prerenderFileFor(req.path, requestSite(req));
    if (prerenderedName) {
      const prerenderedPath = resolvePath(webDist, "..", "prerender", `${prerenderedName}.html`);
      if (existsSync(prerenderedPath)) {
        const prerendered = readFileSync(prerenderedPath, "utf-8");
        await sendPage(tiffinRoot || req.path === TIFFIN_PATH ? renderTiffinPage(prerendered, tiffinRoot ? "/" : "/tiffin") : prerendered);
        return;
      }
    }

    // Local hosts still serve /tiffin. Production matchrv.com/tiffin 301s to the subdomain before this handler.
    if (tiffinRoot || (req.path === TIFFIN_PATH && requestSite(req) === "consumer" && !isTiffinHost(req))) {
      await sendPage(renderTiffinPage(demo ? indexHtml : shellTemplate, tiffinRoot ? "/" : "/tiffin"));
      return;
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
      if (isTiffinHost(req) || luxury) {
        let brandedUnit = false;
        try {
          if (luxury === "luxury") {
            const targetId = decision.unitId ?? unitId;
            brandedUnit = getLuxuryCatalogPool().byId.has(targetId);
          } else {
            const candidate = decision.unitId ? getInventory().byId.get(decision.unitId) : null;
            const brand = candidate ? unitMakeModel(candidate).brand : null;
            brandedUnit = Boolean(candidate && isMotorhomeUnit(candidate) && brand === (luxury === "newmar" ? "Newmar" : "Tiffin"));
          }
        } catch (err) {
          console.warn("[tiffin] listing scope unavailable:", err);
        }
        if (!brandedUnit) {
          res.redirect(301, `https://matchrv.com${req.path}${requestSearch(req)}`);
          return;
        }
      }
      let unit = null;
      if (decision.unitId) {
        try {
          unit = getInventory().byId.get(decision.unitId) ?? null;
        } catch (err) {
          console.warn("[listing-seo] inventory unavailable:", err);
        }
      }
      if (!unit && luxury === "luxury") {
        try {
          unit = getLuxuryCatalogPool().byId.get(decision.unitId ?? unitId)?.unit ?? null;
        } catch {
          /* ignore */
        }
      }
      const leadUnit = unit ? unitWithLeadPhotos(unit) : unit;
      const html = injectListingIntoShell(
        indexHtml,
        leadUnit,
        decision.unitId ?? unitId,
        luxury === "luxury"
          ? {
              origin: LUXURY_ORIGIN,
              siteName: "MatchRV Luxury",
              stripSitewideJsonLd: true,
              brandHub: leadUnit ? luxuryBrandHubForUnit(leadUnit) : null,
            }
          : undefined,
      );
      // Unknown id: still return the SPA shell (client route works) with noindex;
      // use 404 status so crawlers don't index ghosts.
      // Sold/removed: 410 Gone (page still renders with a link to its category).
      await sendPage(html, !unit ? 404 : isGoneListing(unit) ? 410 : 200);
      return;
    }

    // Missing data/document extensions (.txt, .xml, .json, .md) must 404 rather than
    // serving the 200 HTML SPA shell as a soft 404.
    if (luxury === "luxury" && /\.(txt|xml|json|md|csv|yml|yaml|rss|atom)$/i.test(req.path)) {
      res.setHeader("X-Robots-Tag", "noindex");
      res.status(404).type("text/plain; charset=utf-8").send("not found");
      return;
    }

    // On luxury.matchrv.com, any path outside the valid
    // branded client routes returns a real HTTP 404 with noindex.
    if (luxury) {
      const normalized = req.path.replace(/\/+$/, "") || "/";
      const validLuxuryClientRoute =
        normalized === "/" ||
        normalized === "/compare" ||
        /^\/(saved|searches|account|sign-in|sign-up|messages)(\/|$)/.test(normalized);
      if (!validLuxuryClientRoute) {
        res.setHeader("X-Robots-Tag", "noindex");
        await sendPage(renderLuxuryNotFoundPage(demo ? indexHtml : shellTemplate, luxury), 404);
        return;
      }
    }

    // The swipe deck is a pilot surface: keep it out of search indexes for now.
    if (req.path === "/swipe" || req.path.startsWith("/swipe/")) res.setHeader("X-Robots-Tag", "noindex, nofollow");
    await sendPage(demo ? indexHtml : shellTemplate);
  });
  console.log(`[startup] serving built web app from ${webDist}${demo ? " (snapshot mode)" : ""}`);
}

export default app;


