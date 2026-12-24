// Read-only engineering audit of the repository snapshot, separate from synthetic tests.
// Outputs aggregate counts only. No dealer identities, VINs, stock numbers, URLs,
// customer data, listing descriptions or contact information are printed.
import { getInventory } from "../src/services/agent-inventory";
import { getScreenedInventory } from "../src/services/screened-inventory";
import {
  deduplicateLuxuryUnits,
  evaluateLuxuryEligibility,
  isSentinelPrice,
  type LuxuryEvaluatedEntry,
} from "../src/lib/luxury-eligibility";
import type { CanonicalUnit } from "@workspace/agent-core";

if (
  process.env.MATCHRV_BRAND_AUDIT !== "1" ||
  process.env.DISABLE_DB !== "1" ||
  !process.env.INVENTORY_SNAPSHOT_PATH
) {
  throw Error("Only run in the dedicated offline CI audit");
}

const inv = getInventory();
const screened = getScreenedInventory();
const nowMs = Date.parse(inv.snapshot.builtAt || "") || Date.now();
const nowYear = new Date(nowMs).getUTCFullYear();

const inc = (map: Record<string, number>, key: string) => {
  map[key] = (map[key] ?? 0) + 1;
};

const yearBucket = (y: number) => {
  if (y < 2000) return "pre-2000";
  if (y < 2010) return "2000-2009";
  if (y < 2015) return "2010-2014";
  if (y < 2020) return "2015-2019";
  if (y < 2025) return "2020-2024";
  return "2025+";
};

const priceBucket = (u: CanonicalUnit) => {
  const p = u.priceUsd?.value;
  if (p == null) return "missing";
  if (isSentinelPrice(p)) return "sentinel_placeholder";
  if (p < 25_000) return "<$25k";
  if (p < 150_000) return "$25k-$149k";
  if (p < 250_000) return "$150k-$249k";
  if (p < 500_000) return "$250k-$499k";
  if (p < 1_000_000) return "$500k-$999k";
  if (p <= 2_000_000) return "$1M-$2M";
  return ">$2M";
};

const LUXURY_CANDIDATE_RX =
  /\b(tiffin|newmar|foretravel|entegra|american\s+coach|newell|prevost|marathon|liberty\s+coach|millennium|millineum|featherlite|emerald|loki|country\s+coach|wanderlodge|blue\s*bird|monaco|beaver|royale\s+coach|angola\s+coach|parliament\s+coach|vantare)\b/i;

const evaluatedAll: LuxuryEvaluatedEntry[] = [];
const candidateExclusions: Record<string, number> = {};
const byCandidateClass: Record<string, number> = {};
const byCandidateAvailability: Record<string, number> = {};
const byPhotoQuality: Record<string, number> = {};
const candidatePriceBuckets: Record<string, number> = {};
let candidateTotal = 0;
let candidateScreenedOut = 0;

for (const u of inv.units) {
  const text = `${u.make} ${u.model} ${u.trim ?? ""} ${u.title}`;
  const isCandidate = LUXURY_CANDIDATE_RX.test(text);
  const decision = evaluateLuxuryEligibility(u, { nowYear, nowMs });
  if (isCandidate) {
    candidateTotal++;
    inc(byCandidateClass, u.rvType);
    inc(byCandidateAvailability, screened.byId.has(u.id) ? u.status : "quarantined_stale_or_quality");
    inc(candidatePriceBuckets, priceBucket(u));
    inc(
      byPhotoQuality,
      decision.photos.exclusionReason ??
        (decision.photos.hasCompleteGallery ? "usable_complete_gallery" : "usable_exterior_photo"),
    );
    if (!screened.byId.has(u.id)) {
      candidateScreenedOut++;
      for (const issue of screened.quarantined.get(u.id) ?? []) {
        const tag = /^\[([a-z_]+)\]/.exec(issue)?.[1] ?? "screened_other";
        inc(candidateExclusions, `screen_${tag}`);
      }
    }
    if (!decision.eligible) {
      for (const r of decision.reasons) inc(candidateExclusions, r);
    }
  }
  if (screened.byId.has(u.id) && decision.eligible) {
    evaluatedAll.push({ unit: u, decision });
  }
}

const deduped = deduplicateLuxuryUnits(evaluatedAll);
const byManufacturer: Record<string, number> = {};
const byConverter: Record<string, number> = {};
const byModelFamily: Record<string, number> = {};
const byYearBucket: Record<string, number> = {};
const eligiblePriceBuckets: Record<string, number> = {};
const byTier: Record<string, number> = {};
let completeGalleryCount = 0;

for (const { unit, decision } of deduped.kept) {
  inc(byManufacturer, decision.manufacturer ?? "unknown");
  if (decision.conversionBuilder) inc(byConverter, decision.conversionBuilder);
  inc(byModelFamily, `${decision.displayMake} — ${decision.modelFamily}`);
  inc(byYearBucket, yearBucket(unit.year));
  inc(eligiblePriceBuckets, priceBucket(unit));
  inc(byTier, decision.tier ?? "unknown");
  if (decision.photos.hasCompleteGallery) completeGalleryCount++;
}

console.log(
  JSON.stringify(
    {
      snapshotBuiltAt: inv.snapshot.builtAt,
      snapshotRows: inv.units.length,
      screenedRows: screened.units.length,
      methodology:
        "Strict fail-closed Luxury policy + reliable deduplication against the snapshot. Aggregate counts only; zero URLs/VINs/dealer names/PII.",
      luxuryCandidates: {
        total: candidateTotal,
        screenedOutByFreshnessOrQuality: candidateScreenedOut,
        byRvClass: byCandidateClass,
        byAvailability: byCandidateAvailability,
        byPriceBucket: candidatePriceBuckets,
        byPhotoQuality,
        exclusionReasonCounts: Object.fromEntries(
          Object.entries(candidateExclusions).sort((a, b) => b[1] - a[1]),
        ),
      },
      eligibleBeforeDedup: evaluatedAll.length,
      duplicatesCollapsed: deduped.duplicateCount,
      eligibleUniqueLuxuryCoaches: deduped.kept.length,
      completeGalleryCount,
      byTier,
      byManufacturer: Object.fromEntries(Object.entries(byManufacturer).sort((a, b) => b[1] - a[1])),
      byConversionBuilder: Object.fromEntries(Object.entries(byConverter).sort((a, b) => b[1] - a[1])),
      byYearBucket,
      byPriceBucket: eligiblePriceBuckets,
      topModelFamilies: Object.fromEntries(
        Object.entries(byModelFamily)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 40),
      ),
    },
    null,
    2,
  ),
);
