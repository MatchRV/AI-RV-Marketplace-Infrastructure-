/**
 * From artifacts/api-server run pnpm exec tsx scripts/audit-inventory-photos.ts
 * against a copy of the desired INVENTORY_SNAPSHOT_PATH. No network or writes.
 * Counts describe stored URL coverage, not working images or dealer gallery totals.
 */
import { getInventory, currentSnapshotVersion } from "../src/services/agent-inventory";
import { getScreenedInventory } from "../src/services/screened-inventory";
import { deckPhoto, deckEligible } from "../src/services/swipe-deck";

function counters() {
  return { available: 0, noUrls: 0, noUsableUrls: 0, singleUsable: 0,
    duplicateUrls: 0, fiveStored: 0, screenedOut: 0, swipeEligible: 0, blockedOnlyByPhoto: 0 };
}

const inventory = getInventory();
const screened = new Set(getScreenedInventory().units.map(u => u.id));
const dealers = new Map<string, ReturnType<typeof counters>>();
const totals = counters();
for (const u of inventory.units) {
  if (u.status !== "available") continue;
  const key = JSON.stringify([u.dealer.id, u.dealer.name, u.dealer.city, u.dealer.state]);
  const dealer = dealers.get(key) ?? counters();
  dealers.set(key, dealer);
  const urls = new Set(u.images);
  const usable = [...urls].filter(deckPhoto).length;
  const visible = screened.has(u.id);
  const eligible = visible && deckEligible(u);
  // Counterfactual only. Never store or fetch this URL.
  const photoOnly = visible && !usable && deckEligible({ ...u, images: ["https://example.invalid/unit.jpg"] });
  for (const row of [dealer, totals]) {
    row.available++;
    if (!urls.size) row.noUrls++;
    else if (!usable) row.noUsableUrls++;
    if (usable === 1) row.singleUsable++;
    if (urls.size < u.images.length) row.duplicateUrls++;
    if (u.images.length === 5) row.fiveStored++;
    if (!visible) row.screenedOut++;
    if (eligible) row.swipeEligible++;
    if (photoOnly) row.blockedOnlyByPhoto++;
  }
}
const ranked = [...dealers].map(([key, counts]) => {
  const [id, name, city, state] = JSON.parse(key);
  return { id, name, city, state, ...counts };
}).sort((a, b) => b.blockedOnlyByPhoto - a.blockedOnlyByPhoto || b.available - a.available);
console.log(JSON.stringify({ version: currentSnapshotVersion()?.version, builtAt: inventory.snapshot.builtAt, totals, dealers: ranked }, null, 2));
