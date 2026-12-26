/**
 * One dated inventory snapshot is the source of every public count:
 * units, dealers, hub totals, guide totals, homepage, llms.txt, JSON-LD.
 */
import { getInventory, perSnapshot } from "../services/agent-inventory";
import { formatUpdated } from "./home-seo";
import { isIndexableUnit } from "./unit-insights";

export interface PublicSnapshotStats {
  units: number;
  dealers: number;
  builtAt: string | null;
  builtOn: string | null;
  indexableUnits: number;
}

const statsFor = perSnapshot((inv): PublicSnapshotStats => {
  const dealersFromStats = inv.snapshot?.stats?.dealers;
  const dealers =
    typeof dealersFromStats === "number" && dealersFromStats > 0
      ? dealersFromStats
      : new Set(inv.units.map((u) => u.dealer.id).filter(Boolean)).size;
  const builtAt = inv.snapshot?.builtAt ?? null;
  return {
    units: inv.units.length,
    dealers,
    builtAt,
    builtOn: formatUpdated(builtAt),
    indexableUnits: inv.units.filter((u) => isIndexableUnit(u)).length,
  };
});

export function publicSnapshotStats(): PublicSnapshotStats {
  return statsFor();
}

export function formatPublicCount(n: number): string {
  return n.toLocaleString("en-US");
}

/** Snapshot unit count, or null when inventory cannot be read. */
export function publicUnitCount(): number | null {
  try {
    const n = getInventory().units.length;
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}
