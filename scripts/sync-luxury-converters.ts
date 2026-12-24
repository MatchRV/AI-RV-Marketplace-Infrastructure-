#!/usr/bin/env tsx
/**
 * Scheduled CLI runner for luxury converter-builder inventory adapters.
 *
 * Usage:
 *   pnpm --filter @workspace/api-server exec tsx ../../scripts/sync-luxury-converters.ts --source=loki --dry-run
 *   pnpm --filter @workspace/api-server exec tsx ../../scripts/sync-luxury-converters.ts --source=loki
 */
import { lokiCoachAdapter } from "../artifacts/api-server/src/services/luxury-converters/loki-adapter";
import { saveConverterSyncResult } from "../artifacts/api-server/src/services/luxury-converters/store";
import type { ConverterInventoryAdapter } from "../artifacts/api-server/src/services/luxury-converters/types";

const ADAPTERS: Record<string, ConverterInventoryAdapter> = {
  loki: lokiCoachAdapter,
};

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const sourceArg = args.find((a) => a.startsWith("--source="))?.split("=")[1] ?? "loki";
  const adapter = ADAPTERS[sourceArg];
  if (!adapter) {
    throw new Error(`Unknown converter source "${sourceArg}". Available: ${Object.keys(ADAPTERS).join(", ")}`);
  }
  const result = await adapter.sync();
  if (!dryRun && result.structureWarnings.length === 0 && result.robotsAllowed) {
    saveConverterSyncResult(result);
  }
  console.log(
    JSON.stringify(
      {
        dryRun,
        sourceId: result.sourceId,
        syncedAt: result.syncedAt,
        robotsAllowed: result.robotsAllowed,
        robotsNote: result.robotsNote,
        discoveredCount: result.discoveredCount,
        availableCount: result.availableCount,
        soldOrSkippedCount: result.soldOrSkippedCount,
        quarantinedCount: result.quarantinedCount,
        structureWarnings: result.structureWarnings,
        errors: result.errors,
        coaches: result.coaches.map((c) => ({
          buildNumber: c.buildNumber,
          conversionYear: c.conversionYear,
          chassisPlatform: c.chassisPlatform,
          slideouts: c.slideouts,
          priceUsd: c.priceUsd,
          priceOnRequest: c.priceOnRequest,
          condition: c.condition,
          exteriorPhotoCount: c.exteriorImages.length,
          interiorPhotoCount: c.interiorImages.length,
          floorplanPhotoCount: c.floorplanImages.length,
          dealerName: c.dealerName,
          location: `${c.locationCity}, ${c.locationState}`,
          originalListingUrl: c.originalListingUrl,
        })),
        quarantined: result.quarantined,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
