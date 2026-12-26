/**
 * Olympia Luxury Coaches (https://www.olympialuxurycoaches.com/) specialist dealer adapter.
 *
 * Parses the public Webflow `/inventory` page (carrying verified Marathon Coach,
 * Liberty Coach, Emerald Luxury Coaches, Featherlite Coaches, Millennium Luxury Coaches,
 * Parliament Coach, Country Coach, Foretravel, American Coach, Newmar, Tiffin).
 * - Honors `robots.txt` Disallow & Crawl-delay rules.
 * - Admits ONLY items labeled `Available` (rejecting `Coming Soon`, `Sale Pending`,
 *   `Incoming Trade`, `Arriving Soon`, `Sold`, `Reserved`).
 * - Quarantines non-qualifying models (e.g. `Allegro Bay`, unrecognized Prevost builders).
 * - Extracts full-res Webflow CDN gallery URLs and skips `-p-500`/`-p-800` thumbnails.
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
  extractLengthFt,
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

const BASE_ORIGIN = "https://www.olympialuxurycoaches.com";
const ALLOWED_HOSTS = ["www.olympialuxurycoaches.com", "olympialuxurycoaches.com"] as const;
const LISTING_TYPE_EXCLUDE_RX = /\b(sold|sale\s+pending|pending|coming\s+soon|incoming|arriving|reserved|under\s+contract)\b/i;

export interface OlympiaIndexCard {
  url: string;
  title: string;
  cardText?: string;
  label: string;
  listingType: string;
  availability: ConverterAvailabilityStatus;
  buildNumber: string | null;
}

function classifyOlympiaBuilder(title: string, slug: string): { builder: string | null; isPrevost: boolean; model?: string } {
  const hay = `${title} ${slug.replace(/-/g, " ")}`;
  if (/\b(allegro\s+bay|wayfarer|gh\s*-?1|gh\s*-?2|gt\s*-?1|gt\s*-?2|cahaba|open\s+road|bay\s+star|canyon\s+star|super\s+star|supreme\s+aire)\b/i.test(hay)) {
    return { builder: null, isPrevost: false };
  }
  const isPrevost = /\bprevost\b/i.test(hay);
  if (isPrevost) {
    if (/\bmarathon\b/i.test(hay)) return { builder: "Marathon Coach", isPrevost: true };
    if (/\bliberty\b/i.test(hay)) return { builder: "Liberty Coach", isPrevost: true };
    if (/\bmillennium\b/i.test(hay)) return { builder: "Millennium Luxury Coaches", isPrevost: true };
    if (/\bemerald\b/i.test(hay)) return { builder: "Emerald Luxury Coaches", isPrevost: true };
    if (/\bfeatherlite\b/i.test(hay) && !/\bstacker|trailer\b/i.test(hay)) return { builder: "Featherlite Coaches", isPrevost: true };
    if (/\bloki\b/i.test(hay) && !/\bexpedition|basecamp\b/i.test(hay)) return { builder: "LOKI Coach", isPrevost: true };
    if (/\bparliament\b/i.test(hay)) return { builder: "Parliament Coach", isPrevost: true };
    if (/\bcountry\s+coach\b/i.test(hay)) return { builder: "Country Coach", isPrevost: true };
    if (/\bvantare\b/i.test(hay)) return { builder: "Vantare", isPrevost: true };
    if (/\bangola\b/i.test(hay)) return { builder: "Angola Coach", isPrevost: true };
    if (/\broyale\b/i.test(hay)) return { builder: "Royale Coach", isPrevost: true };
    return { builder: null, isPrevost: true }; // unrecognized Prevost converter -> fail closed
  }
  const cleanModel = (raw: string, fallback: string) =>
    raw
      .replace(/\b(?:19|20)\d{2}-[A-Z0-9]+(?:-[A-Z0-9]+)+\b/gi, "")
      .replace(/\s*\|\s*.*$/, "")
      .replace(/\s{2,}/g, " ")
      .trim() || fallback;
  if (/\bforetravel\b/i.test(hay)) return { builder: "Foretravel", isPrevost: false, model: cleanModel(title.replace(/^.*?\bforetravel\b\s*/i, ""), "REALM") };
  if (/\bnewell\b/i.test(hay)) return { builder: "Newell Coach", isPrevost: false, model: cleanModel(title.replace(/^.*?\bnewell(?:\s+coach)?\b\s*/i, ""), "Custom Coach") };
  if (/\bcountry\s+coach\b/i.test(hay)) return { builder: "Country Coach", isPrevost: false, model: cleanModel(title.replace(/^.*?\bcountry\s+coach\b\s*/i, ""), "Magna") };
  if (/\bamerican\s+(?:eagle|dream|heritage|tradition|coach)\b/i.test(hay)) {
    return { builder: "American Coach", isPrevost: false, model: cleanModel(title.replace(/^.*?\b(?:19|20)\d{2}\s*/i, "").replace(/^american\s+coach\s+/i, ""), "American Coach") };
  }
  if (/\bnewmar\b/i.test(hay)) return { builder: "Newmar", isPrevost: false, model: cleanModel(title.replace(/^.*?\bnewmar\b\s*/i, ""), "Motorcoach") };
  if (/\btiffin\b/i.test(hay)) return { builder: "Tiffin", isPrevost: false, model: cleanModel(title.replace(/^.*?\btiffin\b\s*/i, ""), "Motorcoach") };
  if (/\bentegra\b/i.test(hay)) return { builder: "Entegra Coach", isPrevost: false, model: cleanModel(title.replace(/^.*?\bentegra(?:\s+coach)?\b\s*/i, ""), "Motorcoach") };
  return { builder: null, isPrevost: false };
}

function isLikelyModelYear(token: string): boolean {
  return /^(?:19[89]\d|20[0-3]\d)$/.test(token);
}

function extractOlympiaBuildNumber(title: string, slug: string): string {
  const markerRx = /(?:coach|elegant\s+lady|build)\s*#?\s*([0-9]{3,4}[A-Z]?)\b|#\s*([0-9]{3,4}[A-Z]?)\b/gi;
  for (const m of title.matchAll(markerRx)) {
    const raw = (m[1] ?? m[2] ?? "").toUpperCase();
    const hasHash = Boolean(m[2]);
    if (raw && (hasHash || !isLikelyModelYear(raw))) return raw;
  }
  const slugNum = /-([0-9]{3,4}[a-z]?)$/i.exec(slug);
  if (slugNum) {
    const tail = slugNum[1].toUpperCase();
    if (!isLikelyModelYear(tail)) return tail;
  }
  return "";
}

/** Parse Olympia Luxury Coaches Webflow `.listing-item.w-dyn-item` index cards. */
export function parseOlympiaIndexHtml(html: string): {
  cards: OlympiaIndexCard[];
  structureWarnings: string[];
} {
  const warnings: string[] = [];
  const cards: OlympiaIndexCard[] = [];
  const seenUrls = new Set<string>();
  const items = html.split(/class="listing-item w-dyn-item"/i).slice(1);
  if (items.length === 0) {
    warnings.push("No .listing-item.w-dyn-item elements found on Olympia /inventory page; markup may have changed.");
    return { cards, structureWarnings: warnings };
  }

  for (const chunk of items) {
    const hrefMatch = /href="(\/coaches\/[^"#?]+|https?:\/\/(?:www\.)?olympialuxurycoaches\.com\/coaches\/[^"#?]+)"/i.exec(chunk);
    if (!hrefMatch) continue;
    const url = absolutizeAllowedUrl(hrefMatch[1], BASE_ORIGIN, ALLOWED_HOSTS, "www.olympialuxurycoaches.com");
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);

    const label = stripTags(/class="item-label-text"[^>]*>([\s\S]*?)<\/div>/i.exec(chunk)?.[1] ?? "");
    const listingType = stripTags(/class="listing-type"[^>]*>([\s\S]*?)<\/div>/i.exec(chunk)?.[1] ?? "");
    const rawText = stripTags(chunk).replace(/^>\s*View Listing\s*/i, "").trim();
    const slug = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
    const title = rawText.replace(/\s+(?:Approx:\s*)?[\d,]*\s*Miles.*$/i, "").trim() || slug.replace(/-/g, " ");

    let availability: ConverterAvailabilityStatus = "unknown";
    if (/^available$/i.test(label) && !LISTING_TYPE_EXCLUDE_RX.test(listingType)) {
      availability = "available";
    } else if (/sold/i.test(label) || /sold/i.test(listingType)) {
      availability = "sold";
    } else if (LISTING_TYPE_EXCLUDE_RX.test(label) || LISTING_TYPE_EXCLUDE_RX.test(listingType)) {
      availability = /pending|reserved/i.test(`${label} ${listingType}`) ? "reserved" : "in_production";
    }

    cards.push({
      url,
      title,
      cardText: rawText,
      label,
      listingType,
      availability,
      buildNumber: extractOlympiaBuildNumber(title, slug),
    });
  }

  return { cards, structureWarnings: warnings };
}

/** Parse one Olympia Luxury Coaches detail page into a normalized coach record. */
export function parseOlympiaDetailHtml(
  html: string,
  card: OlympiaIndexCard,
  verifiedAtIso: string,
): NormalizedConverterCoach {
  const fullText = stripTags(html);
  const titleMatch = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = (titleMatch ? stripTags(titleMatch[1]).replace(/\s*\|\s*-\s*Olympia.*$/i, "").replace(/\s*\|\s*Olympia.*$/i, "").trim() : card.title) || card.title;
  const slug = new URL(card.url).pathname.split("/").filter(Boolean).pop() ?? "";
  const quarantineReasons: string[] = [];

  let availability = card.availability;
  if (/\bsold\b/i.test(title) || /\bstatus\s*:\s*sold\b/i.test(fullText.slice(0, 2000))) {
    availability = "sold";
  }
  if (availability !== "available") {
    quarantineReasons.push(`availability_${availability}`);
  }

  const cls = classifyOlympiaBuilder(title, slug);
  if (!cls.builder) {
    quarantineReasons.push(cls.isPrevost ? "unverified_prevost_converter" : "nonqualifying_brand_or_model");
  }

  const conversionYear = extractValidModelYear(`${title} ${slug}`);
  if (!conversionYear) quarantineReasons.push("missing_model_year");

  const ownText = `${title} ${card.cardText ?? card.title}`;
  const chassisPlatform = cls.isPrevost ? extractPrevostChassis(`${ownText} ${slug}`) : null;
  const buildNumber = extractOlympiaBuildNumber(title, slug);

  // Extract price strictly from the coach's own price element; never borrow from related-listings carousels.
  const specPriceMatch = /class="[^"]*(?:price|listing-price)[^"]*"[^>]*>([\s\S]{0,120}?)<\/div>/i.exec(html);
  const { priceUsd, priceOnRequest } = specPriceMatch
    ? extractPriceUsd(stripTags(specPriceMatch[1]), 25_000)
    : { priceUsd: null, priceOnRequest: true };
  // Extract mileage, slides, and quick features strictly from this coach's own card/title so sibling carousels never leak specs.
  const mileage = extractMileage(ownText);
  const slideouts = extractSlideCount(ownText);
  const features = extractCommonCoachFeatures(ownText);

  // Extract full-res Webflow CDN gallery URLs from lightbox JSON `"url"` and `<img>` tags (skipping site chrome assets & responsive variants).
  const rawImgs: string[] = [];
  for (const m of html.matchAll(/"url"\s*:\s*"(https:\/\/cdn\.prod\.website-files\.com\/5f8931fef45fc6ae8699189f\/[^"]+\.(?:jpe?g|png|webp)(?:\?[^"]*)?)"/gi)) {
    const clean = m[1].replace(/-p-(?:500|800|1080|1600|2000)(\.(?:jpe?g|png|webp))$/i, "$1");
    rawImgs.push(clean);
  }
  for (const m of html.matchAll(/(?:src|data-src)="(https:\/\/cdn\.prod\.website-files\.com\/5f8931fef45fc6ae8699189f\/[^"]+\.(?:jpe?g|png|webp)(?:\?[^"]*)?)"/gi)) {
    const clean = m[1].replace(/-p-(?:500|800|1080|1600|2000)(\.(?:jpe?g|png|webp))$/i, "$1");
    rawImgs.push(clean);
  }
  const { exteriorImages, interiorImages, floorplanImages } = classifyAndDedupeImages(rawImgs, /5f8931fdc60fdd01f99cd229/);
  if (exteriorImages.length === 0) {
    quarantineReasons.push(
      floorplanImages.length > 0 && interiorImages.length === 0 ? "floorplan_only" : "no_usable_exterior_photo",
    );
  }

  return {
    sourceId: "olympia",
    sourceName: "Olympia Luxury Coaches",
    conversionBuilder: cls.builder ?? "Unknown",
    buildNumber,
    title,
    condition: "used",
    conversionYear: conversionYear ?? new Date(verifiedAtIso).getUTCFullYear(),
    chassisYear: null,
    chassisPlatform,
    ...(cls.model ? { model: cls.model } : {}),
    lengthFt: extractLengthFt(ownText),
    slideouts,
    priceUsd,
    priceOnRequest,
    mileage,
    availability,
    locationCity: "Murfreesboro",
    locationState: "TN",
    dealerName: "Olympia Luxury Coaches",
    dealerDomain: "olympialuxurycoaches.com",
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

export const olympiaCoachAdapter: ConverterInventoryAdapter = {
  sourceId: "olympia",
  sourceName: "Olympia Luxury Coaches",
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
      sourceId: "olympia",
      sourceName: "Olympia Luxury Coaches",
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
      if (!isPathAllowedByRobots(rules, "/inventory") || !isPathAllowedByRobots(rules, "/coaches/")) {
        result.robotsNote = "Disallowed by robots.txt for /inventory or /coaches/";
        return result;
      }
      result.robotsAllowed = true;
      result.robotsNote = robotsRes.ok
        ? `Allowed by robots.txt (crawl-delay ${rules.crawlDelayMs}ms)`
        : `robots.txt returned HTTP ${robotsRes.status}; proceeding conservatively`;

      const indexRes = await client.fetchText(`${BASE_ORIGIN}/inventory`, rules.crawlDelayMs);
      if (!indexRes.ok) {
        result.errors.push(`Index fetch failed with HTTP ${indexRes.status}`);
        return result;
      }

      const parsed = parseOlympiaIndexHtml(indexRes.text);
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
          const coach = parseOlympiaDetailHtml(detailRes.text, card, syncedAt);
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
