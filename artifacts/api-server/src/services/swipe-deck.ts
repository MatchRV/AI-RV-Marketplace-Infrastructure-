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
import { brandMatches, canonicalBrand, dealerVideoUrl, isFloorplanUrl, modelMatches, orderListingPhotos, youtubeVideoId, runSearch, unitMakeModel, type CanonicalUnit, type Constraints, type Fact, type RvType, type UnitMatch } from "@workspace/agent-core";
import { orderListingPhotosVisually } from "../lib/photo-look";
import { perSnapshot } from "./agent-inventory";
import { getScreenedInventory } from "./screened-inventory";
import { checkPhoto, usablePhotoUrl } from "./search-ready";
import { isBoilerplateDescription } from "../lib/description-boilerplate";

export const DECK_POOL_SIZE = 60;
export const DECK_PER_DEALER_CAP = 6;
export const CATALOG_DEFAULT_LIMIT = 24;
export const CATALOG_MAX_LIMIT = 60;
export const CATALOG_SORTS = ["best_match", "price_asc", "price_desc", "newest", "length_asc", "length_desc"] as const;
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
const TOWABLE_TITLE = /\b(fifth[\s-]?wheels?|travel trailers?|toy[\s-]?haulers?)\b/i;

/** Motorhomes only. Title text that names a towable is held out even if the type field is wrong. */
export function isMotorhomeUnit(u: CanonicalUnit): boolean {
  if (!MOTORHOME_TYPES.includes(u.rvType)) return false;
  return !TOWABLE_TITLE.test(`${u.model ?? ""} ${u.title ?? ""}`);
}

export function unitMatchesMake(u: CanonicalUnit, make: string): boolean {
  const wanted = canonicalBrand(make) ?? make;
  return brandMatches(unitMakeModel(u).brand, wanted);
}

export interface SwipeCard {
  id: string;
  year: number;
  make: string;
  model: string;
  rvType: RvType;
  priceUsd: number;
  /** Present only when the dealer listing (or a sourced manufacturer spec) states it. */
  lengthFt?: number;
  sleeps?: number;
  condition?: "new" | "used";
  distanceMiles?: number;
  city: string;
  state: string;
  photo: string;
  photos: string[];
  /** Opaque dealer key for spreading cards across dealers. Not reversible to a name. */
  dealerKey: string;
}

/** Asking price the dealer shows the shopper. MSRP lives in msrpUsd and is never used. */
const PRICE_SOURCES = new Set(["dealer_listing", "derived_text"]);
/** Spec values we can stand behind on a card: the dealer's listing, or a manufacturer spec with a source URL. */
const SPEC_SOURCES = new Set(["dealer_listing", "derived_text", "manufacturer_spec"]);

export function publishedPrice(u: CanonicalUnit): number | null {
  const p = u.priceUsd;
  return p.value !== null && p.value > 0 && p.source !== null && PRICE_SOURCES.has(p.source) ? p.value : null;
}
function knownSpec(f: Fact<number> | undefined): number | undefined {
  if (!f || f.value === null || !(f.value > 0) || !f.source || !SPEC_SOURCES.has(f.source)) return undefined;
  if (f.source === "manufacturer_spec" && !f.sourceUrl) return undefined;
  return f.value;
}

/** Deck photos must be the dealer's own shots: drop catalog/stock images some feeds mix in (e.g. ".../sku/.../originals/..."). Floorplans stay in the gallery and are reordered behind photos. */
export const deckPhoto = (url: string) => {
  try {
    if (isFloorplanUrl(url)) {
      const parsed = new URL(url);
      return parsed.protocol === "https:" && !parsed.username && !parsed.password && !/\/sku\//i.test(parsed.pathname);
    }
    return usablePhotoUrl(url) && !/\/sku\//i.test(new URL(url).pathname);
  } catch {
    return false;
  }
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** The make field sometimes holds the dealer's own name ("Camper City"); that is not a brand and would leak the dealer. */
export function displayMake(u: CanonicalUnit): string | null {
  const mm = unitMakeModel(u);
  const brand = (mm.brand || "").trim();
  if (!brand || /unknown|unspecified/i.test(brand)) return null;
  if (mm.brandSource === "raw_make") {
    const b = norm(brand), d = norm(u.dealer.name ?? "");
    if (b && d && (d.includes(b) || b.includes(d))) return null;
  }
  return brand;
}

export function dealerKey(u: CanonicalUnit): string {
  const basis = u.provenance?.dealerDomain || u.dealer.id || u.dealer.name;
  return createHash("sha256").update(`matchrv-swipe:${basis}`).digest("hex").slice(0, 12);
}

export function deckEligible(u: CanonicalUnit): boolean {
  return u.status === "available" && u.year > 1980 && publishedPrice(u) !== null &&
    !!u.model && !/unknown|unspecified/i.test(u.model) && displayMake(u) !== null &&
    !!u.dealer?.name && !!u.dealer.city && !!u.dealer.state &&
    u.images.some(deckPhoto);
}

export function toCard(u: CanonicalUnit, distanceMiles: number | null, photo?: string): SwipeCard {
  const photos = orderListingPhotos(u.images.filter(deckPhoto));
  const preferred = photo && photos.includes(photo) && !isFloorplanUrl(photo) ? photo : photos.find((p) => !isFloorplanUrl(p));
  const first = preferred ?? photos[0];
  const card: SwipeCard = {
    id: u.id, year: u.year, make: displayMake(u)!, model: u.model.trim(), rvType: u.rvType,
    priceUsd: publishedPrice(u)!, city: u.dealer.city, state: u.dealer.state,
    photo: first, photos: [first, ...photos.filter((p) => p !== first)].slice(0, 6), dealerKey: dealerKey(u),
  };
  const len = knownSpec(u.lengthFt); if (len !== undefined) card.lengthFt = len;
  const sl = knownSpec(u.sleeps); if (sl !== undefined) card.sleeps = Math.round(sl);
  if (u.condition === "new" || u.condition === "used") card.condition = u.condition;
  if (distanceMiles !== null && Number.isFinite(distanceMiles)) card.distanceMiles = Math.round(distanceMiles);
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
  models?: string[];
  yearMin?: number;
  yearMax?: number;
  motorhomesOnly?: boolean;
}

export function deckConstraints(q: DeckQuery): Constraints {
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
  if (q.makes?.length) c.makes = q.makes;
  if (q.models?.length) c.models = q.models;
  const place = (q.place || q.zip || "").trim();
  if (place) c.location = { place, radiusMiles: q.radiusMiles || DEFAULT_DECK_RADIUS_MILES };
  return c;
}

/**
 * Candidate pool for one deck. Ranked by fit to the filters plus distance (runSearch best_match: hard
 * filters, then score, which includes distance points) — never by dealer size or volume. At most
 * DECK_PER_DEALER_CAP units per dealer enter the pool so a large lot can't flood it; the client spreads
 * the first cards further (max 2 per dealer in the first 10).
 */
export async function buildDeckPool(q: DeckQuery, opts: { corpus?: CanonicalUnit[]; photoCheck?: (url: string) => Promise<boolean>; poolSize?: number; perDealerCap?: number; exclude?: Set<string> } = {}) {
  const corpus = (opts.corpus ?? getScreenedInventory().units).filter((u) => deckEligible(u) && !opts.exclude?.has(u.id));
  const poolSize = opts.poolSize ?? DECK_POOL_SIZE;
  const cap = opts.perDealerCap ?? DECK_PER_DEALER_CAP;
  const photoCheck = opts.photoCheck ?? checkPhoto;
  const constraints = deckConstraints(q);
  // The shopper's radius is a hard cap. Coverage widening stays on Outfitter search, not this deck.
  const outcome = runSearch(corpus, constraints, null, { skipRadiusExpand: true });
  const ranked = outcome.results.filter((m) => m.hardStatus === "pass");
  const perDealer = new Map<string, number>();
  const candidates: UnitMatch[] = [];
  for (const m of ranked) {
    const k = dealerKey(m.unit);
    const n = perDealer.get(k) ?? 0;
    if (n >= cap) continue;
    perDealer.set(k, n + 1);
    candidates.push(m);
    if (candidates.length >= poolSize * 2) break;
  }
  const cards: SwipeCard[] = [];
  let photoRejected = 0;
  for (let i = 0; i < candidates.length && cards.length < poolSize; i += 12) {
    const batch = candidates.slice(i, i + 12);
    const checked = await Promise.all(batch.map(async (m) => {
      const photos = orderListingPhotos(m.unit.images.filter(deckPhoto));
      for (const p of photos.slice(0, 4)) if (await photoCheck(p)) return refineSwipeCard(toCard(m.unit, m.distanceMiles, p));
      return null;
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
  const screened = getScreenedInventory();
  const eligible = screened.units.filter(deckEligible);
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
  if (q.motorhomesOnly && !isMotorhomeUnit(u)) return false;
  if (q.makes?.length && !q.makes.some((make) => unitMatchesMake(u, make))) return false;
  if (q.models?.length && !q.models.some((model) => modelMatches(u, model) === "pass")) return false;
  if (q.search) {
    const tokens = q.search.toLowerCase().trim().split(/\s+/).filter(Boolean);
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

function buildCatalogRows(eligible: CanonicalUnit[], q: CatalogQuery): { rows: CatalogRow[]; appliedConstraints: Constraints } {
  const sort: CatalogSort = q.sort && (CATALOG_SORTS as readonly string[]).includes(q.sort) ? q.sort : "best_match";
  const constraints = deckConstraints(q);
  const place = (q.place || q.zip || "").trim();

  let matched: CatalogRow[];
  if (place) {
    const outcome = runSearch(eligible, constraints, null, { skipRadiusExpand: true });
    matched = outcome.results
      .filter((m) => m.hardStatus === "pass" && matchesCatalogExtra(m.unit, q))
      .map((m) => ({ unit: m.unit, distanceMiles: m.distanceMiles, score: m.score }));
  } else {
    matched = [];
    for (const u of eligible) {
      const types = q.motorhomesOnly
        ? (q.rvTypes?.length ? q.rvTypes.filter((t) => MOTORHOME_TYPES.includes(t)) : MOTORHOME_TYPES)
        : q.rvTypes;
      if (types?.length && !types.includes(u.rvType)) continue;
      const p = publishedPrice(u);
      if (p == null) continue;
      if (q.priceMinUsd && p < q.priceMinUsd) continue;
      if (q.priceMaxUsd && p > q.priceMaxUsd) continue;
      const len = knownSpec(u.lengthFt);
      if (q.lengthMinFt && (len == null || len < q.lengthMinFt)) continue;
      if (q.lengthMaxFt && (len == null || len > q.lengthMaxFt)) continue;
      const sl = knownSpec(u.sleeps);
      if (q.sleepsMin && (sl == null || sl < q.sleepsMin)) continue;
      if (!matchesCatalogExtra(u, q)) continue;
      matched.push({ unit: u, distanceMiles: null, score: 0 });
    }
  }
  return { rows: sortCatalogRows(matched, sort), appliedConstraints: constraints };
}

/**
 * Shared, deterministic, full-coverage paged catalog over deckEligible screened inventory.
 * Every eligible unit matching the filters appears exactly once across pages (zero duplicates,
 * zero skips) because ordering carries a total-order id tie-breaker.
 */
export function queryEligibleCatalog(q: CatalogQuery, opts: { corpus?: CanonicalUnit[] } = {}) {
  const sort: CatalogSort = q.sort && (CATALOG_SORTS as readonly string[]).includes(q.sort) ? q.sort : "best_match";
  const limit = Math.max(1, Math.min(CATALOG_MAX_LIMIT, Number.isInteger(q.limit) ? (q.limit as number) : CATALOG_DEFAULT_LIMIT));
  const offset = Math.max(0, Number.isInteger(q.offset) ? (q.offset as number) : 0);
  const normalizedSearch = q.search?.trim() ? q.search.trim().slice(0, 120) : undefined;
  const normalizedQ: CatalogQuery = { ...q, sort, search: normalizedSearch };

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
      rows = buildCatalogRows(state.eligible, normalizedQ).rows;
      state.lists.set(cacheKey, rows);
      if (state.lists.size > CATALOG_CACHE_MAX) state.lists.delete(state.lists.keys().next().value!);
    }
  }

  const total = rows.length;
  const slice = rows.slice(offset, offset + limit);
  const items = slice.map((r) => toCard(r.unit, r.distanceMiles));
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
/**
 * Some dealer-site harvests stored a customer testimonial widget as the unit's description
 * ("My salesman was Mike…"). That isn't the dealer describing this RV, so it is withheld rather
 * than shown as "Dealer's description". Conservative: a real description that trips this is hidden
 * (the shopper still gets specs and the dealer link), never mislabeled.
 */
const CUSTOMER_REVIEW = /\b(salesperson|sales person|salesman|highly recommend|would recommend|we (bought|purchased)|our (new )?(truck|camper|trailer|rv)\b|great experience|5 stars|five stars|thank you .* team|walk-?through, he)/i;
const REVIEW_PHRASES = /\b(recommend(ed)? (them|this dealer|working with|to anyone|.{0,20}dealership)|helped (me|us)|helping (me|us)|(purchase|purchasing|buying|shopping) experience|(was|were) (amazing|excellent|wonderful|fantastic|so helpful|very helpful|great to work with)|excellent staff|service dep(t|artment)|treated (me|us)|answered all (my|our) questions|(fantastic|great|wonderful|amazing|excellent|awesome) experience|we (have )?purchased|we love how|thank you to)\b/i;
export function looksLikeCustomerReview(text: string): boolean {
  if (CUSTOMER_REVIEW.test(text) || REVIEW_PHRASES.test(text)) return true;
  // Dealer copy is written as "we"/"you"; a shopper writes "I"/"my".
  return (text.match(/\b(I|me|my|I'm|I've|I'd|I\u2019m|I\u2019ve)\b/g) ?? []).length >= 2;
}
export function cleanDescriptionText(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  return !t || isBoilerplateDescription(t) || looksLikeCustomerReview(t) ? null : t;
}

const fmtN = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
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
    const v = knownSpec(fact);
    if (v === undefined || !fact?.source) continue;
    out.push({ label: f.label, value: f.unit ? `${fmtN(v)} ${f.unit}` : fmtN(v), source: fact.source as SpecFact["source"] });
  }
  return out;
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

/** Move a visually detected floorplan off a swipe card when another photo exists. */
export async function refineSwipeCard(card: SwipeCard): Promise<SwipeCard> {
  const photos = await orderListingPhotosVisually(card.photos, { inspectRest: true });
  if (!photos.length || photos[0] === card.photo) return { ...card, photos: photos.length ? photos : card.photos };
  return { ...card, photo: photos[0], photos };
}

export async function refineSwipeCards(cards: SwipeCard[]): Promise<SwipeCard[]> {
  return Promise.all(cards.map((card) => refineSwipeCard(card)));
}

export function unitDetail(id: string, corpus = getScreenedInventory()): UnitDetail | null {
  const u = corpus.byId.get(id);
  if (!u || !deckEligible(u)) return null;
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
