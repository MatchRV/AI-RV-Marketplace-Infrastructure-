#!/usr/bin/env tsx
/**
 * Scheduled CLI runner for luxury converter-builder & specialist dealer adapters.
 *
 * Usage:
 *   pnpm --filter @workspace/api-server exec tsx ../../scripts/sync-luxury-converters.ts --source=all --dry-run
 *   pnpm --filter @workspace/api-server exec tsx ../../scripts/sync-luxury-converters.ts --source=loki,olympia --max-details=25
 *   pnpm --filter @workspace/api-server exec tsx ../../scripts/sync-luxury-converters.ts --source=all
 *
 * Note: marathoncoach.com and newellcoach.com currently serve Cloudflare managed
 * challenges (HTTP 403) and are intentionally NOT scraped; verified Marathon Coach
 * Prevost conversions are ingested through the open Olympia Luxury Coaches adapter
 * and the main inventory snapshot until authorized partner feeds are established.
 */
import { emeraldCoachAdapter } from "../artifacts/api-server/src/services/luxury-converters/emerald-adapter";
import { featherliteCoachAdapter } from "../artifacts/api-server/src/services/luxury-converters/featherlite-adapter";
import { libertyCoachAdapter } from "../artifacts/api-server/src/services/luxury-converters/liberty-adapter";
import { lokiCoachAdapter } from "../artifacts/api-server/src/services/luxury-converters/loki-adapter";
import { millenniumCoachAdapter } from "../artifacts/api-server/src/services/luxury-converters/millennium-adapter";
import { olympiaCoachAdapter } from "../artifacts/api-server/src/services/luxury-converters/olympia-adapter";
import { saveConverterSyncResult } from "../artifacts/api-server/src/services/luxury-converters/store";
import type { ConverterInventoryAdapter } from "../artifacts/api-server/src/services/luxury-converters/types";

const ADAPTERS: Record<string, ConverterInventoryAdapter> = {
  loki: lokiCoachAdapter,
  liberty: libertyCoachAdapter,
  millennium: millenniumCoachAdapter,
  featherlite: featherliteCoachAdapter,
  emerald: emeraldCoachAdapter,
  olympia: olympiaCoachAdapter,
};

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const sourceArg = args.find((a) => a.startsWith("--source="))?.split("=")[1] ?? "all";
  const maxDetailsRaw = args.find((a) => a.startsWith("--max-details="))?.split("=")[1];
  const maxDetailPages = maxDetailsRaw ? Math.max(1, Math.min(35, Number(maxDetailsRaw) || 25)) : undefined;

  const selectedKeys =
    sourceArg === "all"
      ? Object.keys(ADAPTERS)
      : sourceArg
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);

  for (const key of selectedKeys) {
    if (!ADAPTERS[key]) {
      throw new Error(`Unknown converter source "${key}". Available: all, ${Object.keys(ADAPTERS).join(", ")}`);
    }
  }

  const summaries = [];
  const builderTotals: Record<string, number> = {};
  let totalAvailable = 0;

  for (const key of selectedKeys) {
    const adapter = ADAPTERS[key];
    const result = await adapter.sync(maxDetailPages ? { maxDetailPages } : {});
    const shouldPersist =
      !dryRun &&
      result.robotsAllowed &&
      result.structureWarnings.length === 0 &&
      !(result.errors.length > 0 && result.availableCount === 0);

    if (shouldPersist) {
      saveConverterSyncResult(result);
    }

    totalAvailable += result.availableCount;
    for (const c of result.coaches) {
      builderTotals[c.conversionBuilder] = (builderTotals[c.conversionBuilder] ?? 0) + 1;
    }

    summaries.push({
      sourceId: result.sourceId,
      persisted: shouldPersist,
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
        builder: c.conversionBuilder,
        buildNumber: c.buildNumber,
        conversionYear: c.conversionYear,
        chassisPlatform: c.chassisPlatform,
        slideouts: c.slideouts,
        priceUsd: c.priceUsd,
        priceOnRequest: c.priceOnRequest,
        mileage: c.mileage,
        condition: c.condition,
        exteriorPhotoCount: c.exteriorImages.length,
        interiorPhotoCount: c.interiorImages.length,
        floorplanPhotoCount: c.floorplanImages.length,
        dealerName: c.dealerName,
        location: `${c.locationCity}, ${c.locationState}`,
        originalListingUrl: c.originalListingUrl,
      })),
      quarantined: result.quarantined,
    });
  }

  console.log(
    JSON.stringify(
      {
        dryRun,
        sourcesRun: selectedKeys,
        totalAvailable,
        builderTotals,
        sources: summaries,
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
