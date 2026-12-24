/**
 * Persistent overlay store for verified luxury converter-builder inventory.
 *
 * Keeps converter sync results separate from the main dealer snapshot while
 * letting Luxury catalog queries seamlessly include active verified coaches,
 * drop sold builds automatically on recheck, and surface sync health to ops.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import type { CanonicalUnit } from "@workspace/agent-core";
import { dataDirAcceptsWrites } from "../data-dir-freeze";
import {
  converterCoachToCanonicalUnit,
  type ConverterHealthReport,
  type ConverterSourceId,
  type ConverterSyncResult,
  type NormalizedConverterCoach,
} from "./types";

const STALE_SYNC_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface ConverterOverlayState {
  version: 1;
  updatedAt: string;
  sources: Partial<Record<ConverterSourceId, ConverterSyncResult>>;
}

function overlayPath(): string {
  if (process.env.LUXURY_CONVERTER_INVENTORY_PATH?.trim()) {
    return process.env.LUXURY_CONVERTER_INVENTORY_PATH.trim();
  }
  const anchor =
    process.env.FORM_LEADS_PATH ||
    process.env.LEARNED_FACTS_PATH ||
    process.env.INQUIRIES_PATH ||
    process.env.ATTRIBUTION_PATH;
  return join(anchor ? dirname(anchor) : join(process.cwd(), "data"), "luxury-converter-inventory.json");
}

let inMemoryOverlay: ConverterOverlayState | null = null;
let cachedDiskPath = "";
let cachedDiskMtimeMs = -1;
let cachedDiskOverlay: ConverterOverlayState | null = null;

function readOverlay(): ConverterOverlayState {
  if (inMemoryOverlay) return inMemoryOverlay;
  const file = overlayPath();
  if (!existsSync(file)) {
    cachedDiskPath = file;
    cachedDiskMtimeMs = -1;
    cachedDiskOverlay = null;
    return { version: 1, updatedAt: "", sources: {} };
  }
  try {
    const mtimeMs = statSync(file).mtimeMs;
    if (cachedDiskOverlay && cachedDiskPath === file && cachedDiskMtimeMs === mtimeMs) {
      return cachedDiskOverlay;
    }
    const parsed = JSON.parse(readFileSync(file, "utf8")) as ConverterOverlayState;
    if (parsed && parsed.version === 1 && parsed.sources && typeof parsed.sources === "object") {
      cachedDiskPath = file;
      cachedDiskMtimeMs = mtimeMs;
      cachedDiskOverlay = parsed;
      return parsed;
    }
  } catch {
    /* corrupted overlay fails closed to empty */
  }
  return { version: 1, updatedAt: "", sources: {} };
}

/** Save a completed converter sync result atomically (sold coaches are automatically removed). */
export function saveConverterSyncResult(result: ConverterSyncResult): void {
  const prev = readOverlay();
  const next: ConverterOverlayState = {
    version: 1,
    updatedAt: result.syncedAt,
    sources: {
      ...prev.sources,
      [result.sourceId]: result,
    },
  };
  inMemoryOverlay = next;
  if (!dataDirAcceptsWrites()) {
    throw new Error("Data directory is frozen; cannot persist converter sync");
  }
  const file = overlayPath();
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${randomBytes(8).toString("hex")}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600, flag: "wx" });
  renameSync(tmp, file);
  try {
    cachedDiskPath = file;
    cachedDiskMtimeMs = statSync(file).mtimeMs;
    cachedDiskOverlay = next;
  } catch {
    cachedDiskMtimeMs = -1;
    cachedDiskOverlay = null;
  }
}

/** Clear cached overlay (used by tests and after external file updates). */
export function resetConverterOverlayCache(override?: ConverterOverlayState | null): void {
  inMemoryOverlay = override ?? null;
  cachedDiskPath = "";
  cachedDiskMtimeMs = -1;
  cachedDiskOverlay = null;
}

/** Return active, non-quarantined verified converter coaches as CanonicalUnits. */
export function getVerifiedConverterUnits(now = Date.now()): CanonicalUnit[] {
  const state = readOverlay();
  const out: CanonicalUnit[] = [];
  for (const sync of Object.values(state.sources)) {
    if (!sync || !sync.robotsAllowed) continue;
    const syncedAtMs = Date.parse(sync.syncedAt);
    if (!Number.isFinite(syncedAtMs) || now - syncedAtMs > STALE_SYNC_MAX_AGE_MS) continue;
    for (const coach of sync.coaches) {
      if (coach.availability !== "available") continue;
      if (coach.quarantineReasons.length > 0) continue;
      if (coach.exteriorImages.length === 0) continue;
      out.push(converterCoachToCanonicalUnit(coach));
    }
  }
  return out;
}

/** Return raw normalized coaches for a specific converter source (e.g. LOKI). */
export function getVerifiedConverterCoaches(sourceId: ConverterSourceId, now = Date.now()): NormalizedConverterCoach[] {
  const sync = readOverlay().sources[sourceId];
  if (!sync || !sync.robotsAllowed) return [];
  const syncedAtMs = Date.parse(sync.syncedAt);
  if (!Number.isFinite(syncedAtMs) || now - syncedAtMs > STALE_SYNC_MAX_AGE_MS) return [];
  return sync.coaches.filter((c) => c.availability === "available" && c.quarantineReasons.length === 0 && c.exteriorImages.length > 0);
}

/** Health summary for authenticated ops monitoring (`/api/luxury/ops/converters/health`). */
export function getConverterHealthReports(now = Date.now()): ConverterHealthReport[] {
  const state = readOverlay();
  const known: Array<[ConverterSourceId, string]> = [
    ["loki", "LOKI Coach"],
    ["marathon", "Marathon Coach"],
    ["liberty", "Liberty Coach"],
    ["newell", "Newell Coach"],
    ["millennium", "Millennium Luxury Coaches"],
    ["featherlite", "Featherlite Coaches"],
    ["emerald", "Emerald Luxury Coaches"],
    ["olympia", "Olympia Luxury Coaches"],
  ];
  return known.map(([sourceId, sourceName]) => {
    const sync = state.sources[sourceId];
    if (!sync) {
      return {
        sourceId,
        sourceName,
        lastSyncedAt: null,
        robotsAllowed: true,
        activeCount: 0,
        quarantinedCount: 0,
        structureWarnings: [],
        errors: [],
        stale: true,
      };
    }
    const ageMs = now - (Date.parse(sync.syncedAt) || 0);
    return {
      sourceId,
      sourceName,
      lastSyncedAt: sync.syncedAt,
      robotsAllowed: sync.robotsAllowed,
      activeCount: sync.coaches.filter((c) => c.availability === "available").length,
      quarantinedCount: sync.quarantinedCount,
      structureWarnings: sync.structureWarnings,
      errors: sync.errors,
      stale: ageMs > STALE_SYNC_MAX_AGE_MS,
    };
  });
}
