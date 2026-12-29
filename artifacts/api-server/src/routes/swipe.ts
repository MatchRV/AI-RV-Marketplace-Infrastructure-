import { Router, type IRouter, type Request, type Response } from "express";
import { ConstraintError, type CanonicalUnit, type RvType } from "@workspace/agent-core";
import {
  buildDeckPool,
  CATALOG_DEFAULT_LIMIT,
  CATALOG_MAX_LIMIT,
  CATALOG_SORTS,
  deckRadius,
  outboundTarget,
  queryEligibleCatalog,
  refineSwipeCard,
  refineSwipeCards,
  RV_TYPES,
  unitDetail,
  withUtm,
  deckEligible,
  tiffinCatalogSummary,
  type CatalogSort,
} from "../services/swipe-deck";
import { canonicalBrand } from "@workspace/agent-core";
import { luxuryMakeScope, isLuxuryCatalogBrand, canonicalLuxuryBrand } from "../lib/luxury-scope";
import { LUXURY_MAX_PRICE_USD } from "../lib/luxury-eligibility";
import { classifyHost } from "../lib/site-host";
import { getScreenedInventory } from "../services/screened-inventory";
import { nearestZip } from "../services/zip-centroids";
import { outboundSessionHash, outboundSummary, recordOutboundClick } from "../services/outbound-clicks";
import { captureProductEvent } from "../services/product-analytics";
import { clientFromNodeRequest } from "../services/analytics-client";
import { opsKeyValid } from "../services/dealer-inquiries";

/**
 *   POST /api/swipe/deck        { rvType?, priceMaxUsd?, zip?, lat?, lng?, radiusMiles? (5 to 3000 = nationwide) } → candidate cards (no dealer names)
 *   GET  /api/swipe/units/:id   detail view: adds the dealer name and lot
 *   GET  /api/out?unit=ID&from=&sid=&alert=1
 *                               logged 302 to the dealer's page with utm_source=matchrv&utm_medium=referral&utm_campaign=<from>
 *   GET  /api/out?dealer=ID&from=&sid=
 *                               same, to the dealer's home page (only a dealer MatchRV lists; never an arbitrary URL)
 *   GET  /api/out/ops           click counts (Authorization: Bearer INQUIRY_OPS_KEY)
 */
const router: IRouter = Router();
const noindex = (res: Response) => res.setHeader("X-Robots-Tag", "noindex, nofollow");

router.post("/swipe/deck", async (req: Request, res: Response) => {
  noindex(res);
  const b = (req.body ?? {}) as Record<string, unknown>;
  const rvType = typeof b.rvType === "string" && (RV_TYPES as string[]).includes(b.rvType) ? (b.rvType as RvType) : undefined;
  if (b.rvType && !rvType) {
    res.status(422).json({ error: "invalid_type", guidance: "Please select an RV type from the list." });
    return;
  }
  const makes = Array.isArray(b.makes) ? b.makes.filter((v): v is string =>
    typeof v === "string" && v.trim().length > 0 && v.length <= 60).slice(0, 6).map(v => v.trim()) : [];
  const fuelType = b.fuelType === "gas" || b.fuelType === "diesel" ? b.fuelType : undefined;
  const money = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 1000 && v <= 2_000_000 ? v : undefined;
  const feet = (v: unknown) => typeof v === "number" && v >= 8 && v <= 60 ? v : undefined;
  const priceMin = money(b.priceMinUsd);
  const priceMax = money(b.priceMaxUsd);
  if (priceMin != null && priceMax != null && priceMin > priceMax) {
    res.status(422).json({ error: "price_range", guidance: "The lowest price is higher than the highest price." });
    return;
  }
  const lengthMin = feet(b.lengthMinFt);
  const lengthMax = feet(b.lengthMaxFt);
  if (lengthMin != null && lengthMax != null && lengthMin > lengthMax) {
    res.status(422).json({ error: "length_range", guidance: "The shortest length is longer than the longest length." });
    return;
  }
  let place = typeof b.zip === "string" && /^\d{5}$/.test(b.zip.trim()) ? b.zip.trim() : undefined;
  if (!place && typeof b.place === "string") {
    const raw = b.place.trim();
    if (raw.length >= 2 && raw.length <= 80 && /^[A-Za-z0-9 .,'-]+$/.test(raw)) place = raw;
  }
  if (!place && typeof b.lat === "number" && typeof b.lng === "number") {
    place = nearestZip(b.lat, b.lng) ?? undefined;
    if (!place) { res.status(422).json({ error: "location_outside_coverage", guidance: "Enter a US city or ZIP instead." }); return; }
  }
  // Chat can show a small nationwide sample before a shopper shares a location.
  // A supplied but invalid location must never fall back to nationwide.
  const preview = b.preview === true;
  if (!place && (!preview || b.zip || b.place || !(rvType || makes.length))) { res.status(422).json({ error: "location_required", guidance: "Enter a city or ZIP, or choose Near me." }); return; }
  try {
    const radius = deckRadius(b.radiusMiles);
    const sleeps = typeof b.sleepsMin === "number" && Number.isInteger(b.sleepsMin) && b.sleepsMin >= 1 && b.sleepsMin <= 12 ? b.sleepsMin : undefined;
    const exclude = new Set(Array.isArray(b.excludeIds) ? b.excludeIds.filter((x): x is string => typeof x === "string").slice(0, 1000) : []);
    const pool = await buildDeckPool({
      makes, fuelType,
      rvTypes: rvType ? [rvType] : undefined,
      priceMinUsd: priceMin, priceMaxUsd: priceMax, lengthMinFt: lengthMin, lengthMaxFt: lengthMax,
      place, radiusMiles: radius, sleepsMin: sleeps,
    }, { exclude, ...(preview ? { poolSize: 3, perDealerCap: 1 } : {}) });
    res.setHeader("Cache-Control", "no-store");
    res.json({ cards: pool.cards, zip: pool.appliedConstraints.location?.place ?? null, radiusMiles: pool.appliedConstraints.location?.radiusMiles ?? null, matched: pool.stats.matched });
    if (preview) return;
    try {
      captureProductEvent({
        event: "website_search_results",
        source: "website",
        surface: "swipe",
        ...(rvType ? { rv_type: rvType } : {}),
        result_count: pool.cards.length,
        matched_count: pool.stats.matched,
      }, clientFromNodeRequest(req));
    } catch {
      /* analytics must not change the deck response */
    }
  } catch (err) {
    if (err instanceof ConstraintError) { res.status(422).json({ error: "unknown_location", guidance: "We couldn't match that location. Try a five-digit ZIP or a city and state." }); return; }
    console.error("[swipe] deck failed:", err);
    res.status(500).json({ error: "internal_error" });
  }
});

router.get("/swipe/catalog", async (req: Request, res: Response) => {
  noindex(res);
  const str = (key: string) => (typeof req.query[key] === "string" ? (req.query[key] as string).trim() : "");
  const intParam = (keys: string[], min: number, max: number): number | undefined => {
    for (const k of keys) {
      const raw = str(k);
      if (!raw) continue;
      const n = Number(raw);
      if (Number.isInteger(n) && n >= min && n <= max) return n;
    }
    return undefined;
  };
  const floatParam = (keys: string[], min: number, max: number): number | undefined => {
    for (const k of keys) {
      const raw = str(k);
      if (!raw) continue;
      const n = Number(raw);
      if (Number.isFinite(n) && n >= min && n <= max) return n;
    }
    return undefined;
  };

  const requestedType = str("type") || str("rvType");
  const rawType = requestedType === "motorhome" ? "class_a,class_b,class_c" : requestedType;
  const rvTypes = rawType
    ? rawType.split(",").map((t) => t.trim()).filter((t): t is RvType => (RV_TYPES as string[]).includes(t))
    : undefined;
  const fuel = str("fuel");
  const rawCond = str("condition").toLowerCase();
  const condition = rawCond === "new" || rawCond === "used" ? rawCond : undefined;

  const isLuxuryReq = classifyHost(req.hostname) === "luxury" || str("luxury") === "1";
  const rawMake = str("make").slice(0, 160);
  const luxuryMakes = luxuryMakeScope(rawMake);
  const selectedMakes = !isLuxuryReq && !luxuryMakes && rawMake.includes(",")
    ? rawMake.split(",").map(v => v.trim()).filter(Boolean).slice(0, 6).map(v => canonicalBrand(v) ?? v)
    : undefined;
  const singleLuxuryBrand = rawMake ? canonicalLuxuryBrand(rawMake) : null;
  const make = rawMake ? (singleLuxuryBrand ?? canonicalBrand(rawMake) ?? rawMake) : undefined;
  const rawModel = (str("model") || str("series")).slice(0, 60);
  const yearMin = intParam(["year_min", "yearMin", "minYear"], 1980, 2035);
  const yearMax = intParam(["year_max", "yearMax", "maxYear"], 1980, 2035);
  if (yearMin != null && yearMax != null && yearMin > yearMax) {
    res.status(422).json({ error: "year_range", guidance: "The earliest year is later than the latest year." });
    return;
  }
  const motorhomesOnly = !isLuxuryReq && (requestedType === "motorhome" || Boolean(luxuryMakes) || isLuxuryCatalogBrand(make) || str("motorhomes") === "1");
  const maxPriceCap = isLuxuryReq ? LUXURY_MAX_PRICE_USD : 2_000_000;

  const priceMinUsd = intParam(["price_min", "priceMinUsd", "minPrice"], 1000, maxPriceCap);
  const priceMaxUsd = intParam(["price_max", "priceMaxUsd", "maxPrice"], 1000, maxPriceCap);
  if (priceMinUsd != null && priceMaxUsd != null && priceMinUsd > priceMaxUsd) {
    res.status(422).json({ error: "price_range", guidance: "The lowest price is higher than the highest price." });
    return;
  }

  const lengthMinFt = floatParam(["length_min", "lengthMinFt", "minLength"], 8, 60);
  const lengthMaxFt = floatParam(["length_max", "lengthMaxFt", "maxLength"], 8, 60);
  if (lengthMinFt != null && lengthMaxFt != null && lengthMinFt > lengthMaxFt) {
    res.status(422).json({ error: "length_range", guidance: "The shortest length is longer than the longest length." });
    return;
  }

  const sleepsMin = intParam(["sleeps_min", "sleepsMin", "minSleeps"], 1, 12);
  const slides = intParam(["slides"], 1, 6);
  const converter = str("converter").slice(0, 60) || undefined;
  const chassis = str("chassis").slice(0, 40) || undefined;
  const priceDisclosed =
    isLuxuryReq && (str("price_disclosed") === "1" || str("price_disclosed") === "true" || str("priceDisclosed") === "1");
  const rawZip = str("zip");
  const zip = /^\d{5}$/.test(rawZip) ? rawZip : undefined;
  const rawPlace = str("place");
  let place = !zip && rawPlace.length >= 2 && rawPlace.length <= 80 && /^[A-Za-z0-9 .,'-]+$/.test(rawPlace) ? rawPlace : undefined;
  if (!zip && !place) {
    const lat = floatParam(["lat"], -90, 90);
    const lng = floatParam(["lng"], -180, 180);
    if (lat != null && lng != null) {
      const near = nearestZip(lat, lng);
      if (!near) {
        res.status(422).json({ error: "location_outside_coverage", guidance: "Enter a US city or ZIP instead." });
        return;
      }
      place = near;
    }
  }
  const radiusRaw = str("radius_miles") || str("radiusMiles");
  const radiusMiles = /^(?:any|nationwide)$/i.test(radiusRaw)
    ? 3000
    : deckRadius(radiusRaw ? Number(radiusRaw) : undefined);

  const rawSort = str("sort");
  const sort: CatalogSort = (CATALOG_SORTS as readonly string[]).includes(rawSort) ? (rawSort as CatalogSort) : "best_match";
  const search = (str("q") || str("search")).slice(0, 120) || undefined;
  const limit = intParam(["limit"], 1, CATALOG_MAX_LIMIT) ?? CATALOG_DEFAULT_LIMIT;
  const offset = intParam(["offset"], 0, 1_000_000) ?? 0;

  try {
    const result = queryEligibleCatalog({
      fuelType: fuel === "gas" || fuel === "diesel" ? fuel : undefined,
      rvTypes: rvTypes?.length ? rvTypes : undefined,
      condition,
      priceMinUsd,
      priceMaxUsd,
      lengthMinFt,
      lengthMaxFt,
      sleepsMin,
      place,
      zip,
      radiusMiles,
      search,
      sort,
      offset,
      limit,
      makes: luxuryMakes ?? (selectedMakes?.length ? selectedMakes : make ? [make] : undefined),
      models: rawModel ? [rawModel] : undefined,
      yearMin,
      yearMax,
      motorhomesOnly: motorhomesOnly || undefined,
      luxuryOnly: isLuxuryReq || undefined,
      priceDisclosed: priceDisclosed || undefined,
      slides: isLuxuryReq ? slides : undefined,
      converter: isLuxuryReq ? converter : undefined,
      chassis: isLuxuryReq ? chassis : undefined,
    });
    if (!isLuxuryReq) result.items = await refineSwipeCards(result.items);
    // Public catalog response contains zero personal state — safe for shared caching.
    res.setHeader("Cache-Control", "public, max-age=60");
    res.json(result);
  } catch (err) {
    if (err instanceof ConstraintError) {
      res.status(422).json({ error: "unknown_location", guidance: "That ZIP code or city isn't in our table. Try a nearby ZIP." });
      return;
    }
    console.error("[swipe] catalog failed:", err);
    res.status(500).json({ error: "internal_error" });
  }
});

router.get("/swipe/tiffin", (_req: Request, res: Response) => {
  noindex(res);
  try {
    const summary = tiffinCatalogSummary();
    res.setHeader("Cache-Control", "public, max-age=60");
    res.json(summary);
  } catch (err) {
    console.error("[swipe] tiffin summary failed:", err);
    res.status(500).json({ error: "internal_error" });
  }
});

router.get("/swipe/units/:id", async (req: Request, res: Response) => {
  noindex(res);
  const isLuxuryReq = classifyHost(req.hostname) === "luxury" || req.query.luxury === "1";
  const d = unitDetail(String(req.params.id), undefined, { luxuryOnly: isLuxuryReq });
  if (!d) { res.status(404).json({ error: "unit_not_found" }); return; }
  if (!isLuxuryReq) d.card = await refineSwipeCard(d.card);
  res.json(d);
});

/** Surfaces MatchRV tags clicks with (documented list; any [a-z_]{1,24} value is still accepted so older links keep working). */
export const OUT_SURFACES = ["swipe", "swipe_detail", "answer_engine", "listing_detail", "compare", "outfitter", "app", "chatgpt", "other"] as const;
const SURFACE_RE = /^[a-z_]{1,24}$/;

/** First listed website per dealer id, cached per inventory snapshot. */
const dealerSites = new WeakMap<object, Map<string, { site: string; unit: CanonicalUnit }>>();
function dealerHome(dealerId: string): { site: string; unit: CanonicalUnit } | null {
  const inv = getScreenedInventory();
  let m = dealerSites.get(inv);
  if (!m) {
    m = new Map();
    for (const u of inv.units) {
      const id = u.dealer?.id?.toLowerCase();
      if (!id || m.has(id) || !u.dealer.website) continue;
      try {
        const url = new URL(u.dealer.website);
        if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password && url.hostname.includes(".")) m.set(id, { site: url.toString(), unit: u });
      } catch { /* skip */ }
    }
    dealerSites.set(inv, m);
  }
  return m.get(dealerId.toLowerCase()) ?? null;
}

router.get("/out", (req: Request, res: Response) => {
  noindex(res);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "origin");
  const id = typeof req.query.unit === "string" ? req.query.unit : "";
  const dealerParam = typeof req.query.dealer === "string" && /^[A-Za-z0-9._:-]{1,120}$/.test(req.query.dealer) ? req.query.dealer : "";
  const from = typeof req.query.from === "string" && SURFACE_RE.test(req.query.from) ? req.query.from : "swipe";
  const session = outboundSessionHash(typeof req.query.sid === "string" ? req.query.sid : null);
  const alert = req.query.alert === "1";
  const u = id ? getScreenedInventory().byId.get(id) : undefined;
  // A unit goes out only while MatchRV lists it as available (the deck rule for the swipe deck, as before).
  const unitOk = u && (from === "swipe" ? deckEligible(u) : u.status === "available");
  const unitTarget = u && unitOk ? outboundTarget(u) : null;
  const home = !id && dealerParam ? dealerHome(dealerParam) : null;
  const target = unitTarget ?? home?.site ?? null;
  if (!target) {
    res.redirect(302, from === "swipe" || !u ? "/swipe" : `/listing/${encodeURIComponent(u.id)}`);
    return;
  }
  const dealer = (u && unitTarget ? u : home!.unit).dealer;
  const dest = withUtm(target, from === "swipe" ? "swipe_deck" : from);
  recordOutboundClick({
    unitId: u && unitTarget ? u.id : "", dealerId: dealer.id, dealerName: dealer.name, host: new URL(dest).hostname, from,
    ...(session ? { session } : {}), ...(alert ? { alert: true as const } : {}),
    ...(dealer.state ? { dealerState: String(dealer.state).slice(0, 40) } : {}),
  });
  try {
    captureProductEvent({
      event: "website_dealer_click",
      source: "website",
      surface: from === "swipe" ? "swipe" : "outbound",
      ...(u && unitTarget ? { listing_id: u.id } : {}),
      dealer_id: dealer.id,
    }, clientFromNodeRequest(req));
  } catch {
    /* analytics must not block the redirect */
  }
  res.redirect(302, dest);
});

router.get("/out/ops", (req: Request, res: Response) => {
  if (!process.env.INQUIRY_OPS_KEY) { res.status(503).json({ error: "ops_not_configured" }); return; }
  if (!opsKeyValid(req.get("authorization"))) { res.status(401).json({ error: "unauthorized" }); return; }
  res.json(outboundSummary());
});

export default router;

