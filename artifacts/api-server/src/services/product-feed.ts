/**
 * Validated product/inventory feed. Built from URL classification only.
 * Never fetches or decodes images. The local export script writes a file;
 * nothing is uploaded from here.
 */
import { decideFeedLead, isOrderOnlyOffer, type CanonicalUnit } from "@workspace/agent-core";
import { getScreenedInventory } from "./screened-inventory";
import { currentSnapshotVersion } from "./agent-inventory";

export interface ProductFeedItem {
  id: string;
  title: string;
  priceUsd: number | null;
  imageLink: string;
  dealer: string;
  city: string;
  state: string;
}

export interface ProductFeedExport {
  builtAt: string | null;
  snapshotVersion: string | null;
  exported: number;
  excluded: number;
  repaired: number;
  rejectedStoredLeads: number;
  reasons: Record<string, number>;
  items: ProductFeedItem[];
}

let cached: ProductFeedExport | null = null;
let cachedVersion: string | null = null;

function priceOf(unit: CanonicalUnit): number | null {
  const value = unit.priceUsd?.value;
  return typeof value === "number" && value > 0 ? value : null;
}

/** Rebuild the validated feed from the snapshot currently served. URL checks only. */
export function refreshValidatedProductFeed(): ProductFeedExport {
  const inv = getScreenedInventory();
  const reasons: Record<string, number> = {};
  const items: ProductFeedItem[] = [];
  let excluded = 0;
  let repaired = 0;
  let rejectedStoredLeads = 0;

  for (const unit of inv.units) {
    if (isOrderOnlyOffer(unit) || unit.status !== "available") {
      excluded += 1;
      reasons[isOrderOnlyOffer(unit) ? "order_only" : "not_available"] = (reasons[isOrderOnlyOffer(unit) ? "order_only" : "not_available"] ?? 0) + 1;
      continue;
    }
    const decision = decideFeedLead(unit.images);
    if (decision.storedLeadReason) {
      rejectedStoredLeads += 1;
      reasons[decision.storedLeadReason] = (reasons[decision.storedLeadReason] ?? 0) + 1;
    }
    if (decision.excluded || !decision.url) {
      excluded += 1;
      const key = `excluded_${decision.excludeReason ?? "no_exterior_lead"}`;
      reasons[key] = (reasons[key] ?? 0) + 1;
      continue;
    }
    if (decision.repaired) repaired += 1;
    items.push({
      id: unit.id,
      title: unit.title,
      priceUsd: priceOf(unit),
      imageLink: decision.url,
      dealer: unit.dealer.name,
      city: unit.dealer.city,
      state: unit.dealer.state,
    });
  }

  const version = currentSnapshotVersion();
  cached = {
    builtAt: inv.snapshot?.builtAt ?? null,
    snapshotVersion: version?.version ?? null,
    exported: items.length,
    excluded,
    repaired,
    rejectedStoredLeads,
    reasons,
    items,
  };
  cachedVersion = version?.version ?? null;
  return cached;
}

/** Cached feed for the current snapshot. Rebuilds when the snapshot version changes. */
export function getValidatedProductFeed(): ProductFeedExport {
  const version = currentSnapshotVersion()?.version ?? null;
  if (!cached || cachedVersion !== version) return refreshValidatedProductFeed();
  return cached;
}
