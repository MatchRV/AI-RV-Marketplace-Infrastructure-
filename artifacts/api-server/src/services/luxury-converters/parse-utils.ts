/**
 * Shared HTML & field parsing helpers for Luxury converter-builder adapters.
 * Zero network fetches, zero invented values.
 */
import { isFloorplanUrl, listingPhotoRole } from "@workspace/agent-core";
import { isRejectedLuxuryPhotoUrl, isSafePublicHttpsUrl } from "../../lib/luxury-photos";

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;|&#8217;/gi, "'")
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, "-")
    .replace(/&#8220;|&#8221;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

export function absolutizeAllowedUrl(
  href: string,
  baseOrigin: string,
  allowedHosts: readonly string[],
  canonicalHost?: string,
): string | null {
  try {
    const u = new URL(href.trim(), baseOrigin);
    if (canonicalHost && allowedHosts.includes(u.hostname.toLowerCase())) {
      u.hostname = canonicalHost;
    }
    if (!allowedHosts.some((h) => h.toLowerCase() === u.hostname.toLowerCase())) return null;
    if (!isSafePublicHttpsUrl(u.toString())) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function extractSlideCount(text: string): 2 | 3 | 4 | null {
  if (/\bquad[\s-]*slides?\b|\b4[\s-]*slides?\b|\bslide\s*outs?\s*[:\-]?\s*4\b|\b4\s+slide\s*outs?\b/i.test(text)) {
    return 4;
  }
  if (/\btriple[\s-]*slides?\b|\b3[\s-]*slides?\b|\bslide\s*outs?\s*[:\-]?\s*3\b|\b3\s+slide\s*outs?\b/i.test(text)) {
    return 3;
  }
  if (/\bdouble[\s-]*slides?\b|\bdual[\s-]*slides?\b|\b2[\s-]*slides?\b|\bslide\s*outs?\s*[:\-]?\s*2\b|\b2\s+slide\s*outs?\b/i.test(text)) {
    return 2;
  }
  return null;
}

/** Extract explicit motorcoach length in feet (30–45 ft) or explicit Prevost platform length code. */
export function extractLengthFt(text: string): number | null {
  const ftMatch = /\b(3[0-9]|4[0-5])(?:\.\d)?(?:\s*(?:ft\.?|feet|foot)(?!\w)|'(?!\w))/i.exec(text);
  if (ftMatch) {
    const n = Math.round(Number(ftMatch[1]));
    if (Number.isInteger(n) && n >= 30 && n <= 45) return n;
  }
  if (/\b(?:h\s*3|x\s*3|xlii|xl)[\s-]*45\b/i.test(text)) return 45;
  if (/\bxl[\s-]*40\b/i.test(text)) return 40;
  return null;
}

export function extractMileage(text: string): number | null {
  const patterns = [
    /\bmileage\s*[:\-]?\s*([1-9]\d{0,2}(?:,\d{3})+|\d{3,6})\b/i,
    /\b([1-9]\d{0,2}(?:,\d{3})+|\d{3,6})\s*(?:miles?|mi\.)\b/i,
  ];
  for (const rx of patterns) {
    const m = rx.exec(text);
    if (m) {
      const n = Number(m[1].replace(/,/g, ""));
      if (Number.isInteger(n) && n > 0 && n < 1_000_000) return n;
    }
  }
  return null;
}

export function extractPriceUsd(text: string, minUsd = 100_000): { priceUsd: number | null; priceOnRequest: boolean } {
  if (/\$\s*([1-9]\d{0,2}(?:,\d{3}){1,2})(?:\.\d{2})?(?!\d)/.test(text)) {
    const matches = [...text.matchAll(/\$\s*([1-9]\d{0,2}(?:,\d{3}){1,2})(?:\.\d{2})?(?!\d)/g)];
    for (const m of matches) {
      const n = Number(m[1].replace(/,/g, ""));
      if (Number.isInteger(n) && n >= minUsd && n <= 10_000_000) {
        return { priceUsd: n, priceOnRequest: false };
      }
    }
  }
  return { priceUsd: null, priceOnRequest: true };
}

export function extractPrevostChassis(text: string): string {
  if (/\bh\s*3[\s-]*45\s*vip\b/i.test(text)) return "Prevost H3-45 VIP";
  if (/\bh\s*3[\s-]*45\b|\bprevost\s+h\s*3\b/i.test(text)) return "Prevost H3-45";
  if (/\bx\s*3[\s-]*45\s*vip\b/i.test(text)) return "Prevost X3-45 VIP";
  if (/\bx\s*3[\s-]*45\b|\bprevost\s+x\s*3\b/i.test(text)) return "Prevost X3-45";
  if (/\bx\s*l\s*(?:ii|2)\b|\bxlii\b/i.test(text)) return "Prevost XLII";
  if (/\bxl[\s-]*45\b|\bxlv\b/i.test(text)) return "Prevost XL45";
  if (/\bxl[\s-]*40\b/i.test(text)) return "Prevost XL40";
  return "Prevost";
}

export function extractValidModelYear(text: string, minYear = 1985, maxYear = 2029): number | null {
  const m = /\b((?:19[89]\d|20[0-2]\d))\b/.exec(text);
  if (!m) return null;
  const y = Number(m[1]);
  return Number.isInteger(y) && y >= minYear && y <= maxYear ? y : null;
}

export function extractCommonCoachFeatures(text: string): string[] {
  const found: string[] = [];
  const patterns: Array<[RegExp, (m: RegExpExecArray) => string]> = [
    [/\b(Volvo\s+D13(?:\s+500\s*HP)?)/i, (m) => m[1].trim()],
    [/\b(Detroit\s+(?:Diesel\s+)?(?:Series\s*60|DD15|DD13))/i, (m) => m[1].trim()],
    [/\b(Cummins\s+(?:X15|ISX\d*|ISL\d*|ISX15)(?:\s*\d{3}\s*HP)?)/i, (m) => m[1].trim()],
    [/\b(Allison\s+\d{4}\s*MH)/i, (m) => m[1].trim()],
    [/\b(bath\s*(?:&|and)\s*(?:a\s*)?half|1\.5\s+bath|bath\s*1\/2)/i, () => "Bath and a half"],
    [/\b(2\s+full\s+baths?|two\s+full\s+baths?)/i, () => "Two full baths"],
    [/\b(bunk\s*(?:coach|beds?|model)|triple\s+bunks?)/i, () => "Bunk floorplan"],
    [/\b(\d+\s*kWh\s+lithium[^.,;]{0,20})/i, (m) => m[1].trim()],
    [/\b(lithium(?:-ion)?\s+batter(?:y|ies)|lithium\s+power)/i, () => "Lithium power system"],
    [/\b(solar\s+(?:panels?|array|charging)|[\d,]+\s*W\s+solar)/i, (m) => m[1].trim()],
    [/\b(generator|onan\s+\d+\s*kw|kohler\s+\d+\s*kw)/i, (m) => m[1].trim()],
    [/\b(heated\s+floors?)/i, () => "Heated floors"],
    [/\b(Starlink)\b/i, () => "Starlink"],
    [/\b(Control4|Crestron|Savant|Lutron|RTI\s+Control)/i, (m) => `${m[1].trim()} automation`],
    [/\b(360\s*°?\s*bird'?s?\s*eye\s*camera|360\s+camera)/i, () => "360° camera system"],
    [/\b(washer\s*(?:&|and)\s*dryer)/i, () => "Washer & dryer"],
    [/\b(Aqua-?Hot)/i, () => "Aqua-Hot hydronic heating"],
    [/\b(outdoor\s+(?:entertainment|kitchen|tv)|slide[\s-]*out\s+outdoor\s+kitchen)/i, () => "Outdoor entertainment"],
  ];
  for (const [rx, fmt] of patterns) {
    const match = rx.exec(text);
    if (match) {
      const label = fmt(match);
      if (!found.some((f) => f.toLowerCase() === label.toLowerCase())) found.push(label);
    }
  }
  return found;
}

export function classifyAndDedupeImages(
  rawCandidates: readonly string[],
  extraRejectRx?: RegExp,
): { exteriorImages: string[]; interiorImages: string[]; floorplanImages: string[] } {
  const seen = new Set<string>();
  const exteriorImages: string[] = [];
  const interiorImages: string[] = [];
  const floorplanImages: string[] = [];
  const unlabeledImages: string[] = [];

  for (const raw of rawCandidates) {
    const imgUrl = raw.trim();
    if (!imgUrl || seen.has(imgUrl)) continue;
    seen.add(imgUrl);
    if (extraRejectRx && extraRejectRx.test(imgUrl)) continue;
    if (/logo|icon|favicon|badge|banner|button|avatar|select-bg|fb\.png|instagram\.png|youtube\.png/i.test(imgUrl)) {
      continue;
    }
    if (isFloorplanUrl(imgUrl)) {
      floorplanImages.push(imgUrl);
      continue;
    }
    if (isRejectedLuxuryPhotoUrl(imgUrl)) continue;
    const role = listingPhotoRole(imgUrl);
    if (role === "exterior") exteriorImages.push(imgUrl);
    else if (role === "interior") interiorImages.push(imgUrl);
    else unlabeledImages.push(imgUrl);
  }

  return {
    exteriorImages: [...exteriorImages, ...unlabeledImages],
    interiorImages,
    floorplanImages,
  };
}
