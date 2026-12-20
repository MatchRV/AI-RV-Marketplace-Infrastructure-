/**
 * The deterministic matching engine.
 *
 * Every hard constraint evaluates three-valued: pass / fail / unknown.
 * Units with a fail are excluded (and counted, per constraint). Units with
 * no fail but at least one unknown are "unverified" — surfaced below
 * verified matches and clearly flagged, never silently included or dropped.
 * Soft preferences never exclude; they move a documented, deterministic
 * score. No LLM anywhere in this file — the shopper's own agent does the
 * natural-language reasoning; MatchRV does the arithmetic.
 */

import { isServableFact } from "./manufacturer-specs.js";
import type {
  CanonicalUnit,
  CheckStatus,
  ConstraintCheck,
  Constraints,
  FeatureKey,
  SearchOutcome,
  SoftCheck,
  TowResolution,
  UnitMatch,
} from "./types.js";
import { haversineMiles, knownPlaces, parseZip, resolveSearchPlace, zipCentroidsAvailable } from "./geo.js";
import { coordsMatchState } from "./enrich-snapshot.js";
import { qualifiesAsNew } from "./listing-reconcile.js";
import { evaluateTowFit, resolveTowVehicle } from "./tow.js";
import { evaluateMotorhomeTow, isMotorized, powertrainOf, towingOf, type MotorhomeTowResult } from "./motorhome.js";
import { evaluatePayloadFit, lifestyleFit } from "./discovery.js";
import { brandMatches, modelMatches, unitMakeModel } from "./brands.js";
import {
  budgetBandPoints,
  diversifyMatches,
  hasFitSignals,
  hitchFailsHeavyTow,
  isBrowseMode,
  isWrongClassForHeavyTow,
  nextExpandedRadius,
} from "./fit-rules.js";

/**
 * Same output as Number.prototype.toLocaleString() (default locale and options), without building
 * a formatter per call. Search formats the same few prices and weights for every unit in the corpus,
 * so integer results are memoised (bounded; -0 is never cached because it formats as "-0").
 */
const numberFormat = new Intl.NumberFormat();
const fmtNumCache = new Map<number, string>();
const FMT_NUM_CACHE_MAX = 50_000;
const fmtNum = (n: number): string => {
  if (!Number.isInteger(n) || Object.is(n, -0)) return numberFormat.format(n);
  let out = fmtNumCache.get(n);
  if (out === undefined) {
    out = numberFormat.format(n);
    if (fmtNumCache.size >= FMT_NUM_CACHE_MAX) fmtNumCache.clear();
    fmtNumCache.set(n, out);
  }
  return out;
};

export class ConstraintError extends Error {
  constructor(
    message: string,
    public readonly hint: string,
  ) {
    super(message);
    this.name = "ConstraintError";
  }
}

// ── Constraint merging (shared shopping session semantics) ────────────────

/**
 * Merge an incoming partial constraint update into the current session
 * constraints. `refine` keeps everything not mentioned; an explicit null
 * clears a key. `replace` starts over from the incoming set.
 */
export function mergeConstraints(
  current: Constraints,
  incoming: Constraints,
  mode: "refine" | "replace",
): Constraints {
  if (mode === "replace") return stripNulls(incoming);
  const merged: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(incoming)) {
    if (v === undefined) continue;
    if (v === null) delete merged[k];
    else merged[k] = v;
  }
  return merged as Constraints;
}

function stripNulls(c: Constraints): Constraints {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) {
    if (v !== null && v !== undefined) out[k] = v;
  }
  return out as Constraints;
}

// ── Feature access ─────────────────────────────────────────────────────────

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  bunkhouse: "bunkhouse",
  solar: "solar installed",
  solar_prep: "solar installed or prepped",
  lithium: "lithium battery",
  generator: "generator",
  four_season: "four-season package",
  outdoor_kitchen: "outdoor kitchen",
  two_entry_doors: "two entry doors",
};

/** true / false / null(unknown) for a feature on a unit. */
export function featureValue(unit: CanonicalUnit, f: FeatureKey): boolean | null {
  switch (f) {
    case "bunkhouse":
      return unit.bunkhouse.value;
    case "solar":
      return unit.solar.value === null ? null : unit.solar.value === "installed";
    case "solar_prep":
      return unit.solar.value === null ? null : unit.solar.value !== "none";
    case "lithium":
      return unit.lithiumBattery.value;
    case "generator":
      return unit.generator.value;
    case "four_season":
      return unit.fourSeason.value;
    case "outdoor_kitchen":
      return unit.outdoorKitchen.value;
    case "two_entry_doors":
      return unit.entryDoors.value === null ? null : unit.entryDoors.value >= 2;
  }
}

function featureSource(unit: CanonicalUnit, f: FeatureKey) {
  switch (f) {
    case "bunkhouse":
      return unit.bunkhouse.source;
    case "solar":
    case "solar_prep":
      return unit.solar.source;
    case "lithium":
      return unit.lithiumBattery.source;
    case "generator":
      return unit.generator.source;
    case "four_season":
      return unit.fourSeason.source;
    case "outdoor_kitchen":
      return unit.outdoorKitchen.source;
    case "two_entry_doors":
      return unit.entryDoors.source;
  }
}

// ── Search context (resolved once per search) ──────────────────────────────

export interface SearchContext {
  constraints: Constraints;
  tow: TowResolution | null;
  location: { place: string; lat: number; lng: number; radiusMiles: number; state?: string } | null;
}

export function buildContext(constraints: Constraints, learnedTow?: { towRatingLbs: number | null; confirmations: number; source: string } | null): SearchContext {
  let location: SearchContext["location"] = null;
  if (constraints.location?.place) {
    const resolved = resolveSearchPlace(constraints.location.place);
    const zip = parseZip(constraints.location.place);
    if (!resolved && zip) {
      throw new ConstraintError(
        zipCentroidsAvailable()
          ? `Unknown place "${constraints.location.place}": ZIP code ${zip} is not in the offline US Census ZIP (ZCTA) table.`
          : `Unknown place "${constraints.location.place}": ZIP codes are not available in this build.`,
        `Try a nearby city instead, e.g. "Tacoma, WA" or "Spokane, WA", or a state name for state-wide inventory.`,
      );
    }
    if (!resolved) {
      const popular = ["Tacoma", "Seattle", "Spokane", "Olympia", "Everett", "Vancouver", "Bellingham", "Yakima", "Portland"];
      const rest = knownPlaces().filter((p) => !popular.includes(p));
      throw new ConstraintError(
        `Unknown place "${constraints.location.place}" could not be resolved in the offline city table.`,
        `Try one of: ${[...popular, ...rest.slice(0, 30)].join(", ")} …`,
      );
    }
    location = {
      place: resolved.canonical,
      lat: resolved.lat,
      lng: resolved.lng,
      radiusMiles: constraints.location.radiusMiles,
      ...(resolved.state ? { state: resolved.state } : {}),
    };
  }
  const tow = constraints.towVehicle ? resolveTowVehicle(constraints.towVehicle, learnedTow ?? null) : null;
  return { constraints, tow, location };
}

// ── Per-unit evaluation ────────────────────────────────────────────────────

/**
 * Hard-check labels that depend only on the search, built once per search instead of once per
 * unit. Reusing one string per label also makes the funnel's per-reason counting cheap.
 */
type SearchLabels = Record<"make" | "model" | "type" | "condition" | "priceMax" | "priceMin" | "sleeps" | "inState" | "radius", () => string>;
const labelCache = new WeakMap<SearchContext, SearchLabels>();
function labelsFor(ctx: SearchContext): SearchLabels {
  let hit = labelCache.get(ctx);
  if (hit) return hit;
  const c = ctx.constraints;
  const once = (make: () => string) => {
    let v: string | undefined;
    return () => (v ??= make());
  };
  hit = {
    make: once(() => `make = ${c.makes!.join(" or ")}`),
    model: once(() => `model = ${c.models!.join(" or ")}`),
    type: once(() => `type in [${c.rvTypes!.join(", ")}]`),
    condition: once(() => `condition = ${c.condition}`),
    priceMax: once(() => `price ≤ ${fmtUsd(c.priceMaxUsd!)}`),
    priceMin: once(() => `price ≥ ${fmtUsd(c.priceMinUsd!)}`),
    sleeps: once(() => `sleeps ≥ ${c.sleepsMin}`),
    inState: once(() => `dealer in ${ctx.location!.place}`),
    radius: once(() => `within ${ctx.location!.radiusMiles} mi of ${ctx.location!.place}`),
  };
  labelCache.set(ctx, hit);
  return hit;
}

/**
 * Per search: dealer id -> last computed distance. Units of one dealer share coordinates, so the
 * geo check runs once per dealer location instead of once per unit. Each hit re-checks lat, lng
 * and state, so a unit whose dealer record differs is computed on its own.
 */
const dealerDistanceCache = new WeakMap<SearchContext, Map<string, { lat: number | null; lng: number | null; state: string | null | undefined; miles: number | null }>>();

/**
 * Rounded miles to the dealer, exactly as the distance check computes it, for a city-radius search;
 * null when the dealer location is unresolved (or the search has no city location).
 */
function dealerDistanceMiles(unit: CanonicalUnit, ctx: SearchContext): number | null {
  if (!ctx.location || ctx.location.state) return null;
  const d = unit.dealer;
  let cache = dealerDistanceCache.get(ctx);
  if (!cache) dealerDistanceCache.set(ctx, (cache = new Map()));
  const key = d.id ?? "";
  const hit = cache.get(key);
  if (hit && hit.lat === d.lat && hit.lng === d.lng && hit.state === d.state) return hit.miles;
  let miles: number | null = null;
  if (d.lat !== null && d.lng !== null && coordsMatchState({ lat: d.lat, lng: d.lng }, d.state)) {
    miles = Math.round(
      haversineMiles(
        { lat: ctx.location.lat, lng: ctx.location.lng },
        { lat: d.lat, lng: d.lng },
      ),
    );
  }
  cache.set(key, { lat: d.lat, lng: d.lng, state: d.state, miles });
  return miles;
}

const fmtUsd = (n: number) => `$${fmtNum(Math.round(n))}`;

function check(
  constraint: string,
  status: CheckStatus,
  actual: string,
  source: ConstraintCheck["source"],
): ConstraintCheck {
  return { constraint, status, actual, source };
}

function cmpMax(
  label: string,
  factValue: number | null,
  factSource: ConstraintCheck["source"],
  max: number,
  fmt: (n: number) => string,
  unknownField: string,
  unknowns: string[],
): ConstraintCheck {
  if (factValue === null) {
    unknowns.push(unknownField);
    return check(`${label} ≤ ${fmt(max)}`, "unknown", "unknown", null);
  }
  return check(
    `${label} ≤ ${fmt(max)}`,
    factValue <= max ? "pass" : "fail",
    fmt(factValue),
    factSource,
  );
}

export function evaluateUnit(unit: CanonicalUnit, ctx: SearchContext): UnitMatch {
  return evaluateUnitWith(unit, ctx, false);
}

/**
 * evaluateUnit, optionally stopping after the hard checks when a unit fails one. runSearch uses
 * that for the corpus pass: a failed unit only feeds the funnel (its first failing hard check) and
 * the in-area count (distance), never results, so its soft score would be thrown away.
 */
function evaluateUnitWith(unit: CanonicalUnit, ctx: SearchContext, hardOnlyWhenFailed: boolean): UnitMatch {
  const c = ctx.constraints;
  const L = labelsFor(ctx);
  // Corpus pass only: once a hard check has failed, the unit is out. Its first failing check
  // (the funnel reason) is already recorded, so skip the remaining checks and the soft score and
  // return just what runSearch reads from a failed unit: that check and the dealer distance.
  let scanned = 0;
  const stopHard = (): boolean => {
    if (!hardOnlyWhenFailed) return false;
    for (; scanned < hardChecks.length; scanned++) if (hardChecks[scanned].status === "fail") return true;
    return false;
  };
  const failedEarly = (): UnitMatch => ({
    unit,
    distanceMiles: dealerDistanceMiles(unit, ctx),
    hardStatus: "fail",
    hardChecks,
    softChecks,
    unknownFields: unknowns.length ? [...new Set(unknowns)] : [],
    score: 0,
    scoreBreakdown: breakdown,
  });
  // Explicit heavy-tow intent, or a loaded trailer weight that needs real hitch capacity.
  const heavyTow = Boolean(c.heavyTowRequired) || (c.trailerWeightLbs != null && c.trailerWeightLbs >= 5_000);
  const hardChecks: ConstraintCheck[] = [];
  const softChecks: SoftCheck[] = [];
  const unknowns: string[] = [];
  const breakdown: { label: string; points: number }[] = [];

  // — hard: make / model (first, so the funnel attributes exclusions to them)
  if ((c.makes?.length ?? 0) > 0 || (c.models?.length ?? 0) > 0 || (c.excludeMakes?.length ?? 0) > 0 || (c.excludeModels?.length ?? 0) > 0) {
    const mm = unitMakeModel(unit);
    const brandLabel = `${mm.brand}${mm.series ? ` ${mm.series}` : ""}`;
    if (c.makes?.length) {
      hardChecks.push(check(L.make(), c.makes.some((w) => brandMatches(mm.brand, w)) ? "pass" : "fail", mm.brand || "unknown", mm.brandSource === "title" ? "derived_text" : "dealer_listing"));
    }
    if (c.excludeMakes?.length && c.excludeMakes.some((w) => brandMatches(mm.brand, w))) {
      hardChecks.push(check(`make not ${c.excludeMakes.join("/")}`, "fail", mm.brand, "dealer_listing"));
    }
    if (c.models?.length) {
      // A listing that never states its series is NOT shown as a match for a
      // named model (it is usually another series); callers count these
      // separately as "series not stated — confirm with dealer".
      const results = c.models.map((w) => modelMatches(unit, w));
      const pass = results.includes("pass");
      const notStated = !pass && results.includes("unknown");
      hardChecks.push(check(L.model(), pass ? "pass" : "fail", notStated ? `${mm.brand} — series not stated in the listing` : brandLabel, "dealer_listing"));
    }
    if (c.excludeModels?.length && c.excludeModels.some((w) => modelMatches(unit, w) === "pass")) {
      hardChecks.push(check(`model not ${c.excludeModels.join("/")}`, "fail", brandLabel, "dealer_listing"));
    }
  }

  if (stopHard()) return failedEarly();
  // — hard: rv type
  if (c.rvTypes && c.rvTypes.length > 0) {
    hardChecks.push(
      check(
        L.type(),
        c.rvTypes.includes(unit.rvType) ? "pass" : "fail",
        unit.rvType,
        "dealer_listing",
      ),
    );
  }

  if (stopHard()) return failedEarly();
  // — hard: condition
  if (c.condition && c.condition !== "any") {
    // "new" is a hard promise: the dealer's label alone is not enough when the
    // model year is older than (current year - 1) or the listing says used.
    const isNew = qualifiesAsNew(unit);
    const effective = isNew ? "new" : unit.condition === "new" ? `labelled new, ${unit.year} model year` : unit.condition;
    const ok = c.condition === "new" ? isNew : unit.condition === c.condition || (c.condition === "used" && unit.condition === "new" && !isNew);
    hardChecks.push(check(L.condition(), ok ? "pass" : "fail", effective, "dealer_listing"));
  }

  if (stopHard()) return failedEarly();
  // — hard: price
  const price = unit.priceUsd.value;
  if (c.priceMaxUsd != null) {
    hardChecks.push(
      price === null
        ? check(L.priceMax(), "unknown", "unknown", null)
        : check(L.priceMax(), price <= c.priceMaxUsd ? "pass" : "fail", fmtUsd(price), unit.priceUsd.source),
    );
  }
  if (c.priceMinUsd != null) {
    hardChecks.push(
      price === null
        ? check(L.priceMin(), "unknown", "unknown", null)
        : check(L.priceMin(), price >= c.priceMinUsd ? "pass" : "fail", fmtUsd(price), unit.priceUsd.source),
    );
  }

  if (stopHard()) return failedEarly();
  // — hard: length
  if (c.lengthMaxFt != null) {
    hardChecks.push(
      cmpMax("length", unit.lengthFt.value, unit.lengthFt.source, c.lengthMaxFt, (n) => `${n} ft`, "lengthFt", unknowns),
    );
  }
  if (c.lengthMinFt != null) {
    if (unit.lengthFt.value === null) unknowns.push("lengthFt");
    hardChecks.push(
      unit.lengthFt.value === null
        ? check(`length ≥ ${c.lengthMinFt} ft`, "unknown", "unknown", null)
        : check(`length ≥ ${c.lengthMinFt} ft`, unit.lengthFt.value >= c.lengthMinFt ? "pass" : "fail", `${unit.lengthFt.value} ft`, unit.lengthFt.source),
    );
  }

  if (stopHard()) return failedEarly();
  // — hard: explicit unit weight cap
  const unitWeight = unit.gvwrLbs.value ?? unit.dryWeightLbs.value;
  const weightSource = unit.gvwrLbs.value != null ? unit.gvwrLbs.source : unit.dryWeightLbs.source;
  const weightBasis = unit.gvwrLbs.value != null ? "GVWR" : "dry weight";
  if (c.maxWeightLbs != null) {
    if (unitWeight === null) {
      unknowns.push("weight (GVWR/dry)");
      hardChecks.push(check(`weight ≤ ${fmtNum(c.maxWeightLbs)} lbs`, "unknown", "unknown", null));
    } else {
      hardChecks.push(
        check(
          `weight ≤ ${fmtNum(c.maxWeightLbs)} lbs`,
          unitWeight <= c.maxWeightLbs ? "pass" : "fail",
          `${fmtNum(unitWeight)} lbs (${weightBasis})`,
          weightSource,
        ),
      );
    }
  }

  if (stopHard()) return failedEarly();
  // — hard: tow vehicle cap (only for towables; drivables pass vacuously)
  let towFit = null;
  if (ctx.tow) {
    towFit = evaluateTowFit(unit, ctx.tow);
    if (towFit.verdict === "not_towable") {
      // Motorhomes aren't gated by a tow vehicle.
    } else if (ctx.tow.filterCapLbs === null || towFit.verdict === "unknown") {
      unknowns.push("weight (GVWR/dry)");
      hardChecks.push(check(`towable by ${ctx.tow.matched?.label ?? "your vehicle"}`, "unknown", "weight unknown", null));
    } else {
      hardChecks.push(
        check(
          `towable by ${ctx.tow.matched?.label ?? "your vehicle"} (≤ ${fmtNum(ctx.tow.filterCapLbs)} lbs)`,
          towFit.verdict === "exceeds" ? "fail" : "pass",
          `${towFit.comparedWeightLbs == null ? undefined : fmtNum(towFit.comparedWeightLbs)} lbs (${towFit.comparedWeightField === "gvwrLbs" ? "GVWR" : "dry"}) — ${towFit.verdict.replace(/_/g, " ")}`,
          weightSource,
        ),
      );
    }
  }

  if (stopHard()) return failedEarly();
  // — hard: payload (door-sticker) — tongue weight eats payload first.
  if (c.sherpa?.truckPayloadLbs != null) {
    const pf = evaluatePayloadFit(unit, c.sherpa);
    if (pf.tongueHighLbs === null) {
      unknowns.push("payload (tongue estimate)");
      hardChecks.push(check(`payload ${fmtNum(c.sherpa.truckPayloadLbs)} lbs`, "unknown", "loaded weight unknown", null));
    } else {
      hardChecks.push(check(`payload ${fmtNum(c.sherpa.truckPayloadLbs)} lbs (tongue ${pf.tongueLowLbs}–${pf.tongueHighLbs} + ${pf.peopleAndCargoLbs} lbs people/cargo)`, pf.verdict === "exceeds" ? "fail" : "pass", pf.detail, "computed"));
    }
  }
  if (stopHard()) return failedEarly();
  // — hard: sleeps
  if (c.sleepsMin != null) {
    // Facts only: unpublished (or any non-servable) sleeps is needs-verification, never a match.
    if (unit.sleeps.value === null || !isServableFact(unit.sleeps)) {
      unknowns.push("sleeps");
      hardChecks.push(check(L.sleeps(), "unknown", "not published — confirm with dealer", null));
    } else {
      hardChecks.push(
        check(L.sleeps(), unit.sleeps.value >= c.sleepsMin ? "pass" : "fail", String(unit.sleeps.value), unit.sleeps.source),
      );
    }
  }

  if (stopHard()) return failedEarly();
  // — hard: fresh water minimum
  if (c.freshWaterMinGal != null) {
    if (unit.freshWaterGal.value === null) {
      unknowns.push("freshWaterGal");
      hardChecks.push(check(`fresh water ≥ ${c.freshWaterMinGal} gal`, "unknown", "unknown", null));
    } else {
      hardChecks.push(
        check(
          `fresh water ≥ ${c.freshWaterMinGal} gal`,
          unit.freshWaterGal.value >= c.freshWaterMinGal ? "pass" : "fail",
          `${unit.freshWaterGal.value} gal`,
          unit.freshWaterGal.source,
        ),
      );
    }
  }

  if (stopHard()) return failedEarly();
  // — hard: must-have features
  for (const f of c.mustHave ?? []) {
    const v = featureValue(unit, f);
    const source = featureSource(unit, f);
    // A towable BH / double-bunk floorplan code is the manufacturer's label.
    // It passes a bunkhouse requirement. Other inferred features stay unverified,
    // and a null bunkhouse stays out of the verified tier.
    if (f === "bunkhouse" && v === true && source === "derived_model_code") {
      hardChecks.push(check(`has ${FEATURE_LABELS[f]}`, "pass", "manufacturer floorplan code", source));
      continue;
    }
    if (v === null || (v === true && (source === "derived_model_code" || source === "computed"))) {
      unknowns.push(f);
      hardChecks.push(check(`has ${FEATURE_LABELS[f]}`, "unknown", v === null ? "unknown — dealer listing doesn't say" : "inferred; confirm with dealer", source));
    } else {
      hardChecks.push(check(`has ${FEATURE_LABELS[f]}`, v ? "pass" : "fail", v ? "yes" : "no", source));
    }
  }

  if (stopHard()) return failedEarly();
  // — hard: powertrain (motorhomes). Only a rating stated for THIS unit
  //   counts; unknown can never pass, a lower stated rating fails.
  const pt = powertrainOf(unit);
  const minRating = (label: string, f: { value: number | null; source: ConstraintCheck["source"] }, min: number, unitLabel: string, field: string) => {
    if (!isMotorized(unit)) {
      hardChecks.push(check(`${label} ≥ ${fmtNum(min)} ${unitLabel}`, "fail", "not a motorhome", "dealer_listing"));
    } else if (f.value === null) {
      unknowns.push(field);
      hardChecks.push(check(`${label} ≥ ${fmtNum(min)} ${unitLabel}`, "unknown", "needs verification — not published for this unit", null));
    } else {
      hardChecks.push(check(`${label} ≥ ${fmtNum(min)} ${unitLabel}`, f.value >= min ? "pass" : "fail", `${fmtNum(f.value)} ${unitLabel}`, f.source));
    }
  };
  if (c.fuelType) {
    const implied = pt.fuelType.value === null ? unitMakeModel(unit).impliedFuel : null;
    if (!isMotorized(unit)) hardChecks.push(check(`fuel = ${c.fuelType}`, "fail", "not a motorhome", "dealer_listing"));
    else if (pt.fuelType.value === null && implied) {
      // Series-typical fuel (e.g. Phaeton = diesel): labelled, never presented as dealer-published.
      hardChecks.push(check(`fuel = ${c.fuelType}`, implied === c.fuelType ? "pass" : "fail", `${implied} (typical for the ${unitMakeModel(unit).series}; confirm with dealer)`, "derived_model_code"));
    } else if (pt.fuelType.value === null) {
      unknowns.push("fuelType");
      hardChecks.push(check(`fuel = ${c.fuelType}`, "unknown", "needs verification — not published", null));
    } else hardChecks.push(check(`fuel = ${c.fuelType}`, pt.fuelType.value === c.fuelType ? "pass" : "fail", pt.fuelType.value, pt.fuelType.source));
  }
  if (c.horsepowerMin != null) minRating("horsepower", pt.horsepower, c.horsepowerMin, "hp", "horsepower");
  if (c.torqueMinLbFt != null) minRating("torque", pt.torqueLbFt, c.torqueMinLbFt, "lb-ft", "torqueLbFt");

  if (stopHard()) return failedEarly();
  // — hard: tow a loaded trailer. Each limit is checked separately; full
  //   confirmation needs weighed coach/axle loads, so the best case is
  //   "unknown" (needs verification) with the cleared ratings listed.
  let mhTow: MotorhomeTowResult | null = null;
  if (c.trailerWeightLbs != null) {
    mhTow = evaluateMotorhomeTow(unit, c.trailerWeightLbs, { tongueLbs: c.trailerTongueLbs, coachLoadedLbs: c.coachLoadedWeightLbs });
    const label = `tows a ${fmtNum(c.trailerWeightLbs)} lb trailer`;
    if (mhTow.verdict === "not_a_motorhome") hardChecks.push(check(label, "fail", "not a motorhome", "dealer_listing"));
    else if (mhTow.verdict !== "not_yet_confirmed") hardChecks.push(check(label, "fail", mhTow.summary, "computed"));
    else {
      unknowns.push("towing limits (loaded coach/axle weights)");
      hardChecks.push(check(label, "unknown", mhTow.summary, "computed"));
    }
  }

  if (stopHard()) return failedEarly();
  // — hard: heavy tow veto (race / enclosed / heavy trailer behind a motorhome)
  // Unpublished or zero hitch never makes the shortlist; Class B / camper vans are out.
  if (heavyTow) {
    if (isWrongClassForHeavyTow(unit)) {
      hardChecks.push(check(
        "fit for heavy tow / full-time coach",
        "fail",
        `${unit.rvType} / camper-van class is not a fit for heavy tow behind a full-size coach`,
        "dealer_listing",
      ));
    } else if (!isMotorized(unit)) {
      hardChecks.push(check("fit for heavy tow behind a motorhome", "fail", "not a motorhome", "dealer_listing"));
    } else if (hitchFailsHeavyTow(unit)) {
      const hitch = towingOf(unit).hitchTowRatingLbs.value;
      hardChecks.push(check(
        "published hitch rating for heavy tow",
        "fail",
        hitch === null ? "hitch tow rating not published — excluded when heavy tow is required" : `hitch tow rating ${hitch} lbs — excluded when heavy tow is required`,
        hitch === null ? null : "dealer_listing",
      ));
    } else {
      const hitch = towingOf(unit).hitchTowRatingLbs.value!;
      hardChecks.push(check("published hitch rating for heavy tow", "pass", `${fmtNum(hitch)} lbs hitch`, "dealer_listing"));
    }
  }

  if (stopHard()) return failedEarly();
  // — hard: distance (area guarantee)
  // When the shopper names a place, unresolved dealer coords are a FAIL — never
  // surface FL/AZ inventory as a "local" match for Fife (MAT-34 / MAT-37).
  let distanceMiles: number | null = null;
  if (ctx.location) {
    if (ctx.location.state) {
      hardChecks.push(check(L.inState(), unit.dealer.state?.toUpperCase() === ctx.location.state ? "pass" : "fail", `${unit.dealer.city}, ${unit.dealer.state ?? "unknown"}`, "dealer_listing"));
    } else if ((distanceMiles = dealerDistanceMiles(unit, ctx)) !== null) {
      hardChecks.push(
        check(
          L.radius(),
          distanceMiles <= ctx.location.radiusMiles ? "pass" : "fail",
          `${distanceMiles} mi (${unit.dealer.name}, ${unit.dealer.city})`,
          "computed",
        ),
      );
    } else {
      unknowns.push("dealerLocation");
      hardChecks.push(
        check(
          L.radius(),
          "fail",
          "dealer location unresolved — excluded from local results",
          null,
        ),
      );
    }
  }

  // — hard status
  const anyFail = hardChecks.some((h) => h.status === "fail");
  const anyUnknown = hardChecks.some((h) => h.status === "unknown");
  const hardStatus = anyFail ? "fail" : anyUnknown ? "unverified" : "pass";
  if (hardOnlyWhenFailed && hardStatus === "fail") {
    return { unit, distanceMiles, hardStatus, hardChecks, softChecks, unknownFields: unknowns.length ? [...new Set(unknowns)] : [], score: 0, scoreBreakdown: breakdown };
  }

  // — soft scoring (deterministic, documented) ------------------------------
  let score = 50;
  breakdown.push({ label: "base", points: 50 });

  for (const f of c.prefer ?? []) {
    const v = featureValue(unit, f);
    if (v === true) {
      score += 8;
      breakdown.push({ label: `prefers ${FEATURE_LABELS[f]}: yes`, points: 8 });
      softChecks.push({ preference: FEATURE_LABELS[f], satisfied: true, detail: "confirmed in dealer listing" });
    } else if (v === false) {
      softChecks.push({ preference: FEATURE_LABELS[f], satisfied: false, detail: "listing indicates not equipped" });
    } else {
      unknowns.push(f);
      softChecks.push({ preference: FEATURE_LABELS[f], satisfied: null, detail: "unknown — dealer listing doesn't say" });
    }
  }

  if (c.boondocking) {
    const b = unit.boondocking.score;
    if (b !== null) {
      const pts = Math.round((b / 100) * 20);
      score += pts;
      breakdown.push({ label: `boondocking readiness ${b}/100`, points: pts });
      softChecks.push({
        preference: "boondocking readiness",
        satisfied: b >= 40,
        detail: `${b}/100 from ${unit.boondocking.knownInputs.join(", ") || "no inputs"}`,
      });
    } else {
      unknowns.push("boondocking inputs");
      softChecks.push({
        preference: "boondocking readiness",
        satisfied: null,
        detail: `unknown — missing ${unit.boondocking.missingInputs.slice(0, 3).join(", ")}`,
      });
    }
  }

  // Budget is a shopping BAND (mid-to-upper of the ceiling), not a race to the cheapest.
  if (c.priceMaxUsd != null && price !== null && price <= c.priceMaxUsd) {
    const band = budgetBandPoints(price, c.priceMaxUsd);
    if (band.points > 0) {
      score += band.points;
      breakdown.push({ label: band.label, points: band.points });
    }
  }

  if (ctx.location && distanceMiles !== null && distanceMiles <= ctx.location.radiusMiles) {
    const pts = Math.round((1 - distanceMiles / Math.max(1, ctx.location.radiusMiles)) * 10);
    if (pts > 0) {
      score += pts;
      breakdown.push({ label: `${distanceMiles} mi away`, points: pts });
    }
  }

  if (towFit && (towFit.verdict === "fits_with_margin" || towFit.verdict === "marginal")) {
    const pts = towFit.verdict === "fits_with_margin" ? 6 : 2;
    score += pts;
    breakdown.push({ label: `tow fit: ${towFit.verdict.replace(/_/g, " ")}`, points: pts });
  }

  // Preferred (not minimum) power ranks; it never excludes or substitutes.
  const prefRating = (label: string, v: number | null, pref: number, unitLabel: string) => {
    if (v === null) {
      softChecks.push({ preference: `${label} ≥ ${fmtNum(pref)} ${unitLabel}`, satisfied: null, detail: "needs verification — not published" });
    } else if (v >= pref) {
      score += 8;
      breakdown.push({ label: `${label} ${fmtNum(v)} ${unitLabel}`, points: 8 });
      softChecks.push({ preference: `${label} ≥ ${fmtNum(pref)} ${unitLabel}`, satisfied: true, detail: `${fmtNum(v)} ${unitLabel} stated` });
    } else {
      softChecks.push({ preference: `${label} ≥ ${fmtNum(pref)} ${unitLabel}`, satisfied: false, detail: `${fmtNum(v)} ${unitLabel} stated (below preference)` });
    }
  };
  if (c.horsepowerPreferred != null && isMotorized(unit)) prefRating("horsepower", pt.horsepower.value, c.horsepowerPreferred, "hp");
  if (c.torquePreferredLbFt != null && isMotorized(unit)) prefRating("torque", pt.torqueLbFt.value, c.torquePreferredLbFt, "lb-ft");
  if (mhTow?.verdict === "not_yet_confirmed") {
    const cleared = mhTow.checks.filter(x => x.status === "pass").length;
    if (cleared > 0) {
      score += 3 * cleared;
      breakdown.push({ label: `${cleared} published towing limit(s) cleared`, points: 3 * cleared });
    }
  }

  if (c.sherpa && (c.sherpa.floorplanIntent || c.sherpa.sleepers != null)) {
    const fit = lifestyleFit(unit, c.sherpa);
    if (fit.points !== 0) {
      score += fit.points;
      breakdown.push({ label: `lifestyle (${fit.label}): ${fit.reasons[0] ?? ""}`, points: fit.points });
    }
    for (const r of fit.reasons) softChecks.push({ preference: `lifestyle: ${fit.label}`, satisfied: fit.points >= 0, detail: r });
  }
  const yearPts = Math.max(0, Math.min(5, unit.year - 2020));
  if (yearPts > 0) {
    score += yearPts;
    breakdown.push({ label: `${unit.year} model year`, points: yearPts });
  }

  if (hardStatus === "unverified") {
    score -= 12;
    breakdown.push({ label: `unverified: ${[...new Set(unknowns)].slice(0, 4).join(", ")}`, points: -12 });
  }

  score = Math.max(5, Math.min(99, score));

  return {
    unit,
    distanceMiles,
    hardStatus,
    hardChecks,
    softChecks,
    unknownFields: [...new Set(unknowns)],
    score,
    scoreBreakdown: breakdown,
  };
}

// ── Search over the corpus ─────────────────────────────────────────────────

/** Order in which a unit's first failing constraint is attributed in the funnel. */
function firstFailReason(m: UnitMatch): string {
  const fail = m.hardChecks.find((h) => h.status === "fail");
  return fail ? fail.constraint : "other";
}

export function runSearch(
  units: CanonicalUnit[],
  constraints: Constraints,
  learnedTow?: { towRatingLbs: number | null; confirmations: number; source: string } | null,
  opts?: { skipRadiusExpand?: boolean; /** Swipe checks each unit's own photos after ranking. */ keepIndividualUnits?: boolean; /** Test hook: evaluate every unit in full (the pre-optimisation path). */ fullEvaluation?: boolean },
): SearchOutcome {
  const ctx = buildContext(constraints, learnedTow ?? null);

  const hardOnlyWhenFailed = !opts?.fullEvaluation;
  const evaluated = units.map((u) => evaluateUnitWith(u, ctx, hardOnlyWhenFailed));

  const passed = evaluated.filter((m) => m.hardStatus === "pass");
  const unverified = evaluated.filter((m) => m.hardStatus === "unverified");
  const failed = evaluated.filter((m) => m.hardStatus === "fail");

  const buckets = new Map<string, number>();
  for (const m of failed) {
    const r = firstFailReason(m);
    buckets.set(r, (buckets.get(r) ?? 0) + 1);
  }

  // Fit ranking wins when budget / tow / use-case is known. Distance-only is for
  // location-only browse (swipe) or an explicit sort override.
  const sortKey = constraints.sort ?? (hasFitSignals(constraints) ? "best_match" : ctx.location ? "distance" : "best_match");
  const unknownHard = (m: UnitMatch) => m.hardChecks.filter((h) => h.status === "unknown").length;
  const cmp = (a: UnitMatch, b: UnitMatch): number => {
    switch (sortKey) {
      case "price_asc":
        return (a.unit.priceUsd.value ?? Infinity) - (b.unit.priceUsd.value ?? Infinity);
      case "price_desc":
        return (b.unit.priceUsd.value ?? 0) - (a.unit.priceUsd.value ?? 0);
      case "distance":
        return (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity);
      case "newest_model_year":
        return b.unit.year - a.unit.year;
      default:
        // Most-verified first: within the unverified tier, a unit with more
        // hard requirements actually CONFIRMED outranks one that merely
        // scores well on soft preferences — "why it ranked here" must reward
        // verification, not guesswork. (No-op in the all-pass tier.)
        return (
          unknownHard(a) - unknownHard(b) ||
          b.score - a.score ||
          (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity) ||
          (a.unit.priceUsd.value ?? Infinity) - (b.unit.priceUsd.value ?? Infinity)
        );
    }
  };
  passed.sort(cmp);
  unverified.sort(cmp);

  // Collapse identical twins (same model, price, branch — multiple in stock)
  // into one row so the shopper sees variety, honestly annotated.
  const collapse = (list: UnitMatch[]): UnitMatch[] => {
    if (opts?.keepIndividualUnits) return list;
    const seen = new Map<string, UnitMatch>();
    const out: UnitMatch[] = [];
    for (const m of list) {
      const key = `${m.unit.title}|${m.unit.priceUsd.value}|${m.unit.dealer.id}`;
      const head = seen.get(key);
      if (head) {
        (head.identicalUnitIds ??= []).push(m.unit.id);
      } else {
        seen.set(key, m);
        out.push(m);
      }
    }
    return out;
  };

  const inArea = evaluated.filter(
    (m) => ctx.location?.state ? m.unit.dealer.state?.toUpperCase() === ctx.location.state : m.distanceMiles !== null && ctx.location !== null && m.distanceMiles <= ctx.location.radiusMiles,
  ).length;

  // Area guarantee: when location is set, never append out-of-area unverified
  // rows after the local passes. Only return matches that survived hard filters
  // (passed) plus in-area unverified (e.g. unknown sleeps) — not national spill.
  const localUnverified = ctx.location
    ? unverified.filter((m) => ctx.location!.state ? m.unit.dealer.state?.toUpperCase() === ctx.location!.state : m.distanceMiles !== null && m.distanceMiles <= ctx.location!.radiusMiles)
    : unverified;

  let results = [...collapse(passed), ...collapse(localUnverified)];
  if (isBrowseMode(constraints) || (ctx.location && !hasFitSignals(constraints))) {
    results = diversifyMatches(results);
  } else if (hasFitSignals(constraints)) {
    // Even with fit signals, never pad a shortlist with >2 from the same dealer up front.
    results = diversifyMatches(results, 2);
  }

  let expandedRadiusMiles: number | null = null;
  let expandedForCoverage = false;
  const hardPassCount = results.filter((m) => m.hardStatus === "pass").length;
  if (!opts?.skipRadiusExpand && hasFitSignals(constraints) && ctx.location && !ctx.location.state && hardPassCount < 3 && constraints.location?.place) {
    let radius = ctx.location.radiusMiles;
    let best: SearchOutcome | null = null;
    while (true) {
      const next = nextExpandedRadius(radius);
      if (next == null) break;
      const widenedConstraints: Constraints = {
        ...constraints,
        location: { place: constraints.location.place, radiusMiles: next },
        sort: constraints.sort ?? (hasFitSignals(constraints) ? "best_match" : "distance"),
      };
      const widened = runSearch(units, widenedConstraints, learnedTow ?? null, { skipRadiusExpand: true, fullEvaluation: opts?.fullEvaluation });
      radius = next;
      expandedRadiusMiles = next;
      expandedForCoverage = true;
      best = widened;
      if (widened.results.filter((m) => m.hardStatus === "pass").length >= 3) break;
    }
    if (best && best.results.filter((m) => m.hardStatus === "pass").length > hardPassCount) {
      return {
        ...best,
        coverage: {
          ...best.coverage,
          radiusMiles: constraints.location.radiusMiles,
          expandedRadiusMiles,
          expandedForCoverage: true,
        },
      };
    }
  }

  return {
    funnel: {
      totalUnits: units.length,
      passedHard: passed.length,
      unverified: localUnverified.length,
      excluded: [...buckets.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count),
    },
    results,
    appliedConstraints: ctx.constraints,
    towResolution: ctx.tow,
    locationResolution: ctx.location
      ? {
          place: ctx.location.place,
          lat: ctx.location.lat,
          lng: ctx.location.lng,
          radiusMiles: expandedRadiusMiles ?? ctx.location.radiusMiles,
          ...(ctx.location.state ? { state: ctx.location.state } : {}),
        }
      : null,
    coverage: {
      requestedArea: ctx.location?.place ?? null,
      radiusMiles: ctx.location?.radiusMiles ?? null,
      unitsInArea: inArea,
      nationwideTotal: units.length,
      noLocalMatches: Boolean(ctx.location) && results.length === 0,
      ...(expandedForCoverage ? { expandedRadiusMiles, expandedForCoverage: true } : {}),
    },
  };
}
