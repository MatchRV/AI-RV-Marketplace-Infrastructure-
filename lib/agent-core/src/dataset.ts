/**
 * Runtime access to the committed inventory snapshot.
 * Pure data module — usable on the server and in the browser bundle.
 */

import type { CanonicalUnit } from "./types.js";
import { confirmedSold, listingTitle, listingCopy } from "./listing-integrity.js";
import { enrichSnapshotUnits, type EnrichStats } from "./enrich-snapshot.js";
import { applyManufacturerSpecsToAll, buildSpecIndex, enforceFactsOnly, type FactsOnlyStats, type SpecRunStats } from "./manufacturer-specs.js";
import { MANUFACTURER_SPEC_RECORDS } from "./manufacturer-spec-records.js";

export interface InventorySnapshot {
  schemaVersion: number;
  builtAt: string;
  datasetNote: string;
  stats: {
    rawRecords: number;
    units: number;
    dealers: number;
    rejections: Record<string, number>;
    uniqueVins?: number;
    withLength?: number;
    withSleeps?: number;
  };
  units: CanonicalUnit[];
}

let cache: InventoryIndex | null = null;

export interface InventoryIndex {
  snapshot: InventorySnapshot;
  units: CanonicalUnit[];
  byId: Map<string, CanonicalUnit>;
  /** Units grouped by dealer.state for fast geo prefilter. */
  byState: Map<string, CanonicalUnit[]>;
  enrichStats?: EnrichStats;
  /** Manufacturer-spec fill (source-backed, exact configuration only). */
  specStats?: Omit<SpecRunStats, "conflicts"> & { conflicts: number };
  /** Non-servable (inferred/estimated) spec values nulled at load, by field and source. */
  factsOnlyBlanked?: FactsOnlyStats;
}

/** Index a parsed snapshot (loaders differ per runtime; indexing doesn't). Also makes it the current index. */
export function indexSnapshot(snapshot: InventorySnapshot): InventoryIndex {
  cache = buildInventoryIndex(snapshot);
  return cache;
}

/**
 * Index a parsed snapshot without making it current. A server reloading the
 * snapshot builds the next index with this, validates it, and only then
 * calls adoptIndexedInventory(), so the running index is never half-built.
 */
export function buildInventoryIndex(snapshot: InventorySnapshot): InventoryIndex {
  // Apply to existing snapshots as well as every subsequent inventory refresh.
  const active = snapshot.units.filter(unit => !confirmedSold(unit));
  if (active.length !== snapshot.units.length) {
    snapshot.units = active;
    snapshot.stats.units = active.length;
  }
  for (const unit of active) {
    // One Washington feed truncates Union Gap to its last word.
    if (unit.dealer.state?.toUpperCase() === "WA" && /^gap$/i.test(unit.dealer.city?.trim() ?? "")) {
      unit.dealer = { ...unit.dealer, city: "Union Gap" };
    }
    unit.title = listingTitle(unit);
    unit.description = listingCopy(unit.description, unit.condition);
  }
  // Enrich once at load: geocode dealers + backfill/infer sleeps.
  const enrichStats = enrichSnapshotUnits(snapshot.units);
  // Then fill still-missing specs from first-party manufacturer spec pages
  // (exact year + series + floorplan; never overwrites dealer values).
  const specRun = applyManufacturerSpecsToAll(snapshot.units, buildSpecIndex(MANUFACTURER_SPEC_RECORDS));
  const specStats = { ...specRun, conflicts: specRun.conflicts.length };
  // Facts only: anything still inferred/estimated is served as null.
  const factsOnlyBlanked = enforceFactsOnly(snapshot.units);

  const byId = new Map<string, CanonicalUnit>();
  const byState = new Map<string, CanonicalUnit[]>();
  for (const u of snapshot.units) {
    byId.set(u.id, u);
    const st = (u.dealer.state || "").toUpperCase() || "??";
    let bucket = byState.get(st);
    if (!bucket) {
      bucket = [];
      byState.set(st, bucket);
    }
    bucket.push(u);
  }
  return { snapshot, units: snapshot.units, byId, byState, enrichStats, specStats, factsOnlyBlanked };
}

/** Make an index built by buildInventoryIndex() the one getIndexedInventory() returns. */
export function adoptIndexedInventory(index: InventoryIndex): void {
  cache = index;
}

export function getIndexedInventory(): InventoryIndex {
  if (!cache) throw new Error("Inventory snapshot not loaded — call indexSnapshot() first.");
  return cache;
}

/** Hours between the unit's last verification and now. */
export function freshnessHours(unit: CanonicalUnit, now = new Date()): number {
  const seen = new Date(unit.provenance.lastSeenAt).getTime();
  return Math.max(0, (now.getTime() - seen) / 36e5);
}
