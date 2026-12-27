import { isUnusableLeadPhotoUrl, orderListingPhotos, photoLedLead, runSearch, type CanonicalUnit, type Constraints, type Fact } from "@workspace/agent-core";
import { getInventory, perSnapshot } from "./agent-inventory";
import { getScreenedInventory } from "./screened-inventory";
import { deckEligible, deckEligibleScreenedUnits } from "./deck-eligibility";
import { presentListingPhotos, presentPhotoLedLead } from "./listing-photo-present";

/** Price: the dealer's own published number only. A manufacturer spec is never a price. */
const published = (fact: Fact<number>) => fact.value !== null && fact.value > 0 && (fact.source === "dealer_listing" || fact.source === "derived_text");
/**
 * Spec fields (length, sleeps, weights): the dealer's published value, or a manufacturer_spec fact for the exact
 * year + series + floorplan that carries its own sourceUrl. Computed, model-code, learned and unsourced values
 * still do not count.
 */
const publishedSpec = (fact: Fact<number>) =>
  published(fact) || (fact.value !== null && fact.value > 0 && fact.source === "manufacturer_spec" && !!fact.sourceUrl);
/** Motorhomes are not towables. A missing GVWR/dry weight stays unknown; it does not hide the coach. */
const MOTORHOME_TYPES = new Set(["class_a", "class_b", "class_c"]);
export const SEARCHABLE_UNITS_NOTE =
  "Units the in-page search_inventory and shop Outfitter can draw on: the same listable listings as the /shop grid and swipe deck (available, dealer price, make and model, dealer city and state, a usable photo). A missing length, sleeps or weight does not hide a unit unless the shopper asks for that spec; then an unknown value stays unverified and is not recommended. This count is not the listing total and not the ChatGPT search_rvs corpus.";
export function usablePhotoUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      !/^(localhost|\d|\[)/i.test(url.hostname) && url.hostname.includes(".") &&
      !/(placeholder|no[-_ ]?image|no[-_ ]?photo|coming[-_ ]?soon|logo|sold|stock[-_ ]?photo|floor[-_ ]?plan|banner|promo|membership)/i.test(url.pathname) &&
      !isUnusableLeadPhotoUrl(value);
  } catch { return false; }
}

/** Baseline completeness, not a claim that every optional equipment field is known. */
export function isSearchReady(unit: CanonicalUnit): boolean {
  return unit.status === "available" && unit.year > 1980 &&
    !!unit.make && !!unit.model && !/unknown|unspecified/i.test(`${unit.make} ${unit.model}`) &&
    published(unit.priceUsd) && publishedSpec(unit.lengthFt) && publishedSpec(unit.sleeps) &&
    (MOTORHOME_TYPES.has(unit.rvType) || publishedSpec(unit.gvwrLbs) || publishedSpec(unit.dryWeightLbs)) &&
    !!unit.dealer.name && !!unit.dealer.city && !!unit.dealer.state &&
    !!photoLedLead(unit.images.filter(usablePhotoUrl));
}

/** Complete listings from the screened inventory (records held for age, price or a category conflict are not searchable). */
/**
 * Search pool for /api/agent/search and the shop Outfitter.
 *
 * This used to be the "search-ready" subset, which also required a published length, sleeps and (for towables)
 * weight. Most dealer listings do not publish length, so a plain ZIP/radius search drew on about 33,000 of
 * 166,000 units and local shoppers missed most nearby RVs. The pool is now the same listable set the /shop
 * grid uses (deckEligible on the screened inventory). Spec constraints are still enforced per unit by the
 * search engine: a unit whose required spec is unknown is "unverified" and searchReadyInventory drops it.
 */
const readyFor = perSnapshot(() => deckEligibleScreenedUnits());
/** The older, stricter completeness subset, kept for reporting. */
const strictReadyFor = perSnapshot((inv) => getScreenedInventory(inv).units.filter(isSearchReady));
export const strictReadyUnits = () => strictReadyFor().slice();
/** A fresh array each call (callers may filter or reorder it); the filter itself runs once per snapshot. */
export const readyUnits = () => readyFor().slice();
const photoCache = new Map<string, { expires: number; ok: boolean }>();

/** Request-path photo check: URL rules and known-bad lists only. Never fetches. */
export async function checkPhoto(url: string): Promise<boolean> {
  return usablePhotoUrl(url) && !!presentPhotoLedLead([url]);
}

/** Offline / ingest only. Fetches image headers to record broken URLs. Never call from an HTTP handler. */
export async function checkPhotoOffline(url: string): Promise<boolean> {
  if (!usablePhotoUrl(url)) return false;
  const cached = photoCache.get(url);
  if (cached && cached.expires > Date.now()) return cached.ok;
  let ok = false;
  try {
    const response = await fetch(url, { method: "GET", redirect: "error", signal: AbortSignal.timeout(3500), headers: { Range: "bytes=0-2047" } });
    ok = response.ok && /^image\/(jpeg|png|webp|avif)/i.test(response.headers.get("content-type") ?? "");
    await response.body?.cancel();
  } catch { /* recorded as unreachable */ }
  if (photoCache.size > 10000) photoCache.clear();
  photoCache.set(url, { ok, expires: Date.now() + (ok ? 3_600_000 : 60_000) });
  return ok;
}

export async function searchReadyInventory(constraints: Constraints, limit = 12, corpus = readyUnits(), photoCheck = checkPhoto) {
  const outcome = runSearch(corpus.filter(deckEligible), constraints);
  // Unknown hard requirements must not become recommendations.
  const ranked = outcome.results.filter(match => match.hardStatus === "pass");
  const selected: typeof ranked = [];
  let inspected = 0;
  for (let i = 0; i < Math.min(ranked.length, 36) && selected.length < limit; i += 6) {
    const batch = ranked.slice(i, i + 6);
    const checked = await Promise.all(batch.map(async match => {
      const photos = presentListingPhotos(match.unit.images.filter(usablePhotoUrl));
      const lead = presentPhotoLedLead(photos);
      if (!lead) return null;
      if (!(await photoCheck(lead))) return null;
      const ordered = orderListingPhotos([lead, ...photos.filter(p => p !== lead)]);
      return { ...match, unit: { ...match.unit, images: ordered } };
    }));
    inspected += batch.length;
    selected.push(...checked.filter((match): match is NonNullable<typeof match> => match !== null));
  }
  return { ...outcome, results: selected.slice(0, limit), coverage: {
    ...outcome.coverage,
    noLocalMatches: Boolean(constraints.location) && selected.length === 0,
  }, readiness: {
    totalInventory: getInventory().units.length,
    eligibleInventory: corpus.filter(deckEligible).length,
    matchedBeforePhotoCheck: ranked.length,
    inspected,
    photoCheckLimited: inspected < ranked.length && selected.length < limit,
  } };
}
