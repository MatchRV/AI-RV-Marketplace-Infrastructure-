/**
 * Write a fresh validated product feed to a local file. URL checks only:
 * this command does not fetch images and does not upload anywhere.
 *
 *   pnpm --filter @workspace/scripts run export-product-feed
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { refreshValidatedProductFeed } from "../../artifacts/api-server/src/services/product-feed.ts";

const outDir = resolve(process.env.PRODUCT_FEED_OUT_DIR ?? resolve(import.meta.dirname, "../../tmp"));
mkdirSync(outDir, { recursive: true });
const feed = refreshValidatedProductFeed();
const jsonPath = resolve(outDir, "product-feed-validated.json");
const summaryPath = resolve(outDir, "product-feed-validated.summary.json");
writeFileSync(jsonPath, JSON.stringify({ builtAt: feed.builtAt, snapshotVersion: feed.snapshotVersion, items: feed.items }, null, 2));
writeFileSync(summaryPath, JSON.stringify({
  builtAt: feed.builtAt,
  snapshotVersion: feed.snapshotVersion,
  exported: feed.exported,
  excluded: feed.excluded,
  repaired: feed.repaired,
  rejectedStoredLeads: feed.rejectedStoredLeads,
  reasons: feed.reasons,
  jsonPath,
}, null, 2));
console.log(JSON.stringify({
  exported: feed.exported,
  excluded: feed.excluded,
  repaired: feed.repaired,
  rejectedStoredLeads: feed.rejectedStoredLeads,
  reasons: feed.reasons,
  jsonPath,
  summaryPath,
}, null, 2));
