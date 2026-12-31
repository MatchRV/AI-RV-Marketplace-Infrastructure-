import { isCargoListing } from "./mcp-inventory-quality";
import { hasPhotoLedLead, isFloorplanUrl, photoLedLead, unitMakeModel, type CanonicalUnit } from "@workspace/agent-core";
import { usablePhotoUrl } from "./search-ready";
import { presentListingPhotos, presentPhotoLedLead } from "./listing-photo-present";
import { perSnapshot } from "./agent-inventory";
import { getScreenedInventory } from "./screened-inventory";

const PRICE_SOURCES = new Set(["dealer_listing", "derived_text"]);

function publishedPrice(u: CanonicalUnit): number | null {
  if (u.orderOnly) return null;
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

export function deckPhotos(u: CanonicalUnit): string[] {
  return presentListingPhotos(u.images.filter(deckPhoto));
}

const screenedLeadById = perSnapshot(() => {
  const map = new Map<string, string | undefined>();
  for (const unit of getScreenedInventory().units) {
    map.set(unit.id, presentPhotoLedLead(unit.images.filter(deckPhoto)));
  }
  return map;
});

export function deckLeadPhoto(u: CanonicalUnit): string | undefined {
  const screened = getScreenedInventory().byId.get(u.id);
  if (screened && screened.images === u.images) return screenedLeadById().get(u.id);
  return presentPhotoLedLead(u.images.filter(deckPhoto));
}

const eligibleScreened = perSnapshot(() => getScreenedInventory().units.filter(deckEligible));
export const deckEligibleScreenedUnits = () => eligibleScreened().slice();

export function deckEligible(u: CanonicalUnit): boolean {
  return !isCargoListing(u) && u.status === "available" && u.year > 1980 && publishedPrice(u) !== null &&
    !!u.model && !/unknown|unspecified/i.test(u.model) && displayMake(u) !== null &&
    !!u.dealer?.name && !!u.dealer.city && !!u.dealer.state &&
    !!deckLeadPhoto(u);
}

export { hasPhotoLedLead, photoLedLead };
