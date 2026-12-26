/**
 * Shared converter-builder inventory ingestion interface for MatchRV Luxury.
 *
 * Designed so Marathon Coach, Liberty Coach, Newell Coach, Millennium Luxury
 * Coaches, Featherlite Coaches, and Emerald Luxury Coaches can implement the
 * same `ConverterInventoryAdapter` contract without duplicating ingestion,
 * deduplication, robots.txt enforcement, quarantine, or monitoring code.
 */
import { createHash } from "node:crypto";
import type { CanonicalUnit, Fact } from "@workspace/agent-core";

export type ConverterSourceId =
  | "loki"
  | "marathon"
  | "liberty"
  | "newell"
  | "millennium"
  | "featherlite"
  | "emerald"
  | "olympia";

const BUILDER_SLUGS: Record<string, string> = {
  "emerald luxury coaches": "emerald",
  "marathon coach": "marathon",
  "liberty coach": "liberty",
  "millennium luxury coaches": "millennium",
  "featherlite coaches": "featherlite",
  "loki coach": "loki",
  "foretravel": "foretravel",
  "newell coach": "newell",
  "country coach": "country-coach",
  "american coach": "american-coach",
  "parliament coach": "parliament",
  "vantare": "vantare",
  "royale coach": "royale",
  "angola coach": "angola",
  "newmar": "newmar",
  "tiffin": "tiffin",
  "entegra coach": "entegra",
};

const FAKE_SLUG_TOKEN_RX =
  /-(?:PREVOST|FORETRAVEL|MARATHON|LIBERTY|MILLENNIUM|FEATHERLITE|EMERA|FEATH|COUNTRY|AMERICAN|NEWELL|ENTEGRA|TIFFIN|NEWMAR|H3-45|X3-45|REALM)\b/i;

/** Returns true only for genuine coach/build/stock numbers (never truncated URL slugs). */
export function isRealBuildNumber(raw: string | null | undefined): boolean {
  const s = (raw ?? "").trim().toUpperCase();
  if (!s || s === "UNKNOWN" || s.length > 12) return false;
  if (/^(?:19|20)\d{2}-/.test(s)) return false;
  if (FAKE_SLUG_TOKEN_RX.test(s)) return false;
  if (/^[A-Z]+-[A-Z]+-[A-Z]+/.test(s)) return false;
  return /^[A-Z0-9]{1,10}(?:[-/][A-Z0-9]{1,4})?$/.test(s);
}

/** Stable URL/ID slug matching the actual coachbuilder/manufacturer brand name. */
export function builderSlug(conversionBuilder: string, fallback: ConverterSourceId): string {
  const key = conversionBuilder.trim().toLowerCase();
  if (BUILDER_SLUGS[key]) return BUILDER_SLUGS[key];
  const cleaned = key.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

const RAW_SLUG_TITLE_RX = /\b(?:19|20)\d{2}-[A-Z0-9]+(?:-[A-Z0-9]+)+\b/gi;
const TRAILING_TRUNCATED_SLUG_RX =
  /\s+\b(?:PREVOST|FORETRAVEL|MARATHON|LIBERTY|MILLENNIUM|FEATHERLITE|EMERA|FEATH|REALM-PR)[A-Z0-9-]{2,}\b$/i;

/** Strip raw internal URL slugs from converter titles (keeps types.ts standalone for isolated smoke tests). */
export function sanitizeConverterTitle(rawTitle: string | null | undefined, fallback: string): string {
  const cleaned = (rawTitle ?? "")
    .replace(RAW_SLUG_TITLE_RX, " ")
    .replace(TRAILING_TRUNCATED_SLUG_RX, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[-–·\s]+|[-–·\s]+$/g, "")
    .trim();
  if (!cleaned || /^(?:19|20)\d{2}-/.test(cleaned)) return fallback;
  return cleaned;
}

export type ConverterAvailabilityStatus =
  | "available"
  | "sold"
  | "reserved"
  | "delivered"
  | "in_production"
  | "unknown";

export interface NormalizedConverterCoach {
  sourceId: ConverterSourceId;
  sourceName: string;
  conversionBuilder: string;
  buildNumber: string;
  title: string;
  condition: "new" | "used";
  conversionYear: number;
  chassisYear: number | null;
  chassisPlatform: string | null; // e.g. "Prevost H3-45 VIP" (null for non-Prevost coaches)
  model?: string; // Optional explicit model (e.g. "REALM Presidential", "Magna 630")
  lengthFt?: number | null;
  slideouts: 2 | 3 | 4 | null;
  priceUsd: number | null;
  priceOnRequest: boolean;
  mileage: number | null;
  availability: ConverterAvailabilityStatus;
  locationCity: string;
  locationState: string;
  dealerName: string;
  dealerDomain: string;
  originalListingUrl: string;
  exteriorImages: string[];
  interiorImages: string[];
  floorplanImages: string[];
  allImages: string[];
  vin: string | null;
  features: string[];
  description: string | null;
  lastVerifiedAt: string; // ISO
  quarantineReasons: string[];
}

export interface ConverterSyncResult {
  sourceId: ConverterSourceId;
  sourceName: string;
  syncedAt: string;
  robotsAllowed: boolean;
  robotsNote: string;
  discoveredCount: number;
  availableCount: number;
  soldOrSkippedCount: number;
  quarantinedCount: number;
  coaches: NormalizedConverterCoach[];
  quarantined: Array<{ buildNumber: string; url: string; reasons: string[] }>;
  structureWarnings: string[];
  errors: string[];
}

export interface ConverterHealthReport {
  sourceId: ConverterSourceId;
  sourceName: string;
  lastSyncedAt: string | null;
  robotsAllowed: boolean;
  activeCount: number;
  quarantinedCount: number;
  structureWarnings: string[];
  errors: string[];
  stale: boolean;
}

export interface ConverterFetchOptions {
  fetchImpl?: typeof fetch;
  dnsResolver?: (host: string) => Promise<Array<{ address: string }>>;
  minDelayMs?: number;
  maxDetailPages?: number;
  now?: Date;
}

export interface ConverterInventoryAdapter {
  readonly sourceId: ConverterSourceId;
  readonly sourceName: string;
  readonly baseOrigin: string;
  readonly allowedHosts: readonly string[];
  sync(opts?: ConverterFetchOptions): Promise<ConverterSyncResult>;
}

const nullFact = <T>(): Fact<T> => ({ value: null, source: null, confidence: null });
const listFact = <T>(value: T, note?: string): Fact<T> => ({
  value,
  source: "dealer_listing",
  confidence: "high",
  ...(note ? { note } : {}),
});

/** Convert a verified normalized converter coach record into a standard CanonicalUnit. */
export function converterCoachToCanonicalUnit(coach: NormalizedConverterCoach): CanonicalUnit {
  const realBuild = isRealBuildNumber(coach.buildNumber) ? coach.buildNumber.trim().toUpperCase() : "";
  const slug = builderSlug(coach.conversionBuilder, coach.sourceId);
  const urlHash = createHash("sha256")
    .update(`${coach.dealerDomain}|${coach.originalListingUrl}|${coach.conversionYear}|${coach.title}`)
    .digest("hex")
    .slice(0, 10)
    .toUpperCase();
  const id = coach.vin
    ? `vin:${coach.vin.toUpperCase()}`
    : `conv:${slug}:${realBuild || `${coach.conversionYear}-${urlHash}`}`;
  const slideLabel =
    coach.slideouts === 4
      ? "Quad Slide"
      : coach.slideouts === 3
        ? "Triple Slide"
        : coach.slideouts === 2
          ? "Double Slide"
          : "";
  const images = [...coach.exteriorImages, ...coach.interiorImages, ...coach.floorplanImages];
  const priceFact: Fact<number> =
    coach.priceUsd !== null && coach.priceUsd > 0 && !coach.priceOnRequest
      ? listFact(coach.priceUsd)
      : {
          value: null,
          source: "dealer_listing",
          confidence: "high",
          note: "Price on request from verified converter listing.",
        };
  const features = [...coach.features];
  if (coach.mileage !== null && coach.mileage >= 0) {
    features.push(`Mileage: ${coach.mileage.toLocaleString("en-US")} mi`);
  }
  if (coach.chassisYear !== null) {
    features.push(`Chassis year: ${coach.chassisYear}`);
  }
  if (realBuild) {
    features.push(`Build number: ${realBuild}`);
  }
  const cleanModel =
    coach.model?.trim() ||
    [coach.chassisPlatform, realBuild].filter(Boolean).join(" ").trim() ||
    "Motorcoach";
  const fallbackTitle = `${coach.conversionYear} ${coach.conversionBuilder} ${coach.chassisPlatform ?? ""} ${realBuild} ${slideLabel}`
    .replace(/\s+/g, " ")
    .trim();
  const explicitLengthFt =
    typeof coach.lengthFt === "number" && Number.isFinite(coach.lengthFt) && coach.lengthFt >= 30 && coach.lengthFt <= 45
      ? Math.round(coach.lengthFt)
      : null;
  const lengthFact =
    explicitLengthFt !== null
      ? listFact(explicitLengthFt)
      : coach.chassisPlatform && /45\b/.test(coach.chassisPlatform)
        ? listFact(45, "Standard 45 ft Prevost platform.")
        : coach.chassisPlatform && /40\b/.test(coach.chassisPlatform)
          ? listFact(40, "Standard 40 ft Prevost platform.")
          : nullFact<number>();

  return {
    id,
    vin: coach.vin ? coach.vin.toUpperCase() : null,
    stockNumber: realBuild || null,
    title: sanitizeConverterTitle(coach.title, fallbackTitle),
    year: coach.conversionYear,
    make: coach.conversionBuilder,
    model: cleanModel,
    trim: slideLabel || null,
    floorplanCode: realBuild || null,
    rvType: "class_a",
    condition: coach.condition,
    status: coach.availability === "available" ? "available" : coach.availability === "sold" ? "sold" : "unknown",
    priceUsd: priceFact,
    msrpUsd: nullFact<number>(),
    lengthFt: lengthFact,
    dryWeightLbs: nullFact<number>(),
    gvwrLbs: nullFact<number>(),
    hitchWeightLbs: nullFact<number>(),
    sleeps: nullFact<number>(),
    slideouts: coach.slideouts !== null ? listFact(coach.slideouts) : nullFact<number>(),
    freshWaterGal: nullFact<number>(),
    greyWaterGal: nullFact<number>(),
    blackWaterGal: nullFact<number>(),
    bunkhouse: nullFact<boolean>(),
    entryDoors: nullFact<number>(),
    solar: {
      value: features.some((f) => /solar/i.test(f)) ? "installed" : null,
      source: features.some((f) => /solar/i.test(f)) ? "dealer_listing" : null,
      confidence: features.some((f) => /solar/i.test(f)) ? "medium" : null,
    },
    lithiumBattery: features.some((f) => /lithium/i.test(f)) ? listFact(true) : nullFact<boolean>(),
    generator: features.some((f) => /generator|onan/i.test(f)) ? listFact(true) : nullFact<boolean>(),
    fourSeason: nullFact<boolean>(),
    outdoorKitchen: features.some((f) => /outdoor\s+kitchen|chef'?s\s+kitchen/i.test(f)) ? listFact(true) : nullFact<boolean>(),
    powertrain: {
      fuelType: listFact("diesel"),
      engine: features.some((f) => /volvo\s*d13/i.test(f)) ? listFact("Volvo D13") : nullFact<string>(),
      horsepower: nullFact<number>(),
      horsepowerRpm: nullFact<number>(),
      torqueLbFt: nullFact<number>(),
      torqueRpm: nullFact<string>(),
      transmission: nullFact<string>(),
      chassis: coach.chassisPlatform
        ? listFact(coach.chassisYear ? `${coach.chassisYear} ${coach.chassisPlatform}` : coach.chassisPlatform)
        : nullFact<string>(),
      engineBrake: nullFact<string>(),
    },
    boondocking: { score: null, knownInputs: [], missingInputs: [] },
    dealer: {
      id: `${coach.dealerDomain}:converter`,
      name: coach.dealerName,
      city: coach.locationCity,
      state: coach.locationState,
      lat: null,
      lng: null,
      website: `https://${coach.dealerDomain}`,
    },
    images,
    description: coach.description,
    features,
    provenance: {
      sourceKind: "dealer_website_snapshot",
      dealerDomain: coach.dealerDomain,
      firstSeenAt: coach.lastVerifiedAt,
      lastSeenAt: coach.lastVerifiedAt,
      listingUrl: coach.originalListingUrl,
      harvestMethod: `luxury_converter_adapter:${coach.sourceId}`,
      lastSeenBasis: "converter_adapter_sync",
      verifiedAt: coach.lastVerifiedAt,
      verifiedVia: "listing_page",
    },
  };
}
