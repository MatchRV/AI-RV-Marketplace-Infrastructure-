/**
 * Centralized Luxury catalog brand and Prevost converter scope.
 * Preserves legacy two-brand and three-brand query strings while admitting the
 * full approved Luxury manufacturer and converter allowlist.
 */
export const LUXURY_CORE_BRANDS = ["Tiffin", "Newmar", "Foretravel"] as const;

export const LUXURY_CATALOG_BRANDS = [
  "Tiffin",
  "Newmar",
  "Foretravel",
  "Entegra Coach",
  "American Coach",
  "Newell Coach",
  "Marathon Coach",
  "Liberty Coach",
  "Millennium Luxury Coaches",
  "Featherlite Coaches",
  "Emerald Luxury Coaches",
  "LOKI Coach",
  "Country Coach",
  "Royale Coach",
  "Angola Coach",
  "Parliament Coach",
  "Vantare",
  "Blue Bird Wanderlodge",
  "Monaco",
  "Beaver",
] as const;

export type LuxuryCatalogBrand = (typeof LUXURY_CATALOG_BRANDS)[number];

const LUXURY_BRAND_ALIASES: Record<string, LuxuryCatalogBrand> = {
  tiffin: "Tiffin",
  "tiffin motorhomes": "Tiffin",
  newmar: "Newmar",
  foretravel: "Foretravel",
  entegra: "Entegra Coach",
  "entegra coach": "Entegra Coach",
  "american coach": "American Coach",
  newell: "Newell Coach",
  "newell coach": "Newell Coach",
  marathon: "Marathon Coach",
  "marathon coach": "Marathon Coach",
  liberty: "Liberty Coach",
  "liberty coach": "Liberty Coach",
  millennium: "Millennium Luxury Coaches",
  "millennium luxury coaches": "Millennium Luxury Coaches",
  "millennium coach": "Millennium Luxury Coaches",
  featherlite: "Featherlite Coaches",
  "featherlite coaches": "Featherlite Coaches",
  emerald: "Emerald Luxury Coaches",
  "emerald luxury coaches": "Emerald Luxury Coaches",
  "emerald coach": "Emerald Luxury Coaches",
  loki: "LOKI Coach",
  "loki coach": "LOKI Coach",
  "country coach": "Country Coach",
  royale: "Royale Coach",
  "royale coach": "Royale Coach",
  angola: "Angola Coach",
  "angola coach": "Angola Coach",
  parliament: "Parliament Coach",
  "parliament coach": "Parliament Coach",
  vantare: "Vantare",
  wanderlodge: "Blue Bird Wanderlodge",
  "blue bird wanderlodge": "Blue Bird Wanderlodge",
  "blue bird": "Blue Bird Wanderlodge",
  monaco: "Monaco",
  beaver: "Beaver",
};

export function canonicalLuxuryBrand(raw: string | null | undefined): LuxuryCatalogBrand | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return LUXURY_BRAND_ALIASES[key] ?? null;
}

export function isLuxuryCatalogBrand(brand: string | null | undefined): boolean {
  return canonicalLuxuryBrand(brand) !== null;
}

/**
 * Parse a single or comma-separated `make` query string into canonical Luxury brands.
 * Returns undefined if empty or if any entry is not an approved Luxury brand.
 */
export function luxuryMakeScope(rawMake: string): string[] | undefined {
  const trimmed = rawMake.trim();
  if (!trimmed) return undefined;
  if (trimmed === "Tiffin,Newmar") return ["Tiffin", "Newmar"];
  if (trimmed === "Tiffin,Newmar,Foretravel") return ["Tiffin", "Newmar", "Foretravel"];
  const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return undefined;
  const resolved: string[] = [];
  for (const part of parts) {
    const brand = canonicalLuxuryBrand(part);
    if (!brand) return undefined;
    if (!resolved.includes(brand)) resolved.push(brand);
  }
  return resolved.length > 0 ? resolved : undefined;
}
