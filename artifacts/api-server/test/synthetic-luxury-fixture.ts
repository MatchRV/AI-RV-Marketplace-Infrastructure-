import { normalizeRecord, type InventorySnapshot, type CanonicalUnit } from "@workspace/agent-core";

const BUILT_AT = "2026-12-22T00:00:00.000Z";
const STALE = "2026-10-01T00:00:00.000Z";

export function syntheticLuxurySnapshot() {
  // All model numbers, prices/specifications, stock numbers and dealers are invented.
  // Brand and series names exercise the strict Luxury eligibility and general catalog policies.
  const rows: ReadonlyArray<
    readonly [string, string, string, string, number, string, string, string?, number?, string?]
  > = [
    ["T", "Tiffin", "Phaeton 40IH", "class_a", 210_000, "available", BUILT_AT, "diesel", 2025],
    ["N", "Newmar", "King Aire 4595", "class_a", 680_000, "available", BUILT_AT, "diesel", 2025],
    ["OTHER", "Winnebago", "Fixture Coach Gamma", "class_a", 180_000, "available", BUILT_AT, "gas", 2025],
    ["TOW", "Tiffin", "Fixture Travel Trailer", "travel_trailer", 40_000, "available", BUILT_AT, undefined, 2025],
    ["MISLABEL", "Newmar", "Fixture Travel Trailer", "class_a", 60_000, "available", BUILT_AT, undefined, 2025],
    ["SOLD", "Newmar", "Essex 4551", "class_a", 530_000, "sold", BUILT_AT, "diesel", 2025],
    ["STALE", "Tiffin", "Allegro Bus 45OP", "class_a", 420_000, "available", STALE, "diesel", 2025],
    ["CHEAP", "Newmar", "Dutch Star 4369", "class_a", 2_000, "available", BUILT_AT, "diesel", 2025],
    ["NOPHOTO", "Tiffin", "Zephyr 45PZ", "class_a", 540_000, "available", BUILT_AT, "diesel", 2025],
    ["F", "Foretravel", "REALM FS605", "class_a", 750_000, "available", BUILT_AT, "diesel", 2025],
    ["F-TOW", "Foretravel", "Fixture Travel Trailer", "travel_trailer", 41_000, "available", BUILT_AT, undefined, 2025],
    ["P", "Prevost", "H3-45 Chassis Shell", "class_a", 490_000, "available", BUILT_AT, "diesel", 2025],
    ["MARATHON", "Prevost", "Marathon H3-45 Coach", "class_a", 2_350_000, "available", BUILT_AT, "diesel", 2025],
    ["CLASSB", "Tiffin", "GH1", "class_b", 149_000, "available", BUILT_AT, "diesel", 2026],
    ["SUPERC", "Newmar", "Super Star 4065", "class_c", 310_000, "available", BUILT_AT, "diesel", 2025],
    ["GAS", "Tiffin", "Allegro Open Road 36LA", "class_a", 190_000, "available", BUILT_AT, "gas", 2025],
    ["BAD_ESSEX", "Newmar", "Essex 4551", "class_a", 98_900, "available", BUILT_AT, "diesel", 2027],
    [
      "TRANSIT_IMG",
      "Tiffin",
      "Zephyr 45PZ",
      "class_a",
      580_000,
      "available",
      BUILT_AT,
      "diesel",
      2025,
      "https://images.invalid/unit-in-transit_eutjhq.png",
    ],
  ];
  const ids = new Map<string, string>();
  const units: CanonicalUnit[] = rows.map(
    ([key, make, model, type, price, status, seen, fuel, year = 2025, customImg], index) => {
      const alpha = make === "Tiffin";
      const domain = alpha ? "fixture-alpha.invalid" : "fixture-beta.invalid";
      const record = normalizeRecord("synthetic:" + key, {
        dealer_name: alpha ? "Fictional Fixture Alpha RV" : "Fictional Fixture Beta RV",
        dealer_domain: domain,
        dealer_location: alpha ? "Tacoma" : "Olympia",
        _first_seen: seen,
        _last_seen: seen,
        inventory_status: status,
        condition: key === "BAD_ESSEX" ? "new" : "used",
        year,
        make,
        model,
        title: `${year} ${make} ${model}`,
        stock_number: "SYNTH-" + key,
        rv_type: type,
        fuel_type: fuel,
        price,
        length: type === "travel_trailer" ? 29 : type === "class_b" ? 20 : 40,
        sleeps: 4,
        dry_weight: type === "travel_trailer" ? 6000 : undefined,
        image_urls: [customImg ?? `https://images.invalid/exterior/fixture-${index}.jpg`],
      });
      if ("reject" in record) throw new Error(`Invalid synthetic row ${key}: ${record.reject.reason}`);
      const unit = record.unit;
      // Normalizer rejects photoless input; deliberately represent a canonical
      // row that lost its photos so the downstream catalog exclusion is exercised.
      if (key === "NOPHOTO") unit.images = [];
      ids.set(key, unit.id);
      return unit;
    },
  );
  const snapshot: InventorySnapshot = {
    schemaVersion: 1,
    builtAt: BUILT_AT,
    datasetNote: "TEST ONLY — entirely fictional inventory; never publish",
    stats: { rawRecords: units.length, units: units.length, dealers: 2, rejections: {} },
    units,
  };
  return { snapshot, ids };
}
