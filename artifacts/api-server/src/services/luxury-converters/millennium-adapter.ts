/**
 * Millennium Luxury Coaches (https://www.millenniumluxurycoaches.com/) adapter.
 *
 * Parses the public WordPress catalog at `/used-prevost-motorhomes-for-sale/`.
 * - Honors `robots.txt` Disallow & Crawl-delay rules.
 * - Filters out all `SOLD`, `SALE PENDING`, `PENDING`, `RESERVED`, and
 *   `IN PRODUCTION` cards before fetching detail pages.
 * - Attributes location to The Motorcoach Store (Bradenton, FL) when specified.
 * - Never invents missing prices, mileage, or specifications.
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

const BASE_ORIGIN = "https://www.millenniumluxurycoaches.com";
const ALLOWED_HOSTS = ["www.millenniumluxurycoaches.com", "millenniumluxurycoaches.com"] as const;
const INDEX_PATH = "/used-prevost-motorhomes-for-sale/";

export interface MillenniumIndexCard {
  url: string;
  title: string;
  availability: ConverterAvailabilityStatus;
  condition: "new" | "used";
  buildNumber: string | null;
}

function extractMillenniumStock(text: string, url: string): string | null {
  const m = /\bstock\s*(?:no\.?|#)\s*[:\-]?\s*([A-Z0-9-]{3,12})\b/i.exec(text);
  if (m) return m[1].toUpperCase();
  const slug = /stock-(\d{3,6})\b/i.exec(url);
  if (slug) return slug[1];
  const tail = /-(\d{4,5})\/?$/i.exec(url);
  return tail ? tail[1] : null;
}

function normalizeMillenniumImage(raw: string): string | null {
  const full = raw.split("?")[0].replace(/-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))$/i, "$1");
  return absolutizeAllowedUrl(full, BASE_ORIGIN, ALLOWED_HOSTS, "www.millenniumluxurycoaches.com");
}

/** Parse Millennium Luxury Coaches `.inventory-item` cards. */
export function parseMillenniumIndexHtml(html: string): {
  cards: MillenniumIndexCard[];
  structureWarnings: string[];
} {
  const warnings: string[] = [];
  const cards: MillenniumIndexCard[] = [];
  const seenUrls = new Set<string>();
  const parts = html.split(/<div\s+class="inventory-item(?:\s|"|>)/i).slice(1);
  if (parts.length === 0) {
    warnings.push("No .inventory-item elements found on Millennium index page; markup may have changed.");
    return { cards, structureWarnings: warnings };
  }

  for (const chunk of parts) {
    const snippet = chunk.slice(0, 4000);
    const hrefMatch = /<a[^>]+href="(https?:\/\/(?:www\.)?millenniumluxurycoaches\.com\/used-prevost-motorhomes-for-sale\/[^"#?]+|\/used-prevost-motorhomes-for-sale\/[^"#?]+)"/i.exec(snippet);
    if (!hrefMatch) continue;
    const url = absolutizeAllowedUrl(hrefMatch[1], BASE_ORIGIN, ALLOWED_HOSTS, "www.millenniumluxurycoaches.com");
    if (!url || /\/used-prevost-motorhomes-for-sale\/?$/i.test(url) || seenUrls.has(url)) continue;
    seenUrls.add(url);

    const cardText = stripTags(snippet.slice(0, 1800));
    let availability: ConverterAvailabilityStatus = "available";
    if (/\bsold\b/i.test(cardText)) availability = "sold";
    else if (/\bsale\s+pending\b|\bpending\b|\breserved\b|\bunder\s+contract\b/i.test(cardText)) availability = "reserved";
    else if (/\bin\s+production\b|\bcoming\s+soon\b/i.test(cardText)) availability = "in_production";

    const condition: "new" | "used" =
      /\bcondition\s*:\s*new\b/i.test(cardText) && !/pre[\s-]*owned/i.test(cardText) ? "new" : "used";
    const headingMatch = /<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/i.exec(snippet);
    const title = (headingMatch ? stripTags(headingMatch[1]) : cardText.slice(0, 90)).replace(/\s*View\s+Coach.*$/i, "").trim();

    cards.push({
      url,
      title: title || "Millennium Luxury Coach",
      availability,
      condition,
      buildNumber: extractMillenniumStock(`${cardText} ${title}`, url),
    });
  }

  return { cards, structureWarnings: warnings };
}

/** Parse one Millennium Luxury Coaches detail page into a normalized coach record. */
export function parseMillenniumDetailHtml(
  html: string,
  card: MillenniumIndexCard,
  verifiedAtIso: string,
): NormalizedConverterCoach {
  const fullText = stripTags(html);
  const titleMatch = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = (titleMatch ? stripTags(titleMatch[1]).replace(/\s*\|\s*.*$/, "").trim() : card.title) || card.title;
  const quarantineReasons: string[] = [];

  let availability = card.availability;
  if (/\bthis\s+coach\s+(?:has\s+been|is)\s+sold\b|\bstatus\s*:\s*sold\b/i.test(fullText.slice(0, 2000)) || /\bsold\b/i.test(title)) {
    availability = "sold";
  } else if (/\bsale\s+pending\b|\bstatus\s*:\s*pending\b/i.test(fullText.slice(0, 2000))) {
    availability = "reserved";
  }
  if (availability !== "available") {
    quarantineReasons.push(`availability_${availability}`);
  }

  const buildNumber = extractMillenniumStock(`${title} ${fullText.slice(0, 2000)}`, card.url) ?? card.buildNumber ?? "UNKNOWN";
  const conversionYear = extractValidModelYear(`${title} ${card.url}`);
  if (!conversionYear) quarantineReasons.push("missing_model_year");

  const chassisPlatform = extractPrevostChassis(`${title} ${fullText.slice(0, 2500)}`);
  const slideouts = extractSlideCount(`${title} ${fullText.slice(0, 3000)}`);
  const { priceUsd, priceOnRequest } = extractPriceUsd(fullText, 100_000);
  const mileage = extractMileage(fullText);
  const features = extractCommonCoachFeatures(fullText);

  const atMotorcoachStore = /located\s+at\s*:\s*the\s+motorcoach\s+store/i.test(fullText) || /the\s+motorcoach\s+store/i.test(fullText.slice(0, 4000));
  const dealerName = atMotorcoachStore ? "The Motorcoach Store" : "Millennium Luxury Coaches";
  const dealerDomain = atMotorcoachStore ? "themotorcoachstore.com" : "millenniumluxurycoaches.com";
  const locationCity = atMotorcoachStore ? "Bradenton" : "Sanford";
  const locationState = "FL";

  const rawImgs: string[] = [];
  for (const m of html.matchAll(/(?:href|data-src|src)="(https?:\/\/(?:www\.)?millenniumluxurycoaches\.com\/wp-content\/uploads\/[^"]+\.(?:jpe?g|png|webp)(?:\?[^"]*)?)"/gi)) {
    const abs = normalizeMillenniumImage(m[1]);
    if (abs) rawImgs.push(abs);
  }
  const { exteriorImages, interiorImages, floorplanImages } = classifyAndDedupeImages(rawImgs, /mlc_logo|logo-optimized/i);
  if (exteriorImages.length === 0) {
    quarantineReasons.push(
      floorplanImages.length > 0 && interiorImages.length === 0 ? "floorplan_only" : "no_usable_exterior_photo",
    );
  }

  return {
    sourceId: "millennium",
    sourceName: "Millennium Luxury Coaches",
    conversionBuilder: "Millennium Luxury Coaches",
    buildNumber,
    title: /millennium/i.test(title) ? title : `Millennium ${title}`,
    condition: card.condition,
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
    dealerName,
    dealerDomain,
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

export const millenniumCoachAdapter: ConverterInventoryAdapter = {
  sourceId: "millennium",
  sourceName: "Millennium Luxury Coaches",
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
      sourceId: "millennium",
      sourceName: "Millennium Luxury Coaches",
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
      if (!isPathAllowedByRobots(rules, INDEX_PATH)) {
        result.robotsNote = `Disallowed by robots.txt for ${INDEX_PATH}`;
        return result;
      }
      result.robotsAllowed = true;
      result.robotsNote = robotsRes.ok
        ? `Allowed by robots.txt (crawl-delay ${rules.crawlDelayMs}ms)`
        : `robots.txt returned HTTP ${robotsRes.status}; proceeding conservatively`;

      const indexRes = await client.fetchText(`${BASE_ORIGIN}${INDEX_PATH}`, rules.crawlDelayMs);
      if (!indexRes.ok) {
        result.errors.push(`Index fetch failed with HTTP ${indexRes.status}`);
        return result;
      }

      const parsed = parseMillenniumIndexHtml(indexRes.text);
      result.structureWarnings.push(...parsed.structureWarnings);
      result.discoveredCount = parsed.cards.length;
      const availableCards = parsed.cards.filter((c) => c.availability === "available");
      result.soldOrSkippedCount = parsed.cards.length - availableCards.length;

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
          const coach = parseMillenniumDetailHtml(detailRes.text, card, syncedAt);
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
