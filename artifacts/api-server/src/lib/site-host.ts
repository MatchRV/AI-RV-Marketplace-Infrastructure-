/**
 * Hostname split for the one MatchRV server.
 *
 * matchrv.com is the consumer marketplace. dealer.matchrv.com is the dealer
 * site. Both are this process. /api/*, /mcp, /.well-known/*, and /ops/* are
 * not pages: they never redirect, on either host.
 *
 * Cross-host 301s run only for the public production names. Localhost and
 * *.local serve whichever page you asked for so development does not bounce
 * to production.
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

/** Served on both hosts. Each host canonicalizes to itself. */
const SHARED_PATHS = new Set(["/about", "/contact", "/privacy", "/terms"]);

/** Old dealer URLs that should land on one dealer path, in a single hop. */
const DEALER_ALIASES: Record<string, string> = {
  "/advertising": "/visibility-solution",
  "/dealer-login": "/dealers/login",
  "/dealers/ai": "/for-dealers",
};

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

/** Public names that should 301 migrated pages. Preview hosts do not. */
export function crossHostRedirectsEnabled(hostname: string): boolean {
  const host = stripHostname(hostname);
  return host === "matchrv.com" || host === "www.matchrv.com" || host === "dealer.matchrv.com" || host === "tiffin.matchrv.com" || host === "luxury.matchrv.com" || host === "newmar.matchrv.com";
}

export function normalizePath(path: string): string {
  if (!path || path === "/") return "/";
  const noSlash = path.length > 1 && path.endsWith("/") ? path.replace(/\/+$/, "") : path;
  return noSlash.startsWith("/") ? noSlash : `/${noSlash}`;
}

/** Infrastructure and files. Never a marketing redirect. */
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

export type PathOwner = "consumer" | "dealer" | "shared" | "both-home";

export function pathOwner(path: string): PathOwner {
  const p = normalizePath(path);
  if (p === "/") return "both-home";
  if (DEALER_ALIASES[p]) return "dealer";
  if (SHARED_PATHS.has(p)) return "shared";
  if (DEALER_PATHS.has(p)) return "dealer";
  return "consumer";
}

/**
 * Absolute or same-host Location for a 301, or null when this request should
 * be served. `search` includes the leading "?" when present.
 */
export function migrationTarget(hostname: string, path: string, search = ""): string | null {
  if (!crossHostRedirectsEnabled(hostname)) return null;
  if (isInfraPath(path)) return null;
  const kind = classifyHost(hostname);
  const normalized = normalizePath(path);
  const alias = DEALER_ALIASES[normalized];
  const destPath = alias ?? normalized;
  const owner = pathOwner(destPath);
  const q = search && !search.startsWith("?") ? `?${search}` : search;

  if (isLuxuryMarkdownPath(normalized)) return kind === "luxury" ? null : LUXURY_ORIGIN + normalized + q;
  if ((LUXURY_SERVICE_PATHS as readonly string[]).includes(normalized)) return kind === "luxury" ? null : LUXURY_ORIGIN + normalized + q;

  // The Tiffin shopper lives at the subdomain root. The old /tiffin path
  // keeps its query so ?view=swipe still opens the swipe deck.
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
    if (owner === "dealer") return `${DEALER_ORIGIN}${destPath}${q}`;
    if (kind === "newmar" || isKnownConsumerPath(destPath)) return `${CONSUMER_ORIGIN}${destPath}${q}`;
    // Keep unknown paths on the branded host so the server answers with a real 404 instead of a 301 -> 200 soft 404.
    return null;
  }
  if (kind === "tiffin") {
    // Listing pages stay long enough for the inquiry form. The listing handler
    // sends non-Tiffin units to matchrv.com. Compare is guest-local and stays here.
    if (normalized === "/" || normalized === "/compare" || normalized.startsWith("/listing/")) return null;
    // Sign-in and the account pages stay on this host so a pending save is not lost on a cross-host redirect.
    if (
      normalized === "/saved" || normalized === "/searches" || normalized === "/account" ||
      normalized === "/sign-in" || normalized.startsWith("/sign-in/") ||
      normalized === "/sign-up" || normalized.startsWith("/sign-up/")
    ) return null;
    if (owner === "dealer") return `${DEALER_ORIGIN}${destPath}${q}`;
    return `${CONSUMER_ORIGIN}${destPath}${q}`;
  }

  if (owner === "both-home" || owner === "shared") {
    if (alias && kind !== "dealer") return `${DEALER_ORIGIN}${destPath}${q}`;
    if (alias && kind === "dealer") return `${destPath}${q}`;
    return null;
  }
  if (owner === "dealer" && kind !== "dealer") return `${DEALER_ORIGIN}${destPath}${q}`;
  if (owner === "consumer" && kind === "dealer") return `${CONSUMER_ORIGIN}${destPath}${q}`;
  return null;
}

export function siteSurfaceFromHost(hostname: string): SiteSurface {
  return classifyHost(hostname) === "dealer" ? "dealer" : "consumer";
}

