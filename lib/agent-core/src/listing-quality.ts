/**
 * Deterministic listing quality score, out of 100.
 *
 * Points: real photo quality 30, specification completeness 25, AI-search
 * readability 20, pricing transparency 10, inventory freshness 10,
 * description quality 5.
 *
 * Missing or unverified fields earn no credit. A field is verified only when
 * its Fact has a value and a source of dealer_listing, or manufacturer_spec
 * with a sourceUrl. derived_text, derived_model_code, computed, learned, and
 * reference_table do not earn credit.
 *
 * An invalid primary photo is a separate hard exclusion from photo-led
 * results. The score never overrides that exclusion, and the exclusion never
 * changes the stored source record.
 *
 * Photo checks are URL-only. Nothing is fetched or decoded.
 */

import { isFloorplanUrl, listingPhotoRole, orderListingPhotos, photoLedLead } from "./listing-photos.js";
import type { CanonicalUnit, Fact, RvType } from "./types.js";

export const LISTING_QUALITY_MAX = {
  photoQuality: 30,
  specificationCompleteness: 25,
  aiSearchReadability: 20,
  pricingTransparency: 10,
  inventoryFreshness: 10,
  descriptionQuality: 5,
} as const;

export type ListingQualityComponent = keyof typeof LISTING_QUALITY_MAX;

export interface ListingQualityEvidence {
  component: ListingQualityComponent;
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
  /** True when photo-led cards may show this listing. Independent of `total`. */
  photoLedEligible: boolean;
  evidence: ListingQualityEvidence[];
}

export interface ListingQualityOptions {
  /** Snapshot build time. Freshness is measured against this, not the wall clock. */
  builtAt: string;
  /** Presented gallery after shared-banner removal. Defaults to URL-ordered source images. */
  photos?: readonly string[];
}

const MOTORIZED: ReadonlySet<RvType> = new Set(["class_a", "class_b", "class_c"]);

function verified<T>(fact: Fact<T> | null | undefined): fact is Fact<T> & { value: T } {
  if (!fact || fact.value == null || fact.source == null) return false;
  if (fact.source === "dealer_listing") return true;
  return fact.source === "manufacturer_spec" && typeof fact.sourceUrl === "string" && fact.sourceUrl.length > 0;
}

function daysBetween(laterIso: string, earlierIso: string): number | null {
  const later = Date.parse(laterIso);
  const earlier = Date.parse(earlierIso);
  if (!Number.isFinite(later) || !Number.isFinite(earlier)) return null;
  return (later - earlier) / 86_400_000;
}

function sentenceCount(text: string): number {
  return text.split(/[.!?]+/).map((part) => part.trim()).filter((part) => part.length >= 12).length;
}

function scorePhotos(unit: CanonicalUnit, photos: readonly string[]): ListingQualityEvidence {
  const reasons: string[] = [];
  let points = 0;
  const lead = photoLedLead(photos);
  const roles = photos.map((url) => listingPhotoRole(url));
  const unitPhotos = roles.filter((role) => role === "exterior" || role === "photo" || role === "interior").length;
  const floorplans = photos.filter((url) => isFloorplanUrl(url)).length;

  if (lead) {
    points += 16;
    reasons.push("photo-led lead is a unit photo of this listing");
    if (listingPhotoRole(lead) === "exterior") {
      points += 6;
      reasons.push("lead URL is labeled exterior");
    } else {
      points += 3;
      reasons.push("lead is an unlabeled unit photo; dealer URL does not state the angle");
    }
  } else {
    reasons.push("no valid unit photo to lead; photo-led exclusion is separate from this score");
  }

  if (unitPhotos >= 3) {
    points += 5;
    reasons.push(`${unitPhotos} usable unit photos in the gallery`);
  } else if (unitPhotos > 0) {
    reasons.push(`${unitPhotos} usable unit photo${unitPhotos === 1 ? "" : "s"}; 3 are required for gallery credit`);
  } else {
    reasons.push("no usable unit photos");
  }

  if (floorplans > 0) {
    points += 3;
    reasons.push("floorplan kept in the labeled gallery");
  }

  if (unit.images?.length && photos.length < unit.images.length) {
    reasons.push(`${unit.images.length - photos.length} source image URL(s) unavailable or excluded`);
  }

  return { component: "photoQuality", points: Math.min(points, 30), max: 30, reasons };
}

function scoreSpecs(unit: CanonicalUnit): ListingQualityEvidence {
  const reasons: string[] = [];
  let points = 0;
  const add = (ok: boolean, value: number, label: string) => {
    if (ok) {
      points += value;
      reasons.push(`${label} verified`);
    } else {
      reasons.push(`${label} missing or unverified`);
    }
  };

  add(verified(unit.sleeps), 5, "sleeps");
  add(verified(unit.lengthFt), 5, "length");
  add(verified(unit.gvwrLbs) || verified(unit.dryWeightLbs), 5, "weight");
  add(verified(unit.slideouts), 3, "slideouts");
  add(unit.condition === "new" || unit.condition === "used", 3, "condition");
  add(verified(unit.freshWaterGal), 2, "fresh water");
  if (MOTORIZED.has(unit.rvType)) {
    add(verified(unit.powertrain?.fuelType), 2, "fuel type");
  } else {
    add(verified(unit.hitchWeightLbs), 2, "hitch weight");
  }

  return { component: "specificationCompleteness", points, max: 25, reasons };
}

function scoreReadability(unit: CanonicalUnit): ListingQualityEvidence {
  const reasons: string[] = [];
  let points = 0;
  const identity = unit.year >= 1980 && unit.year <= 2100 && unit.make.trim().length > 0 && unit.model.trim().length > 0 && Boolean(unit.rvType);
  if (identity) {
    points += 6;
    reasons.push("year, make, model, and type are structured fields");
  } else {
    reasons.push("year, make, model, or type is incomplete");
  }

  if ((unit.vin && unit.vin.trim()) || (unit.stockNumber && unit.stockNumber.trim())) {
    points += 4;
    reasons.push("VIN or stock number is present");
  } else {
    reasons.push("VIN and stock number are both missing");
  }

  if (unit.dealer?.name && unit.dealer.city && unit.dealer.state) {
    points += 4;
    reasons.push("dealer name, city, and state are present");
  } else {
    reasons.push("dealer location is incomplete");
  }

  const title = unit.title.toLowerCase();
  if (title.includes(String(unit.year)) && title.includes(unit.make.toLowerCase())) {
    points += 3;
    reasons.push("title includes year and make");
  } else {
    reasons.push("title does not include both year and make");
  }

  const text = `${unit.description ?? ""} ${(unit.features ?? []).join(" ")}`.trim();
  if (text.length > 0) {
    points += 3;
    reasons.push("specs or features are available as text, not only photos");
  } else {
    reasons.push("no description or feature text");
  }

  return { component: "aiSearchReadability", points, max: 20, reasons };
}

function scorePricing(unit: CanonicalUnit): ListingQualityEvidence {
  const reasons: string[] = [];
  let points = 0;
  if (verified(unit.priceUsd) && unit.priceUsd.value > 0) {
    points += 7;
    reasons.push(`asking price verified from ${unit.priceUsd.source}`);
  } else {
    reasons.push("asking price missing or unverified");
  }
  if (verified(unit.msrpUsd) && unit.msrpUsd.value > 0) {
    points += 3;
    reasons.push(`MSRP verified from ${unit.msrpUsd.source}`);
  } else {
    reasons.push("MSRP missing or unverified");
  }
  return { component: "pricingTransparency", points, max: 10, reasons };
}

function scoreFreshness(unit: CanonicalUnit, builtAt: string): ListingQualityEvidence {
  const reasons: string[] = [];
  if (unit.status === "sold" || unit.status === "removed") {
    return { component: "inventoryFreshness", points: 0, max: 10, reasons: [`status is ${unit.status}`] };
  }
  const seen = unit.provenance?.lastSeenAt;
  const age = seen ? daysBetween(builtAt, seen) : null;
  if (age == null) {
    return { component: "inventoryFreshness", points: 0, max: 10, reasons: ["last-seen timestamp missing or unreadable"] };
  }
  if (age < 0) {
    reasons.push("last-seen is after the snapshot build time; treated as current");
    return { component: "inventoryFreshness", points: 10, max: 10, reasons };
  }
  if (age <= 14) {
    reasons.push(`last seen ${age.toFixed(1)} days before snapshot build`);
    return { component: "inventoryFreshness", points: 10, max: 10, reasons };
  }
  if (age <= 45) {
    reasons.push(`last seen ${age.toFixed(1)} days before snapshot build`);
    return { component: "inventoryFreshness", points: 6, max: 10, reasons };
  }
  if (age <= 90) {
    reasons.push(`last seen ${age.toFixed(1)} days before snapshot build`);
    return { component: "inventoryFreshness", points: 3, max: 10, reasons };
  }
  reasons.push(`last seen ${age.toFixed(1)} days before snapshot build; stale`);
  return { component: "inventoryFreshness", points: 0, max: 10, reasons };
}

function scoreDescription(unit: CanonicalUnit): ListingQualityEvidence {
  const reasons: string[] = [];
  let points = 0;
  const description = (unit.description ?? "").trim();
  if (description.length >= 120) {
    points += 2;
    reasons.push("description is at least 120 characters");
  } else {
    reasons.push("description is missing or shorter than 120 characters");
  }
  if (sentenceCount(description) >= 2) {
    points += 1;
    reasons.push("description has at least two sentences");
  } else {
    reasons.push("description does not have two clear sentences");
  }
  if ((unit.features ?? []).filter((feature) => feature.trim().length > 0).length >= 3) {
    points += 1;
    reasons.push("at least three feature strings");
  } else {
    reasons.push("fewer than three feature strings");
  }
  const plain = description.toLowerCase();
  if (/\b(floorplan|sleeps|length|bunk|slide)\b/.test(plain)) {
    points += 1;
    reasons.push("description uses plain shopper words for the layout or size");
  } else {
    reasons.push("description does not explain layout or size in plain words");
  }
  return { component: "descriptionQuality", points, max: 5, reasons };
}

/** Score one listing. Does not mutate `unit`. */
export function scoreListingQuality(unit: CanonicalUnit, options: ListingQualityOptions): ListingQualityScore {
  const photos = options.photos ? orderListingPhotos(options.photos) : orderListingPhotos(unit.images);
  const evidence = [
    scorePhotos(unit, photos),
    scoreSpecs(unit),
    scoreReadability(unit),
    scorePricing(unit),
    scoreFreshness(unit, options.builtAt),
    scoreDescription(unit),
  ];
  const by = Object.fromEntries(evidence.map((item) => [item.component, item.points])) as Record<ListingQualityComponent, number>;
  const total = evidence.reduce((sum, item) => sum + item.points, 0);
  return {
    total,
    photoQuality: by.photoQuality,
    specificationCompleteness: by.specificationCompleteness,
    aiSearchReadability: by.aiSearchReadability,
    pricingTransparency: by.pricingTransparency,
    inventoryFreshness: by.inventoryFreshness,
    descriptionQuality: by.descriptionQuality,
    photoLedEligible: photoLedLead(photos) !== undefined,
    evidence,
  };
}

/** Error labels used by dealer scorecards. A listing can have several. */
export function listingQualityErrors(unit: CanonicalUnit, score: ListingQualityScore): string[] {
  const errors: string[] = [];
  if (!score.photoLedEligible) errors.push("invalid_lead_photo");
  if (score.pricingTransparency < 7) errors.push("missing_price");
  if (!verified(unit.sleeps)) errors.push("missing_sleeps");
  if (!verified(unit.lengthFt)) errors.push("missing_length");
  if (!verified(unit.gvwrLbs) && !verified(unit.dryWeightLbs)) errors.push("missing_weight");
  if (score.inventoryFreshness === 0) errors.push("stale_or_unknown_freshness");
  if (score.descriptionQuality <= 1) errors.push("thin_description");
  if (!unit.vin && !unit.stockNumber) errors.push("missing_identity");
  return errors;
}
