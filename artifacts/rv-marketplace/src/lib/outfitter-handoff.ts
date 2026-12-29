import type { BuyerProfile } from "@workspace/api-client-react";
import { parseSwipeSearch } from "./swipe-session";

type ShoppingProfile = BuyerProfile & {
  buyerZip?: string; buyerPlace?: string; radiusMiles?: number;
  makes?: string[]; fuelType?: string; priceTargetUsd?: number;
};

// The model supplies text, never the link destination. Rebuild only known
// shopper filters, even for markdown, repeated parameters and encoded URLs.
const swipeUrl = /(?:\[[^\]\n]*\]\()?https:\/\/(?:www\.)?matchrv\.com\/swipe\/?(?:\?[^\s)<>"*]*)?\)?(?=$|[\s.,!;:*)])/i;
export function handoff(text: string, p: ShoppingProfile) {
  const match = swipeUrl.exec(text);
  const raw = match?.[0].replace(/^\[[^\]]*\]\(/, "").replace(/[).,!;]+$/, "").replace(/&amp;/g, "&");
  const q = new URLSearchParams(raw?.split("?")[1] ?? "");
  function fallback(key: string, value: unknown) {
    if (!q.has(key) && (typeof value === "number" || typeof value === "string")) q.set(key, String(value));
  }
  fallback("type", p.rvType);
  if (!q.has("zip") && !q.has("place")) {
    fallback("zip", p.buyerZip);
    fallback("place", p.buyerPlace);
  }
  fallback("radius_miles", p.radiusMiles);
  fallback("fuel", p.fuelType);
  if (!q.has("make") && Array.isArray(p.makes)) {
    for (const m of p.makes) if (typeof m === "string") q.append("make", m);
  }
  if (!q.has("price_target") && !q.has("price_min") && !q.has("price_max")) {
    if (p.priceTargetUsd) fallback("price_target", p.priceTargetUsd);
    else {
      fallback("price_min", p.minBudget);
      fallback("price_max", p.maxBudget);
    }
  }
  if (!p.lengthFlexibility) {
    fallback("length_min", p.minLength);
    fallback("length_max", p.maxLength);
  }
  fallback("sleeps_min", p.sleepingCapacity);
  const f = parseSwipeSearch(q.toString());
  const clean = new URLSearchParams();
  for (const [k, v] of Object.entries({
    type: f.rvType, zip: f.zip, place: f.zip ? "" : f.place, radius_miles: f.radiusMiles,
    price_min: f.priceMinUsd, price_max: f.priceMaxUsd, price_target: f.priceTargetUsd,
    length_min: f.lengthMinFt, length_max: f.lengthMaxFt, sleeps_min: f.sleepsMin, fuel: f.fuelType,
  })) if (v) clean.set(k, String(v));
  for (const make of f.makes ?? []) if (/^[\p{L}\d &.'-]+$/u.test(make)) clean.append("make", make);
  return {
    invitation: !!match,
    message: text.replace(swipeUrl, "the matching RVs below"),
    href: "/swipe" + (clean.size ? "?" + clean : ""),
    filters: parseSwipeSearch(clean.toString()),
  };
}
