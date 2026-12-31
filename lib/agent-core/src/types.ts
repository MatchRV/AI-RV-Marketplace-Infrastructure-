/**
 * Canonical agent-facing RV inventory schema.
 *
 * Design rules (these are the product):
 *  1. Every critical fact carries provenance: where it came from and when.
 *  2. Unknown is a first-class value. We never guess, default, or fabricate.
 *  3. Derived facts (parsed out of dealer text) are labeled as derived, with
 *     lower confidence than facts the dealer listed as structured fields.
 */

/** Where a fact came from. */
export type FactSource =
  | "dealer_listing" // structured field in the dealer's own inventory listing
  | "manufacturer_spec" // manufacturer's published spec/brochure for the exact year + series + floorplan (sourceUrl required)
  | "derived_text" // deterministically parsed from dealer description/features text
  | "derived_model_code" // decoded from the manufacturer floorplan code (e.g. "26BH")
  | "reference_table" // MatchRV curated reference data (e.g. tow ratings)
  | "computed" // deterministic computation over other known facts
  | "learned"; // confirmed by a shopper/dealer in a prior conversation (Outfitter memory)

export type Confidence = "high" | "medium" | "low";

/**
 * How an InventoryState observation was confirmed. Closed set for the freshness
 * projection. This is not `FactSource` and not a lead `source`.
 */
export type InventoryVerifiedVia = "listing_page" | "recheck" | "marketcheck";

/** A fact with provenance. `value: null` means genuinely unknown. */
export interface Fact<T> {
  value: T | null;
  source: FactSource | null; // null when value is null (nothing to attribute)
  confidence: Confidence | null;
  note?: string;
  /** Page that supports this exact value (required for manufacturer_spec). */
  sourceUrl?: string;
  /** When that source was read; not a promise the value is current. */
  observedAt?: string;
}

export type RvType =
  | "travel_trailer"
  | "fifth_wheel"
  | "toy_hauler"
  | "class_a"
  | "class_b"
  | "class_c"
  | "popup_camper"
  | "truck_camper";

export const TOWABLE_TYPES: RvType[] = [
  "travel_trailer",
  "fifth_wheel",
  "toy_hauler",
  "popup_camper",
  "truck_camper",
];

/** "unknown": the listing did not state it (or it could not be confirmed from the unit's own listing data). */
export type Condition = "new" | "used" | "unknown";

export type SolarStatus = "installed" | "prep" | "none";

export type FuelType = "gas" | "diesel";

/**
 * Motorhome "Powertrain & Towing" section. Each field is its own Fact: power,
 * carrying capacity and towing limits are separate questions and are never
 * inferred from each other or from an engine family (a "Cummins L9" is
 * 330-450 hp depending on configuration; we only store a rating the source
 * states for this unit). Fact.note carries the applicable configuration.
 */
export interface Powertrain {
  fuelType: Fact<FuelType>;
  /** Manufacturer, engine model, displacement as published. */
  engine: Fact<string>;
  horsepower: Fact<number>;
  horsepowerRpm: Fact<number>;
  torqueLbFt: Fact<number>;
  /** Single RPM or range as published, e.g. "1,200-1,400". */
  torqueRpm: Fact<string>;
  /** Manufacturer, model, number of gears. */
  transmission: Fact<string>;
  /** Manufacturer, model, chassis model year. */
  chassis: Fact<string>;
  /** Engine/exhaust brake type as published. */
  engineBrake: Fact<string>;
}

/** Carrying and towing limits for a motorhome, each kept separate. */
export interface MotorhomeTowing {
  cargoCapacityLbs: Fact<number>;
  gcwrLbs: Fact<number>;
  frontAxleRatingLbs: Fact<number>;
  rearAxleRatingLbs: Fact<number>;
  /** Hitch receiver towing rating. Not proof the combination is within GCWR/GVWR/axle limits. */
  hitchTowRatingLbs: Fact<number>;
  tongueWeightLimitLbs: Fact<number>;
}

export interface DealerRef {
  id: string; // stable slug, e.g. "poulsborv.com:sumner"
  name: string;
  city: string;
  state: string;
  lat: number | null;
  lng: number | null;
  website: string | null;
}

export interface CanonicalUnit {
  /** Stable MatchRV unit id: "vin:<VIN>" or "stk:<dealer>:<stock>". */
  id: string;
  vin: string | null;
  stockNumber: string | null;
  title: string;
  year: number;
  /** Where `year` came from when it was corrected at build time: "dealer_title" = the year stated in the
   *  dealer's own listing title (the structured field disagreed); "vin" = VIN 10th character (only when the
   *  listing states no year). Absent = the dealer listing's structured year, as collected. */
  yearSource?: "dealer_title" | "vin";
  make: string;
  model: string;
  trim: string | null;
  /** Manufacturer floorplan code parsed from the model/title, e.g. "26BH". */
  floorplanCode: string | null;
  rvType: RvType;
  /** True when the dealer lists the unit as a destination trailer. MatchRV has no separate destination type: a
   *  destination trailer is filed as travel_trailer (or fifth_wheel when the dealer also says fifth wheel) and
   *  carries this flag. Absent = not stated. */
  destinationTrailer?: true;
  condition: Condition;
  /**
   * Dealer-stated availability. `removed` is legacy: the unit has left the active
   * set, and it is not an InventoryState value. `sold` is the dealer sold label.
   */
  status: "available" | "pending" | "sold" | "removed" | "unknown";
  /**
   * True when the dealer page is a factory-order / order-only ad, not a unit
   * verified on the lot. Absent = treated as stock unless detection says otherwise.
   */
  orderOnly?: true;

  priceUsd: Fact<number>; // asking price (sale price when the dealer lists one)
  msrpUsd: Fact<number>;
  lengthFt: Fact<number>;
  dryWeightLbs: Fact<number>;
  gvwrLbs: Fact<number>;
  hitchWeightLbs: Fact<number>;
  sleeps: Fact<number>;
  slideouts: Fact<number>;
  freshWaterGal: Fact<number>;
  greyWaterGal: Fact<number>;
  blackWaterGal: Fact<number>;

  bunkhouse: Fact<boolean>;
  entryDoors: Fact<number>;
  solar: Fact<SolarStatus>;
  lithiumBattery: Fact<boolean>;
  generator: Fact<boolean>;
  fourSeason: Fact<boolean>;
  outdoorKitchen: Fact<boolean>;

  /** Motorized RVs only. Absent = nothing known (treat every field as unknown). */
  powertrain?: Powertrain;
  towing?: MotorhomeTowing;

  /** 0-100 deterministic off-grid readiness score + the receipts. */
  boondocking: {
    score: number | null;
    knownInputs: string[];
    missingInputs: string[];
  };

  dealer: DealerRef;
  images: string[];
  description: string | null;
  features: string[];

  /** Provenance of the record itself. */
  provenance: {
    sourceKind: "dealer_website_snapshot";
    dealerDomain: string;
    firstSeenAt: string; // ISO
    lastSeenAt: string; // ISO — the freshness anchor for check_availability
    /** The unit's own listing page (harvests from 2026-10-30 on). */
    listingUrl?: string;
    /** How the record was collected, e.g. "marketcheck_api_v2_rv_active" or "dealer_website_rv_inventory_scraper". */
    harvestMethod?: string;
    /** What lastSeenAt measures, e.g. "marketcheck_last_seen_at" (MarketCheck's last crawl of the dealer listing) or "harvested_at". */
    lastSeenBasis?: string;
    /**
     * Optional explicit freshness anchor. Absent on the committed snapshot.
     * When missing, readers project it from `lastSeenAt`. Never written by a request.
     */
    verifiedAt?: string;
    /** Optional explicit confirmation path. Absent on the committed snapshot; readers project it from harvest method. */
    verifiedVia?: InventoryVerifiedVia;
  };
}

// ── Search constraints ──────────────────────────────────────────────────────

export type FeatureKey =
  | "bunkhouse"
  | "solar"
  | "solar_prep"
  | "lithium"
  | "generator"
  | "four_season"
  | "outdoor_kitchen"
  | "two_entry_doors";

export const FEATURE_KEYS: FeatureKey[] = [
  "bunkhouse",
  "solar",
  "solar_prep",
  "lithium",
  "generator",
  "four_season",
  "outdoor_kitchen",
  "two_entry_doors",
];

export type SortKey =
  | "best_match"
  | "price_asc"
  | "price_desc"
  | "distance"
  | "newest_model_year";

/**
 * The compiled shopping constraints — the shared object the human and the
 * agent both edit. Hard constraints gate; soft preferences rank.
 */
export interface Constraints {
  location?: { place: string; radiusMiles: number } | null;
  priceMaxUsd?: number | null;
  priceMinUsd?: number | null;
  rvTypes?: RvType[] | null;
  condition?: Condition | "any" | null;
  lengthMaxFt?: number | null;
  lengthMinFt?: number | null;
  /** Max unit weight the buyer will accept, compared against GVWR when known, else dry weight (flagged). */
  maxWeightLbs?: number | null;
  /** Free-text tow vehicle, e.g. "2024 Ford F-150". Resolved via the reference table. */
  towVehicle?: string | null;
  sleepsMin?: number | null;
  mustHave?: FeatureKey[] | null; // hard requirements
  prefer?: FeatureKey[] | null; // soft preferences
  freshWaterMinGal?: number | null;
  /** Soft: weight boondocking readiness heavily in ranking. */
  boondocking?: boolean | null;
  /** Hard: brand(s). Matched on the canonical brand (title wins over a mislabelled make field). */
  makes?: string[] | null;
  /** Hard: model / series name(s), e.g. "Allegro RED", "Phaeton", or a family like "Allegro". */
  models?: string[] | null;
  /** Hard exclusions the shopper ruled out. */
  excludeMakes?: string[] | null;
  excludeModels?: string[] | null;
  /** Hard: engine fuel (motorhomes). Only set when the shopper explicitly asks for gas or diesel. */
  fuelType?: FuelType | null;
  /** Hard minimum: a lower stated rating fails, an unknown rating can never pass. */
  horsepowerMin?: number | null;
  /** Soft: ranks units at/above this rating; never excludes. */
  horsepowerPreferred?: number | null;
  /** Hard minimum torque, lb-ft (exact unit's rating, never an engine-family max). */
  torqueMinLbFt?: number | null;
  torquePreferredLbFt?: number | null;
  /**
   * Shopper needs serious hitch capacity (race trailer, enclosed trailer, heavy tow).
   * Unpublished or zero hitch rating is a hard fail; Class B / camper vans are out.
   */
  heavyTowRequired?: boolean | null;
  /** Loaded trailer the motorhome must tow. Non-motorized units fail. */
  trailerWeightLbs?: number | null;
  /** Loaded trailer tongue weight, if the shopper knows it. */
  trailerTongueLbs?: number | null;
  /** Shopper's loaded (weighed) coach weight, if known — checked against GVWR first. */
  coachLoadedWeightLbs?: number | null;
  sort?: SortKey | null;
  /** RV Outfitter sherpa profile (see discovery.ts). Lifestyle + payload. */
  sherpa?: { sleepers?: number | null; floorplanIntent?: "couples" | "family_bunks" | "flexible" | "solo" | null; campingStyle?: "full_hookup" | "boondocking" | "mixed" | null; truckPayloadLbs?: number | null; passengersLbs?: number | null; cargoLbs?: number | null; discoveryWaived?: boolean | null; lengthMaxStatedFt?: number | null; lengthReason?: "storage" | "comfort" | "hard_limit" | null; lengthFlexApproved?: boolean | null } | null;
}

// ── Match results ───────────────────────────────────────────────────────────

export type CheckStatus = "pass" | "fail" | "unknown";

export interface ConstraintCheck {
  constraint: string; // human-readable, e.g. "price ≤ $45,000"
  status: CheckStatus;
  actual: string; // "42,995 USD" | "unknown"
  source: FactSource | null;
}

export interface SoftCheck {
  preference: string;
  satisfied: boolean | null; // null = unknown
  detail: string;
}

export interface UnitMatch {
  unit: CanonicalUnit;
  /** Other in-stock units identical in model/price/branch (collapsed rows). */
  identicalUnitIds?: string[];
  distanceMiles: number | null;
  /** All hard constraints pass on verified data. */
  hardStatus: "pass" | "unverified" | "fail";
  hardChecks: ConstraintCheck[];
  softChecks: SoftCheck[];
  unknownFields: string[]; // canonical field names that were needed but unknown
  /** 0-100. Deterministic. */
  score: number;
  scoreBreakdown: { label: string; points: number }[];
}

export interface ExclusionBucket {
  reason: string; // e.g. "price above $45,000"
  count: number;
}

export interface SearchFunnel {
  totalUnits: number;
  passedHard: number;
  unverified: number; // no hard fail, but ≥1 hard constraint unverifiable
  excluded: ExclusionBucket[];
}

export interface SearchCoverage {
  requestedArea: string | null;
  radiusMiles: number | null;
  unitsInArea: number;
  nationwideTotal: number;
  /** True when a location was requested and zero units passed the geo hard filter. */
  noLocalMatches: boolean;
  /** When the first radius could not fill three hard-pass fits, the wider radius used. */
  expandedRadiusMiles?: number | null;
  /** True when local lots lacked three passing units and the search looked farther out. */
  expandedForCoverage?: boolean;
}

export interface SearchOutcome {
  funnel: SearchFunnel;
  /** hard-pass matches first (by score), then unverified (flagged). */
  results: UnitMatch[];
  appliedConstraints: Constraints;
  towResolution: TowResolution | null;
  locationResolution: { place: string; lat: number; lng: number; radiusMiles: number; state?: string } | null;
  coverage: SearchCoverage;
}

// ── Tow fit ────────────────────────────────────────────────────────────────

export interface TowVehicleSpec {
  key: string;
  label: string; // "Ford F-150"
  aliases: string[];
  /** Manufacturer-published max tow range across common configurations, lbs. */
  towLbsMin: number;
  towLbsMax: number;
  note: string;
}

export interface TowResolution {
  input: string;
  matched: TowVehicleSpec | null;
  /** Rating the shopper explicitly stated ("rated 8,000 lbs"), if any. */
  statedRatingLbs: number | null;
  /** Manufacturer range across configurations, when the vehicle is known. */
  rangeLbs: { min: number; max: number } | null;
  /** Hard-filter cap for search: stated rating, else top of the range. */
  filterCapLbs: number | null;
  /** "Comfortable" planning cap (safety margin applied). */
  comfortCapLbs: number | null;
  safetyMarginPct: number;
  caveats: string[];
  /** Set when the rating came from Outfitter memory rather than this shopper. */
  learned?: { confirmations: number; source: string } | null;
}

export type TowVerdict =
  | "fits_with_margin"
  | "marginal"
  | "depends_on_config"
  | "exceeds"
  | "not_towable"
  | "unknown";

export interface TowFitResult {
  unitId: string;
  verdict: TowVerdict;
  comparedWeightLbs: number | null;
  comparedWeightField: "gvwrLbs" | "dryWeightLbs" | null;
  detail: string;
}
