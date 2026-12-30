/**
 * Images repeated across many different units of the same dealer are a strong
 * banner / membership / fee-promo signal. Computed once per snapshot from URLs
 * only — nothing is fetched or decoded on a request path.
 */
import type { CanonicalUnit } from "@workspace/agent-core";
import { perSnapshot } from "./agent-inventory";
import { getScreenedInventory } from "./screened-inventory";

import { dealerPhotoPrefix, dealerPhotos } from "./dealer-photo-index";

const REPEAT_THRESHOLD = 3;

function photoKey(url: string): string {
  return url.split("#")[0].split("?")[0].trim().toLowerCase();
}

export function sharedBannerUrlsFor(units: readonly CanonicalUnit[], threshold = REPEAT_THRESHOLD): Set<string> {
  const byDealer = new Map<string, Map<string, Set<string>>>();
  for (const unit of units) {
    const dealer = unit.dealer?.id || unit.provenance?.dealerDomain || "";
    if (!dealer) continue;
    let photos = byDealer.get(dealer);
    if (!photos) {
      photos = new Map();
      byDealer.set(dealer, photos);
    }
    const seen = new Set<string>();
    for (const raw of unit.images ?? []) {
      if (typeof raw !== "string" || !raw) continue;
      const key = photoKey(raw);
      if (seen.has(key)) continue;
      seen.add(key);
      let ids = photos.get(key);
      if (!ids) {
        ids = new Set();
        photos.set(key, ids);
      }
      ids.add(unit.id);
    }
  }
  const banners = new Set<string>();
  for (const photos of byDealer.values()) {
    for (const [url, ids] of photos) {
      if (ids.size >= threshold) banners.add(url);
    }
  }
  return banners;
}

const bannersFor = perSnapshot(() => sharedBannerUrlsFor(getScreenedInventory().units));

export function sharedBannerUrls(): Set<string> {
  return bannersFor();
}

export function isSharedBannerUrl(url: string, banners = sharedBannerUrls()): boolean {
  if (!url) return false;
  const key = photoKey(url);
  if (banners.has(key)) return true;
  // Confirmed placeholder and both broken CDN renditions. Keep replacement uploads eligible.
  if (key === "https://d17qgzvii7d4wm.cloudfront.net/s3/img.rv/3200/i/5096859/o/1_3200_5096859_309192763.jpg" ||
      (key.startsWith("https://assets-cdn.interactcp.com/wehrrvs/unit_photo/") &&
       key.endsWith("/unit_photo_202609170346415559764421.jpg"))) return true;
  if (key.startsWith(dealerPhotoPrefix) && dealerPhotos.has(key.slice(dealerPhotoPrefix.length))) return true;
  const file = key.slice(key.lastIndexOf("/") + 1);
  return /(?:^|[-_.])(?:dealer(?:ship)?[-_]?(?:lot|aerial|sign|building|promo|banner|storefront)|membership[-_]?ad|financing[-_]?banner|promotional[-_]?banner|billboard)(?:[-_.]|$)/.test(file);
}

export function withoutSharedBanners(urls: readonly string[] | null | undefined, banners = sharedBannerUrls()): string[] {
  if (!urls?.length) return [];
  return urls.filter((url) => typeof url === "string" && url.length > 0 && !isSharedBannerUrl(url, banners));
}
