// Read-only engineering audit of the repository snapshot, separate from synthetic tests.
// Outputs aggregate counts only. No dealer identities, VINs, stock numbers, URLs,
// customer data, listing descriptions or contact information are printed.
import { getInventory } from "../src/services/agent-inventory";
import { getScreenedInventory } from "../src/services/screened-inventory";
import { brandMatches, unitMakeModel, type CanonicalUnit } from "@workspace/agent-core";
import { deckEligible, isMotorhomeUnit } from "../src/services/swipe-deck";

if (process.env.MATCHRV_BRAND_AUDIT !== "1" || process.env.DISABLE_DB !== "1" ||
    !process.env.INVENTORY_SNAPSHOT_PATH) throw Error("Only run in the dedicated offline CI audit");
const inv = getInventory();
const screened = getScreenedInventory();
const checks: Record<string, (u: CanonicalUnit) => boolean> = {
  Tiffin: u => brandMatches(unitMakeModel(u).brand, "Tiffin"),
  Newmar: u => brandMatches(unitMakeModel(u).brand, "Newmar"),
  Foretravel: u => brandMatches(unitMakeModel(u).brand, "Foretravel"),
  "Entegra Coach": u => brandMatches(unitMakeModel(u).brand, "Entegra Coach"),
  "American Coach": u => brandMatches(unitMakeModel(u).brand, "American Coach"),
  "Entegra Cornerstone candidates": u => brandMatches(unitMakeModel(u).brand, "Entegra Coach") && /\bcornerstone\b/i.test(u.model),
  "Entegra Anthem candidates": u => brandMatches(unitMakeModel(u).brand, "Entegra Coach") && /\banthem\b/i.test(u.model),
  "Entegra Aspire candidates": u => brandMatches(unitMakeModel(u).brand, "Entegra Coach") && /\baspire\b/i.test(u.model),
  "American Eagle candidates": u => brandMatches(unitMakeModel(u).brand, "American Coach") && /\bamerican eagle\b/i.test([u.make,u.model].join(" ")),
  "American Dream candidates": u => brandMatches(unitMakeModel(u).brand, "American Coach") && /\bamerican dream\b/i.test([u.make,u.model].join(" ")),
  "Newell candidates": u => /^newell(?:\s+coach)?$/i.test(u.make.trim()) || /\bnewell(?:\s+coach)?\b/i.test(u.title),
  "Prevost mentions": u => /\bprevost\b/i.test([u.make, u.model, u.title].join(" ")),
  "Marathon Coach candidates": u => /\bmarathon\b/i.test([u.make, u.model, u.title].join(" ")),
  "Liberty Coach candidates": u => /\bliberty\s+coach\b/i.test([u.make, u.model, u.title].join(" ")),
  "Millennium candidates": u => /\bmillennium(?:\s+(?:luxury\s+)?coach(?:es)?)?\b/i.test([u.make, u.model, u.title].join(" ")),
  "Emerald Luxury Coaches candidates": u => /\bemerald(?:\s+(?:luxury\s+)?coach(?:es)?)\b/i.test([u.make, u.model, u.title].join(" ")),
  "Featherlite Coaches candidates": u => /\bfeatherlite(?:\s+coach(?:es)?)?\b/i.test([u.make, u.model, u.title].join(" ")),
  "LOKI Coach candidates": u => /\bloki\s+coach\b/i.test([u.make, u.model, u.title].join(" ")),
  "LOKI Expedition/Basecamp candidates": u => /\bloki\s+(?:expedition|basecamp|discovery|falcon|icarus)\b/i.test([u.make, u.model, u.title].join(" ")),
  "LOKI unspecified candidates": u => /\bloki\b/i.test([u.make, u.model, u.title].join(" ")) &&
    !/\bloki\s+(?:coach|expedition|basecamp|discovery|falcon|icarus)\b/i.test([u.make, u.model, u.title].join(" ")),
};
const data = Object.entries(checks).map(([label, match]) => {
  const pool = inv.units.filter(match);
  const motorized = pool.filter(isMotorhomeUnit);
  const eligible = motorized.filter(u => screened.byId.has(u.id) && deckEligible(u));
  return {
    label, candidateRows: pool.length, motorhomeRows: motorized.length, eligibleMotorhomes: eligible.length,
    distinctEligibleDealers: new Set(eligible.map(u => u.dealer.id)).size,
    eligibleExplicitPrevost: eligible.filter(u => /\bprevost\b/i.test([u.make, u.model, u.title].join(" "))).length,
  };
});
console.log(JSON.stringify({ snapshotBuiltAt: inv.snapshot.builtAt, snapshotRows: inv.units.length,
  methodology: "Rows are candidates, not verified current listings, buyer demand, or unique vehicles. Groups overlap. Converter/LOKI mentions require title, coach type and completed conversion review. Eligible means current motorhome catalog screen; no photo requests.", data }, null, 2));
