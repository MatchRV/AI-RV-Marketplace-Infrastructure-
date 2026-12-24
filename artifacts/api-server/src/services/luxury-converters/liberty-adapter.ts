/**
 * Liberty Coach (https://libertycoach.com/) inventory ingestion adapter.
 *
 * Parses public WordPress listings from `/available-coach/new-liberty-coaches/`
 * and `/available-coach/used-coaches/`.
 * - Honors `robots.txt` Disallow & Crawl-delay rules.
 * - Excludes `Sold`, `Sale Pending`, `Pending`, `In Production`, `Under Construction`,
 *   `Reserved`, and `Delivered` coaches.
 * - Never invents missing prices, mileage, or specifications.
 * - Emits `structureWarnings` if index markup changes and fails closed.
 */
import {
  ConverterHttpClient,
  isPathAllowedByRobots,
  parseRobotsTxt,
} from "./http-client";
import {
  absolutizeAllowedUrl,
  classifyAndDedupeImages,
  extractCommonCoachFeatures,
  extractMileage,
  extractPrevostChassis,
  extractPriceUsd,
  extractSlideCount,
  extractValidModelYear,
  stripTags,
} from "./parse-utils";
import type {
  ConverterAvailabilityStatus,
  ConverterFetchOptions,
  ConverterInventoryAdapter,
  ConverterSyncResult,
  NormalizedConverterCoach,
} from "./types";

const BASE_ORIGIN = "https://libertycoach.com";
const ALLOWED_HOSTS = ["libertycoach.com", "www.libertycoach.com"] as const;
const INDEX_PATHS: Array<{ path: string; condition: "new" | "used" }> = [
  { path: "/available-coach/new-liberty-coaches/", condition: "new" },
  { path: "/available-coach/used-coaches/", condition: "used" },
];

export interface LibertyIndexCard {
  url: string;
  title: string;
  badgeText: string;
  availability: ConverterAvailabilityStatus;
  condition: "new" | "used";
  buildNumber: string | null;
}

export function parseLibertyStatus(raw: string): ConverterAvailabilityStatus {
  const t = raw.replace(/\s+/g, " ").trim().toUpperCase();
  if (/\bSOLD\b/.test(t)) return "sold";
  if (/\bSALE\s+PENDING\b|\bPENDING\b|\bRESERVED\b|\bUNDER\s+CONTRACT\b|\bDEPOSIT\b/.test(t)) return "reserved";
  if (/\bDELIVERED\b/.test(t)) return "delivered";
  if (/\bIN\s+PRODUCTION\b|\bUNDER\s+CONSTRUCTION\b|\bCOMING\s+SOON\b|\bFUTURE\b/.test(t)) return "in_production";
  if (/\b(AVAILABLE|JUST\s+LISTED|JUST\s+ARRIVED|FEATURED|NEW|PRE[\s-]*OWNED|FOR\s+SALE|PRICE\s+REDUCED)\b/.test(t)) {
    return "available";
  }
  return "unknown";
}

function extractLibertyBuildNumber(text: string, url: string): string | null {
  const fromHash = /#\s*(\d{3,4}(?:[-_ ]?[A-Za-z])?)\b/.exec(text);
  if (fromHash) return fromHash[1].replace(/\s+/g, "").toUpperCase();
  const fromSlug = /\/coach\/(?:19|20)\d{2}-elegant-lady-(\d{3,4}(?:-[a-z])?)\/?/i.exec(url);
  if (fromSlug) return fromSlug[1].toUpperCase();
  const fromAltSlug = /\/coach\/[^/]*?-(\d{3,4}(?:-[a-z])?)\/?$/i.exec(url);
  if (fromAltSlug) return fromAltSlug[1].toUpperCase();
  return null;
}

function normalizeLibertyWpImage(raw: string): string | null {
  const noQuery = raw.split("?")[0];
  const full = noQuery.replace(/-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))$/i, "$1");
  return absolutizeAllowedUrl(full, BASE_ORIGIN, ALLOWED_HOSTS, "libertycoach.com");
}

/** Parse Liberty Coach index cards (excluding `.ads-container` promo banners). */
export function parseLibertyIndexHtml(
  html: string,
  defaultCondition: "new" | "used",
): { cards: LibertyIndexCard[]; structureWarnings: string[] } {
  const warnings: string[] = [];
  const cards: LibertyIndexCard[] = [];
  const seenUrls = new Set<string>();

  // Strip promo ads block so banner links aren't duplicated as primary cards with missing badges.
  const withoutAds = html.replace(/<div[^>]*class="[^"]*\bads-container\b[^"]*"[\s\S]*?<\/div>\s*<\/div>/gi, " ");
  const itemMatches = [...withoutAds.matchAll(/<div[^>]*class="[^"]*\bitem\b[^"]*"[^>]*>/gi)];
  if (itemMatches.length === 0) {
    warnings.push(`No .item coach cards found on Liberty ${defaultCondition} index page; markup may have changed.`);
    return { cards, structureWarnings: warnings };
  }

  for (let i = 0; i < itemMatches.length; i++) {
    const start = itemMatches[i].index ?? 0;
    const end = i + 1 < itemMatches.length ? (itemMatches[i + 1].index ?? withoutAds.length) : Math.min(withoutAds.length, start + 6000);
    const chunk = withoutAds.slice(start, end);
    const hrefMatch = /<a[^>]+href="(https?:\/\/(?:www\.)?libertycoach\.com\/coach\/[^"#?]+|\/coach\/[^"#?]+)"/i.exec(chunk);
    if (!hrefMatch) continue;
    const url = absolutizeAllowedUrl(hrefMatch[1], BASE_ORIGIN, ALLOWED_HOSTS, "libertycoach.com");
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);

    const badgeMatch = /<div[^>]*class="[^"]*\bclassname\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(chunk);
    const badgeText = badgeMatch ? stripTags(badgeMatch[1]) : "";
    const altMatch = /alt="([^"]+)"/i.exec(chunk);
    const headingMatch = /<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/i.exec(chunk);
    const title =
      (headingMatch ? stripTags(headingMatch[1]) : "") ||
      (altMatch ? stripTags(altMatch[1]) : "") ||
      url.split("/").filter(Boolean).pop()?.replace(/-/g, " ") ||
      "Liberty Coach Elegant Lady";

    const availability = badgeText ? parseLibertyStatus(badgeText) : "available";
    cards.push({
      url,
      title,
      badgeText: badgeText || (availability === "available" ? "AVAILABLE" : availability.toUpperCase()),
      availability,
      condition: defaultCondition,
      buildNumber: extractLibertyBuildNumber(`${title} ${stripTags(chunk).slice(0, 200)}`, url),
    });
  }

  return { cards, structureWarnings: warnings };
}

/** Parse one Liberty Coach detail page into a normalized coach record. */
export function parseLibertyDetailHtml(
  html: string,
  card: LibertyIndexCard,
  verifiedAtIso: string,
): NormalizedConverterCoach {
  const fullText = stripTags(html);
  const titleMatch = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const rawTitle = titleMatch ? stripTags(titleMatch[1]).replace(/\s*\|\s*.*$/, "").replace(/\s*-\s*Custom Luxury Motorcoach.*$/i, "").trim() : card.title;
  const title = rawTitle || card.title;
  const quarantineReasons: string[] = [];

  // Re-verify explicit status inside the detail header/title.
  const headerSlice = `${title} ${fullText.slice(0, 900)}`;
  let availability = card.availability;
  const detailBadge = /<div[^>]*class="[^"]*\bclassname\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(html);
  if (detailBadge) {
    const parsed = parseLibertyStatus(stripTags(detailBadge[1]));
    if (parsed !== "unknown") availability = parsed;
  }
  if (/\s[-–]\s*sold\b|\bthis\s+coach\s+is\s+sold\b|\bsale\s+pending\b/i.test(headerSlice)) {
    availability = "sold";
  } else if (/\bin\s+production\b|\bunder\s+construction\b/i.test(title)) {
    availability = "in_production";
  }
  if (availability !== "available") {
    quarantineReasons.push(`availability_${availability}`);
  }

  const buildNumber = extractLibertyBuildNumber(`${title} ${card.title}`, card.url) ?? card.buildNumber ?? "UNKNOWN";
  const conversionYear = extractValidModelYear(`${title} ${card.url}`) ?? extractValidModelYear(fullText.slice(0, 800));
  if (!conversionYear) quarantineReasons.push("missing_model_year");

  const isPreOwned = card.condition === "used" || /\bpre[\s-]*owned\b|\bused\b/i.test(fullText.slice(0, 1200));
  const chassisPlatform = extractPrevostChassis(`${title} ${fullText.slice(0, 3000)}`);
  const slideouts = extractSlideCount(`${title} ${fullText.slice(0, 2500)}`);
  const { priceUsd, priceOnRequest } = extractPriceUsd(fullText, 100_000);
  const mileage = extractMileage(fullText);
  const features = extractCommonCoachFeatures(fullText);

  const inIllinois = /\bnorth\s+chicago\b/i.test(fullText) && !/\bstuart,?\s*fl\b/i.test(fullText);
  const locationCity = inIllinois ? "North Chicago" : "Stuart";
  const locationState = inIllinois ? "IL" : "FL";

  const rawImgs: string[] = [];
  for (const m of html.matchAll(/(?:href|data-src|src)="(https?:\/\/(?:www\.)?libertycoach\.com\/wp-content\/uploads\/[^"]+\.(?:jpe?g|png|webp)(?:\?[^"]*)?)"/gi)) {
    const abs = normalizeLibertyWpImage(m[1]);
    if (abs) rawImgs.push(abs);
  }
  const { exteriorImages, interiorImages, floorplanImages } = classifyAndDedupeImages(
    rawImgs,
    /\/images\/share\/default|kb-banner|logon\.png|select-bg/i,
  );
  if (exteriorImages.length === 0) {
    quarantineReasons.push(
      floorplanImages.length > 0 && interiorImages.length === 0 ? "floorplan_only" : "no_usable_exterior_photo",
    );
  }

  return {
    sourceId: "liberty",
    sourceName: "Liberty Coach",
    conversionBuilder: "Liberty Coach",
    buildNumber,
    title: /liberty/i.test(title) ? title : `Liberty Coach ${title}`,
    condition: isPreOwned ? "used" : "new",
    conversionYear: conversionYear ?? new Date(verifiedAtIso).getUTCFullYear(),
    chassisYear: null,
    chassisPlatform,
    slideouts,
    priceUsd,
    priceOnRequest,
    mileage,
    availability,
    locationCity,
    locationState,
    dealerName: "Liberty Coach",
    dealerDomain: "libertycoach.com",
    originalListingUrl: card.url,
    exteriorImages,
    interiorImages,
    floorplanImages,
    allImages: [...exteriorImages, ...interiorImages, ...floorplanImages],
    vin: null,
    features,
    description: null,
    lastVerifiedAt: verifiedAtIso,
    quarantineReasons,
  };
}

export const libertyCoachAdapter: ConverterInventoryAdapter = {
  sourceId: "liberty",
  sourceName: "Liberty Coach",
  baseOrigin: BASE_ORIGIN,
  allowedHosts: ALLOWED_HOSTS,

  async sync(opts: ConverterFetchOptions = {}): Promise<ConverterSyncResult> {
    const syncedAt = (opts.now ?? new Date()).toISOString();
    const maxDetails = Math.max(1, Math.min(35, opts.maxDetailPages ?? 25));
    const client = new ConverterHttpClient(ALLOWED_HOSTS, {
      fetchImpl: opts.fetchImpl,
      dnsResolver: opts.dnsResolver,
      minDelayMs: opts.minDelayMs ?? 1200,
    });
    const result: ConverterSyncResult = {
      sourceId: "liberty",
      sourceName: "Liberty Coach",
      syncedAt,
      robotsAllowed: false,
      robotsNote: "",
      discoveredCount: 0,
      availableCount: 0,
      soldOrSkippedCount: 0,
      quarantinedCount: 0,
      coaches: [],
      quarantined: [],
      structureWarnings: [],
      errors: [],
    };

    try {
      const robotsRes = await client.fetchText(`${BASE_ORIGIN}/robots.txt`, 0);
      const rules = robotsRes.ok ? parseRobotsTxt(robotsRes.text) : { disallow: [], allow: [], crawlDelayMs: 1200 };
      const disallowed = INDEX_PATHS.some((p) => !isPathAllowedByRobots(rules, p.path));
      if (disallowed) {
        result.robotsNote = "Disallowed by robots.txt for /available-coach/";
        return result;
      }
      result.robotsAllowed = true;
      result.robotsNote = robotsRes.ok
        ? `Allowed by robots.txt (crawl-delay ${rules.crawlDelayMs}ms)`
        : `robots.txt returned HTTP ${robotsRes.status}; proceeding conservatively`;

      const seenUrls = new Set<string>();
      const allCards: LibertyIndexCard[] = [];
      for (const idx of INDEX_PATHS) {
        const res = await client.fetchText(`${BASE_ORIGIN}${idx.path}`, rules.crawlDelayMs);
        if (!res.ok) {
          result.errors.push(`Index fetch failed for ${idx.path} with HTTP ${res.status}`);
          continue;
        }
        const parsed = parseLibertyIndexHtml(res.text, idx.condition);
        result.structureWarnings.push(...parsed.structureWarnings);
        for (const c of parsed.cards) {
          if (seenUrls.has(c.url)) continue;
          seenUrls.add(c.url);
          allCards.push(c);
        }
      }

      result.discoveredCount = allCards.length;
      const availableCards = allCards.filter((c) => c.availability === "available");
      result.soldOrSkippedCount = allCards.length - availableCards.length;

      for (const card of availableCards.slice(0, maxDetails)) {
        const pathOnly = new URL(card.url).pathname;
        if (!isPathAllowedByRobots(rules, pathOnly)) {
          result.quarantined.push({ buildNumber: card.buildNumber ?? "UNKNOWN", url: card.url, reasons: ["disallowed_by_robots"] });
          continue;
        }
        try {
          const detailRes = await client.fetchText(card.url, rules.crawlDelayMs);
          if (!detailRes.ok) {
            result.quarantined.push({ buildNumber: card.buildNumber ?? "UNKNOWN", url: card.url, reasons: [`detail_http_${detailRes.status}`] });
            continue;
          }
          const coach = parseLibertyDetailHtml(detailRes.text, card, syncedAt);
          if (coach.quarantineReasons.length > 0) {
            result.quarantined.push({ buildNumber: coach.buildNumber, url: coach.originalListingUrl, reasons: coach.quarantineReasons });
          } else {
            result.coaches.push(coach);
          }
        } catch (err) {
          result.errors.push(`Detail error for ${card.buildNumber ?? card.url}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      result.availableCount = result.coaches.length;
      result.quarantinedCount = result.quarantined.length;
      return result;
    } catch (err) {
      result.errors.push(err instanceof Error ? err.message : String(err));
      return result;
    }
  },
};
