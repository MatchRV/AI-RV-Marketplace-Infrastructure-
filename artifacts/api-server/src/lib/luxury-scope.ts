/** Fixed allowlisted scopes; retain the original two-brand URLs. */
export const LUXURY_CATALOG_BRANDS = ["Tiffin", "Newmar", "Foretravel"] as const;
export function isLuxuryCatalogBrand(brand: string | null | undefined): boolean {
  return LUXURY_CATALOG_BRANDS.some(make => make === brand);
}
export function luxuryMakeScope(rawMake: string): string[] | undefined {
  if (rawMake === "Tiffin,Newmar") return ["Tiffin", "Newmar"];
  if (rawMake === LUXURY_CATALOG_BRANDS.join(",")) return [...LUXURY_CATALOG_BRANDS];
  return undefined;
}
