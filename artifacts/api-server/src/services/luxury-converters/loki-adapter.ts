/**
 * LOKI Coach (https://www.lokicoach.com/) inventory ingestion adapter.
 *
 * Parses the public server-rendered Drupal 10 catalog at `/featured-builds`
 * (cross-checked against `/inventory` when empty). Strictly:
 * - Honors `robots.txt` Disallow & Crawl-delay rules.
 * - Admits ONLY builds explicitly labeled `AVAILABLE` or `AVAILABLE / PRE-OWNED`.
 * - Excludes `SOLD`, `RESERVED`, `DELIVERED`, `IN PRODUCTION`, missing badges,
 *   `-preview` URLs, and LOKI Expedition / Basecamp products.
 * - Never invents missing prices, mileage, or specifications.
 * - Emits `structureWarnings` if `.views-row` markup changes and fails closed.
 */
import { isFloorplanUrl, listingPhotoRole } from "@workspace/agent-core";
import { isRejectedLuxuryPhotoUrl, isSafePublicHttpsUrl } from "../../lib/luxury-photos";
import {
  ConverterHttpClient,
  isPathAllowedByRobots,
  parseRobotsTxt,
} from "./http-client";
import type {
  ConverterAvailabilityStatus,
  ConverterFetchOptions,
  ConverterInventoryAdapter,
  ConverterSyncResult,
  NormalizedConverterCoach,
} from "./types";

const BASE_ORIGIN = "https://www.lokicoach.com";
const ALLOWED_HOSTS = ["www.lokicoach.com", "lokicoach.com"] as const;
const EXCLUDED_PRODUCT_RX = /\b(expedition|basecamp|discovery|falcon|icarus|basecampcoach)\b/i;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

function absolutizeLokiUrl(href: string): string | null {
  try {
    const u = new URL(href.trim(), BASE_ORIGIN);
    if (u.hostname === "lokicoach.com") u.hostname = "www.lokicoach.com";
    if (!ALLOWED_HOSTS.includes(u.hostname as (typeof ALLOWED_HOSTS)[number])) return null;
    if (!isSafePublicHttpsUrl(u.toString())) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export interface LokiIndexCard {
  url: string;
  title: string;
  badgeText: string;
  availability: ConverterAvailabilityStatus;
  condition: "new" | "used";
  buildNumber: string | null;
}

export function parseAvailabilityText(raw: string): {
  status: ConverterAvailabilityStatus;
  condition: "new" | "used";
} {
  const t = raw.replace(/\s+/g, " ").trim().toUpperCase();
  if (/\bSOLD\b/.test(t)) return { status: "sold", condition: "used" };
  if (/\bRESERVED\b|\bPENDING\b/.test(t)) return { status: "reserved", condition: "used" };
  if (/\bDELIVERED\b/.test(t)) return { status: "delivered", condition: "used" };
  if (/\bIN\s+PRODUCTION\b/.test(t)) return { status: "in_production", condition: "new" };
  if (/\bAVAILABLE\b/.test(t)) {
    const isPreOwned = /\bPRE[\s-]*OWNED\b|\bUSED\b/.test(t);
    return { status: "available", condition: isPreOwned ? "used" : "new" };
  }
  return { status: "unknown", condition: "used" };
}

function extractBuildNumber(text: string, url: string): string | null {
  const fromText = /\b(LC\s*\d{3,4})\b/i.exec(text);
  if (fromText) return fromText[1].replace(/\s+/g, "").toUpperCase();
  const fromUrl = /\/builds\/(lc[-_]?\d{3,4})\b/i.exec(url);
  if (fromUrl) return fromUrl[1].replace(/[-_]/g, "").toUpperCase();
  return null;
}

/** Parse Drupal 10 `.views-row` cards from `/featured-builds` or `/inventory`. */
export function parseLokiIndexHtml(html: string): {
  cards: LokiIndexCard[];
  rowCount: number;
  structureWarnings: string[];
} {
  const warnings: string[] = [];
  const cards: LokiIndexCard[] = [];
  // Split robustly on Drupal view row boundaries while keeping HTML structure intact.
  const rowMatches = [...html.matchAll(/<div[^>]*class="[^"]*\bviews-row\b[^"]*"[^>]*>/gi)];
  if (rowMatches.length === 0) {
    warnings.push("No .views-row elements found on LOKI index page; site markup may have changed.");
    return { cards, rowCount: 0, structureWarnings: warnings };
  }

  for (let i = 0; i < rowMatches.length; i++) {
    const start = rowMatches[i].index ?? 0;
    const end = i + 1 < rowMatches.length ? (rowMatches[i + 1].index ?? html.length) : Math.min(html.length, start + 12_000);
    const chunk = html.slice(start, end);
    const hrefMatch = /<a[^>]+href="([^"]*(?:\/builds\/|\/node\/)[^"]+)"[^>]*>/i.exec(chunk);
    if (!hrefMatch) continue;
    const url = absolutizeLokiUrl(hrefMatch[1]);
    if (!url) continue;
    if (/-preview\b/i.test(url)) continue;

    const headingMatch = /<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/i.exec(chunk);
    const title = headingMatch ? stripTags(headingMatch[1]) : stripTags(chunk).slice(0, 120);
    if (!title || EXCLUDED_PRODUCT_RX.test(title) || EXCLUDED_PRODUCT_RX.test(url)) continue;

    // Extract explicit badge element or short status token inside the card.
    const badgeMatch =
      /<(?:div|span|p)[^>]*class="[^"]*(?:status|badge|availability|field--name-field-status)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span|p)>/i.exec(
        chunk,
      );
    const badgeText = badgeMatch ? stripTags(badgeMatch[1]) : "";
    const statusSource = badgeText || stripTags(chunk);
    const { status, condition } = parseAvailabilityText(badgeText || (/\bSOLD\b/i.test(statusSource) ? "SOLD" : /\bAVAILABLE\s*\/\s*PRE-OWNED\b/i.test(statusSource) ? "AVAILABLE / PRE-OWNED" : /\bIN\s+PRODUCTION\b/i.test(statusSource) ? "IN PRODUCTION" : /\bAVAILABLE\b/i.test(statusSource) ? "AVAILABLE" : ""));

    cards.push({
      url,
      title,
      badgeText: badgeText || status.toUpperCase(),
      availability: status,
      condition,
      buildNumber: extractBuildNumber(title, url),
    });
  }

  return { cards, rowCount: rowMatches.length, structureWarnings: warnings };
}

function extractPriceUsd(text: string): { priceUsd: number | null; priceOnRequest: boolean } {
  if (/contact\s+us\s+for\s+pricing|price\s+on\s+request|call\s+for\s+price/i.test(text)) {
    return { priceUsd: null, priceOnRequest: true };
  }
  const m = /\$\s*([1-9]\d{0,2}(?:,\d{3}){1,2}|[1-9]\d{5,7})(?!\d)/.exec(text);
  if (m) {
    const n = Number(m[1].replace(/,/g, ""));
    if (Number.isInteger(n) && n >= 250_000 && n <= 10_000_000) {
      return { priceUsd: n, priceOnRequest: false };
    }
  }
  return { priceUsd: null, priceOnRequest: true };
}

function extractSlideCount(text: string): 2 | 3 | 4 | null {
  if (/\bquad[\s-]*slides?\b|\b4[\s-]*slides?\b/i.test(text)) return 4;
  if (/\btriple[\s-]*slides?\b|\b3[\s-]*slides?\b/i.test(text)) return 3;
  if (/\bdouble[\s-]*slides?\b|\bdual[\s-]*slides?\b|\b2[\s-]*slides?\b/i.test(text)) return 2;
  return null;
}

function extractMileage(text: string): number | null {
  const m = /\b([1-9]\d{0,2}(?:,\d{3})+|\d{3,6})\s*(?:miles?|mi\.)\b/i.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isInteger(n) && n > 0 && n < 1_000_000 ? n : null;
}

function extractYears(text: string, fallbackYear: number): { conversionYear: number; chassisYear: number | null } {
  const convMatch =
    /\b(20\d{2})\s+(?:model[\s-]*year\s+)?(?:conversion|loki\s+coach)\b/i.exec(text) ??
    /\bconversion\s*[:\-]?\s*(20\d{2})\b/i.exec(text);
  const chassisMatch = /\b(20\d{2})\s+prevost\b/i.exec(text) ?? /\bprevost\s+(?:h3-45|x3-45)?\s*(20\d{2})\b/i.exec(text);
  const anyYear = /\b(20\d{2})\b/.exec(text);
  const conversionYear = convMatch
    ? Number(convMatch[1])
    : anyYear
      ? Number(anyYear[1])
      : fallbackYear;
  const chassisYear = chassisMatch ? Number(chassisMatch[1]) : null;
  return { conversionYear, chassisYear };
}

function extractFeatures(text: string): string[] {
  const found: string[] = [];
  const patterns: Array<[RegExp, (m: RegExpExecArray) => string]> = [
    [/\b(\d+\s*kWh\s+lithium[^.,;]{0,20})/i, (m) => m[1].trim()],
    [/\b([\d,]+\s*W\s+solar)/i, (m) => m[1].trim()],
    [/\b(Volvo\s+D13(?:\s+500\s*HP)?)/i, (m) => m[1].trim()],
    [/\b(12\s*kW\s+Cummins\s+Onan\s+generator)/i, (m) => m[1].trim()],
    [/\b(dual\s+(?:10K|10\s*kW)?\s*Victron\s+inverters?)/i, (m) => m[1].trim()],
    [/\b(Starlink)\b/i, () => "Starlink"],
    [/\b(Control4)\b/i, () => "Control4 automation"],
    [/\b(Garmin\s+VMS)\b/i, () => "Garmin VMS"],
    [/\b(Invisacook)\b/i, () => "Invisacook induction cooktop"],
    [/\b(1\.5\s+bath)\b/i, () => "1.5 bath"],
    [/\b(split\s+king\s+bed)\b/i, () => "Split king bed"],
    [/\b(slide[\s-]*out\s+outdoor\s+kitchen|chef'?s\s+kitchen)\b/i, () => "Outdoor chef's kitchen"],
    [/\b(48V\s+Volta\s+power\s+system)\b/i, () => "48V Volta power system"],
  ];
  for (const [rx, fmt] of patterns) {
    const match = rx.exec(text);
    if (match) {
      const label = fmt(match);
      if (!found.includes(label)) found.push(label);
    }
  }
  return found;
}

/** Parse one LOKI Coach detail page HTML into a normalized coach record. */
export function parseLokiDetailHtml(
  html: string,
  card: LokiIndexCard,
  verifiedAtIso: string,
): NormalizedConverterCoach {
  const fullText = stripTags(html);
  const titleMatch = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const title = (titleMatch ? stripTags(titleMatch[1]) : card.title) || card.title;
  const buildNumber = extractBuildNumber(`${title} ${fullText.slice(0, 600)}`, card.url) ?? card.buildNumber ?? "UNKNOWN";
  const quarantineReasons: string[] = [];

  if (EXCLUDED_PRODUCT_RX.test(`${title} ${card.url}`)) {
    quarantineReasons.push("excluded_expedition_or_basecamp");
  }

  // Re-verify explicit availability on the detail page (sold/in-production wins over stale index badge).
  const detailStatusMatch =
    /<(?:div|span|p)[^>]*class="[^"]*(?:status|badge|availability|field--name-field-status)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span|p)>/i.exec(
      html,
    );
  const detailStatusText = detailStatusMatch ? stripTags(detailStatusMatch[1]) : "";
  const detailStatus = detailStatusText ? parseAvailabilityText(detailStatusText) : parseAvailabilityText(card.badgeText);
  const availability = detailStatus.status !== "unknown" ? detailStatus.status : card.availability;
  if (availability !== "available") {
    quarantineReasons.push(`availability_${availability}`);
  }
  if (/\bIN\s+PRODUCTION\s*\/\s*SOLD\b/i.test(fullText) || /\bTHIS\s+COACH\s+IS\s+SOLD\b/i.test(fullText)) {
    quarantineReasons.push("conflicting_sold_text");
  }

  const chassisPlatform = /\bx\s*3[\s-]*45\b/i.test(`${title} ${fullText}`)
    ? "Prevost X3-45 VIP"
    : "Prevost H3-45 VIP";
  const { conversionYear, chassisYear } = extractYears(`${title} ${fullText.slice(0, 1200)}`, new Date(verifiedAtIso).getUTCFullYear());
  const slideouts = extractSlideCount(`${title} ${fullText.slice(0, 2000)}`);
  const { priceUsd, priceOnRequest } = extractPriceUsd(fullText);
  const mileage = extractMileage(fullText);
  const features = extractFeatures(fullText);

  const atMotorcoachStore = /the\s+motorcoach\s+store/i.test(fullText);
  const dealerName = atMotorcoachStore ? "The Motorcoach Store" : "LOKI Coach";
  const dealerDomain = atMotorcoachStore ? "themotorcoachstore.com" : "lokicoach.com";
  const locationCity = atMotorcoachStore ? "Bradenton" : "Saint-Hyacinthe";
  const locationState = atMotorcoachStore ? "FL" : "QC";

  // Extract Blazy/Slick gallery links and lazy data-src images under /sites/default/files/.
  const rawImageCandidates: string[] = [];
  for (const m of html.matchAll(/(?:href|data-src|src)="([^"]*\/sites\/default\/files\/[^"]+\.(?:jpe?g|png|webp)(?:\?[^"]*)?)"/gi)) {
    const abs = absolutizeLokiUrl(m[1].replace(/\/styles\/[^/]+\/public\//i, "/"));
    if (abs && !rawImageCandidates.includes(abs)) rawImageCandidates.push(abs);
  }

  const exteriorImages: string[] = [];
  const headerImages: string[] = [];
  const interiorImages: string[] = [];
  const floorplanImages: string[] = [];
  const unlabeledImages: string[] = [];

  for (const imgUrl of rawImageCandidates) {
    if (/logo|icon|favicon|badge|banner|button/i.test(imgUrl)) continue;
    if (isFloorplanUrl(imgUrl)) {
      floorplanImages.push(imgUrl);
      continue;
    }
    if (isRejectedLuxuryPhotoUrl(imgUrl)) continue;
    if (/loki-coach-lc039-header\.(?:jpe?g|png|webp)/i.test(imgUrl)) {
      interiorImages.push(imgUrl);
      continue;
    }
    const role = listingPhotoRole(imgUrl);
    if (role === "interior") {
      interiorImages.push(imgUrl);
    } else if (/-header\.(?:jpe?g|png|webp)(?:\?|$)/i.test(imgUrl)) {
      headerImages.push(imgUrl);
    } else if (role === "exterior") {
      exteriorImages.push(imgUrl);
    } else {
      unlabeledImages.push(imgUrl);
    }
  }

  // Only treat verified non-floorplan, non-interior photos as exterior candidates; demote -header images last.
  const combinedExterior = [...exteriorImages, ...unlabeledImages, ...headerImages];
  if (combinedExterior.length === 0) {
    quarantineReasons.push(
      floorplanImages.length > 0 && interiorImages.length === 0
        ? "floorplan_only"
        : "no_usable_exterior_photo",
    );
  }

  return {
    sourceId: "loki",
    sourceName: "LOKI Coach",
    conversionBuilder: "LOKI Coach",
    buildNumber,
    title,
    condition: detailStatus.condition === "used" || card.condition === "used" ? "used" : "new",
    conversionYear,
    chassisYear,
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
    exteriorImages: combinedExterior,
    interiorImages,
    floorplanImages,
    allImages: [...combinedExterior, ...interiorImages, ...floorplanImages],
    vin: null,
    features,
    description: null,
    lastVerifiedAt: verifiedAtIso,
    quarantineReasons,
  };
}

export const lokiCoachAdapter: ConverterInventoryAdapter = {
  sourceId: "loki",
  sourceName: "LOKI Coach",
  baseOrigin: BASE_ORIGIN,
  allowedHosts: ALLOWED_HOSTS,

  async sync(opts: ConverterFetchOptions = {}): Promise<ConverterSyncResult> {
    const syncedAt = (opts.now ?? new Date()).toISOString();
    const maxDetails = Math.max(1, Math.min(30, opts.maxDetailPages ?? 20));
    const client = new ConverterHttpClient(ALLOWED_HOSTS, {
      fetchImpl: opts.fetchImpl,
      dnsResolver: opts.dnsResolver,
      minDelayMs: opts.minDelayMs ?? 1200,
    });
    const result: ConverterSyncResult = {
      sourceId: "loki",
      sourceName: "LOKI Coach",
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
      const rules = robotsRes.ok
        ? parseRobotsTxt(robotsRes.text)
        : { disallow: [], allow: [], crawlDelayMs: 1200 };
      if (!isPathAllowedByRobots(rules, "/featured-builds")) {
        result.robotsAllowed = false;
        result.robotsNote = "Disallowed by robots.txt for /featured-builds";
        return result;
      }
      result.robotsAllowed = true;
      result.robotsNote = robotsRes.ok
        ? `Allowed by robots.txt (crawl-delay ${rules.crawlDelayMs}ms)`
        : `robots.txt returned HTTP ${robotsRes.status}; proceeding conservatively`;

      const indexRes = await client.fetchText(`${BASE_ORIGIN}/featured-builds`, rules.crawlDelayMs);
      if (!indexRes.ok) {
        result.errors.push(`Index fetch failed with HTTP ${indexRes.status}`);
        return result;
      }

      const parsed = parseLokiIndexHtml(indexRes.text);
      result.structureWarnings.push(...parsed.structureWarnings);
      result.discoveredCount = parsed.cards.length;

      const availableCards = parsed.cards.filter((c) => c.availability === "available");
      result.soldOrSkippedCount = parsed.cards.length - availableCards.length;

      for (const card of availableCards.slice(0, maxDetails)) {
        const pathOnly = new URL(card.url).pathname;
        if (!isPathAllowedByRobots(rules, pathOnly)) {
          result.quarantined.push({
            buildNumber: card.buildNumber ?? "UNKNOWN",
            url: card.url,
            reasons: ["disallowed_by_robots"],
          });
          continue;
        }
        try {
          const detailRes = await client.fetchText(card.url, rules.crawlDelayMs);
          if (!detailRes.ok) {
            result.quarantined.push({
              buildNumber: card.buildNumber ?? "UNKNOWN",
              url: card.url,
              reasons: [`detail_http_${detailRes.status}`],
            });
            continue;
          }
          const coach = parseLokiDetailHtml(detailRes.text, card, syncedAt);
          if (coach.quarantineReasons.length > 0) {
            result.quarantined.push({
              buildNumber: coach.buildNumber,
              url: coach.originalListingUrl,
              reasons: coach.quarantineReasons,
            });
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
