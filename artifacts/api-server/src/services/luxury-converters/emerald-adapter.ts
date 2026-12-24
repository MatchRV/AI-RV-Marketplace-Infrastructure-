/**
 * Emerald Luxury Coaches (https://www.emeraldluxurycoaches.com/) adapter.
 *
 * Parses public `/coaches` and `/pre-owned-coaches` pages.
 * - Honors `robots.txt` Disallow & Crawl-delay rules.
 * - Re-checks explicit `Sold` vs `Contact Us` / `Available` on every detail page.
 * - Absolutizes signed Glide `/img/coach/<hash>` URLs and keeps one best JPG per photo.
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

const BASE_ORIGIN = "https://www.emeraldluxurycoaches.com";
const ALLOWED_HOSTS = ["www.emeraldluxurycoaches.com", "emeraldluxurycoaches.com"] as const;
const INDEX_PATHS: Array<{ path: string; condition: "new" | "used" }> = [
  { path: "/coaches", condition: "new" },
  { path: "/pre-owned-coaches", condition: "used" },
];

export interface EmeraldIndexCard {
  url: string;
  buildNumber: string;
  modelType: string | null;
  slideouts: 2 | 3 | 4 | null;
  condition: "new" | "used";
}

/** Parse Emerald Luxury Coaches `<li class="card-generic">` elements inside `<main>`. */
export function parseEmeraldIndexHtml(
  html: string,
  defaultCondition: "new" | "used",
): { cards: EmeraldIndexCard[]; structureWarnings: string[] } {
  const warnings: string[] = [];
  const cards: EmeraldIndexCard[] = [];
  const seenUrls = new Set<string>();
  const mainStart = html.indexOf("<main");
  const main = mainStart >= 0 ? html.slice(mainStart) : html;
  const itemMatches = [...main.matchAll(/<li[^>]*class="[^"]*\bcard-generic\b[^"]*"[^>]*>/gi)];
  if (itemMatches.length === 0) {
    if (defaultCondition === "new") {
      warnings.push("No .card-generic coach cards found on Emerald /coaches page; markup may have changed.");
    }
    return { cards, structureWarnings: warnings };
  }

  for (let i = 0; i < itemMatches.length; i++) {
    const tag = itemMatches[i][0];
    const start = itemMatches[i].index ?? 0;
    const end = i + 1 < itemMatches.length ? (itemMatches[i + 1].index ?? main.length) : Math.min(main.length, start + 4000);
    const chunk = main.slice(start, end);
    const hrefMatch = /<a[^>]+href="(https?:\/\/(?:www\.)?emeraldluxurycoaches\.com\/coaches\/(\d+)|\/coaches\/(\d+))"/i.exec(chunk);
    if (!hrefMatch) continue;
    const url = absolutizeAllowedUrl(hrefMatch[1], BASE_ORIGIN, ALLOWED_HOSTS, "www.emeraldluxurycoaches.com");
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);

    const buildNumber = hrefMatch[2] || hrefMatch[3];
    const modelType = /data-model-type="([^"]+)"/i.exec(tag)?.[1]?.trim() || null;
    const rawSlides = Number(/data-slide-outs="(\d+)"/i.exec(tag)?.[1] ?? "");
    const slideouts = rawSlides === 2 || rawSlides === 3 || rawSlides === 4 ? rawSlides : null;

    cards.push({ url, buildNumber, modelType, slideouts, condition: defaultCondition });
  }

  return { cards, structureWarnings: warnings };
}

function extractEmeraldImages(html: string): string[] {
  // Keep one highest-width JPEG per `/img/coach/<hash>` signed URL (preserving `s=` signature!).
  const byHash = new Map<string, { url: string; width: number; isJpg: boolean }>();
  const matches = html.matchAll(/(?:src|href)="(https?:\/\/(?:www\.)?emeraldluxurycoaches\.com)?(\/img\/coach\/[^"?#]+)(\?[^"]*)?"/gi);
  for (const m of matches) {
    const basePath = m[2];
    const rawQuery = (m[3] || "").replace(/&amp;/g, "&");
    const abs = absolutizeAllowedUrl(`${BASE_ORIGIN}${basePath}${rawQuery}`, BASE_ORIGIN, ALLOWED_HOSTS, "www.emeraldluxurycoaches.com");
    if (!abs) continue;
    const width = Number(/[?&]w=(\d+)/.exec(rawQuery)?.[1] ?? 0);
    const isJpg = /[?&]fm=jpe?g/i.test(rawQuery) || !/[?&]fm=webp/i.test(rawQuery);
    const prev = byHash.get(basePath);
    if (!prev || (isJpg && !prev.isJpg) || (isJpg === prev.isJpg && width > prev.width)) {
      byHash.set(basePath, { url: abs, width, isJpg });
    }
  }
  return [...byHash.values()].map((v) => v.url);
}

/** Parse one Emerald Luxury Coaches detail page into a normalized coach record. */
export function parseEmeraldDetailHtml(
  html: string,
  card: EmeraldIndexCard,
  verifiedAtIso: string,
): NormalizedConverterCoach {
  const fullText = stripTags(html);
  const titleMatch = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = (titleMatch ? stripTags(titleMatch[1]).replace(/\s*\|\s*.*$/, "").trim() : `Emerald #${card.buildNumber}`) || `Emerald #${card.buildNumber}`;
  const quarantineReasons: string[] = [];

  // Emerald renders status right after `Emerald #<id> (888) 675-8612` (`Sold` vs `Contact Us` / `Available`).
  const headerSlice = fullText.slice(0, 1400);
  const escapedId = card.buildNumber.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const statusAfterPhone = new RegExp(`Emerald\\s+#${escapedId}\\b[\\s\\S]{0,60}?(Sold|Sale Pending|Pending|Reserved|In Production|Contact Us|Available)`, "i").exec(headerSlice);
  let availability: ConverterAvailabilityStatus = "unknown";
  if (statusAfterPhone) {
    const token = statusAfterPhone[1].toUpperCase();
    if (token === "SOLD") availability = "sold";
    else if (token.includes("PENDING") || token === "RESERVED") availability = "reserved";
    else if (token.includes("PRODUCTION")) availability = "in_production";
    else availability = "available";
  } else if (/\bthis\s+coach\s+is\s+sold\b/i.test(headerSlice)) {
    availability = "sold";
  }
  if (availability !== "available") {
    quarantineReasons.push(`availability_${availability}`);
  }

  const yearMatch = /Model\s+year\s+(\d{4})/i.exec(fullText);
  const conversionYear = yearMatch ? Number(yearMatch[1]) : extractValidModelYear(fullText.slice(0, 1200));
  if (!conversionYear || conversionYear < 1990 || conversionYear > 2029) {
    quarantineReasons.push("missing_model_year");
  }

  const shellMatch = /Prevost\s+shell\s+(H3-45|X3-45|XLII|XL45)/i.exec(fullText);
  const chassisPlatform = shellMatch ? `Prevost ${shellMatch[1].toUpperCase()}` : extractPrevostChassis(`${card.modelType ?? ""} ${fullText.slice(0, 1500)}`);
  const condMatch = /Condition\s+(NEW|PRE[\s-]*OWNED|USED)/i.exec(fullText);
  const condition: "new" | "used" = condMatch ? (/NEW/i.test(condMatch[1]) ? "new" : "used") : card.condition;
  const slideMatch = /Slide\s*outs?\s+([234])\b/i.exec(fullText);
  const slideouts = (slideMatch ? (Number(slideMatch[1]) as 2 | 3 | 4) : card.slideouts) ?? extractSlideCount(fullText.slice(0, 2000));
  const { priceUsd, priceOnRequest } = extractPriceUsd(fullText, 100_000);
  const mileage = extractMileage(fullText);
  const features = extractCommonCoachFeatures(fullText);

  const rawImgs = extractEmeraldImages(html);
  const { exteriorImages, interiorImages, floorplanImages } = classifyAndDedupeImages(rawImgs);
  if (exteriorImages.length === 0) {
    quarantineReasons.push(
      floorplanImages.length > 0 && interiorImages.length === 0 ? "floorplan_only" : "no_usable_exterior_photo",
    );
  }

  return {
    sourceId: "emerald",
    sourceName: "Emerald Luxury Coaches",
    conversionBuilder: "Emerald Luxury Coaches",
    buildNumber: card.buildNumber,
    title: /emerald/i.test(title) ? `${title} (${chassisPlatform})` : `Emerald #${card.buildNumber} ${chassisPlatform}`,
    condition,
    conversionYear: conversionYear ?? new Date(verifiedAtIso).getUTCFullYear(),
    chassisYear: null,
    chassisPlatform,
    slideouts,
    priceUsd,
    priceOnRequest,
    mileage,
    availability,
    locationCity: "Stephenville",
    locationState: "TX",
    dealerName: "Emerald Luxury Coaches",
    dealerDomain: "emeraldluxurycoaches.com",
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

export const emeraldCoachAdapter: ConverterInventoryAdapter = {
  sourceId: "emerald",
  sourceName: "Emerald Luxury Coaches",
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
      sourceId: "emerald",
      sourceName: "Emerald Luxury Coaches",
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
      if (!isPathAllowedByRobots(rules, "/coaches")) {
        result.robotsNote = "Disallowed by robots.txt for /coaches";
        return result;
      }
      result.robotsAllowed = true;
      result.robotsNote = robotsRes.ok
        ? `Allowed by robots.txt (crawl-delay ${rules.crawlDelayMs}ms)`
        : `robots.txt returned HTTP ${robotsRes.status}; proceeding conservatively`;

      const seenUrls = new Set<string>();
      const allCards: EmeraldIndexCard[] = [];
      for (const idx of INDEX_PATHS) {
        if (!isPathAllowedByRobots(rules, idx.path)) continue;
        const res = await client.fetchText(`${BASE_ORIGIN}${idx.path}`, rules.crawlDelayMs);
        if (!res.ok) {
          result.errors.push(`Index fetch failed for ${idx.path} with HTTP ${res.status}`);
          continue;
        }
        const parsed = parseEmeraldIndexHtml(res.text, idx.condition);
        result.structureWarnings.push(...parsed.structureWarnings);
        for (const c of parsed.cards) {
          if (!seenUrls.has(c.url)) { seenUrls.add(c.url); allCards.push(c); }
        }
      }

      result.discoveredCount = allCards.length;
      for (const card of allCards.slice(0, maxDetails)) {
        const pathOnly = new URL(card.url).pathname;
        if (!isPathAllowedByRobots(rules, pathOnly)) {
          result.quarantined.push({ buildNumber: card.buildNumber, url: card.url, reasons: ["disallowed_by_robots"] });
          continue;
        }
        try {
          const detailRes = await client.fetchText(card.url, rules.crawlDelayMs);
          if (!detailRes.ok) {
            result.quarantined.push({ buildNumber: card.buildNumber, url: card.url, reasons: [`detail_http_${detailRes.status}`] });
            continue;
          }
          const coach = parseEmeraldDetailHtml(detailRes.text, card, syncedAt);
          if (coach.availability === "sold" || coach.availability === "reserved" || coach.availability === "delivered" || coach.availability === "in_production") {
            result.soldOrSkippedCount++;
          } else if (coach.quarantineReasons.length > 0) {
            result.quarantined.push({ buildNumber: coach.buildNumber, url: coach.originalListingUrl, reasons: coach.quarantineReasons });
          } else {
            result.coaches.push(coach);
          }
        } catch (err) {
          result.errors.push(`Detail error for ${card.buildNumber}: ${err instanceof Error ? err.message : String(err)}`);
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
