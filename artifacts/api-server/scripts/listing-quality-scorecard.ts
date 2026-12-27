/**
 * Dealer listing-quality scorecards from the committed snapshot.
 * URL classification only. Does not rewrite source records.
 *
 * Run: pnpm --filter @workspace/api-server exec tsx scripts/listing-quality-scorecard.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  haversineMiles,
  listingQualityErrors,
  resolveSearchPlace,
  scoreListingQuality,
  type CanonicalUnit,
} from "@workspace/agent-core";
import { getInventory } from "../src/services/agent-inventory";
import { presentListingPhotos } from "../src/services/listing-photo-present";
import "../src/services/zip-centroids";

const RADIUS_MILES = 40;
const ZIP = "98444";

type Acc = {
  dealerId: string;
  dealerName: string;
  city: string;
  state: string;
  units: number;
  score: number;
  photo: number;
  specs: number;
  readability: number;
  pricing: number;
  freshness: number;
  description: number;
  validLead: number;
  errors: Map<string, number>;
};

function emptyAcc(unit: CanonicalUnit): Acc {
  return {
    dealerId: unit.dealer.id,
    dealerName: unit.dealer.name,
    city: unit.dealer.city,
    state: unit.dealer.state,
    units: 0,
    score: 0,
    photo: 0,
    specs: 0,
    readability: 0,
    pricing: 0,
    freshness: 0,
    description: 0,
    validLead: 0,
    errors: new Map(),
  };
}

function add(acc: Acc, unit: CanonicalUnit, builtAt: string) {
  const photos = presentListingPhotos(unit.images);
  const score = scoreListingQuality(unit, { asOf: builtAt, photos });
  acc.units += 1;
  acc.score += score.total;
  acc.photo += score.photoQuality;
  acc.specs += score.specificationCompleteness;
  acc.readability += score.aiSearchReadability;
  acc.pricing += score.pricingTransparency;
  acc.freshness += score.inventoryFreshness;
  acc.description += score.descriptionQuality;
  if (!score.hardExcluded) acc.validLead += 1;
  for (const error of listingQualityErrors(unit, score)) {
    acc.errors.set(error, (acc.errors.get(error) ?? 0) + 1);
  }
}

function avg(sum: number, n: number): string {
  return n ? (sum / n).toFixed(1) : "0.0";
}

function topErrors(errors: Map<string, number>, limit = 3): string {
  return [...errors.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, count]) => `${name} (${count})`)
    .join("; ");
}

function csvEscape(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

const inventory = getInventory();
const builtAt = inventory.snapshot.builtAt;
const origin = resolveSearchPlace(ZIP);
if (!origin) throw new Error(`ZIP ${ZIP} did not resolve`);

const washington = new Map<string, Acc>();
const nationwide = new Map<string, Acc>();
let missingCoords = 0;
const missingDealerIds = new Set<string>();

for (const unit of inventory.units) {
  const nation = nationwide.get(unit.dealer.id) ?? emptyAcc(unit);
  add(nation, unit, builtAt);
  nationwide.set(unit.dealer.id, nation);

  if (unit.dealer.lat == null || unit.dealer.lng == null) {
    if (!missingDealerIds.has(unit.dealer.id)) {
      missingDealerIds.add(unit.dealer.id);
      missingCoords += 1;
    }
    continue;
  }
  const miles = haversineMiles(origin, { lat: unit.dealer.lat, lng: unit.dealer.lng });
  if (miles > RADIUS_MILES) continue;
  const local = washington.get(unit.dealer.id) ?? emptyAcc(unit);
  add(local, unit, builtAt);
  washington.set(unit.dealer.id, local);
}

function summarize(rows: Acc[]) {
  const units = rows.reduce((sum, row) => sum + row.units, 0);
  const errors = new Map<string, number>();
  for (const row of rows) {
    for (const [name, count] of row.errors) errors.set(name, (errors.get(name) ?? 0) + count);
  }
  return {
    dealers: rows.length,
    units,
    score: avg(rows.reduce((sum, row) => sum + row.score, 0), units),
    photo: avg(rows.reduce((sum, row) => sum + row.photo, 0), units),
    specs: avg(rows.reduce((sum, row) => sum + row.specs, 0), units),
    readability: avg(rows.reduce((sum, row) => sum + row.readability, 0), units),
    pricing: avg(rows.reduce((sum, row) => sum + row.pricing, 0), units),
    freshness: avg(rows.reduce((sum, row) => sum + row.freshness, 0), units),
    description: avg(rows.reduce((sum, row) => sum + row.description, 0), units),
    validLeadPct: units ? ((rows.reduce((sum, row) => sum + row.validLead, 0) / units) * 100).toFixed(1) : "0.0",
    topErrors: topErrors(errors, 5),
  };
}

const waRows = [...washington.values()].sort((a, b) => a.dealerName.localeCompare(b.dealerName) || a.dealerId.localeCompare(b.dealerId));
const usRows = [...nationwide.values()];
const wa = summarize(waRows);
const us = summarize(usRows);

const outDir = resolve(import.meta.dirname, "../../../docs/scorecards");
mkdirSync(outDir, { recursive: true });

const csvHeader = [
  "dealer_id", "dealer_name", "city", "state", "units", "average_score",
  "photo_quality", "specification_completeness", "ai_search_readability",
  "pricing_transparency", "inventory_freshness", "description_quality",
  "valid_lead_photo_pct", "top_errors",
];
const csv = [
  csvHeader.join(","),
  ...waRows.map((row) => [
    row.dealerId, row.dealerName, row.city, row.state, String(row.units),
    avg(row.score, row.units), avg(row.photo, row.units), avg(row.specs, row.units),
    avg(row.readability, row.units), avg(row.pricing, row.units), avg(row.freshness, row.units),
    avg(row.description, row.units),
    ((row.validLead / row.units) * 100).toFixed(1),
    topErrors(row.errors),
  ].map(csvEscape).join(",")),
].join("\n") + "\n";

const waMd = `# Washington listing quality — ZIP ${ZIP}, ${RADIUS_MILES} miles

Snapshot built ${builtAt}. ${wa.units} units from ${wa.dealers} dealers with coordinates inside the radius. ${missingCoords} dealers in the snapshot have no coordinates and are excluded from this radius.

| Measure | Value |
| --- | --- |
| Average score | ${wa.score} |
| Photo quality | ${wa.photo} / 30 |
| Specification completeness | ${wa.specs} / 25 |
| AI-search readability | ${wa.readability} / 20 |
| Pricing transparency | ${wa.pricing} / 10 |
| Inventory freshness | ${wa.freshness} / 10 |
| Description quality | ${wa.description} / 5 |
| Valid lead photo | ${wa.validLeadPct}% |
| Top errors | ${wa.topErrors} |

Per-dealer rows are in \`wa-98444-listing-quality.csv\`.

| Dealer | Dealer id | City | Units | Avg score | Photo | Specs | Readability | Price | Freshness | Description | Valid lead | Top errors |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
${waRows.map((row) => `| ${row.dealerName} | ${row.dealerId} | ${row.city}, ${row.state} | ${row.units} | ${avg(row.score, row.units)} | ${avg(row.photo, row.units)} | ${avg(row.specs, row.units)} | ${avg(row.readability, row.units)} | ${avg(row.pricing, row.units)} | ${avg(row.freshness, row.units)} | ${avg(row.description, row.units)} | ${((row.validLead / row.units) * 100).toFixed(1)}% | ${topErrors(row.errors)} |`).join("\n")}
`;

const usMd = `# Nationwide listing quality

Snapshot built ${builtAt}. ${us.units} units from ${us.dealers} dealer ids. Snapshot stats report ${inventory.snapshot.stats.dealers} dealers. Source records were not rewritten.

| Measure | Value |
| --- | --- |
| Average score | ${us.score} |
| Photo quality | ${us.photo} / 30 |
| Specification completeness | ${us.specs} / 25 |
| AI-search readability | ${us.readability} / 20 |
| Pricing transparency | ${us.pricing} / 10 |
| Inventory freshness | ${us.freshness} / 10 |
| Description quality | ${us.description} / 5 |
| Valid lead photo | ${us.validLeadPct}% |
| Top errors | ${us.topErrors} |
`;

writeFileSync(resolve(outDir, "wa-98444-listing-quality.csv"), csv);
writeFileSync(resolve(outDir, "wa-98444-listing-quality.md"), waMd);
writeFileSync(resolve(outDir, "nationwide-listing-quality.md"), usMd);

console.log(JSON.stringify({ builtAt, washington: wa, nationwide: us, missingCoords }, null, 2));
