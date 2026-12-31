/**
 * Factory-order / order-only offers.
 *
 * Some dealer pages are ads for a model the factory can still build, not a
 * unit sitting on the lot. Those offers must stay out of verified stock,
 * advertised prices, compare, and product feeds. Detection is conservative:
 * a real VIN is treated as stock, and missing VIN alone is never enough.
 */

export const ORDER_ONLY_CTA = "Ask about build time and a quote";
export const ORDER_ONLY_LABEL = "Order-only";

/** Explicit factory-order advertising. Past-tense "factory ordered" on a used unit is not this. */
const ORDER_AD =
  /\b(?:now ordering|factory[- ]orders?(?!\s+only\b)|build[- ]to[- ]order|built[- ]to[- ]order|available to order|order yours(?: today)?|accepting (?:factory )?orders|on[- ]order only|special[- ]order only)\b/i;

export interface OrderOnlyInput {
  vin?: string | null;
  stockNumber?: string | null;
  title?: string | null;
  description?: string | null;
  features?: readonly string[] | null;
  images?: readonly string[] | null;
  orderOnly?: boolean;
}

function realVin(vin: string | null | undefined): boolean {
  const v = (vin ?? "").trim();
  return v.length >= 11 && !/^0+$/.test(v);
}

function orderStockSignal(stock: string | null | undefined): boolean {
  const s = (stock ?? "").trim();
  if (!s) return true;
  // Floorplan-like stock ids (27EXDP) and explicit order prefixes are not lot stock numbers.
  return /^(?:ord(?:er)?[-_]?)/i.test(s) || /^[0-9]{2}[A-Z]{2,}[A-Z0-9]*$/i.test(s);
}

/**
 * True when the listing is a factory-order ad rather than verified stock.
 * Requires explicit order wording, no real VIN, and a missing stock signal
 * (no photos, or a stock id that looks like a floorplan / order placeholder).
 */
export function isOrderOnlyOffer(unit: OrderOnlyInput | null | undefined): boolean {
  if (!unit) return false;
  if (unit.orderOnly === true) return true;
  if (realVin(unit.vin)) return false;
  const blob = [unit.title, unit.description, ...(unit.features ?? [])].filter(Boolean).join(" \n ");
  if (!ORDER_AD.test(blob)) return false;
  const images = (unit.images ?? []).filter((url) => typeof url === "string" && url.length > 0);
  return images.length === 0 || orderStockSignal(unit.stockNumber);
}

/** Stamp `orderOnly` on units already in a snapshot. Does not drop the record. */
export function stampOrderOnlyFlags<T extends OrderOnlyInput>(units: T[]): number {
  let marked = 0;
  for (const unit of units) {
    if (isOrderOnlyOffer(unit)) {
      unit.orderOnly = true;
      marked += 1;
    }
  }
  return marked;
}
