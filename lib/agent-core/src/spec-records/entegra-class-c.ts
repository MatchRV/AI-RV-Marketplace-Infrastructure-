import type { ManufacturerSpecRecord } from "../manufacturer-specs.js";

// Model-year 2026 Entegra Coach brochures, page 4 spec tables. Retain
// inches in the source rows to avoid treating a 25'4" coach as 25' or 25.4'.
// No family-level sleeps maxima or inferred slide counts.
type Plan = [code: string, ft: number, inches: number, fresh: number, grey: number, black?: number];
function seriesRecords(series: string, path: string, plans: Plan[]): ManufacturerSpecRecord[] {
  return plans.map(([floorplanCode, feet, inches, freshWaterGal, greyWaterGal, blackWaterGal]) => ({
    year: 2026, make: "Entegra Coach", series, floorplanCode,
    sourceUrl: "https://data.entegracoach.com/media/" + path + "_brochure.pdf",
    retrievedAt: "2026-12-29",
    labels: { lengthFt: "Overall Length", freshWaterGal: "Fresh Water Capacity (gal.)",
      greyWaterGal: "Grey Waste Water Capacity (gal.)",
      ...(blackWaterGal != null ? { blackWaterGal: "Black Waste Water Capacity (gal.)" } : {}) },
    specs: { lengthFt: feet + inches / 12, freshWaterGal, greyWaterGal,
      ...(blackWaterGal != null ? { blackWaterGal } : {}) },
  }));
}

export const ENTEGRA_CLASS_C_RECORDS = [
  ...seriesRecords("Odyssey SE", "fz4pvm5e/2026-odyssey-se", [
    ["22A", 25, 4, 44, 40, 32],
    ["22C", 25, 4, 44, 40, 31],
    ["22E", 25, 4, 44, 40, 31],
    ["22T", 25, 4, 44, 40, 31],
    ["20LF", 21, 11, 26, 31, 31],
    ["22AF", 24, 9, 44, 40, 32],
    ["22CF", 24, 9, 44, 40, 31],
    ["22EF", 24, 9, 44, 40, 31],
    ["22TF", 24, 9, 44, 41, 31],
    ["29KF", 32, 7, 47, 41, 32],
    ["31FF", 32, 7, 47, 41, 31],
  ]),
  ...seriesRecords("Qwest SE", "gkzfmysb/2026-qwest-se", [
    ["25L", 26, 0, 43, 31, 31],
    ["25R", 26, 0, 43, 31, 31],
    ["25M", 26, 0, 35, 31, 31],
  ]),
  // The published cassette capacity falls below the registry's five-gallon minimum.
  ...seriesRecords("Condor", "y1oiszyc/2026-condor", [
    ["22T", 23, 5, 53, 51],
    ["23S", 25, 2, 53, 51],
  ]),
];
