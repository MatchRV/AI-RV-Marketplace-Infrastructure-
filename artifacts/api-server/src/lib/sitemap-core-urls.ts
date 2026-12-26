/**
 * Indexable HTML pages, split by host.
 *
 * A URL belongs here when that host returns HTTP 200, the page is meant to
 * be indexed, and the server-rendered HTML has a title, description, and a
 * canonical on the same host. Unit pages (/listing/{id}) and state hubs stay
 * on the consumer sitemap only. They are the public inventory URLs.
 *
 * Dealer marketing pages are listed on https://dealer.matchrv.com only.
 * Shared company pages (about, contact, terms, privacy) are listed on both
 * hosts, each canonical to itself.
 *
 * Leave out account, admin, login, saved, messages, alerts, searches,
 * sign-in, and dealer dashboards. Leave out pages marked noindex (such as
 * /swipe) and demo-only reports (/browse). Redirects stay redirects:
 * advertise the destination, not the old path.
 */
import { CONSUMER_ORIGIN, DEALER_ORIGIN, TIFFIN_ORIGIN, LUXURY_ORIGIN, NEWMAR_ORIGIN, LUXURY_SERVICE_PATHS, type SiteSurface } from "./site-host";

const CONSUMER_PATHS = [
  "/",
  "/shop",
  "/rvs-for-sale",
  "/travel-trailers-for-sale",
  "/fifth-wheels-for-sale",
  "/class-a-rvs-for-sale",
  "/class-b-rvs-for-sale",
  "/class-c-rvs-for-sale",
  "/toy-haulers-for-sale",
  "/mcp-setup",
  "/mcp-docs",
  "/about",
  "/contact",
  "/terms",
  "/privacy",
  "/tow-guide",
  "/answers",
  "/outfitter",
  "/match",
  "/find-the-right-rv-for-your-tow-vehicle",
  "/guides",
  "/guides/best-rvs-for-full-time-living",
  "/guides/rv-cost-guide",
  "/guides/tow-vehicle-guide",
  "/guides/travel-trailer-vs-fifth-wheel",
  "/guides/best-travel-trailers-under-30000",
  "/guides/best-travel-trailers-under-20000",
  "/guides/what-can-a-toyota-tacoma-tow",
  "/guides/what-can-a-ford-f-150-tow",
  "/guides/what-can-a-half-ton-truck-tow",
  "/guides/class-a-vs-fifth-wheel-full-time",
  "/guides/class-b-vs-class-c",
  "/guides/best-bunkhouse-travel-trailers-for-families",
  "/guides/best-rvs-for-couples",
  "/guides/how-much-does-an-rv-cost",
  "/guides/what-to-ask-an-rv-dealer-before-you-buy",
  "/rv-financing",
  "/rv-financing/what-credit-score-do-you-need-to-buy-an-rv",
  "/rv-financing/bad-credit-rv-financing",
  "/rv-financing/rv-loan-calculator",
  "/rv-financing/find-rvs-by-monthly-payment",
  "/rv-financing/rv-pre-approval-before-shopping",
  "/rv-financing/used-rv-financing",
];

const DEALER_PATHS = [
  "/",
  "/visibility-report",
  "/for-dealers",
  "/visibility-solution",
  "/lotai",
  "/book",
  "/about",
  "/contact",
  "/terms",
  "/privacy",
  "/dealer-tools",
  "/dealers/chatgpt-advertising",
];

function abs(origin: string, paths: string[]): string[] {
  return paths.map((path) => (path === "/" ? `${origin}/` : `${origin}${path}`));
}

export const CONSUMER_CORE_URLS: string[] = abs(CONSUMER_ORIGIN, CONSUMER_PATHS);
export const DEALER_CORE_URLS: string[] = abs(DEALER_ORIGIN, DEALER_PATHS);
/** The subdomain sitemap lists only the Tiffin shopper. Other MatchRV pages 301 to matchrv.com. */
export const TIFFIN_CORE_URLS: string[] = [`${TIFFIN_ORIGIN}/`];

/** Consumer core. Existing callers that render "the" core sitemap get the shopper site. */
export const CORE_SITEMAP_URLS: string[] = CONSUMER_CORE_URLS;

export type SitemapSite = SiteSurface | "tiffin" | "luxury" | "newmar";

export function coreUrlsFor(site: SitemapSite): string[] {
  if (site === "dealer") return DEALER_CORE_URLS;
  if (site === "tiffin") return TIFFIN_CORE_URLS;
  if (site === "luxury") return abs(LUXURY_ORIGIN, ["/", ...LUXURY_SERVICE_PATHS]);
  if (site === "newmar") return [`${NEWMAR_ORIGIN}/`];
  return CONSUMER_CORE_URLS;
}


