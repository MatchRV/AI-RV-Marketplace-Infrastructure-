/**
 * Website swipe deck (/swipe) — server side.
 *
 * Eligibility is the MCP search_rvs screen (getScreenedInventory: stale listings, implausible prices and
 * category conflicts are held back) plus the deck's own floor: the unit is available, has a dealer-published
 * asking price (never MSRP: msrpUsd is a separate fact and is never read here), and has at least one real
 * dealer photo. Cards carry only facts we have; unknowns are omitted, never guessed. Cards never carry the
 * dealer's name — the detail view (unitDetail) reveals it.
 */
import { createHash } from "node:crypto";
import { brandMatches, canonicalBrand, constraintsFromShopperQuery, dealerVideoUrl, listingPhotoRole, modelMatches, youtubeVideoId, runSearch, unitMakeModel, powertrainOf, isMotorized, type CanonicalUnit, type Constraints, type Fact, type RvType, type UnitMatch } from "@workspace/agent-core";
import { presentListingPhotos, presentPhotoLedLead } from "./listing-photo-present";
import { perSnapshot } from "./agent-inventory";
import { getScreenedInventory } from "./screened-inventory";
import { checkPhoto } from "./search-ready";
import { deckPhoto, displayMake, deckEligible, deckEligibleScreenedUnits, deckPhotos, deckLeadPhoto } from "./deck-eligibility";
export { deckPhoto, displayMake, deckEligible };
import { additionalSpecs } from "../lib/published-specs";
import { cleanDescriptionText } from "../lib/description-boilerplate";
export { cleanDescriptionText, looksLikeCustomerReview } from "../lib/description-boilerplate";
import {
  deduplicateLuxuryUnits,
  evaluateLuxuryEligibility,
  luxuryEntryMatchesMake,
  type LuxuryEligibilityDecision,
  type LuxuryEvaluatedEntry,
} from "../lib/luxury-eligibility";
import { getCachedPhotoVerdicts, getFailedLuxuryPhotoUrls, validateLuxuryPhoto } from "./luxury-photo-validator";
import { getVerifiedConverterUnits } from "./luxury-converters/store";

export const DECK_POOL_SIZE = 60;
export const DECK_PER_DEALER_CAP = 6;
export const CATALOG_DEFAULT_LIMIT = 24;
export const CATALOG_MAX_LIMIT = 60;
export const CATALOG_SORTS = ["best_match", "priced_first", "price_asc", "price_desc", "newest", "length_asc", "length_desc"] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];
export const DEFAULT_DECK_ZIP = "98444";
export const DEFAULT_DECK_RADIUS_MILES = 150;
/** The shopper's travel distance runs from 5 miles to nationwide. Nationwide is the search engine's widest radius. */
export const MIN_DECK_RADIUS_MILES = 5;
export const NATIONWIDE_RADIUS_MILES = 3000;
export function deckRadius(v: unknown): number | undefined {
  return typeof v === "number" && Number.isInteger(v) && v >= MIN_DECK_RADIUS_MILES && v <= NATIONWIDE_RADIUS_MILES ? v : undefined;
}
export const RV_TYPES: RvType[] = ["travel_trailer", "fifth_wheel", "toy_hauler", "class_a", "class_b", "class_c", "popup_camper", "truck_camper"];
export const MOTORHOME_TYPES: RvType[] = ["class_a", "class_b", "class_c"];
const TOWABLE_TITLE = /\b(irok[\s-]+trailers?|cargo[\s-]+trailers?|fifth[\s-]?wheels?|travel trailers?|toy[\s-]?haulers?)\b/i;

/** Motorhomes only. Title text that names a towable is held out even if the type field is wrong. */
export function isMotorhomeUnit(u: CanonicalUnit): boolean {
  if (!MOTORHOME_TYPES.includes(u.rvType)) return false;
  return !TOWABLE_TITLE.test(`${u.make ?? ""} ${u.model ?? ""} ${u.title ?? ""}`);
}

export function unitMatchesMake(u: CanonicalUnit, make: string): boolean {
  const wanted = canonicalBrand(make) ?? make;
  return brandMatches(unitMakeModel(u).brand, wanted);
}

export interface PriceRangeHint {
  minUsd: number;
  maxUsd: number;
  count: number;
  label: string;
}

export interface SwipeCard {
  id: string;
  year: number;
  make: string;
  model: string;
  rvType: RvType;
  priceUsd: number;
  /** True when the verified converter listing does not publish an asking price. priceUsd is 0 in that case. */
  priceOnRequest?: boolean;
  /** Verified current price range for other priced coaches from this same builder (never an invented quote for this unit). */
  priceRangeHint?: PriceRangeHint;
  /** Present only when the dealer listing (or a sourced manufacturer spec) states it. */
  lengthFt?: number;
  sleeps?: number;
  slideouts?: number;
  condition?: "new" | "used";
  distanceMiles?: number;
  city: string;
  state: string;
  photo: string;
  photos: string[];
  /** Opaque dealer key for spreading cards across dealers. Not reversible to a name. */
  dealerKey: string;
  /** Luxury-only enrichment fields (omitted on regular marketplace cards). */
  conversionBuilder?: string;
  chassisPlatform?: string;
  modelFamily?: string;
  tier?: "flagship" | "luxury";
  hasCompleteGallery?: boolean;
  sourceAttribution?: string;
  originalListingUrl?: string;
}

/** Asking price the dealer shows the shopper. MSRP lives in msrpUsd and is never used. */
const PRICE_SOURCES = new Set(["dealer_listing", "derived_text"]);
/** Spec values we can stand behind on a card: the dealer's listing, or a manufacturer spec with a source URL. */
const SPEC_SOURCES = new Set(["dealer_listing", "derived_text", "manufacturer_spec"]);

export function publishedPrice(u: CanonicalUnit): number | null {
  if (u.orderOnly) return null;
  const p = u.priceUsd;
  return p.value !== null && p.value > 0 && p.source !== null && PRICE_SOURCES.has(p.source) ? p.value : null;
}
function knownSpec(f: Fact<number> | undefined, allowZero = false): number | undefined {
  if (!f || f.value === null || !(f.value > 0 || (allowZero && f.value === 0)) || !f.source || !SPEC_SOURCES.has(f.source)) return undefined;
  if (f.source === "manufacturer_spec" && !f.sourceUrl) return undefined;
  return f.value;
}

export function dealerKey(u: CanonicalUnit): string {
  const basis = u.provenance?.dealerDomain || u.dealer.id || u.dealer.name;
  return createHash("sha256").update(`matchrv-swipe:${basis}`).digest("hex").slice(0, 12);
}


// Keep image decoding off the request path. Check the reported cohorts first, then
// the highest-ranked inventory. Store decisions against URLs, never a model blacklist.
const photoReview = perSnapshot(() => new Map<string, boolean>());
const rejectedPhotoUnits = perSnapshot(() => new Set<string>());
export async function reviewDiscoveryPhotos() {
  const decisions = photoReview();
  const rejected = rejectedPhotoUnits();
  const units = deckEligibleScreenedUnits();
  const reported = [
    ...units.filter(u => u.year === 2028 && /\birok\b/i.test(u.title)).slice(0, 12),
    ...units.filter(u => u.year === 2027 && /\broamer\b/i.test(u.title)).slice(0, 12),
    ...units.filter(u => u.year === 2027 && /\bessex\b/i.test(u.title)).slice(0, 12),
  ];
  const firstPage = units.sort((a, b) => b.year - a.year || (a.priceUsd.value ?? 0) - (b.priceUsd.value ?? 0)).slice(0, 24);
  const targets = Array.from(new Set([...reported, ...firstPage]));
  for (const u of targets) {
    if (decisions !== photoReview()) return;
    for (const url of deckPhotos(u).filter(p => presentPhotoLedLead([p])).slice(0, 3)) {
      const verdict = await validateLuxuryPhoto(url);
      const usable = verdict.status === "valid_photo";
      decisions.set(url, usable);
      if (usable) break;
    }
    if (!hasCardLead(u, decisions)) rejected.add(u.id);
  }
  if (decisions === photoReview()) catalogCache().lists.clear();
}

export function reviewedCardPhotos(photos: string[], decisions: ReadonlyMap<string, boolean>) {
  return photos.filter(url => decisions.get(url) !== false);
}

function hasCardLead(u: CanonicalUnit, decisions: ReadonlyMap<string, boolean>) {
  const lead = deckLeadPhoto(u);
  if (!lead || decisions.get(lead) !== false) return Boolean(lead);
  return !!presentPhotoLedLead(reviewedCardPhotos(deckPhotos(u), decisions));
}

export function toCard(u: CanonicalUnit, distanceMiles: number | null, photo?: string): SwipeCard {
  const photos = reviewedCardPhotos(deckPhotos(u), photoReview());
  const lead = presentPhotoLedLead(photos);
  const preferred = photo && photos.includes(photo) && photo === lead ? photo : lead;
  const first = preferred ?? photos[0];
  const card: SwipeCard = {
    id: u.id, year: u.year, make: displayMake(u)!, model: u.model.trim(), rvType: u.rvType,
    priceUsd: publishedPrice(u)!, city: u.dealer.city, state: u.dealer.state,
    photo: first, photos: [first, ...photos.filter((p) => p !== first)].slice(0, 6), dealerKey: dealerKey(u),
  };
  const len = knownSpec(u.lengthFt); if (len !== undefined) card.lengthFt = len;
  const sl = knownSpec(u.sleeps); if (sl !== undefined) card.sleeps = Math.round(sl);
  const slides = knownSpec(u.slideouts, true); if (slides !== undefined) card.slideouts = Math.round(slides);
  if (u.condition === "new" || u.condition === "used") card.condition = u.condition;
  if (distanceMiles !== null && Number.isFinite(distanceMiles)) card.distanceMiles = Math.round(distanceMiles);
  return card;
}

function formatRangeHint(range: { minUsd: number; maxUsd: number; count: number } | undefined): PriceRangeHint | undefined {
  if (!range || range.count <= 0) return undefined;
  const min = Math.round(range.minUsd);
  const max = Math.round(range.maxUsd);
  const label =
    min === max
      ? `Starting at $${min.toLocaleString("en-US")}`
      : `$${min.toLocaleString("en-US")}–$${max.toLocaleString("en-US")}`;
  return { minUsd: min, maxUsd: max, count: range.count, label };
}

function brandPriceKey(decision: LuxuryEligibilityDecision): string {
  return (decision.conversionBuilder ?? decision.displayMake ?? decision.manufacturer ?? "").trim().toLowerCase();
}

function computeBrandPriceRanges(entries: LuxuryEvaluatedEntry[]): Map<string, { minUsd: number; maxUsd: number; count: number }> {
  const ranges = new Map<string, { minUsd: number; maxUsd: number; count: number }>();
  for (const e of entries) {
    if (e.decision.isPriceOnRequest) continue;
    const p = publishedPrice(e.unit);
    if (p == null || p <= 0) continue;
    const key = brandPriceKey(e.decision);
    if (!key) continue;
    const cur = ranges.get(key);
    if (!cur) {
      ranges.set(key, { minUsd: p, maxUsd: p, count: 1 });
    } else {
      if (p < cur.minUsd) cur.minUsd = p;
      if (p > cur.maxUsd) cur.maxUsd = p;
      cur.count += 1;
    }
  }
  return ranges;
}

export function toLuxuryCard(
  u: CanonicalUnit,
  decision: LuxuryEligibilityDecision,
  distanceMiles: number | null,
  brandPriceRange?: { minUsd: number; maxUsd: number; count: number },
): SwipeCard {
  const lead = decision.photos.leadExterior ?? decision.photos.gallery[0];
  const gallery = decision.photos.gallery.slice(0, 8);
  const priceRangeHint = decision.isPriceOnRequest ? formatRangeHint(brandPriceRange) : undefined;
  const card: SwipeCard = {
    id: u.id,
    year: u.year,
    make: decision.displayMake ?? displayMake(u) ?? u.make,
    model: decision.displayModel ?? u.model.trim(),
    rvType: u.rvType,
    priceUsd: decision.isPriceOnRequest ? 0 : (publishedPrice(u) ?? 0),
    ...(decision.isPriceOnRequest ? { priceOnRequest: true } : {}),
    ...(priceRangeHint ? { priceRangeHint } : {}),
    city: u.dealer.city,
    state: u.dealer.state,
    photo: lead,
    photos: gallery.includes(lead) ? [lead, ...gallery.filter((p) => p !== lead)] : [lead, ...gallery],
    dealerKey: dealerKey(u),
    ...(decision.conversionBuilder ? { conversionBuilder: decision.conversionBuilder } : {}),
    ...(decision.chassisPlatform ? { chassisPlatform: decision.chassisPlatform } : {}),
    ...(decision.modelFamily ? { modelFamily: decision.modelFamily } : {}),
    ...(decision.tier ? { tier: decision.tier } : {}),
    hasCompleteGallery: decision.photos.hasCompleteGallery,
  };
  const len = knownSpec(u.lengthFt); if (len !== undefined) card.lengthFt = len;
  const sl = knownSpec(u.sleeps); if (sl !== undefined) card.sleeps = Math.round(sl);
  const slides = knownSpec(u.slideouts, true); if (slides !== undefined) card.slideouts = Math.round(slides);
  if (u.condition === "new" || u.condition === "used") card.condition = u.condition;
  if (distanceMiles !== null && Number.isFinite(distanceMiles)) card.distanceMiles = Math.round(distanceMiles);
  if (u.provenance?.harvestMethod?.startsWith("luxury_converter_adapter:")) {
    card.sourceAttribution = u.dealer.name;
    if (u.provenance.listingUrl) card.originalListingUrl = u.provenance.listingUrl;
  }
  return card;
}

export interface DeckQuery {
  rvTypes?: RvType[];
  priceMinUsd?: number;
  priceMaxUsd?: number;
  lengthMinFt?: number;
  lengthMaxFt?: number;
  /** City or ZIP the shopper actually gave. Never a stand-in ZIP. */
  place?: string;
  zip?: string;
  radiusMiles?: number;
  sleepsMin?: number;
  makes?: string[];
  fuelType?: "gas" | "diesel";
  models?: string[];
  yearMin?: number;
  yearMax?: number;
  motorhomesOnly?: boolean;
  luxuryOnly?: boolean;
  priceDisclosed?: boolean;
  slides?: number;
  converter?: string;
  chassis?: string;
}

export function deckConstraints(q: DeckQuery & { search?: string }): Constraints {
  const c: Constraints = { sort: "best_match" };
  const types = q.motorhomesOnly
    ? (q.rvTypes?.length ? q.rvTypes.filter((t) => MOTORHOME_TYPES.includes(t)) : MOTORHOME_TYPES)
    : q.rvTypes;
  if (types?.length) c.rvTypes = types;
  if (q.priceMinUsd && q.priceMinUsd > 0) c.priceMinUsd = q.priceMinUsd;
  if (q.priceMaxUsd && q.priceMaxUsd > 0) c.priceMaxUsd = q.priceMaxUsd;
  if (q.lengthMinFt && q.lengthMinFt > 0) c.lengthMinFt = q.lengthMinFt;
  if (q.lengthMaxFt && q.lengthMaxFt > 0) c.lengthMaxFt = q.lengthMaxFt;
  if (q.sleepsMin && q.sleepsMin > 0) c.sleepsMin = q.sleepsMin;
  if (q.fuelType) c.fuelType = q.fuelType;
  if (q.makes?.length) c.makes = q.makes;
  if (q.models?.length) c.models = q.models;
  const place = (q.place || q.zip || "").trim();
  if (place) c.location = { place, radiusMiles: q.radiusMiles || DEFAULT_DECK_RADIUS_MILES };
  if (q.search?.trim()) {
    const fromQuery = constraintsFromShopperQuery(q.search, { radiusMiles: q.radiusMiles || DEFAULT_DECK_RADIUS_MILES });
    if (!c.rvTypes?.length && fromQuery.rvTypes?.length) c.rvTypes = fromQuery.rvTypes;
    if (c.priceMaxUsd == null && fromQuery.priceMaxUsd != null) c.priceMaxUsd = fromQuery.priceMaxUsd;
    if (c.priceMinUsd == null && fromQuery.priceMinUsd != null) c.priceMinUsd = fromQuery.priceMinUsd;
    if (c.sleepsMin == null && fromQuery.sleepsMin != null) c.sleepsMin = fromQuery.sleepsMin;
    if (c.lengthMaxFt == null && fromQuery.lengthMaxFt != null) c.lengthMaxFt = fromQuery.lengthMaxFt;
    if (c.lengthMinFt == null && fromQuery.lengthMinFt != null) c.lengthMinFt = fromQuery.lengthMinFt;
    if (!c.towVehicle && fromQuery.towVehicle) c.towVehicle = fromQuery.towVehicle;
    if (!c.makes?.length && fromQuery.makes?.length) c.makes = fromQuery.makes;
    if (!c.models?.length && fromQuery.models?.length) c.models = fromQuery.models;
    if (!c.location && fromQuery.location) c.location = fromQuery.location;
    if (!c.mustHave?.length && fromQuery.mustHave?.length) c.mustHave = fromQuery.mustHave;
  }
  return c;
}

/**
 * Candidate pool for one deck. Ranked by fit to the filters plus distance (runSearch best_match: hard
 * filters, then score, which includes distance points) — never by dealer size or volume. At most
 * DECK_PER_DEALER_CAP units per dealer enter the first pass so a large lot can't flood it; the client spreads
 * the first cards further (max 2 per dealer in the first 10).
 */
export async function buildDeckPool(q: DeckQuery, opts: { corpus?: CanonicalUnit[]; photoCheck?: (url: string) => Promise<boolean>; poolSize?: number; perDealerCap?: number; exclude?: Set<string> } = {}) {
  const corpus = (opts.corpus ?? catalogCache().eligible).filter((u) => !opts.exclude?.has(u.id));
  const poolSize = opts.poolSize ?? DECK_POOL_SIZE;
  const cap = opts.perDealerCap ?? DECK_PER_DEALER_CAP;
  const photoCheck = opts.photoCheck ?? checkPhoto;
  const constraints = deckConstraints(q);
  // The shopper's radius is a hard cap. Coverage widening stays on Outfitter search, not this deck.
  const outcome = runSearch(corpus, constraints, null, { skipRadiusExpand: true, keepIndividualUnits: true });
  const ranked = outcome.results.filter((m) => m.hardStatus === "pass" &&
    (!MOTORHOME_TYPES.includes(m.unit.rvType) || isMotorhomeUnit(m.unit)));
  const perDealer = new Map<string, number>();
  const candidates: UnitMatch[] = [];
  const reserve: UnitMatch[] = [];
  for (const m of ranked) {
    const k = dealerKey(m.unit);
    const n = perDealer.get(k) ?? 0;
    if (n >= cap) {
      if (reserve.length < poolSize * 2) reserve.push(m);
      continue;
    }
    perDealer.set(k, n + 1);
    candidates.push(m);
    if (candidates.length >= poolSize * 2) break;
  }
  // Prefer variety, then fill spare slots from matching lots within the same photo budget.
  candidates.push(...reserve.slice(0, poolSize * 2 - candidates.length));
  const cards: SwipeCard[] = [];
  let photoRejected = 0;
  for (let i = 0; i < candidates.length && cards.length < poolSize; i += 12) {
    const batch = candidates.slice(i, i + 12);
    const checked = await Promise.all(batch.map(async (m) => {
      const lead = presentPhotoLedLead(reviewedCardPhotos(deckPhotos(m.unit), photoReview()));
      if (!lead) return null;
      if (!(await photoCheck(lead))) {
        const photos = reviewedCardPhotos(deckPhotos(m.unit), photoReview()).filter(url => url !== lead);
        const alternate = presentPhotoLedLead(photos);
        if (!alternate || !(await photoCheck(alternate))) return null;
        return refineSwipeCard({ ...toCard(m.unit, m.distanceMiles), photo: alternate, photos: [alternate, ...photos.filter(url => url !== alternate)].slice(0, 6) });
      }
      return refineSwipeCard(toCard(m.unit, m.distanceMiles, lead));
    }));
    for (const c of checked) { if (c) cards.push(c); else photoRejected++; }
  }
  return {
    cards: cards.slice(0, poolSize),
    appliedConstraints: constraints,
    locationResolution: outcome.locationResolution ?? null,
    stats: { matched: ranked.length, photoRejected },
  };
}

export interface CatalogQuery extends DeckQuery {
  condition?: "new" | "used";
  search?: string;
  sort?: CatalogSort;
  offset?: number;
  limit?: number;
}

interface CatalogRow {
  unit: CanonicalUnit;
  distanceMiles: number | null;
  score: number;
}

const CATALOG_CACHE_MAX = 48;

/**
 * Shared per-snapshot catalog cache. Stores ONLY public, anonymous filter+sort
 * lists — never personal state (likes, passes, excludeIds, cookies, or session ids).
 */
const catalogCache = perSnapshot((inv) => {
  const eligible = deckEligibleScreenedUnits();
  return {
    snapshotVersion: inv.snapshot.builtAt || "unknown",
    eligible,
    lists: new Map<string, CatalogRow[]>(),
  };
});

function sortCatalogRows(rows: CatalogRow[], sort: CatalogSort): CatalogRow[] {
  const out = rows.slice();
  const cmpId = (a: CatalogRow, b: CatalogRow) => a.unit.id.localeCompare(b.unit.id);
  const priceOf = (r: CatalogRow) => publishedPrice(r.unit) ?? 0;
  const lenOf = (r: CatalogRow) => knownSpec(r.unit.lengthFt) ?? null;
  switch (sort) {
    case "price_asc":
      out.sort((a, b) => priceOf(a) - priceOf(b) || cmpId(a, b));
      break;
    case "price_desc":
      out.sort((a, b) => priceOf(b) - priceOf(a) || cmpId(a, b));
      break;
    case "newest":
      out.sort((a, b) => b.unit.year - a.unit.year || priceOf(b) - priceOf(a) || cmpId(a, b));
      break;
    case "length_asc":
      out.sort((a, b) => {
        const la = lenOf(a), lb = lenOf(b);
        if (la == null && lb == null) return cmpId(a, b);
        if (la == null) return 1;
        if (lb == null) return -1;
        return la - lb || cmpId(a, b);
      });
      break;
    case "length_desc":
      out.sort((a, b) => {
        const la = lenOf(a), lb = lenOf(b);
        if (la == null && lb == null) return cmpId(a, b);
        if (la == null) return 1;
        if (lb == null) return -1;
        return lb - la || cmpId(a, b);
      });
      break;
    default:
      out.sort((a, b) => b.score - a.score || b.unit.year - a.unit.year || priceOf(a) - priceOf(b) || cmpId(a, b));
      break;
  }
  return out;
}

function matchesCatalogExtra(u: CanonicalUnit, q: CatalogQuery): boolean {
  if (q.condition && u.condition !== q.condition) return false;
  if (q.yearMin && u.year < q.yearMin) return false;
  if (q.yearMax && u.year > q.yearMax) return false;
  if ((q.motorhomesOnly || (q.rvTypes?.length && q.rvTypes.every(t => MOTORHOME_TYPES.includes(t)))) && !isMotorhomeUnit(u)) return false;
  if (q.rvTypes?.length && !q.rvTypes.includes(u.rvType)) return false;
  if (q.priceMaxUsd || q.priceMinUsd) {
    const price = publishedPrice(u);
    if (price == null || (q.priceMaxUsd && price > q.priceMaxUsd) || (q.priceMinUsd && price < q.priceMinUsd)) return false;
  }
  if (q.makes?.length && !q.makes.some((make) => unitMatchesMake(u, make))) return false;
  const models = q.models?.length ? q.models : (q.search ? constraintsFromShopperQuery(q.search).models : undefined);
  if (models?.length && !models.some((model) => modelMatches(u, model) === "pass")) return false;
  if (q.search) {
    const tokens = catalogSearchTokens(q.search);
    if (tokens.length > 0) {
      const hay = [
        String(u.year),
        displayMake(u) ?? "",
        u.model ?? "",
        u.title ?? "",
        u.rvType.replace(/_/g, " "),
        u.dealer.city ?? "",
        u.dealer.state ?? "",
      ].join(" ").toLowerCase();
      for (const tok of tokens) if (!hay.includes(tok)) return false;
    }
  }
  return true;
}

const SEARCH_FILLER = new Set([
  "a", "an", "the", "and", "or", "for", "with", "near", "in", "around", "under", "over", "less", "than",
  "me", "my", "our", "i", "we", "family", "that", "this", "rv", "rvs", "unit", "units",
]);

function catalogSearchTokens(search: string): string[] {
  const parsed = constraintsFromShopperQuery(search);
  const structured = Boolean(
    parsed.rvTypes?.length || parsed.priceMaxUsd || parsed.priceMinUsd || parsed.sleepsMin ||
    parsed.lengthMaxFt || parsed.lengthMinFt || parsed.location?.place || parsed.towVehicle || parsed.makes?.length ||
    parsed.models?.length || parsed.mustHave?.length,
  );
  if (structured) {
    return [
      ...(parsed.makes ?? []).map((m) => m.toLowerCase()),
      ...(parsed.models ?? []).flatMap((m) => m.toLowerCase().split(/\s+/).filter(Boolean)),
    ];
  }
  const parts = search.toLowerCase().trim().split(/\s+/);
  const tokens: string[] = [];
  for (const raw of parts) {
    const tok = raw.replace(/^[^a-z0-9$]+|[^a-z0-9]+$/g, "");
    if (!tok || SEARCH_FILLER.has(tok)) continue;
    if (/^\$?\d/.test(tok)) {
      const prev = tokens[tokens.length - 1];
      if (prev && !/^\d/.test(prev) && /^\d{1,2}$/.test(tok)) tokens.push(tok);
      continue;
    }
    tokens.push(tok);
  }
  return tokens;
}

function buildCatalogRows(eligible: CanonicalUnit[], q: CatalogQuery): { rows: CatalogRow[]; appliedConstraints: Constraints } {
  const sort: CatalogSort = q.sort && (CATALOG_SORTS as readonly string[]).includes(q.sort) ? q.sort : "best_match";
  const constraints = deckConstraints(q);
  const place = (q.place || q.zip || "").trim();

  let matched: CatalogRow[];
  if (place || constraints.location || constraints.towVehicle || constraints.mustHave?.length) {
    const outcome = runSearch(eligible, constraints, null, { skipRadiusExpand: true, keepIndividualUnits: true });
    matched = outcome.results
      .filter((m) => m.hardStatus === "pass" && matchesCatalogExtra(m.unit, q))
      .map((m) => ({ unit: m.unit, distanceMiles: m.distanceMiles, score: m.score }));
  } else {
    matched = [];
    const types = constraints.rvTypes;
    const priceMin = constraints.priceMinUsd ?? q.priceMinUsd;
    const priceMax = constraints.priceMaxUsd ?? q.priceMaxUsd;
    const lengthMin = constraints.lengthMinFt ?? q.lengthMinFt;
    const lengthMax = constraints.lengthMaxFt ?? q.lengthMaxFt;
    const sleepsMin = constraints.sleepsMin ?? q.sleepsMin;
    for (const u of eligible) {
      if (types?.length && !types.includes(u.rvType)) continue;
      if (q.fuelType && (!isMotorized(u) || (powertrainOf(u).fuelType.value ?? unitMakeModel(u).impliedFuel) !== q.fuelType)) continue;
      const p = publishedPrice(u);
      if (p == null) continue;
      if (priceMin && p < priceMin) continue;
      if (priceMax && p > priceMax) continue;
      const len = knownSpec(u.lengthFt);
      if (lengthMin && (len == null || len < lengthMin)) continue;
      if (lengthMax && (len == null || len > lengthMax)) continue;
      const sl = knownSpec(u.sleeps);
      if (sleepsMin && (sl == null || sl < sleepsMin)) continue;
      if (constraints.makes?.length && !constraints.makes.some((make) => unitMatchesMake(u, make))) continue;
      if (!matchesCatalogExtra(u, q)) continue;
      matched.push({ unit: u, distanceMiles: null, score: 0 });
    }
  }
  return { rows: sortCatalogRows(matched, sort), appliedConstraints: constraints };
}

interface LuxuryCatalogRow {
  entry: LuxuryEvaluatedEntry;
  distanceMiles: number | null;
  score: number;
}

const luxuryBaseCache = perSnapshot((inv) => {
  const screened = getScreenedInventory(inv);
  const nowMs = Date.parse(inv.snapshot.builtAt || "") || Date.now();
  const nowYear = new Date(nowMs).getUTCFullYear();
  const candidates: LuxuryEvaluatedEntry[] = [];
  for (const unit of screened.units) {
    const decision = evaluateLuxuryEligibility(unit, { nowYear, nowMs });
    if (decision.eligible) candidates.push({ unit, decision });
  }
  const deduped = deduplicateLuxuryUnits(candidates);
  return {
    snapshotVersion: inv.snapshot.builtAt || "unknown",
    nowYear,
    entries: deduped.kept,
    duplicateCount: deduped.duplicateCount,
  };
});

/** Current strict Luxury catalog pool (base snapshot + active converter overlay - runtime failed photos). */
export function getLuxuryCatalogPool() {
  const base = luxuryBaseCache();
  const converterUnits = getVerifiedConverterUnits();
  const failedUrls = getFailedLuxuryPhotoUrls();
  const verdicts = getCachedPhotoVerdicts();
  const hasOverlay = converterUnits.length > 0;
  const hasDynamicPhotos = failedUrls.size > 0 || verdicts.size > 0;

  let entries: LuxuryEvaluatedEntry[];
  let duplicateCount = base.duplicateCount;
  if (!hasOverlay && !hasDynamicPhotos) {
    entries = base.entries;
  } else {
    const combined: LuxuryEvaluatedEntry[] = [];
    for (const e of base.entries) {
      if (!hasDynamicPhotos) {
        combined.push(e);
        continue;
      }
      const decision = evaluateLuxuryEligibility(e.unit, {
        failedPhotoUrls: failedUrls,
        photoVerdicts: verdicts,
        nowYear: base.nowYear,
      });
      if (decision.eligible) combined.push({ unit: e.unit, decision });
    }
    for (const cu of converterUnits) {
      const decision = evaluateLuxuryEligibility(cu, {
        failedPhotoUrls: failedUrls,
        photoVerdicts: verdicts,
        allowPriceOnRequest: true,
        nowYear: Math.max(base.nowYear, new Date().getUTCFullYear()),
      });
      if (decision.eligible) combined.push({ unit: cu, decision });
    }
    const deduped = deduplicateLuxuryUnits(combined);
    entries = deduped.kept;
    duplicateCount = deduped.duplicateCount;
  }
  const byId = new Map<string, LuxuryEvaluatedEntry>(entries.map((e) => [e.unit.id, e]));
  const brandPriceRanges = computeBrandPriceRanges(entries);
  return {
    snapshotVersion: base.snapshotVersion,
    entries,
    byId,
    brandPriceRanges,
    duplicateCount,
  };
}

function matchesLuxuryFilters(entry: LuxuryEvaluatedEntry, q: CatalogQuery): boolean {
  const u = entry.unit;
  const d = entry.decision;
  if (q.rvTypes?.length && !q.rvTypes.includes(u.rvType)) return false;
  if (q.condition && u.condition !== q.condition) return false;
  if (q.yearMin && u.year < q.yearMin) return false;
  if (q.yearMax && u.year > q.yearMax) return false;
  const p = publishedPrice(u);
  if (q.priceDisclosed && (d.isPriceOnRequest || p == null || p <= 0)) return false;
  if (q.priceMinUsd != null && (p == null || p < q.priceMinUsd)) return false;
  if (q.priceMaxUsd != null && (p == null || p > q.priceMaxUsd)) return false;
  const len = knownSpec(u.lengthFt);
  if (q.lengthMinFt && (len == null || len < q.lengthMinFt)) return false;
  if (q.lengthMaxFt && (len == null || len > q.lengthMaxFt)) return false;
  const sl = knownSpec(u.sleeps);
  if (q.sleepsMin && (sl == null || sl < q.sleepsMin)) return false;
  if (q.slides != null && knownSpec(u.slideouts, true) !== q.slides) return false;
  if (q.converter) {
    const wanted = q.converter.trim().toLowerCase();
    if (wanted === "prevost") {
      if (!d.isPrevostConversion) return false;
    } else if ((d.conversionBuilder ?? "").toLowerCase() !== wanted) {
      return false;
    }
  }
  if (q.chassis && !(d.chassisPlatform ?? "").toLowerCase().includes(q.chassis.trim().toLowerCase())) return false;
  if (q.makes?.length && !q.makes.some((make) => luxuryEntryMatchesMake(d, make))) return false;
  if (q.models?.length) {
    const ok = q.models.some((model) => {
      const mLower = model.trim().toLowerCase();
      if ((d.modelFamily ?? "").toLowerCase() === mLower) return true;
      if ((d.displayModel ?? "").toLowerCase().includes(mLower)) return true;
      return modelMatches(u, model) === "pass";
    });
    if (!ok) return false;
  }
  if (q.search) {
    const tokens = q.search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      const hay = [
        String(u.year),
        d.displayMake ?? "",
        d.displayModel ?? "",
        d.manufacturer ?? "",
        d.conversionBuilder ?? "",
        d.chassisPlatform ?? "",
        d.modelFamily ?? "",
        u.stockNumber ?? "",
        u.title ?? "",
        u.dealer.city ?? "",
        u.dealer.state ?? "",
      ]
        .join(" ")
        .toLowerCase();
      for (const tok of tokens) if (!hay.includes(tok)) return false;
    }
  }
  return true;
}

function sortLuxuryRows(rows: LuxuryCatalogRow[], sort: CatalogSort): LuxuryCatalogRow[] {
  const out = rows.slice();
  const cmpId = (a: LuxuryCatalogRow, b: LuxuryCatalogRow) => a.entry.unit.id.localeCompare(b.entry.unit.id);
  const priceOf = (r: LuxuryCatalogRow) => publishedPrice(r.entry.unit) ?? 0;
  const hasDisclosedPrice = (r: LuxuryCatalogRow) =>
    !r.entry.decision.isPriceOnRequest && (publishedPrice(r.entry.unit) ?? 0) > 0 ? 1 : 0;
  const lenOf = (r: LuxuryCatalogRow) => knownSpec(r.entry.unit.lengthFt) ?? null;
  const galleryOf = (r: LuxuryCatalogRow) => (r.entry.decision.photos.hasCompleteGallery ? 1 : 0);
  const flagshipOf = (r: LuxuryCatalogRow) => (r.entry.decision.tier === "flagship" ? 1 : 0);
  const prevostFlagshipRank = (r: LuxuryCatalogRow) =>
    r.entry.decision.isPrevostConversion ? 2 : r.entry.decision.tier === "flagship" ? 1 : 0;

  switch (sort) {
    case "priced_first":
      out.sort(
        (a, b) =>
          hasDisclosedPrice(b) - hasDisclosedPrice(a) ||
          galleryOf(b) - galleryOf(a) ||
          prevostFlagshipRank(b) - prevostFlagshipRank(a) ||
          b.entry.unit.year - a.entry.unit.year ||
          priceOf(b) - priceOf(a) ||
          cmpId(a, b),
      );
      break;
    case "price_asc":
      out.sort((a, b) => {
        const pa = publishedPrice(a.entry.unit);
        const pb = publishedPrice(b.entry.unit);
        if (pa == null && pb == null) return cmpId(a, b);
        if (pa == null) return 1;
        if (pb == null) return -1;
        return pa - pb || cmpId(a, b);
      });
      break;
    case "price_desc":
      out.sort((a, b) => priceOf(b) - priceOf(a) || cmpId(a, b));
      break;
    case "newest":
      out.sort((a, b) => b.entry.unit.year - a.entry.unit.year || galleryOf(b) - galleryOf(a) || priceOf(b) - priceOf(a) || cmpId(a, b));
      break;
    case "length_asc":
      out.sort((a, b) => {
        const la = lenOf(a), lb = lenOf(b);
        if (la == null && lb == null) return cmpId(a, b);
        if (la == null) return 1;
        if (lb == null) return -1;
        return la - lb || cmpId(a, b);
      });
      break;
    case "length_desc":
      out.sort((a, b) => {
        const la = lenOf(a), lb = lenOf(b);
        if (la == null && lb == null) return cmpId(a, b);
        if (la == null) return 1;
        if (lb == null) return -1;
        return lb - la || cmpId(a, b);
      });
      break;
    default:
      // Verified Prevost conversions & complete-gallery flagships first.
      out.sort(
        (a, b) =>
          b.score - a.score ||
          galleryOf(b) - galleryOf(a) ||
          prevostFlagshipRank(b) - prevostFlagshipRank(a) ||
          flagshipOf(b) - flagshipOf(a) ||
          b.entry.unit.year - a.entry.unit.year ||
          priceOf(b) - priceOf(a) ||
          cmpId(a, b),
      );
      break;
  }
  return out;
}

function queryLuxuryCatalog(normalizedQ: CatalogQuery, opts: { corpus?: CanonicalUnit[] } = {}) {
  const sort: CatalogSort = normalizedQ.sort && (CATALOG_SORTS as readonly string[]).includes(normalizedQ.sort) ? normalizedQ.sort : "best_match";
  const limit = Math.max(1, Math.min(CATALOG_MAX_LIMIT, Number.isInteger(normalizedQ.limit) ? (normalizedQ.limit as number) : CATALOG_DEFAULT_LIMIT));
  const offset = Math.max(0, Number.isInteger(normalizedQ.offset) ? (normalizedQ.offset as number) : 0);

  let poolEntries: LuxuryEvaluatedEntry[];
  let brandPriceRanges: Map<string, { minUsd: number; maxUsd: number; count: number }>;
  let snapshotVersion: string;
  if (opts.corpus) {
    const failedUrls = getFailedLuxuryPhotoUrls();
    const verdicts = getCachedPhotoVerdicts();
    const evaluated: LuxuryEvaluatedEntry[] = [];
    for (const unit of opts.corpus) {
      const decision = evaluateLuxuryEligibility(unit, { failedPhotoUrls: failedUrls, photoVerdicts: verdicts });
      if (decision.eligible) evaluated.push({ unit, decision });
    }
    poolEntries = deduplicateLuxuryUnits(evaluated).kept;
    brandPriceRanges = computeBrandPriceRanges(poolEntries);
    snapshotVersion = "custom";
  } else {
    const pool = getLuxuryCatalogPool();
    poolEntries = pool.entries;
    brandPriceRanges = pool.brandPriceRanges;
    snapshotVersion = pool.snapshotVersion;
  }

  const place = (normalizedQ.place || normalizedQ.zip || "").trim();
  let matched: LuxuryCatalogRow[];
  if (place) {
    const byId = new Map(poolEntries.map((e) => [e.unit.id, e]));
    const locationConstraints: Constraints = {
      sort: "best_match",
      location: { place, radiusMiles: normalizedQ.radiusMiles || DEFAULT_DECK_RADIUS_MILES },
    };
    const outcome = runSearch(poolEntries.map((e) => e.unit), locationConstraints, null, { skipRadiusExpand: true });
    matched = outcome.results
      .filter((m) => m.hardStatus === "pass")
      .map((m) => ({ entry: byId.get(m.unit.id)!, distanceMiles: m.distanceMiles, score: m.score }))
      .filter((row) => row.entry && matchesLuxuryFilters(row.entry, normalizedQ));
  } else {
    matched = poolEntries
      .filter((entry) => matchesLuxuryFilters(entry, normalizedQ))
      .map((entry) => ({ entry, distanceMiles: null, score: 0 }));
  }

  const sorted = sortLuxuryRows(matched, sort);
  const total = sorted.length;
  const slice = sorted.slice(offset, offset + limit);
  const items = slice.map((r) =>
    toLuxuryCard(r.entry.unit, r.entry.decision, r.distanceMiles, brandPriceRanges.get(brandPriceKey(r.entry.decision))),
  );
  const hasMore = offset + items.length < total;
  return {
    items,
    total,
    offset,
    limit,
    hasMore,
    nextOffset: hasMore ? offset + items.length : null,
    snapshotVersion,
  };
}

export interface LuxuryBrandSummary {
  make: string;
  total: number;
  flagshipCount: number;
  photo?: string;
  photos?: string[];
  title?: string;
  priceRange?: PriceRangeHint;
}

export interface LuxuryConverterSummary {
  make: string;
  total: number;
  photo?: string;
  photos?: string[];
  title?: string;
  priceRange?: PriceRangeHint;
}

export interface LuxuryCatalogSummary {
  total: number;
  flagshipTotal: number;
  prevostTotal: number;
  completeGalleryTotal: number;
  duplicatesCollapsed: number;
  brands: LuxuryBrandSummary[];
  converters: LuxuryConverterSummary[];
  slideCounts: Record<string, number>;
  hero: { photo: string; photos: string[]; title: string } | null;
  snapshotVersion: string;
}

/** Single-source Luxury catalog summary for homepage counts, hero, and collection cards. */
export function luxuryCatalogSummary(): LuxuryCatalogSummary {
  const pool = getLuxuryCatalogPool();
  const brandMap = new Map<string, { entries: LuxuryEvaluatedEntry[]; flagshipCount: number }>();
  const converterMap = new Map<string, LuxuryEvaluatedEntry[]>();
  const slideCounts: Record<string, number> = { "2": 0, "3": 0, "4": 0 };
  let flagshipTotal = 0;
  let prevostTotal = 0;
  let completeGalleryTotal = 0;

  for (const entry of pool.entries) {
    const key = entry.decision.displayMake ?? entry.decision.manufacturer ?? "Unknown";
    const row = brandMap.get(key) ?? { entries: [], flagshipCount: 0 };
    row.entries.push(entry);
    if (entry.decision.tier === "flagship") {
      row.flagshipCount++;
      flagshipTotal++;
    }
    if (entry.decision.isPrevostConversion) prevostTotal++;
    if (entry.decision.photos.hasCompleteGallery) completeGalleryTotal++;
    brandMap.set(key, row);

    if (entry.decision.conversionBuilder) {
      const list = converterMap.get(entry.decision.conversionBuilder) ?? [];
      list.push(entry);
      converterMap.set(entry.decision.conversionBuilder, list);
    }
    const sl = knownSpec(entry.unit.slideouts);
    if (sl === 2 || sl === 3 || sl === 4) slideCounts[String(sl)] = (slideCounts[String(sl)] ?? 0) + 1;
  }

  const pickShowcase = (entries: LuxuryEvaluatedEntry[]) => {
    const ranked = sortLuxuryRows(
      entries.map((entry) => ({ entry, distanceMiles: null, score: 0 })),
      "best_match",
    );
    const top = ranked[0]?.entry;
    if (!top) return undefined;
    const card = toLuxuryCard(top.unit, top.decision, null, pool.brandPriceRanges.get(brandPriceKey(top.decision)));
    return { photo: card.photo, photos: card.photos, title: `${card.year} ${card.make} ${card.model}` };
  };

  const brands: LuxuryBrandSummary[] = [...brandMap.entries()]
    .map(([make, info]) => {
      const showcase = pickShowcase(info.entries);
      const priceRange = formatRangeHint(pool.brandPriceRanges.get(make.trim().toLowerCase()));
      return {
        make,
        total: info.entries.length,
        flagshipCount: info.flagshipCount,
        ...(showcase ? { photo: showcase.photo, photos: showcase.photos, title: showcase.title } : {}),
        ...(priceRange ? { priceRange } : {}),
      };
    })
    .sort((a, b) => b.total - a.total || a.make.localeCompare(b.make));

  const heroCandidates = pool.entries.filter((e) => e.decision.tier === "flagship" && e.decision.photos.hasCompleteGallery);
  const prevostHeroCandidates = heroCandidates.filter((e) => e.decision.isPrevostConversion);
  const hero = pickShowcase(prevostHeroCandidates.length > 0 ? prevostHeroCandidates : heroCandidates.length > 0 ? heroCandidates : pool.entries) ?? null;

  return {
    total: pool.entries.length,
    flagshipTotal,
    prevostTotal,
    completeGalleryTotal,
    duplicatesCollapsed: pool.duplicateCount,
    brands,
    converters: [...converterMap.entries()]
      .map(([make, list]) => {
        const showcase = pickShowcase(list);
        const priceRange = formatRangeHint(pool.brandPriceRanges.get(make.trim().toLowerCase()));
        return {
          make,
          total: list.length,
          ...(showcase ? { photo: showcase.photo, photos: showcase.photos, title: showcase.title } : {}),
          ...(priceRange ? { priceRange } : {}),
        };
      })
      .sort((a, b) => b.total - a.total || a.make.localeCompare(b.make)),
    slideCounts,
    hero,
    snapshotVersion: pool.snapshotVersion,
  };
}

/**
 * Shared, deterministic, full-coverage paged catalog over deckEligible screened inventory.
 * When `q.luxuryOnly` is true, routes strictly through the centralized Luxury eligibility
 * and deduplication pool.
 */
export function queryEligibleCatalog(q: CatalogQuery, opts: { corpus?: CanonicalUnit[] } = {}) {
  const sort: CatalogSort = q.sort && (CATALOG_SORTS as readonly string[]).includes(q.sort) ? q.sort : "best_match";
  const limit = Math.max(1, Math.min(CATALOG_MAX_LIMIT, Number.isInteger(q.limit) ? (q.limit as number) : CATALOG_DEFAULT_LIMIT));
  const offset = Math.max(0, Number.isInteger(q.offset) ? (q.offset as number) : 0);
  const normalizedSearch = q.search?.trim() ? q.search.trim().slice(0, 120) : undefined;
  const normalizedQ: CatalogQuery = { ...q, sort, search: normalizedSearch };

  if (normalizedQ.luxuryOnly) {
    return queryLuxuryCatalog(normalizedQ, opts);
  }

  let rows: CatalogRow[];
  let snapshotVersion: string;
  if (opts.corpus) {
    const eligible = opts.corpus.filter(deckEligible);
    rows = buildCatalogRows(eligible, normalizedQ).rows;
    snapshotVersion = "custom";
  } else {
    const state = catalogCache();
    snapshotVersion = state.snapshotVersion;
    const cacheKey = JSON.stringify([
      sort,
      normalizedQ.rvTypes ? [...normalizedQ.rvTypes].sort() : null,
      normalizedQ.condition ?? null,
      normalizedQ.fuelType ?? null,
      normalizedQ.priceMinUsd ?? null,
      normalizedQ.priceMaxUsd ?? null,
      normalizedQ.lengthMinFt ?? null,
      normalizedQ.lengthMaxFt ?? null,
      normalizedQ.sleepsMin ?? null,
      (normalizedQ.place || normalizedQ.zip || "").trim().toLowerCase() || null,
      normalizedQ.place || normalizedQ.zip ? (normalizedQ.radiusMiles || DEFAULT_DECK_RADIUS_MILES) : null,
      normalizedSearch?.toLowerCase() ?? null,
      normalizedQ.makes ? [...normalizedQ.makes].map((m) => m.toLowerCase()).sort() : null,
      normalizedQ.models ? [...normalizedQ.models].map((m) => m.toLowerCase()).sort() : null,
      normalizedQ.yearMin ?? null,
      normalizedQ.yearMax ?? null,
      normalizedQ.motorhomesOnly ? 1 : 0,
    ]);
    const hit = state.lists.get(cacheKey);
    if (hit) {
      state.lists.delete(cacheKey);
      state.lists.set(cacheKey, hit);
      rows = hit;
    } else {
      const rejected = rejectedPhotoUnits();
      rows = buildCatalogRows(state.eligible, normalizedQ).rows;
      if (rejected.size) rows = rows.filter(row => !rejected.has(row.unit.id));
      state.lists.set(cacheKey, rows);
      if (state.lists.size > CATALOG_CACHE_MAX) state.lists.delete(state.lists.keys().next().value!);
    }
  }

  const total = rows.length;
  const slice = rows.slice(offset, offset + limit);
  const items = slice.map((r) => toCard(r.unit, r.distanceMiles)).filter(c => !!presentPhotoLedLead(c.photos));
  const hasMore = offset + items.length < total;
  return {
    items,
    total,
    offset,
    limit,
    hasMore,
    nextOffset: hasMore ? offset + items.length : null,
    snapshotVersion,
  };
}

export interface SpecFact { label: string; value: string; source: "dealer_listing" | "derived_text" | "manufacturer_spec" }
export interface UnitDetail {
  card: SwipeCard;
  dealer: { name: string; city: string; state: string };
  hasDealerPage: boolean;
  /** The dealer's description exactly as stored (cookie banners/site boilerplate dropped). Null = none stored. */
  description: string | null;
  /** True when the stored text ends in an ellipsis: the dealer page has more. */
  descriptionShortened: boolean;
  /** Options/features as listed by the dealer, minus page navigation and share buttons the harvest picked up. */
  features: string[];
  /** Spec facts we have, each with its source. Unknowns are left out. */
  specs: SpecFact[];
  /** The dealer's own YouTube link from this unit's listing data, if any. */
  video: { youtubeId: string; url: string; source: "dealer_listing_images" | "dealer_listing_description"; note: string } | null;
}

/** Page chrome that dealer-site harvests sometimes stored as "features" (tabs, share buttons). Not options. */
const FEATURE_CHROME = new Set([
  "description", "overview", "similar rvs", "similar units", "share this rv", "share this unit", "share", "tweet", "pin it", "pin",
  "send to a friend", "email a friend", "copy link", "print", "print this page", "specifications", "specs", "floorplan", "floor plan",
  "features", "reviews", "photos", "videos", "video", "virtual tour", "get directions", "contact us", "apply for financing",
  "value your trade", "get a quote", "request info", "more info", "details", "options", "facebook", "twitter", "pinterest", "email",
  "contact sales", "contact us today", "call now", "text us", "schedule a test drive", "schedule a visit", "make an offer", "apply now",
  "get pre-approved", "unlock lower price", "unlock price", "get e-price", "get today's price", "trade-in", "calculate payment", "payment calculator", "compare", "save", "favorite", "back to results", "view all",
]);
export function cleanFeatures(list: string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list ?? []) {
    if (typeof raw !== "string") continue;
    const f = raw.replace(/\s+/g, " ").trim();
    const key = f.toLowerCase().replace(/[:\s]+$/, "");
    if (f.length < 3 || f.length > 200 || FEATURE_CHROME.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}
const fmtN = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const SPEC_FIELDS: { key: keyof CanonicalUnit; label: string; unit: string }[] = [
  { key: "lengthFt", label: "Length", unit: "ft" }, { key: "sleeps", label: "Sleeps", unit: "" },
  { key: "slideouts", label: "Slide-outs", unit: "" }, { key: "dryWeightLbs", label: "Dry weight", unit: "lbs" },
  { key: "gvwrLbs", label: "GVWR", unit: "lbs" }, { key: "hitchWeightLbs", label: "Hitch weight", unit: "lbs" },
  { key: "freshWaterGal", label: "Fresh water", unit: "gal" }, { key: "greyWaterGal", label: "Grey water", unit: "gal" },
  { key: "blackWaterGal", label: "Black water", unit: "gal" },
];
export function specFacts(u: CanonicalUnit): SpecFact[] {
  const out: SpecFact[] = [];
  for (const f of SPEC_FIELDS) {
    const fact = u[f.key] as Fact<number> | undefined;
    const v = knownSpec(fact, f.key === "slideouts");
    if (v === undefined || !fact?.source) continue;
    out.push({ label: f.label, value: f.unit ? `${fmtN(v)} ${f.unit}` : fmtN(v), source: fact.source as SpecFact["source"] });
  }
  return [...out, ...additionalSpecs(u)];
}

export function dealerVideo(u: CanonicalUnit): UnitDetail["video"] {
  const v = dealerVideoUrl(u);
  const id = v ? youtubeVideoId(v.url) : null;
  if (!v || !id) return null;
  return { youtubeId: id, url: v.url, source: v.source, note: "The dealer linked this video in the listing. MatchRV hasn't checked that it shows this exact unit." };
}

export function outboundTarget(u: CanonicalUnit): string | null {
  for (const raw of [u.provenance?.listingUrl, u.dealer.website]) {
    if (!raw) continue;
    try {
      const url = new URL(raw);
      if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password && url.hostname.includes(".")) return url.toString();
    } catch { /* try the next one */ }
  }
  return null;
}

/** Move a URL-labeled floorplan off a swipe card when another photo exists. */
export async function refineSwipeCard(card: SwipeCard): Promise<SwipeCard> {
  const photos = presentListingPhotos(card.photos);
  const lead = photos.find((url) => listingPhotoRole(url) === "exterior" || listingPhotoRole(url) === "photo") ?? photos[0];
  if (!photos.length || lead === card.photo) return { ...card, photos: photos.length ? photos : card.photos };
  return { ...card, photo: lead, photos };
}

export async function refineSwipeCards(cards: SwipeCard[]): Promise<SwipeCard[]> {
  return Promise.all(cards.map((card) => refineSwipeCard(card)));
}

export function unitDetail(
  id: string,
  corpus = getScreenedInventory(),
  opts: { luxuryOnly?: boolean } = {},
): UnitDetail | null {
  if (opts.luxuryOnly) {
    const pool = getLuxuryCatalogPool();
    const entry = pool.byId.get(id);
    if (!entry) return null;
    const u = entry.unit;
    const description = cleanDescriptionText(u.description);
    return {
      card: toLuxuryCard(u, entry.decision, null, pool.brandPriceRanges.get(brandPriceKey(entry.decision))),
      dealer: { name: u.dealer.name, city: u.dealer.city, state: u.dealer.state },
      hasDealerPage: outboundTarget(u) !== null,
      description,
      descriptionShortened: !!description && /(\u2026|\.\.\.)$/.test(description),
      features: cleanFeatures(u.features),
      specs: specFacts(u),
      video: dealerVideo(u),
    };
  }
  const u = corpus.byId.get(id);
  // Detail pages stay reachable even when the unit has no photo-led exterior.
  if (!u) return null;
  const description = cleanDescriptionText(u.description);
  return {
    card: toCard(u, null), dealer: { name: u.dealer.name, city: u.dealer.city, state: u.dealer.state }, hasDealerPage: outboundTarget(u) !== null,
    description, descriptionShortened: !!description && /(\u2026|\.\.\.)$/.test(description),
    features: cleanFeatures(u.features), specs: specFacts(u), video: dealerVideo(u),
  };
}

/**
 * Adds utm_source=matchrv (plus medium/campaign) without dropping the dealer's own query string.
 * A dealer URL that already carries its own utm_* tags is left as the dealer wrote it (overwriting them could break
 * the dealer's own tracking); the click is still logged on MatchRV's side.
 */
export function withUtm(target: string, campaign = "swipe_deck"): string {
  const url = new URL(target);
  if ([...url.searchParams.keys()].some((k) => /^utm_/i.test(k))) return url.toString();
  url.searchParams.set("utm_source", "matchrv");
  url.searchParams.set("utm_medium", "referral");
  url.searchParams.set("utm_campaign", campaign);
  return url.toString();
}

/** Deck coverage numbers for reporting (eligible = price + photo, out of the searchable total). */
export function deckCoverage(corpus = getScreenedInventory().units) {
  let eligible = 0;
  const missingPhotoByDealer = new Map<string, { missing: number; total: number }>();
  for (const u of corpus) {
    const ok = deckEligible(u);
    if (ok) eligible++;
    if (u.status === "available" && publishedPrice(u) !== null) {
      const row = missingPhotoByDealer.get(u.dealer.name) ?? { missing: 0, total: 0 };
      row.total++;
      if (!u.images.some(deckPhoto)) row.missing++;
      missingPhotoByDealer.set(u.dealer.name, row);
    }
  }
  return { searchable: corpus.length, eligible, missingPhotoByDealer };
}

export const TIFFIN_SERIES = [
  "Allegro",
  "Allegro Open Road",
  "Allegro Bus",
  "Allegro RED",
  "Allegro Breeze",
  "Allegro Bay",
  "Phaeton",
  "Zephyr",
  "Wayfarer",
  "Byway",
  "GH1",
  "GH2",
  "GT1",
  "GT2",
] as const;

export interface TiffinCatalogSummary {
  total: number;
  newCount: number;
  usedCount: number;
  series: Array<{ name: string; count: number }>;
  snapshotVersion: string;
}

/** Live Tiffin motorhome counts from the same eligible catalog Ritual uses. */
export function tiffinCatalogSummary(): TiffinCatalogSummary {
  const catalog = queryEligibleCatalog({
    makes: ["Tiffin"],
    motorhomesOnly: true,
    sort: "newest",
    offset: 0,
    limit: 1,
  });
  const state = catalogCache();
  const seriesCounts = new Map<string, number>();
  let newCount = 0;
  let usedCount = 0;
  for (const u of state.eligible) {
    if (!isMotorhomeUnit(u) || !unitMatchesMake(u, "Tiffin")) continue;
    if (u.condition === "new") newCount++;
    else if (u.condition === "used") usedCount++;
    const series = unitMakeModel(u).series;
    if (series) seriesCounts.set(series, (seriesCounts.get(series) ?? 0) + 1);
  }
  const series: Array<{ name: string; count: number }> = TIFFIN_SERIES
    .filter((name) => name !== "Allegro")
    .map((name) => ({ name, count: seriesCounts.get(name) ?? 0 }))
    .filter((row) => row.count > 0);
  const allegroCount = [...seriesCounts.entries()]
    .filter(([name]) => name.startsWith("Allegro"))
    .reduce((sum, [, n]) => sum + n, 0);
  if (allegroCount > 0) series.unshift({ name: "Allegro", count: allegroCount });
  return {
    total: catalog.total,
    newCount,
    usedCount,
    series,
    snapshotVersion: catalog.snapshotVersion,
  };
}
