/**
 * RV Market Pulse, shopper side, from MatchRV's own data only.
 *
 * - Asking-price comps come from the live inventory snapshot, under the same
 *   comparable rule as the listing page's price context (lib/unit-insights).
 * - Price history, days listed and relists come from the Pulse history export
 *   (scripts/pulse/export-pulse-history.mjs: BigQuery unit_facts + unit_events),
 *   pulled to PULSE_HISTORY_PATH next to the inventory snapshot.
 * - MatchRV holds no verified closing prices yet. Every "verified" field is
 *   null or 0 and k_anonymity_met is false. Nothing is inferred or blended.
 *
 * Read-only. No dealer workspace data, repricing advice or shopper PII.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { CanonicalUnit } from "@workspace/agent-core";
import { getInventory, perSnapshot } from "./agent-inventory";
import { RV_TYPE_LABEL, isScreenedOut, priceComparables, type CompSubject } from "../lib/unit-insights";

/** A deal rating needs this many comparable listings… */
export const MIN_RATING_COMPS = 5;
/** …from at least this many different dealers, so one lot cannot set "the market". */
export const MIN_RATING_DEALERS = 3;
/** Verified closing comps are shown only with at least this many distinct dealers. */
export const K_ANONYMITY_MIN_DEALERS = 3;

const DAY_MS = 86_400_000;

// ── history file ────────────────────────────────────────────────────────────

export interface HistoryUnit {
  /** First day MatchRV saw the unit (YYYY-MM-DD). */
  f: string;
  /** Last day a price was observed. */
  l: string;
  /** Asking-price change points: [day, price]. The first is the first price seen. */
  p: Array<[string, number]>;
  /** Times the unit came back after a dealer "sold" label or a 404. */
  r?: number;
  /** Last lifecycle event is a dealer "sold" label. */
  s?: 1;
}

export interface PulseHistory {
  schemaVersion: number;
  builtAt: string;
  trackingSince: string;
  units: Record<string, HistoryUnit>;
}

let loaded: { path: string; mtimeMs: number; data: PulseHistory } | null = null;
let lastCheck = 0;

export function pulseHistoryPath(): string {
  return process.env.PULSE_HISTORY_PATH?.trim() || "/var/data/pulse/pulse-history.json.gz";
}

/** The history export, re-read when the file changes (checked at most once a minute). Null when absent. */
export function getPulseHistory(now = Date.now()): PulseHistory | null {
  const path = pulseHistoryPath();
  if (loaded && loaded.path === path && now - lastCheck < 60_000) return loaded.data;
  lastCheck = now;
  try {
    if (!existsSync(path)) {
      loaded = null;
      return null;
    }
    const { mtimeMs } = statSync(path);
    if (loaded && loaded.path === path && loaded.mtimeMs === mtimeMs) return loaded.data;
    const raw = readFileSync(path);
    const text = (path.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8");
    const data = JSON.parse(text) as PulseHistory;
    if (!data || typeof data.units !== "object") throw new Error("no units");
    loaded = { path, mtimeMs, data };
    reportCache.clear();
    return data;
  } catch (err) {
    console.error("[market-pulse] history unreadable, keeping previous:", (err as Error).message);
    return loaded?.data ?? null;
  }
}

/** Test hook. */
export function resetPulseHistory(): void {
  loaded = null;
  lastCheck = 0;
  reportCache.clear();
}

// ── helpers ─────────────────────────────────────────────────────────────────

const priceOf = (u: CanonicalUnit): number | null => {
  const v = u.priceUsd?.value;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
};

function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
}

const median = (sorted: number[]) => quantile(sorted, 0.5);

/** Days listed are counted to today. */
function referenceDay(): number {
  return Date.now();
}

/** Days since MatchRV first saw the unit. Null when it is not in the history. */
function daysListed(h: HistoryUnit | undefined, ref: number): number | null {
  if (!h) return null;
  const first = Date.parse(`${h.f}T00:00:00Z`);
  if (!Number.isFinite(first)) return null;
  return Math.max(0, Math.floor((ref - first) / DAY_MS));
}

function drops(h: HistoryUnit | undefined): { count: number; amount: number } {
  let count = 0;
  let amount = 0;
  if (!h) return { count, amount };
  for (let i = 1; i < h.p.length; i++) {
    const d = h.p[i - 1][1] - h.p[i][1];
    if (d > 0) {
      count++;
      amount += d;
    }
  }
  return { count, amount };
}

function isActive(u: CanonicalUnit): boolean {
  return u.status !== "removed" && u.status !== "sold" && !isScreenedOut(u.id);
}

const CENSUS_REGION: Record<string, string> = {};
for (const [region, states] of Object.entries({
  Northeast: "CT ME MA NH RI VT NJ NY PA",
  Midwest: "IL IN MI OH WI IA KS MN MO NE ND SD",
  South: "DE FL GA MD NC SC VA DC WV AL KY MS TN AR LA OK TX",
  West: "AZ CO ID MT NV NM UT WY AK CA HI OR WA",
})) {
  for (const s of states.split(" ")) CENSUS_REGION[s] = region;
}

export function regionOf(state: string | null | undefined): string | null {
  return CENSUS_REGION[(state ?? "").toUpperCase()] ?? null;
}

// ── unit intel ──────────────────────────────────────────────────────────────

export type DealRating = "GREAT_DEAL" | "FAIR_MARKET" | "ABOVE_MARKET" | "CALL_FOR_PRICE" | "INSUFFICIENT_DATA";

export interface UnitQuery {
  unitId?: string | null;
  vin?: string | null;
  make?: string | null;
  model?: string | null;
  floorplanCode?: string | null;
  year?: number | null;
  condition?: string | null;
  askingPrice?: number | null;
}

function findUnit(q: UnitQuery): CanonicalUnit | undefined {
  const inv = getInventory();
  if (q.unitId) {
    const u = inv.byId.get(q.unitId);
    if (u) return u;
  }
  const vin = (q.vin ?? "").trim().toUpperCase();
  if (/^[A-HJ-NPR-Z0-9]{11,17}$/.test(vin)) return inv.byId.get(`vin:${vin}`);
  return undefined;
}

export function buildUnitIntel(q: UnitQuery) {
  const unit = findUnit(q);
  const history = getPulseHistory();
  const ref = referenceDay();
  const subject: CompSubject | null = unit
    ? unit
    : q.make && q.model && q.year && (q.condition === "new" || q.condition === "used")
      ? { make: q.make, model: q.model, floorplanCode: q.floorplanCode ?? null, year: q.year, condition: q.condition }
      : null;
  const price = unit ? priceOf(unit) : q.askingPrice && q.askingPrice > 0 ? q.askingPrice : null;

  const comps = subject ? priceComparables(subject) : [];
  const prices = comps.map(priceOf).filter((p): p is number => p != null).sort((a, b) => a - b);
  const dealers = new Set(comps.map((c) => c.dealer.id));
  const p25 = quantile(prices, 0.25);
  const med = median(prices);
  const p75 = quantile(prices, 0.75);
  const enough = prices.length >= MIN_RATING_COMPS && dealers.size >= MIN_RATING_DEALERS;

  let rating: DealRating;
  if (price == null) rating = "CALL_FOR_PRICE";
  else if (!enough || p25 == null || p75 == null) rating = "INSUFFICIENT_DATA";
  else if (price <= p25) rating = "GREAT_DEAL";
  else if (price >= p75) rating = "ABOVE_MARKET";
  else rating = "FAIR_MARKET";

  const h = unit ? history?.units[unit.id] : undefined;
  const d = drops(h);
  const sample = comps
    .slice()
    .sort((a, b) => Math.abs((priceOf(a) ?? 0) - (med ?? 0)) - Math.abs((priceOf(b) ?? 0) - (med ?? 0)) || a.id.localeCompare(b.id))
    .slice(0, 5)
    .map((c) => ({
      id: c.id,
      title: c.title,
      condition: c.condition,
      length_ft: c.lengthFt.value,
      slide_outs: c.slideouts.value,
      asking_price: priceOf(c),
      dealer_name: c.dealer.name,
      state: c.dealer.state,
      macro_region: regionOf(c.dealer.state) ?? "",
      days_on_market: daysListed(history?.units[c.id], ref),
    }));

  const dom = daysListed(h, ref);
  return {
    matched_by: unit ? (unit.vin ? "vin" : "unit") : "segment",
    unit_id: unit?.id ?? null,
    listing_id: null,
    vin: unit?.vin ?? (q.vin || null),
    true_dom: dom,
    /** First day MatchRV saw it. The dealer may have listed it earlier, so true_dom is always "at least". */
    listed_since: h?.f ?? null,
    dom_is_lower_bound: true,
    tracking_since: history?.trackingSince ?? null,
    relist_count: h?.r ?? 0,
    price_drop_count: d.count,
    total_price_drop_amount: d.amount,
    original_price: h?.p[0]?.[1] ?? null,
    current_price: price,
    is_call_for_price: price == null,
    verification_tier: "asking_prices_only",
    comps: {
      match_tier: "same make, model and floorplan; model year within 1; same condition",
      confidence_score: !enough ? "insufficient" : prices.length >= 15 && dealers.size >= 5 ? "high" : "medium",
      deal_rating: rating,
      active_comp_count: prices.length,
      distinct_dealers: dealers.size,
      inferred_delist_comp_count: 0,
      asking_median: med,
      asking_p25: p25,
      asking_p75: p75,
      vs_asking_pct: price != null && med ? Math.round(((price - med) / med) * 1000) / 10 : null,
      vs_asking_dollars: price != null && med ? Math.round(price - med) : null,
      verified_comp_count: 0,
      verified_distinct_dealers: 0,
      k_anonymity_min_dealers: K_ANONYMITY_MIN_DEALERS,
      k_anonymity_met: false,
      verified_geo_scope: "none",
      verified_closing_median: null,
      verified_closing_p25: null,
      verified_closing_p75: null,
      asking_to_sold_spread_pct: null,
      vs_verified_dollars: null,
      sample_comps: sample,
    },
    price_history: (h?.p ?? []).map(([day, p], i, arr) => ({
      id: i,
      captured_at: day,
      asking_price: p,
      is_call_for_price: false,
      event_type: i === 0 ? "first_seen" : p < arr[i - 1][1] ? "price_drop" : "price_increase",
      note: null,
    })),
  };
}

// ── market report ───────────────────────────────────────────────────────────

export type ConditionFilter = "ALL" | "USED" | "NEW";

interface Bucket {
  prices: number[];
  doms: number[];
  count: number;
}
const bucket = (): Bucket => ({ prices: [], doms: [], count: 0 });
function add(b: Bucket, price: number | null, dom: number | null) {
  b.count++;
  if (price != null) b.prices.push(price);
  if (dom != null) b.doms.push(dom);
}
const sortNum = (a: number[]) => a.sort((x, y) => x - y);

const reportCache = new Map<string, unknown>();
const reportSnapshotKey = perSnapshot(() => ({}));

export function buildMarketReport(condition: ConditionFilter) {
  const history = getPulseHistory();
  const key = condition;
  const snapKey = reportSnapshotKey();
  const cached = reportCache.get(key) as { snap: object; report: unknown } | undefined;
  if (cached && cached.snap === snapKey) return cached.report;

  const inv = getInventory();
  const ref = referenceDay();
  const all = bucket();
  const used = bucket();
  const fresh = bucket();
  const byClass = new Map<string, Bucket>();
  const byRegion = new Map<string, Bucket>();
  const dealers = new Set<string>();
  let noPrice = 0;

  for (const u of inv.units) {
    if (!isActive(u)) continue;
    if (condition === "USED" && u.condition !== "used") continue;
    if (condition === "NEW" && u.condition !== "new") continue;
    const price = priceOf(u);
    const dom = daysListed(history?.units[u.id], ref);
    if (price == null) noPrice++;
    dealers.add(u.dealer.id);
    add(all, price, dom);
    if (u.condition === "used") add(used, price, dom);
    if (u.condition === "new") add(fresh, price, dom);
    let c = byClass.get(u.rvType);
    if (!c) byClass.set(u.rvType, (c = bucket()));
    add(c, price, dom);
    const region = regionOf(u.dealer.state);
    if (region) {
      let r = byRegion.get(region);
      if (!r) byRegion.set(region, (r = bucket()));
      add(r, price, dom);
    }
  }
  for (const b of [all, used, fresh, ...byClass.values(), ...byRegion.values()]) {
    sortNum(b.prices);
    sortNum(b.doms);
  }

  let soldLabelled = 0;
  let soldWithoutDrop = 0;
  if (history) {
    for (const h of Object.values(history.units)) {
      if (!h.s) continue;
      soldLabelled++;
      if (drops(h).count === 0) soldWithoutDrop++;
    }
  }

  const nationalMedian = median(all.prices);
  const side = (b: Bucket) => ({
    active_count: b.count,
    asking_median: median(b.prices),
    verified_closing_median: null,
    asking_to_sold_spread_pct: null,
    median_dom: null,
    pct_sold_without_drop_verified: null,
  });

  const report = {
    condition_filter: condition,
    built_at: inv.snapshot?.builtAt ?? null,
    history_built_at: history?.builtAt ?? null,
    tracking_since: history?.trackingSince ?? null,
    methodology: {
      lane:
        "Dealer asking prices from MatchRV's live inventory, including units a dealer marks sale-pending (their asking price still stands); sold and removed units are left out. No verified sale prices yet.",
      k_anonymity_rule: `Verified closing prices appear only once at least ${K_ANONYMITY_MIN_DEALERS} different dealers contribute them. Today none do.`,
      anti_gaming:
        "Days listed count from the first day MatchRV saw the unit (by VIN when the dealer lists one), so a new stock number does not reset it. Tracking began on the tracking-since date, so older units show at least that many days.",
    },
    provenance_breakdown: {
      total_tracked_units: history ? Object.keys(history.units).length : 0,
      active_listings: all.count,
      verified_transactions: 0,
      verified_from_dms_coop: 0,
      verified_from_buyer_bill_of_sale: 0,
      dealer_confirmed_no_price: noPrice,
      inferred_delistings: soldLabelled,
      participating_dealers: dealers.size,
      coop_contributing_dealers: 0,
    },
    headline_metrics: {
      asking_to_sold_spread_pct: null,
      pct_sold_without_drop_verified: null,
      pct_sold_without_drop_inferred: soldLabelled ? Math.round((soldWithoutDrop / soldLabelled) * 1000) / 10 : null,
      // Not published yet: most units were first seen on the day MatchRV added their dealer,
      // so a market-wide median would describe MatchRV's tracking start, not the market.
      median_dom_active: null,
      median_dom_verified_sold: null,
      national_asking_median: nationalMedian,
      national_verified_closing_median: null,
      used_share_of_active_pct: all.count ? Math.round((used.count / all.count) * 1000) / 10 : 0,
    },
    used_vs_new: { used: side(used), new: side(fresh) },
    by_class: [...byClass.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([cls, b]) => ({
        rv_class: cls,
        label: RV_TYPE_LABEL[cls] ?? cls,
        active_count: b.count,
        asking_median: median(b.prices),
        verified_count: 0,
        verified_distinct_dealers: 0,
        k_anonymity_met: false,
        verified_closing_median: null,
        asking_to_sold_spread_pct: null,
        median_dom_active: null,
        median_dom_sold: null,
        pct_sold_without_drop_verified: null,
        pct_sold_without_drop_inferred: null,
      })),
    by_region: [...byRegion.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([region, b]) => {
        const m = median(b.prices);
        return {
          macro_region: region,
          active_count: b.count,
          asking_median: m,
          price_index_vs_national: m != null && nationalMedian ? Math.round((m / nationalMedian) * 1000) / 1000 : null,
          verified_count: 0,
          k_anonymity_met: false,
          verified_distinct_dealers: 0,
          verified_closing_median: null,
          asking_to_sold_spread_pct: null,
          median_dom: null,
        };
      }),
  };
  reportCache.set(key, { snap: snapKey, report });
  return report;
}
