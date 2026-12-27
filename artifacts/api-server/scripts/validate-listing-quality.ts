/**
 * Compare this scorer with the Washington audit CSV.
 * Uses the audit lead label and gallery count so photo points can be checked
 * separately from URL-only labeling. Does not rewrite inventory.
 *
 * Run: pnpm --filter @workspace/api-server exec tsx scripts/validate-listing-quality.ts
 */
import { readFileSync } from "node:fs";
import { scoreListingQuality, type LeadLabel } from "@workspace/agent-core";
import { getInventory } from "../src/services/agent-inventory";
import { presentListingPhotos } from "../src/services/listing-photo-present";

const csvPath = process.argv[2] ?? "/home/ubuntu/.cursor/projects/agent-repos-AI-RV-Marketplace-Infrastructure/uploads/unit_scores_2319.csv";
const asOf = "2026-12-27T20:47:00.000Z";

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const header = rows.shift() ?? [];
  return rows.filter((item) => item.length > 1).map((item) => Object.fromEntries(header.map((key, index) => [key, item[index] ?? ""])));
}

const audit = parseCsv(readFileSync(csvPath, "utf8"));
const inventory = getInventory();
const byId = inventory.byId;

let matchedIds = 0;
let missing = 0;
let totalExact = 0;
let totalExactIgnoringFreshness = 0;
let excludedAgree = 0;
let photoExact = 0;
let specsExact = 0;
let absTotal = 0;
const diffs: string[] = [];

for (const row of audit) {
  const unit = byId.get(row.unit_id);
  if (!unit) { missing += 1; continue; }
  matchedIds += 1;
  const errors = new Set((row.error_types ?? "").split(";").filter(Boolean));
  const score = scoreListingQuality(unit, {
    asOf,
    photos: presentListingPhotos(unit.images),
    leadLabel: row.lead_label as LeadLabel,
    galleryUsableExtra: Number(row.gallery_usable_extra),
    sleepsMismatch: errors.has("sleeps_unverified") && (row.reasons ?? "").includes("differs"),
    conditionMismatch: (row.reasons ?? "").includes("condition missing or disagrees"),
    priceMismatch: errors.has("price_mismatch"),
    soldOrGone: errors.has("sold_or_gone"),
  });
  const auditTotal = Number(row.total_score);
  absTotal += Math.abs(score.total - auditTotal);
  if (score.total === auditTotal) totalExact += 1;
  const auditWithoutFresh = auditTotal - Number(row.freshness_score);
  const oursWithoutFresh = score.total - score.inventoryFreshness;
  if (oursWithoutFresh === auditWithoutFresh) totalExactIgnoringFreshness += 1;
  if (score.photoQuality === Number(row.photo_score)) photoExact += 1;
  if (score.specificationCompleteness === Number(row.specs_score)) specsExact += 1;
  const excluded = row.hard_excluded === "yes";
  if (score.hardExcluded === excluded) excludedAgree += 1;
  if (diffs.length < 8 && score.total !== auditTotal) {
    diffs.push(`${row.unit_id} ours=${score.total} audit=${auditTotal} photo ${score.photoQuality}/${row.photo_score} specs ${score.specificationCompleteness}/${row.specs_score} ai ${score.aiSearchReadability}/${row.ai_readability_score} fresh ${score.inventoryFreshness}/${row.freshness_score} desc ${score.descriptionQuality}/${row.description_score}`);
  }
}

console.log(JSON.stringify({
  auditUnits: audit.length,
  matchedIds,
  missingFromSnapshot: missing,
  totalExact,
  totalExactIgnoringFreshness,
  photoExact,
  specsExact,
  excludedAgree,
  meanAbsTotalDiff: matchedIds ? Number((absTotal / matchedIds).toFixed(2)) : null,
  sampleDiffs: diffs,
}, null, 2));
