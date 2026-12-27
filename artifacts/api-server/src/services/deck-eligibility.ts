import { isFloorplanUrl, unitMakeModel, type CanonicalUnit } from "@workspace/agent-core";
import { usablePhotoUrl } from "./search-ready";

const PRICE_SOURCES = new Set(["dealer_listing", "derived_text"]);

function publishedPrice(u: CanonicalUnit): number | null {
  const p = u.priceUsd;
  return p.value !== null && p.value > 0 && p.source !== null && PRICE_SOURCES.has(p.source) ? p.value : null;
}

/** Deck photos must be the dealer's own shots: drop catalog/stock images some feeds mix in (e.g. ".../sku/.../originals/..."). Floorplans stay in the gallery and are reordered behind photos. */
export const deckPhoto = (url: string) => {
  try {
    if (isFloorplanUrl(url)) {
      const parsed = new URL(url);
      return parsed.protocol === "https:" && !parsed.username && !parsed.password && !/\/sku\//i.test(parsed.pathname);
    }
    return usablePhotoUrl(url) && !/\/sku\//i.test(new URL(url).pathname);
  } catch {
    return false;
  }
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** The make field sometimes holds the dealer's own name ("Camper City"); that is not a brand and would leak the dealer. */
export function displayMake(u: CanonicalUnit): string | null {
  const mm = unitMakeModel(u);
  const brand = (mm.brand || "").trim();
  if (!brand || /unknown|unspecified/i.test(brand)) return null;
  if (mm.brandSource === "raw_make") {
    const b = norm(brand), d = norm(u.dealer.name ?? "");
    if (b && d && (d.includes(b) || b.includes(d))) return null;
  }
  return brand;
}

export function deckEligible(u: CanonicalUnit): boolean {
  return u.status === "available" && u.year > 1980 && publishedPrice(u) !== null &&
    !!u.model && !/unknown|unspecified/i.test(u.model) && displayMake(u) !== null &&
    !!u.dealer?.name && !!u.dealer.city && !!u.dealer.state &&
    u.images.some(deckPhoto);
}
