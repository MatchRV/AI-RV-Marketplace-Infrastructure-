/**
 * Deterministic listing quality score, out of 100.
 *
 * Rules follow the Washington listing-standard rubric (Dec 27, 2026):
 * real photo quality 30, specification completeness 25, AI-search readability 20,
 * pricing transparency 10, inventory freshness 10, description quality 5.
 *
 * Credit for sleeps, length, weight, and slides requires a snapshot value whose
 * source is dealer_listing or manufacturer_spec and whose confidence is high or
 * medium. A displayed default is not a sourced value.
 *
 * An invalid lead photo hard-excludes the unit from photo-led results regardless
 * of score. An empty image list is an invalid lead. The exclusion does not
 * rewrite the stored record.
 *
 * Photo checks in this pipeline are URL-only. Nothing is fetched or decoded.
 * A visual lead label, when supplied, overrides the URL label.
 */

import { looksLikeCustomerReview } from "./customer-review.js";
import { isUnusableLeadPhotoUrl } from "./listing-photo-exclusions.js";
import { isFloorplanUrl, listingPhotoRole, orderListingPhotos } from "./listing-photos.js";
import type { CanonicalUnit, Fact, RvType } from "./types.js";

export const LISTING_QUALITY_MAX = {
  photoQuality: 30,
  specificationCompleteness: 25,
  aiSearchReadability: 20,
  pricingTransparency: 10,
  inventoryFreshness: 10,
  descriptionQuality: 5,
} as const;

export type LeadLabel =
  | "exterior"
  | "interior"
  | "floorplan"
  | "placeholder_building"
  | "placeholder_logo"
  | "placeholder_noimage"
  | "ad"
  | "stock_photo"
  | "unrelated"
  | "broken"
  | "covered";

const INVALID_LEADS = new Set<LeadLabel>([
  "interior",
  "floorplan",
  "placeholder_building",
  "placeholder_logo",
  "placeholder_noimage",
  "ad",
  "stock_photo",
  "unrelated",
  "broken",
  "covered",
]);

const TYPE_WORDS: Record<RvType, string[]> = {
  travel_trailer: ["travel trailer", "trailer"],
  fifth_wheel: ["fifth wheel", "fifth-wheel", "5th wheel"],
  class_c: ["class c", "class-c", "motorhome", "motor home"],
  class_a: ["class a", "class-a", "motorhome", "motor home"],
  class_b: ["class b", "class-b", "camper van", "motorhome"],
  toy_hauler: ["toy hauler"],
  truck_camper: ["truck camper"],
  popup_camper: ["pop-up", "popup", "pop up", "tent trailer"],
};

const TEMPLATE = /(for sale at|shop the .*stock #|in kent, wa\s*$|currently available at)/i;

export interface ListingQualityEvidence {
  component: keyof typeof LISTING_QUALITY_MAX;
  points: number;
  max: number;
  reasons: string[];
}

export interface ListingQualityScore {
  total: number;
  photoQuality: number;
  specificationCompleteness: number;
  aiSearchReadability: number;
  pricingTransparency: number;
  inventoryFreshness: number;
  descriptionQuality: number;
  leadLabel: LeadLabel;
  hardExcluded: boolean;
  galleryUsableExtra: number;
  errors: string[];
  evidence: ListingQualityEvidence[];
}

export interface ListingQualityOptions {
  /** Freshness is measured from verifiedAt or lastSeenAt to this instant. */
  asOf: string;
  photos?: readonly string[];
  /** Visual-review label. When omitted, the lead is labeled from the URL. */
  leadLabel?: LeadLabel;
  galleryUsableExtra?: number;
  sleepsMismatch?: boolean;
  conditionMismatch?: boolean;
  priceMismatch?: boolean;
  soldOrGone?: boolean;
  /** How many listings share this cleaned description. 3 or more is templated. */
  descriptionRepeatCount?: number;
}

function verified(fact: Fact<number> | null | undefined): boolean {
  if (!fact || fact.value == null || fact.source == null) return false;
  if (fact.confidence !== "high" && fact.confidence !== "medium") return false;
  return fact.source === "dealer_listing" || fact.source === "manufacturer_spec";
}

function cleanDesc(text: string | null | undefined): string {
  return (text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** URL label used when no visual review label is supplied. */
export function urlLeadLabel(url: string | undefined): LeadLabel {
  if (!url) return "broken";
  if (/rvs\.webp(?:$|\?)/i.test(url)) return "placeholder_building";
  if (/no-image-generic|no-image|noimage/i.test(url)) return "placeholder_noimage";
  if (/sumnerrv\/images\/images_202602180600095020334499/i.test(url) || /rv-types\//i.test(url)) return "placeholder_logo";
  if (/valley_rv_og/i.test(url)) return "ad";
  if (isUnusableLeadPhotoUrl(url)) return "ad";
  if (isFloorplanUrl(url)) return "floorplan";
  const role = listingPhotoRole(url);
  if (role === "interior") return "interior";
  if (role === "floorplan") return "floorplan";
  // Unlabeled unit photos are scored as exterior only when the URL is not an
  // interior, floorplan, ad, or placeholder. The angle itself is not visible
  // from the URL. See docs/listing-quality-score.md.
  return "exterior";
}

function galleryExtra(photos: readonly string[], lead: string | undefined): number {
  let count = 0;
  for (const url of photos) {
    if (!url || url === lead) continue;
    if (isFloorplanUrl(url) || isUnusableLeadPhotoUrl(url)) continue;
    count += 1;
  }
  return count;
}

function galleryPoints(extra: number): number {
  if (extra >= 6) return 10;
  if (extra >= 3) return 7;
  if (extra >= 1) return 4;
  return 0;
}

function leadsIdentity(unit: CanonicalUnit, text: string): boolean {
  const head = text.slice(0, 220).toLowerCase();
  const make = unit.make.toLowerCase().split(/\s+/)[0] ?? "";
  const model = unit.model.toLowerCase().split(/\s+/)[0] ?? "";
  const types = TYPE_WORDS[unit.rvType] ?? [];
  return Boolean(unit.year) && head.includes(String(unit.year)) && Boolean(make) && head.includes(make) && Boolean(model) && head.includes(model) && types.some((word) => head.includes(word));
}

function ageDays(asOf: string, seen: string | undefined): number | null {
  if (!seen) return null;
  const later = Date.parse(asOf);
  const earlier = Date.parse(seen);
  if (!Number.isFinite(later) || !Number.isFinite(earlier)) return null;
  return (later - earlier) / 86_400_000;
}

/** Score one listing. Does not mutate `unit`. */
export function scoreListingQuality(unit: CanonicalUnit, options: ListingQualityOptions): ListingQualityScore {
  const photos = orderListingPhotos(options.photos ?? unit.images);
  const lead = photos[0];
  const leadLabel = options.leadLabel ?? urlLeadLabel(lead);
  const hardExcluded = !lead || INVALID_LEADS.has(leadLabel);
  const extra = options.galleryUsableExtra ?? galleryExtra(photos, lead);
  const errors: string[] = [];

  const leadPts = leadLabel === "exterior" && !hardExcluded ? 20 : 0;
  if (leadPts === 0) errors.push(`lead_${leadLabel}`);
  const galPts = galleryPoints(extra);
  if (extra === 0) errors.push("gallery_thin");
  const photoQuality = leadPts + galPts;

  const sleepsOk = verified(unit.sleeps) && !options.sleepsMismatch;
  const lengthOk = verified(unit.lengthFt);
  const weightOk = verified(unit.dryWeightLbs) || verified(unit.gvwrLbs);
  const slidesOk = verified(unit.slideouts);
  const typeOk = Boolean(unit.rvType);
  const conditionOk = (unit.condition === "new" || unit.condition === "used") && !options.conditionMismatch;
  const specificationCompleteness =
    (sleepsOk ? 6 : 0) + (lengthOk ? 5 : 0) + (weightOk ? 5 : 0) + (slidesOk ? 4 : 0) + (typeOk ? 3 : 0) + (conditionOk ? 2 : 0);
  if (!sleepsOk) errors.push("sleeps_unverified");
  if (!lengthOk) errors.push("length_missing");
  if (!weightOk) errors.push("weight_missing");
  if (!slidesOk) errors.push("slides_unverified");
  if (!conditionOk) errors.push("condition_unverified");

  const price = unit.priceUsd.value;
  const priceReal = typeof price === "number" && price >= 1000;
  const listingUrl = unit.provenance?.listingUrl;
  const aiSearchReadability =
    (unit.year && unit.make && unit.model && unit.rvType ? 4 : 0) +
    (sleepsOk ? 4 : 0) +
    (lengthOk ? 3 : 0) +
    (weightOk ? 3 : 0) +
    (slidesOk ? 2 : 0) +
    (priceReal ? 2 : 0) +
    (listingUrl ? 2 : 0);
  if (!listingUrl) errors.push("provenance_url_missing");

  let pricingTransparency = 0;
  if (priceReal) pricingTransparency += 7;
  else errors.push("price_not_real");
  if (unit.priceUsd.source === "dealer_listing") pricingTransparency += 1;
  if (options.priceMismatch) errors.push("price_mismatch");
  else pricingTransparency += 2;

  let inventoryFreshness = 0;
  const seen = unit.provenance?.verifiedAt || unit.provenance?.lastSeenAt;
  const age = ageDays(options.asOf, seen);
  if (options.soldOrGone) {
    errors.push("sold_or_gone");
  } else if (unit.status === "unknown") {
    errors.push("status_unknown");
  } else if (age == null) {
    errors.push("freshness_unverified");
  } else if (age <= 7) {
    inventoryFreshness = 10;
  } else if (age <= 14) {
    inventoryFreshness = 7;
    errors.push("stale_8_14d");
  } else if (age <= 30) {
    inventoryFreshness = 4;
    errors.push("stale_15_30d");
  } else {
    errors.push("stale_over_30d");
  }

  const text = cleanDesc(unit.description);
  const review = looksLikeCustomerReview(text);
  const thin = Boolean(text) && (text.length < 140 || TEMPLATE.test(text) || (options.descriptionRepeatCount ?? 1) >= 3);
  let descriptionQuality = 0;
  if (text && !review) descriptionQuality += 1;
  if (text && !review && leadsIdentity(unit, text)) descriptionQuality += 2;
  if (text && !review && !thin) descriptionQuality += 1;
  if (text && !review && !thin && text.length >= 160) descriptionQuality += 1;
  if (!text) errors.push("description_missing");
  else if (review) errors.push("description_is_review");
  else {
    if (!leadsIdentity(unit, text)) errors.push("description_no_identity_lead");
    if (thin) errors.push("description_thin_or_template");
  }

  const evidence: ListingQualityEvidence[] = [
    { component: "photoQuality", points: photoQuality, max: 30, reasons: [`lead ${leadLabel}`, `${extra} extra usable gallery images`] },
    { component: "specificationCompleteness", points: specificationCompleteness, max: 25, reasons: errors.filter((error) => /sleeps|length|weight|slides|condition/.test(error)) },
    { component: "aiSearchReadability", points: aiSearchReadability, max: 20, reasons: [listingUrl ? "listing URL present" : "listing URL missing"] },
    { component: "pricingTransparency", points: pricingTransparency, max: 10, reasons: [priceReal ? "numeric price" : "no real price"] },
    { component: "inventoryFreshness", points: inventoryFreshness, max: 10, reasons: [age == null ? "no verified date" : `${age.toFixed(1)} days before as-of`] },
    { component: "descriptionQuality", points: descriptionQuality, max: 5, reasons: [review ? "customer review" : thin ? "thin or templated" : "description scored"] },
  ];

  return {
    total: photoQuality + specificationCompleteness + aiSearchReadability + pricingTransparency + inventoryFreshness + descriptionQuality,
    photoQuality,
    specificationCompleteness,
    aiSearchReadability,
    pricingTransparency,
    inventoryFreshness,
    descriptionQuality,
    leadLabel,
    hardExcluded,
    galleryUsableExtra: extra,
    errors,
    evidence,
  };
}

export function listingQualityErrors(_unit: CanonicalUnit, score: ListingQualityScore): string[] {
  return score.errors;
}
