import { stockPage } from "./listing-recovery";
import type { CanonicalUnit } from "@workspace/agent-core";

/**
 * Same-dealer stock-number duplicates.
 *
 * Two harvests keyed the same dealer listing differently: the Oct 8 dealer-website snapshot stored it under its
 * VIN ("vin:<VIN>"), and the Oct 31 dealer page read stored it again under its stock number
 * ("stk:<dealer>:<stock>"). The snapshot builder never merged the two, so one RV can appear twice in search.
 * On the Dec 27, 2026 snapshot this is 75 pairs nationwide, 14 of them at RV Country Fife.
 * A second pass collapses records that point at the same South Hill RV dealer unit id even when
 * the stored stock numbers differ (unit 5220146).
 *
 * A group is collapsed only when it is safe: same dealer id, same stock number (case-insensitive), and the
 * records do not carry two different VINs. The kept record is the one with a VIN, then the one with more known
 * specs, then more photos. Dropped records stay reachable by id (screened byId keeps them), so saved units,
 * shared links and inquiries that point at the dropped id still open.
 */
function knownSpecs(u: CanonicalUnit): number {
  let n = 0;
  for (const f of [u.lengthFt, u.sleeps, u.dryWeightLbs, u.gvwrLbs, u.slideouts]) if (f && f.value !== null && f.value !== undefined) n++;
  return n;
}

function prefer(a: CanonicalUnit, b: CanonicalUnit): CanonicalUnit {
  const av = a.vin ? 1 : 0, bv = b.vin ? 1 : 0;
  if (av !== bv) return av > bv ? a : b;
  const as = knownSpecs(a), bs = knownSpecs(b);
  if (as !== bs) return as > bs ? a : b;
  const ai = a.images?.length ?? 0, bi = b.images?.length ?? 0;
  if (ai !== bi) return ai > bi ? a : b;
  return a.id.localeCompare(b.id) <= 0 ? a : b;
}

export interface DuplicateCollapse {
  units: CanonicalUnit[];
  /** dropped id -> kept id */
  droppedToKept: Map<string, string>;
}

export function collapseStockDuplicates(units: CanonicalUnit[]): DuplicateCollapse {
  const groups = new Map<string, CanonicalUnit[]>();
  for (const u of units) {
    const stock = (u.stockNumber ?? "").trim().toUpperCase();
    const dealer = u.dealer?.id;
    if (!stock || !dealer) continue;
    const key = dealer + "|" + stock;
    const g = groups.get(key);
    if (g) g.push(u); else groups.set(key, [u]);
  }
  const drop = new Map<string, string>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const vins = new Set(g.map((u) => (u.vin ?? "").trim().toUpperCase()).filter(Boolean));
    if (vins.size > 1) continue; // different physical units that share a stock number: leave them alone
    // Only the known pattern is collapsed: one stock-number id ("stk:...") plus VIN-keyed ids ("vin:...").
    const prefixes = new Set(g.map((u) => u.id.split(":")[0]));
    if (!(prefixes.has("stk") && prefixes.has("vin")) || [...prefixes].some((p) => p !== "stk" && p !== "vin")) continue;
    let keep = g[0];
    for (const u of g.slice(1)) keep = prefer(keep, u);
    for (const u of g) if (u.id !== keep.id) drop.set(u.id, keep.id);
  }
  // Same dealer page stored twice under different stock numbers: the dealer's own unit id in the
  // listing URL (RVUSA-style "...-i5220146") is the same, and the records do not carry two VINs.
  // South Hill RV unit 5220146 is stored as stk:...:7155 (180SS) and vin:... (stock 6955, 180SE).
  const byDealerUnit = new Map<string, CanonicalUnit[]>();
  for (const u of units) {
    if (drop.has(u.id)) continue;
    const page = stockPage(u);
    const key = dealerUnitKey(u) ?? (page && [page, u.year, u.make.toLowerCase(), u.rvType].join("|"));
    if (!key) continue;
    const g = byDealerUnit.get(key);
    if (g) g.push(u); else byDealerUnit.set(key, [u]);
  }
  for (const g of byDealerUnit.values()) {
    if (g.length < 2) continue;
    const vins = new Set(g.map((u) => (u.vin ?? "").trim().toUpperCase()).filter(Boolean));
    if (vins.size > 1) continue;
    let keep = g[0];
    for (const u of g.slice(1)) keep = prefer(keep, u);
    for (const u of g) if (u.id !== keep.id) drop.set(u.id, keep.id);
  }
  if (drop.size === 0) return { units, droppedToKept: drop };
  return { units: units.filter((u) => !drop.has(u.id)), droppedToKept: drop };
}

/**
 * Dealer domains whose listing URLs end in the dealer's own unit id ("-i<digits>").
 * Limited to South Hill RV, where the audit found one unit stored twice under two stock numbers.
 */
const DEALER_UNIT_ID_DOMAINS = new Set(["southhillrv.com"]);

function dealerUnitKey(u: CanonicalUnit): string | null {
  const url = u.provenance?.listingUrl ?? "";
  const m = /^https?:\/\/(?:www\.)?([^/]+)\/.*-i(\d{5,})(?:[/?#]|$)/i.exec(url);
  if (!m) return null;
  const host = m[1].toLowerCase();
  if (!DEALER_UNIT_ID_DOMAINS.has(host)) return null;
  return host + "|i" + m[2];
}
