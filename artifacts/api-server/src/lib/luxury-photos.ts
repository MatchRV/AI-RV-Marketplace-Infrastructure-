/**
 * Strict, request-safe Luxury photo URL screening and role classification.
 *
 * Zero network fetches and zero image decoding happen in this module: it uses
 * only URL/path signals and optional precomputed offline/background verdicts.
 */
import { isFloorplanUrl, listingPhotoRole } from "@workspace/agent-core";

export type LuxuryPhotoVerdictStatus =
  | "valid_exterior"
  | "valid_interior"
  | "valid_photo"
  | "invalid_broken"
  | "invalid_diagram"
  | "invalid_placeholder"
  | "invalid_small"
  | "invalid_content_type"
  | "invalid_url"
  | "unknown";

export interface LuxuryPhotoVerdict {
  status: LuxuryPhotoVerdictStatus;
  checkedAt: string;
  width?: number;
  height?: number;
  reason?: string;
}

export interface LuxuryPhotoClassification {
  leadExterior: string | null;
  exteriorCandidates: string[];
  interiorPhotos: string[];
  gallery: string[];
  rejectedCount: number;
  hasCompleteGallery: boolean;
  exclusionReason: string | null;
}

const PRIVATE_OR_LOCAL_HOST =
  /^(?:localhost|.*\.localhost|.*\.local|.*\.internal|metadata\.google\.internal|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|0\.\d+\.\d+\.\d+|\[.*\])$/i;

const REJECTED_PHOTO_URL_RX = new RegExp(
  [
    "placeholder",
    "no[-_ ]?(?:image|photo|pic|img)",
    "image[-_ ]?(?:coming|not[-_ ]?available|missing|unavailable|pending)",
    "coming[-_ ]?soon",
    "comingsoon",
    "in[-_ ]?transit",
    "unit[-_ ]?in[-_ ]?transit",
    "not[-_ ]?available",
    "unavailable",
    "missing",
    "default[-_ ]?(?:image|photo|rv|unit|pic|img)",
    "(?:^|[/_.-])default\\.(?:webp|jpe?g|png|gif)$",
    "fallback",
    "generic",
    "watermark",
    "dealer[-_ ]?logo",
    "manufacturer[-_ ]?logo",
    "(?:^|[/_.-])logo(?:[/_.-]|$)",
    "(?:^|[/_.-])badge(?:[/_.-]|$)",
    "(?:^|[/_.-])banner(?:[/_.-]|$)",
    "redpngsold",
    "(?:^|[/_.-])sold(?:[/_.-]|$)",
    "(?:^|[/_.-])pending(?:[/_.-]|$)",
    "stock[-_ ]?(?:photo|image|pic)",
    "\\/sku\\/",
    "\\/rvs\\.(?:webp|jpe?g|png)$",
    "spec[-_ ]?sheet",
    "brochure",
    "diagram",
    "blueprint",
    "unit[-_ ]?tech[-_ ]?drawing",
    "tech[-_ ]?draw(?:ing)?",
    "floor[-_ ]?plan",
    "floorplan",
    "layout[-_ ]?(?:plan|drawing|sheet)",
  ].join("|"),
  "i",
);

const NON_IMAGE_EXT_RX = /\.(?:pdf|svg|html?|php|txt|xml|json|mp4|webm|mov|zip)$/i;

/** Check that a URL is a safe public HTTPS URL (no credentials, non-default port, localhost, or IP literal). */
export function isSafePublicHttpsUrl(raw: string): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (trimmed.length < 12 || trimmed.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host.includes(".")) return false;
  if (PRIVATE_OR_LOCAL_HOST.test(host)) return false;
  // Reject bare IPv4/IPv6 literals even if public to prevent direct IP SSRF tricks.
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return false;
  return true;
}

/** True when a photo URL identifies a floorplan, placeholder, logo, sold graphic, stock photo, or unsafe link. */
export function isRejectedLuxuryPhotoUrl(raw: string): boolean {
  if (!isSafePublicHttpsUrl(raw)) return true;
  if (isFloorplanUrl(raw)) return true;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return true;
  }
  const path = decodeURIComponent(parsed.pathname).toLowerCase();
  if (NON_IMAGE_EXT_RX.test(path)) return true;
  if (REJECTED_PHOTO_URL_RX.test(path)) return true;
  // Check filename-ish query parameters (e.g. ?file=coming-soon.jpg)
  if (parsed.search && REJECTED_PHOTO_URL_RX.test(parsed.search)) return true;
  return false;
}

function isVerdictRejected(verdict: LuxuryPhotoVerdict | undefined): boolean {
  if (!verdict) return false;
  return (
    verdict.status === "invalid_broken" ||
    verdict.status === "invalid_diagram" ||
    verdict.status === "invalid_placeholder" ||
    verdict.status === "invalid_small" ||
    verdict.status === "invalid_content_type" ||
    verdict.status === "invalid_url"
  );
}

/**
 * Classify a listing's photo array strictly for MatchRV Luxury.
 *
 * Fails closed when there are no usable non-floorplan, non-interior-only exterior
 * candidates (e.g., empty array, only floorplans/placeholders, or only URLs
 * explicitly labeled as interior shots).
 */
export function classifyLuxuryPhotos(
  urls: readonly string[] | null | undefined,
  opts: {
    failedUrls?: ReadonlySet<string>;
    verdicts?: ReadonlyMap<string, LuxuryPhotoVerdict>;
  } = {},
): LuxuryPhotoClassification {
  const list = Array.isArray(urls) ? urls.filter((u): u is string => typeof u === "string" && u.trim().length > 0) : [];
  if (list.length === 0) {
    return {
      leadExterior: null,
      exteriorCandidates: [],
      interiorPhotos: [],
      gallery: [],
      rejectedCount: 0,
      hasCompleteGallery: false,
      exclusionReason: "no_photos",
    };
  }

  const seen = new Set<string>();
  const explicitExterior: string[] = [];
  const unlabeledPhotos: string[] = [];
  const interiorPhotos: string[] = [];
  let rejectedCount = 0;
  let floorplanCount = 0;
  let placeholderCount = 0;
  let invalidVerdictCount = 0;

  for (const raw of list) {
    const url = raw.trim();
    if (seen.has(url)) continue;
    seen.add(url);

    if (opts.failedUrls?.has(url)) {
      rejectedCount++;
      invalidVerdictCount++;
      continue;
    }

    const verdict = opts.verdicts?.get(url);
    if (isVerdictRejected(verdict)) {
      rejectedCount++;
      invalidVerdictCount++;
      continue;
    }

    if (isFloorplanUrl(url)) {
      floorplanCount++;
      rejectedCount++;
      continue;
    }

    if (isRejectedLuxuryPhotoUrl(url)) {
      placeholderCount++;
      rejectedCount++;
      continue;
    }

    const role = listingPhotoRole(url);
    if (verdict?.status === "valid_exterior" || role === "exterior") {
      explicitExterior.push(url);
    } else if (verdict?.status === "valid_interior" || role === "interior") {
      interiorPhotos.push(url);
    } else {
      unlabeledPhotos.push(url);
    }
  }

  const exteriorCandidates = [...explicitExterior, ...unlabeledPhotos];
  const gallery = [...exteriorCandidates, ...interiorPhotos];
  const leadExterior = exteriorCandidates[0] ?? null;

  if (!leadExterior) {
    let exclusionReason = "no_usable_exterior_photo";
    if (interiorPhotos.length > 0) exclusionReason = "no_exterior_photo";
    else if (floorplanCount > 0 && placeholderCount === 0 && invalidVerdictCount === 0) exclusionReason = "floorplan_only";
    else if (placeholderCount > 0 || invalidVerdictCount > 0) exclusionReason = "placeholder_or_invalid_photos";
    return {
      leadExterior: null,
      exteriorCandidates: [],
      interiorPhotos,
      gallery: [],
      rejectedCount,
      hasCompleteGallery: false,
      exclusionReason,
    };
  }

  const hasCompleteGallery =
    exteriorCandidates.length >= 2 && (interiorPhotos.length >= 1 || gallery.length >= 5);

  return {
    leadExterior,
    exteriorCandidates,
    interiorPhotos,
    gallery,
    rejectedCount,
    hasCompleteGallery,
    exclusionReason: null,
  };
}
