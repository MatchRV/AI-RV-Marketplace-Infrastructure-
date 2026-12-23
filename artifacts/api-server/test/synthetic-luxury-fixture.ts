import { normalizeRecord, type InventorySnapshot, type CanonicalUnit } from "@workspace/agent-core";

const BUILT_AT = "2026-12-22T00:00:00.000Z";
const STALE = "2026-10-01T00:00:00.000Z";

export function syntheticLuxurySnapshot() {
  // All model labels, prices/specifications, stock numbers and dealers are invented.
  // Brand names and city labels merely exercise the existing filtering vocabulary.
  const rows = [
    ["T", "Tiffin", "Fixture Coach Alpha", "class_a", 210_000, "available", BUILT_AT],
    ["N", "Newmar", "Fixture Coach Beta", "class_a", 280_000, "available", BUILT_AT],
    ["OTHER", "Winnebago", "Fixture Coach Gamma", "class_a", 180_000, "available", BUILT_AT],
    ["TOW", "Tiffin", "Fixture Travel Trailer", "travel_trailer", 40_000, "available", BUILT_AT],
    ["MISLABEL", "Newmar", "Fixture Travel Trailer", "class_a", 60_000, "available", BUILT_AT],
    ["SOLD", "Newmar", "Fixture Coach Delta", "class_a", 230_000, "sold", BUILT_AT],
    ["STALE", "Tiffin", "Fixture Coach Old", "class_a", 220_000, "available", STALE],
    ["CHEAP", "Newmar", "Fixture Coach Low", "class_a", 2_000, "available", BUILT_AT],
    ["NOPHOTO", "Tiffin", "Fixture Coach Epsilon", "class_a", 240_000, "available", BUILT_AT],
    ["F", "Foretravel", "Fixture Coach Zeta", "class_a", 350_000, "available", BUILT_AT],
    ["F-TOW", "Foretravel", "Fixture Travel Trailer", "travel_trailer", 41_000, "available", BUILT_AT],
    ["P", "Prevost", "Fixture Coach Eta", "class_a", 490_000, "available", BUILT_AT],
  ] as const;
  const ids = new Map<string, string>();
  const units: CanonicalUnit[] = rows.map(([key, make, model, type, price, status, seen], index) => {
    const alpha = make === "Tiffin";
    const domain = alpha ? "fixture-alpha.invalid" : "fixture-beta.invalid";
    const record = normalizeRecord("synthetic:" + key, {
      dealer_name: alpha ? "Fictional Fixture Alpha RV" : "Fictional Fixture Beta RV",
      dealer_domain: domain,
      dealer_location: alpha ? "Tacoma" : "Olympia",
      _first_seen: seen,
      _last_seen: seen,
      inventory_status: status,
      condition: "used",
      year: 2025,
      make, model,
      title: "2025 " + make + " " + model,
      stock_number: "SYNTH-" + key,
      rv_type: type,
      price,
      length: type === "travel_trailer" ? 29 : 38,
      sleeps: 4,
      dry_weight: type === "travel_trailer" ? 6000 : undefined,
      image_urls: ["https://images.invalid/exterior/fixture-" + index + ".jpg"],
    });
    if ("reject" in record) throw new Error("Invalid synthetic row: " + record.reject.reason);
    const unit = record.unit;
    // Normalizer rejects photoless input; deliberately represent a canonical
    // row that lost its photos so the downstream catalog exclusion is exercised.
    if (key === "NOPHOTO") unit.images = [];
    ids.set(key, unit.id);
    return unit;
  });
  const snapshot: InventorySnapshot = {
    schemaVersion: 1,
    builtAt: BUILT_AT,
    datasetNote: "TEST ONLY — entirely fictional inventory; never publish",
    stats: { rawRecords: units.length, units: units.length, dealers: 2, rejections: {} },
    units,
  };
  return { snapshot, ids };
}
