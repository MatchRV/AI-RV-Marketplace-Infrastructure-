/**
 * Request-time listing photos. URL classification and the per-snapshot shared
 * banner set only. Never fetches or decodes an image.
 */
import { hasPhotoLedLead, orderListingPhotos, photoLedLead } from "@workspace/agent-core";
import { perSnapshot } from "./agent-inventory";
import { getScreenedInventory } from "./screened-inventory";
import { sharedBannerUrls, withoutSharedBanners } from "./shared-banner-photos";

function httpsPhotos(urls: readonly string[] | null | undefined): string[] {
  if (!urls?.length) return [];
  return urls.filter((url) => {
    if (typeof url !== "string" || !url) return false;
    try {
      const parsed = new URL(url);
      return parsed.protocol === "https:" && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  });
}

export function presentListingPhotos(urls: readonly string[] | null | undefined): string[] {
  return orderListingPhotos(withoutSharedBanners(httpsPhotos(urls)));
}

export function presentPhotoLedLead(urls: readonly string[] | null | undefined): string | undefined {
  return photoLedLead(withoutSharedBanners(httpsPhotos(urls)));
}

export function listingHasPhotoLedLead(urls: readonly string[] | null | undefined): boolean {
  return hasPhotoLedLead(withoutSharedBanners(httpsPhotos(urls)));
}

const photoLedScreenedInventory = perSnapshot(() => getScreenedInventory().units.filter((unit) => listingHasPhotoLedLead(unit.images)));

/** Screened inventory units that have a photo-led exterior. Cached per snapshot. */
export function photoLedInventoryUnits() {
  return photoLedScreenedInventory();
}
