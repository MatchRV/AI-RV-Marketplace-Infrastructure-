/**
 * Product-feed lead image selection. URL classification only: nothing here
 * fetches or decodes an image, so request handlers and the local export can
 * share the same rule.
 *
 * A feed lead must be an https photo of the unit: an exterior, or an unlabeled
 * camera shot. Floorplans, interiors, placeholders, ads, relative URLs and
 * non-https URLs are rejected. When the stored first image is invalid, a
 * gallery alternative is used. When none exists, the unit is excluded.
 */

import { isFloorplanUrl, listingPhotoRole, orderListingPhotos } from "./listing-photos.js";
import { isUnusableLeadPhotoUrl } from "./listing-photo-exclusions.js";

export type FeedLeadRejectReason =
  | "missing"
  | "relative"
  | "non_https"
  | "credentials"
  | "placeholder_or_ad"
  | "floorplan"
  | "interior"
  | "svg"
  | "no_exterior_lead";

export interface FeedLeadDecision {
  url: string | null;
  /** Why the stored first image was rejected, when it was. */
  storedLeadReason: FeedLeadRejectReason | null;
  /** True when a later gallery photo replaced an invalid stored lead. */
  repaired: boolean;
  excluded: boolean;
  excludeReason: FeedLeadRejectReason | null;
}

function httpsUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Classify one candidate URL. Does not fetch. */
export function feedLeadRejectReason(url: string | null | undefined): FeedLeadRejectReason | null {
  if (!url || typeof url !== "string" || !url.trim()) return "missing";
  const trimmed = url.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("./") || !/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return "relative";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "relative";
  }
  if (parsed.username || parsed.password) return "credentials";
  if (parsed.protocol !== "https:") return "non_https";
  if (/\.svg(?:$|\?)/i.test(parsed.pathname)) return "svg";
  if (isUnusableLeadPhotoUrl(trimmed)) return "placeholder_or_ad";
  if (isFloorplanUrl(trimmed)) return "floorplan";
  const role = listingPhotoRole(trimmed);
  if (role === "interior" || role === "floorplan") return role === "floorplan" ? "floorplan" : "interior";
  if (role !== "exterior" && role !== "photo") return "no_exterior_lead";
  return null;
}

/** First valid exterior or unlabeled unit photo, else null. */
export function feedLeadImage(urls: readonly string[] | null | undefined): string | null {
  if (!urls?.length) return null;
  for (const url of orderListingPhotos(urls)) {
    if (feedLeadRejectReason(url) === null && httpsUrl(url)) return url;
  }
  return null;
}

/** Decide the feed lead for one listing, including whether an invalid stored lead was repaired. */
export function decideFeedLead(urls: readonly string[] | null | undefined): FeedLeadDecision {
  const stored = urls?.find((url) => typeof url === "string" && url.length > 0) ?? null;
  const storedLeadReason = feedLeadRejectReason(stored);
  const url = feedLeadImage(urls);
  if (!url) {
    return {
      url: null,
      storedLeadReason: storedLeadReason ?? "missing",
      repaired: false,
      excluded: true,
      excludeReason: storedLeadReason ?? "no_exterior_lead",
    };
  }
  return {
    url,
    storedLeadReason,
    repaired: storedLeadReason !== null && url !== stored,
    excluded: false,
    excludeReason: null,
  };
}
