/**
 * Lead-photo selection for listing cards, galleries, and share images.
 *
 * Dealer feeds store photos as bare URLs. Some platforms put a floorplan or
 * spec sheet first (Interact `unit_tech_drawing`, filenames that say
 * floorplan). This reorders at read time and does not change stored arrays.
 *
 * A floorplan stays in the gallery, after the photos. It leads only when the
 * listing has no other image. When the URL itself says exterior or interior,
 * the exterior shot is preferred.
 *
 * Dealer building images, logos, ads, banners, "no photo" placeholders and
 * images an offline check recorded as broken are dropped entirely, so they
 * never lead and never appear in the gallery. A shared stock interior is
 * ranked with interiors. If nothing usable is left, the result is empty and
 * the card shows its existing no-photo state. URL checks only: nothing is
 * fetched or decoded.
 *
 * Photo-led surfaces (cards, swipe, homepage, agent results) require a real
 * unit photo: an exterior or an unlabeled camera shot of the RV. Interiors
 * and floorplans stay in the detail gallery. A floorplan-only listing can
 * still open on its detail page.
 */

import {
  isStockInteriorUrl,
  isUnusableLeadPhotoUrl,
} from "./listing-photo-exclusions.js";

const FLOORPLAN_URL =
  /unit_tech_drawing|tech[_-]?draw(?:ing)?s?|floor[-_ ]?plans?|floorplans?/i;

const EXTERIOR_URL =
  /(?:^|[/_.-])(?:exterior|outside|ext(?:erior)?[-_ ]?(?:front|side|rear|shot|photo|view)?|front[-_ ]?(?:view|shot|exterior)|driver[-_ ]?side|passenger[-_ ]?side)(?:[/_.-]|$)/i;

const INTERIOR_URL =
  /(?:^|[/_.-])(?:interior|inside|cabin|cockpit|bedroom|kitchen|bathroom|living[-_ ]?area)(?:[/_.-]|$)/i;

export type ListingPhotoRole = "exterior" | "interior" | "photo" | "floorplan";

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/** True when the URL or filename identifies a floorplan or tech drawing. */
export function isFloorplanUrl(url: string): boolean {
  if (!url) return false;
  return FLOORPLAN_URL.test(pathOf(url)) || FLOORPLAN_URL.test(url);
}

export function listingPhotoRole(url: string): ListingPhotoRole {
  if (isFloorplanUrl(url)) return "floorplan";
  if (isStockInteriorUrl(url)) return "interior";
  const path = pathOf(url);
  if (EXTERIOR_URL.test(path)) return "exterior";
  if (INTERIOR_URL.test(path)) return "interior";
  return "photo";
}

const ROLE_RANK: Record<ListingPhotoRole, number> = {
  exterior: 0,
  photo: 1,
  interior: 2,
  floorplan: 3,
};

/**
 * Photos first (exterior, then unlabeled, then interior), floorplans last.
 * Stable within each group so the dealer's order is otherwise preserved.
 * A floorplan-only gallery is returned unchanged. Placeholders, ads, banners
 * and known-broken images are removed first.
 */
export function orderListingPhotos(urls: readonly string[] | null | undefined): string[] {
  if (!urls?.length) return [];
  const items = urls.filter((u): u is string => typeof u === "string" && u.length > 0 && !isUnusableLeadPhotoUrl(u));
  if (items.length <= 1) return items.slice();
  const ranked = items.map((url, index) => ({ url, index, rank: ROLE_RANK[listingPhotoRole(url)] }));
  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ranked.map((item) => item.url);
}

/** First image after floorplans are moved behind photos. */
export function leadListingPhoto(urls: readonly string[] | null | undefined): string | undefined {
  return orderListingPhotos(urls)[0];
}

/**
 * Lead for photo-led cards. Must be a real unit photo of this listing:
 * exterior or unlabeled camera shot. Interiors, floorplans, ads and banners
 * never lead here. Returns undefined when no such photo exists.
 */
export function photoLedLead(urls: readonly string[] | null | undefined): string | undefined {
  for (const url of orderListingPhotos(urls)) {
    const role = listingPhotoRole(url);
    if (role === "exterior" || role === "photo") return url;
  }
  return undefined;
}

/** True when a photo-led card can show this listing. */
export function hasPhotoLedLead(urls: readonly string[] | null | undefined): boolean {
  return photoLedLead(urls) !== undefined;
}
