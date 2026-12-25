/**
 * Featherlite Coaches (https://featherlitecoaches.com/) inventory adapter.
 *
 * Parses public WordPress inventory at `/inventory/` (and `/inventory/page/2/` when linked).
 * - Honors `robots.txt` Disallow & Crawl-delay rules.
 * - Admits ONLY `NEW`, `USED`, `PRE-OWNED`, or `AVAILABLE` Prevost/Vogue motorcoaches.
 * - Strictly excludes `SOLD`, `PENDING`, `IN PRODUCTION`, trailers, and stackers.
 * - Unwraps `timthumb.php?src=` image URLs to original `/wp-content/uploads/` assets.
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

const BASE_ORIGIN = "https://featherlitecoaches.com";
const ALLOWED_HOSTS = ["featherlitecoaches.com", "www.featherlitecoaches.com"] as const;

export interface FeatherliteIndexCard {
  url: string;
  label: string;
  availability: ConverterAvailabilityStatus;
  condition: "new" | "used";
  buildNumber: string | null;
}

function extractFeatherliteBuild(text: string, url: string): string | null {
  const hash = /#\s*(\d{3,5})\b/.exec(text);
  if (hash) return hash[1];
  const slug = /(?:_|-)(\d{4})\b/.exec(url);
  return slug ? slug[1] : null;
}

function unwrapFeatherliteImg(raw: string): string | null {
  let candidate = raw.trim();
  const tim = /timthumb\.php\?[^"']*?src=([^&"']+)/i.exec(candidate);
  if (tim) {
    try {
      candidate = decodeURIComponent(tim[1]);
    } catch {
      return null;
    }
  }
  const full = candidate.split("?")[0].replace(/-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))$/i, "$1");
  return absolutizeAllowedUrl(full, BASE_ORIGIN, ALLOWED_HOSTS, "featherlitecoaches.com");
}

/** Parse Featherlite Coaches `/inventory/` card labels and links. */
export function parseFeatherliteIndexHtml(html: string): {
  cards: FeatherliteIndexCard[];
  nextPagePath: string | null;
  structureWarnings: string[];
} {
  const warnings: string[] = [];
  const cards: FeatherliteIndexCard[] = [];
  const seenUrls = new Set<string>();

  const matches = [...html.matchAll(/<div[^>]*class="[^"]*\binventory-item-label\b[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<a[^>]+href="([^"]+)"/gi)];
  if (matches.length === 0) {
    warnings.push("No .inventory-item-label cards found on Featherlite inventory page; markup may have changed.");
    return { cards, nextPagePath: null, structureWarnings: warnings };
  }

  for (const m of matches) {
    const label = stripTags(m[1]).toUpperCase();
    const url = absolutizeAllowedUrl(m[2], BASE_ORIGIN, ALLOWED_HOSTS, "featherlitecoaches.com");
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);

    // Exclude trailers, stackers, and "in production" placeholder slugs.
    if (/stacker|trailer|in-production/i.test(url)) {
      cards.push({ url, label, availability: "in_production", condition: "new", buildNumber: extractFeatherliteBuild("", url) });
      continue;
    }

    let availability: ConverterAvailabilityStatus = "unknown";
    let condition: "new" | "used" = "used";
    if (/\bSOLD\b/.test(label)) availability = "sold";
    else if (/\bPENDING\b|\bRESERVED\b|\bUNDER\s+CONTRACT\b/.test(label)) availability = "reserved";
    else if (/\bIN\s+PRODUCTION\b|\bCOMING\s+SOON\b/.test(label)) availability = "in_production";
    else if (/\bNEW\b/.test(label)) { availability = "available"; condition = "new"; }
    else if (/\b(USED|PRE[\s-]*OWNED|AVAILABLE)\b/.test(label)) { availability = "available"; condition = "used"; }

    cards.push({
      url,
      label,
      availability,
      condition,
      buildNumber: extractFeatherliteBuild("", url),
    });
  }

  const nextMatch = /href="(?:https?:\/\/(?:www\.)?featherlitecoaches\.com)?(\/inventory\/page\/2\/)"/i.exec(html);
  return { cards, nextPagePath: nextMatch ? nextMatch[1] : null, structureWarnings: warnings };
}

/** Parse one Featherlite Coaches detail page into a normalized coach record. */
export function parseFeatherliteDetailHtml(
  html: string,
  card: FeatherliteIndexCard,
  verifiedAtIso: string,
): NormalizedConverterCoach {
  const fullText = stripTags(html);
  const titleMatch = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = (titleMatch ? stripTags(titleMatch[1]).replace(/\s*\|\s*.*$/, "").replace(/\s*-\s*Featherlite.*$/i, "").trim() : card.url) || "Featherlite Coach";
  const quarantineReasons: string[] = [];

  if (/\b(stacker|trailer)\b/i.test(`${title} ${card.url}`)) {
    quarantineReasons.push("excluded_trailer_or_stacker");
  }
  const hasPrevostOrVogue = /\bprevost\b/i.test(`${title} ${fullText.slice(0, 2500)}`) || /\bvogue\b/i.test(title);
  if (!hasPrevostOrVogue) {
    quarantineReasons.push("unverified_non_prevost_featherlite");
  }

  let availability = card.availability;
  if (/\bthis\s+coach\s+(?:is|has\s+been)\s+sold\b|\bsale\s+pending\b/i.test(fullText.slice(0, 1500)) || /\bsold\b/i.test(title)) {
    availability = "sold";
  }
  if (availability !== "available") {
    quarantineReasons.push(`availability_${availability}`);
  }

  const buildNumber = extractFeatherliteBuild(`${title} ${fullText.slice(0, 600)}`, card.url) ?? card.buildNumber ?? "UNKNOWN";
  const conversionYear = extractValidModelYear(`${title} ${card.url}`) ?? extractValidModelYear(fullText.slice(0, 1200));
  if (!conversionYear) quarantineReasons.push("missing_model_year");

  const isPrevost = /\bprevost\b/i.test(`${title} ${fullText.slice(0, 2500)}`);
  const chassisPlatform = isPrevost ? extractPrevostChassis(`${title} ${fullText.slice(0, 2500)}`) : null;
  const slideouts = extractSlideCount(`${title} ${fullText.slice(0, 3000)}`);
  const { priceUsd, priceOnRequest } = extractPriceUsd(fullText, 100_000);
  const mileage = extractMileage(fullText);
  const features = extractCommonCoachFeatures(fullText);

  const inVirginia = /\bsuffolk,?\s*va\b/i.test(fullText) && !/\bsanford,?\s*fl\b/i.test(fullText);
  const rawImgs: string[] = [];
  for (const m of html.matchAll(/(?:href|data-src|src)="([^"]*\/wp-content\/uploads\/[^"]+\.(?:jpe?g|png|webp)[^"]*)"/gi)) {
    const abs = unwrapFeatherliteImg(m[1]);
    if (abs) rawImgs.push(abs);
  }
  const { exteriorImages, interiorImages, floorplanImages } = classifyAndDedupeImages(
    rawImgs,
    /newlogo\.png|design[-_ ]guide|\/2872\.png$|(?:^|\/)(?:render|rendering|graphic)[-_]/i,
  );
  if (exteriorImages.length === 0) {
    quarantineReasons.push(
      floorplanImages.length > 0 && interiorImages.length === 0 ? "floorplan_only" : "no_usable_exterior_photo",
    );
  }

  return {
    sourceId: "featherlite",
    sourceName: "Featherlite Coaches",
    conversionBuilder: "Featherlite Coaches",
    buildNumber,
    title: /featherlite/i.test(title) ? title : `Featherlite ${title}`,
    condition: card.condition,
    conversionYear: conversionYear ?? new Date(verifiedAtIso).getUTCFullYear(),
    chassisYear: null,
    chassisPlatform,
    slideouts,
    priceUsd,
    priceOnRequest,
    mileage,
    availability,
    locationCity: inVirginia ? "Suffolk" : "Sanford",
    locationState: inVirginia ? "VA" : "FL",
    dealerName: "Featherlite Coaches",
    dealerDomain: "featherlitecoaches.com",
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

export const featherliteCoachAdapter: ConverterInventoryAdapter = {
  sourceId: "featherlite",
  sourceName: "Featherlite Coaches",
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
      sourceId: "featherlite",
      sourceName: "Featherlite Coaches",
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
      if (!isPathAllowedByRobots(rules, "/inventory/")) {
        result.robotsNote = "Disallowed by robots.txt for /inventory/";
        return result;
      }
      result.robotsAllowed = true;
      result.robotsNote = robotsRes.ok
        ? `Allowed by robots.txt (crawl-delay ${rules.crawlDelayMs}ms)`
        : `robots.txt returned HTTP ${robotsRes.status}; proceeding conservatively`;

      const p1 = await client.fetchText(`${BASE_ORIGIN}/inventory/`, rules.crawlDelayMs);
      if (!p1.ok) {
        result.errors.push(`Index fetch failed with HTTP ${p1.status}`);
        return result;
      }
      const parsed1 = parseFeatherliteIndexHtml(p1.text);
      result.structureWarnings.push(...parsed1.structureWarnings);

      const seenUrls = new Set<string>();
      const allCards: FeatherliteIndexCard[] = [];
      for (const c of parsed1.cards) {
        if (!seenUrls.has(c.url)) { seenUrls.add(c.url); allCards.push(c); }
      }
      if (parsed1.nextPagePath && isPathAllowedByRobots(rules, parsed1.nextPagePath)) {
        const p2 = await client.fetchText(`${BASE_ORIGIN}${parsed1.nextPagePath}`, rules.crawlDelayMs);
        if (p2.ok) {
          const parsed2 = parseFeatherliteIndexHtml(p2.text);
          for (const c of parsed2.cards) {
            if (!seenUrls.has(c.url)) { seenUrls.add(c.url); allCards.push(c); }
          }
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
          const coach = parseFeatherliteDetailHtml(detailRes.text, card, syncedAt);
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
