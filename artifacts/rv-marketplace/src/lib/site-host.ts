/**
 * Browser twin of artifacts/api-server/src/lib/site-host.ts.
 * Keep the path lists and redirect rules the same. The server is what
 * crawlers follow; this module only steers client-side navigations and
 * which chrome a page renders.
 */

export const CONSUMER_ORIGIN = "https://matchrv.com";
export const DEALER_ORIGIN = "https://dealer.matchrv.com";
export const TIFFIN_ORIGIN = "https://tiffin.matchrv.com";
export const LUXURY_ORIGIN = "https://luxury.matchrv.com";
export const LUXURY_SERVICE_PATHS = [
  "/factory-order",
  "/private-collection",
  "/seller-application",
  "/luxury-registry",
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
  "/luxury-guides",
  "/luxury-guides/prevost-conversion-comparison",
  "/luxury-guides/marathon-vs-liberty-vs-millennium",
  "/luxury-guides/luxury-motorcoach-ownership-costs",
  "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
] as const;
export const NEWMAR_ORIGIN = "https://newmar.matchrv.com";
export const OUTFITTER_PROMPT_KEY = "matchrv-outfitter-prompt";

export type HostKind = "consumer" | "dealer" | "tiffin" | "luxury" | "newmar" | "local";
export type SiteSurface = "consumer" | "dealer";

const DEALER_PATHS = new Set([
  "/visibility-report",
  "/visibility-solution",
  "/lotai",
  "/for-dealers",
  "/book",
  "/dealer-tools",
  "/dealer-visibility",
  "/dealers",
  "/dealers/login",
  "/dealers/chatgpt-advertising",
]);

const SHARED_PATHS = new Set(["/about", "/contact", "/privacy", "/terms"]);

const DEALER_ALIASES: Record<string, string> = {
  "/advertising": "/visibility-solution",
  "/dealer-login": "/dealers/login",
  "/dealers/ai": "/for-dealers",
};

let prerenderSite: SiteSurface | null = null;

/** Prerender sets this before rendering a page. Tests leave it unset. */
export function setPrerenderSite(site: SiteSurface | null): void {
  prerenderSite = site;
}

export function stripHostname(hostname: string): string {
  return hostname.split(":")[0].toLowerCase().replace(/\.$/, "");
}

export function classifyHost(hostname: string): HostKind {
  const host = stripHostname(hostname);
  if (host === "dealer.matchrv.com" || host === "dealer.localhost" || host === "dealer.matchrv.local") return "dealer";
  if (host === "tiffin.matchrv.com" || host === "tiffin.localhost" || host === "tiffin.matchrv.local") return "tiffin";
  if (host === "luxury.matchrv.com" || host === "luxury.localhost" || host === "luxury.matchrv.local") return "luxury";
  if (host === "newmar.matchrv.com" || host === "newmar.localhost" || host === "newmar.matchrv.local") return "newmar";
  if (host === "matchrv.com" || host === "www.matchrv.com" || host === "matchrv.local") return "consumer";
  return "local";
}

export function crossHostRedirectsEnabled(hostname: string): boolean {
  const host = stripHostname(hostname);
  return host === "matchrv.com" || host === "www.matchrv.com" || host === "dealer.matchrv.com" || host === "tiffin.matchrv.com" || host === "luxury.matchrv.com" || host === "newmar.matchrv.com";
}

/** Tiffin Ritual stays on `/` when this page is the subdomain. Local `/tiffin` keeps the old path. */
export function tiffinBasePath(hostname = typeof window !== "undefined" ? window.location.hostname : ""): "/" | "/tiffin" {
  return classifyHost(hostname) === "tiffin" ? "/" : "/tiffin";
}

export function normalizePath(path: string): string {
  if (!path || path === "/") return "/";
  const noQuery = path.split("?")[0].split("#")[0];
  const noSlash = noQuery.length > 1 && noQuery.endsWith("/") ? noQuery.replace(/\/+$/, "") : noQuery;
  return noSlash.startsWith("/") ? noSlash : `/${noSlash}`;
}

export function isInfraPath(path: string): boolean {
  const p = normalizePath(path);
  if (p === "/mcp" || p.startsWith("/mcp/")) return true;
  if (p === "/api" || p.startsWith("/api/")) return true;
  if (p.startsWith("/.well-known/") || p.startsWith("/ops/") || p === "/ops") return true;
  if (p === "/sitemap.xml" || p.startsWith("/sitemaps/")) return true;
  if (p === "/robots.txt" || p === "/llms.txt" || p === "/llms-full.txt") return true;
  if (p.startsWith("/assets/") || p.startsWith("/images/") || p.startsWith("/videos/") || p.startsWith("/fonts/") || p.startsWith("/visibility/")) return true;
  return /\.(css|js|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|mp4|webm|json|txt|xml)$/i.test(p);
}

const KNOWN_CONSUMER_EXACT = new Set([
  "/about",
  "/about-us",
  "/contact",
  "/privacy",
  "/terms",
  "/terms-and-conditions",
  "/tow-guide",
  "/tow-match",
  "/buyer-guides",
  "/mcp-setup",
  "/mcp-docs",
  "/answers",
  "/outfitter",
  "/match",
  "/match-report",
  "/find-the-right-rv-for-your-tow-vehicle",
  "/rvs-for-sale",
  "/travel-trailers-for-sale",
  "/fifth-wheels-for-sale",
  "/class-a-rvs-for-sale",
  "/class-b-rvs-for-sale",
  "/class-c-rvs-for-sale",
  "/toy-haulers-for-sale",
  "/rv-dealers",
  "/sell",
  "/finance",
  "/campgrounds",
  "/pricing",
  "/dealers",
  "/discover",
  "/fleet",
  "/ar",
  "/alerts",
  "/admin",
]);

function isKnownConsumerPath(path: string): boolean {
  if (KNOWN_CONSUMER_EXACT.has(path)) return true;
  return /^\/(rvs|guides|rv-financing|rv|app|browse|trips)(\/|$)/.test(path) || path === "/rvs.md";
}

export function isLuxuryMarkdownPath(path: string): boolean {
  const normalized = normalizePath(path);
  if (!normalized.endsWith(".md")) return false;
  const stem = normalized.slice(0, -3);
  return (LUXURY_SERVICE_PATHS as readonly string[]).includes(stem);
}

export function migrationTarget(hostname: string, path: string, search = ""): string | null {
  if (!crossHostRedirectsEnabled(hostname)) return null;
  if (isInfraPath(path)) return null;
  const kind = classifyHost(hostname);
  const normalized = normalizePath(path);
  const alias = DEALER_ALIASES[normalized];
  const destPath = alias ?? normalized;
  const shared = SHARED_PATHS.has(destPath);
  const dealer = Boolean(DEALER_ALIASES[normalized] || DEALER_PATHS.has(destPath) || alias);
  const home = destPath === "/";
  const q = search && !search.startsWith("?") ? `?${search}` : search;

  if (isLuxuryMarkdownPath(normalized)) return kind === "luxury" ? null : LUXURY_ORIGIN + normalized + q;
  if ((LUXURY_SERVICE_PATHS as readonly string[]).includes(normalized)) return kind === "luxury" ? null : LUXURY_ORIGIN + normalized + q;
  if (normalized === "/tiffin") {
    if (kind === "tiffin") return `/${q}`;
    return `${TIFFIN_ORIGIN}/${q}`;
  }
  // Keep the branded search and guest comparison cart on the same origin.
  if (kind === "luxury" || kind === "newmar") {
    if (normalized === "/luxury" || normalized === "/shop") return `/${q}`;
    if (kind === "luxury" && normalized === "/guides") return `/luxury-guides${q}`;
    if (normalized === "/swipe") {
      const params = new URLSearchParams(q);
      params.set("view", "swipe");
      return `/?${params.toString()}`;
    }
    if (normalized === "/" || (kind === "luxury" && normalized === "/index.md") || normalized === "/compare" || normalized.startsWith("/listing/")) return null;
    if (/^\/(saved|searches|account|sign-in|sign-up|messages)(\/|$)/.test(normalized)) return null;
    if (dealer) return `${DEALER_ORIGIN}${destPath}${q}`;
    if (kind === "newmar" || isKnownConsumerPath(destPath)) return `${CONSUMER_ORIGIN}${destPath}${q}`;
    return null;
  }
  if (kind === "tiffin") {
    if (home || destPath === "/compare" || destPath.startsWith("/listing/")) return null;
    if (
      destPath === "/saved" || destPath === "/searches" || destPath === "/account" ||
      destPath === "/sign-in" || destPath.startsWith("/sign-in/") ||
      destPath === "/sign-up" || destPath.startsWith("/sign-up/")
    ) return null;
    if (dealer) return `${DEALER_ORIGIN}${destPath}${q}`;
    return `${CONSUMER_ORIGIN}${destPath}${q}`;
  }

  if (home || shared) {
    if (alias && kind !== "dealer") return `${DEALER_ORIGIN}${destPath}${q}`;
    if (alias && kind === "dealer") return `${destPath}${q}`;
    return null;
  }
  if (dealer && kind !== "dealer") return `${DEALER_ORIGIN}${destPath}${q}`;
  if (!dealer && kind === "dealer") return `${CONSUMER_ORIGIN}${destPath}${q}`;
  return null;
}

/** Dealer chrome when the prerender or the hostname says so. Node tests default to dealer so existing dealer pages keep their shell. */
export function currentSite(): SiteSurface {
  if (prerenderSite) return prerenderSite;
  if (typeof window !== "undefined" && window.location?.hostname) {
    return classifyHost(window.location.hostname) === "dealer" ? "dealer" : "consumer";
  }
  return "dealer";
}

export function currentOrigin(): string {
  if (typeof window !== "undefined" && window.location?.hostname && classifyHost(window.location.hostname) === "tiffin") {
    return TIFFIN_ORIGIN;
  }
  const kind = typeof window !== "undefined" ? classifyHost(window.location.hostname) : "local";
  if (kind === "luxury") return LUXURY_ORIGIN;
  if (kind === "newmar") return NEWMAR_ORIGIN;
  return currentSite() === "dealer" ? DEALER_ORIGIN : CONSUMER_ORIGIN;
}

export function siteSurface(): SiteSurface {
  if (typeof window !== "undefined" && window.location?.hostname) {
    return classifyHost(window.location.hostname) === "dealer" ? "dealer" : "consumer";
  }
  return currentSite();
}

