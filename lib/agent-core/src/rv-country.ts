import type { CanonicalUnit } from "./types.js";

// Snapshots can predate the stock-header check in gcp-inventory. Apply the
// same guard on cold start and reload, before indexing, matching or rendering.
export function guardRvCountry(unit: Pick<CanonicalUnit, "dealer" | "description" | "provenance">): void {
  if (!/^(?:www\.)?rvcountry\.com$/i.test(unit.provenance?.dealerDomain ?? "")) return;
  // This generated sentence duplicates the structured price and is not
  // refreshed when the dealer changes the price. Preserve actual seller copy.
  if (/^(?:used|new)\s+.{1,180}?\s+for sale at RV Country\s*[-–—]\s*\$[\d,.]+(?:\s+in\s+[a-z., ]{1,65})?\.?$/i.test(unit.description?.trim() ?? "")) {
    unit.description = null;
  }
  if (!/^(?:unknown(?: location)?)?$/i.test((unit.dealer.city || "").trim())) return;
  // The historic WA / Mt. Vernon default is not a location observation.
  unit.dealer = { ...unit.dealer, id: "rvcountry.com:unlocated", name: "RV Country",
    city: "", state: "", lat: null, lng: null };
}
