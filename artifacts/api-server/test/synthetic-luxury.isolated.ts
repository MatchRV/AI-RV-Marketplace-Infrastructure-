import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, it, vi } from "vitest";

it("prepares fictional inventory without adopting it and enforces luxury catalog scope", async () => {
  // An explicit acknowledgment is NOT a sandbox. Use only after independent
  // filesystem, credential, egress and resource isolation has been established.
  if (process.env.MATCHRV_SYNTHETIC_SMOKE !== "1") {
    throw new Error("Run only in the approved disposable, offline test environment");
  }
  const dir = mkdtempSync(join(tmpdir(), "matchrv-synthetic-"));
  const missingPath = join(dir, "never-on-disk.snapshot.json.gz");
  const networkAttempt = vi.fn(() => { throw new Error("Unexpected fetch in synthetic test"); });
  try {
    // Nonempty missing override fails closed, including outside candidate scope.
    vi.stubEnv("INVENTORY_SNAPSHOT_PATH", missingPath);
    vi.stubEnv("STALE_LISTING_MAX_AGE_DAYS", "30");
    vi.stubGlobal("fetch", networkAttempt);

    const core = await import("@workspace/agent-core");
    const empty = await import("./synthetic-luxury-empty");
    expect(core.lookupDealer).toBe(empty.lookupDealer);
    expect(core.MANUFACTURER_SPEC_RECORDS).toBe(empty.MANUFACTURER_SPEC_RECORDS);
    const { syntheticLuxurySnapshot } = await import("./synthetic-luxury-fixture");
    const {
      parseSnapshotBuffer, prepareSnapshot, withCandidateInventory,
      getInventory, currentSnapshotVersion,
    } = await import("../src/services/agent-inventory");
    const { deckEligible, isMotorhomeUnit, queryEligibleCatalog } = await import("../src/services/swipe-deck");
    const { getScreenedInventory } = await import("../src/services/screened-inventory");
    const { luxuryMakeScope } = await import("../src/lib/luxury-scope");

    expect(currentSnapshotVersion()).toBeNull();
    expect(() => getInventory()).toThrow(/inventory snapshot not found at INVENTORY_SNAPSHOT_PATH/);
    const { snapshot, ids } = syntheticLuxurySnapshot();
    const id = (key: string) => {
      const value = ids.get(key);
      if (!value) throw new Error("Missing fixture key: " + key);
      return value;
    };
    const plain = Buffer.from(JSON.stringify(snapshot), "utf8");
    expect(parseSnapshotBuffer(plain)).toEqual(snapshot);
    const prepared = await prepareSnapshot({ path: missingPath, raw: gzipSync(plain) });
    expect(prepared.version.units).toBe(snapshot.units.length);
    expect(prepared.version.dealers).toBe(2);
    expect(prepared.index.byId.size).toBe(snapshot.units.length);
    expect(currentSnapshotVersion()).toBeNull();

    await withCandidateInventory(prepared.index, () => {
      expect(getInventory()).toBe(prepared.index);
      for (const u of getInventory().units) {
        expect(u.vin).toBeNull();
        expect(u.dealer.name).toMatch(/^Fictional Fixture /);
        expect(u.provenance.dealerDomain).toMatch(/^fixture-(alpha|beta)\.invalid$/);
        expect(u.dealer.website).toMatch(/^https:\/\/fixture-(alpha|beta)\.invalid$/);
        expect(u.images.every(url => url.startsWith("https://images.invalid/"))).toBe(true);
      }
      const sold = prepared.index.byId.get(id("SOLD"))!;
      const noPhoto = prepared.index.byId.get(id("NOPHOTO"))!;
      const control = prepared.index.byId.get(id("T"))!;
      expect(sold.status).toBe("sold");
      expect(sold.images).toHaveLength(1);
      expect(deckEligible(sold)).toBe(false);
      // Changing only status must admit the row; the photo cannot explain exclusion.
      expect(deckEligible({ ...sold, status: "available" })).toBe(true);
      expect(noPhoto.status).toBe("available");
      expect(noPhoto.images).toHaveLength(0);
      expect(deckEligible(noPhoto)).toBe(false);
      expect(deckEligible({ ...noPhoto, images: control.images })).toBe(true);
      expect(isMotorhomeUnit(prepared.index.byId.get(id("TOW"))!)).toBe(false);
      const mislabeled = prepared.index.byId.get(id("MISLABEL"))!;
      expect(mislabeled.rvType).toBe("class_a");
      expect(isMotorhomeUnit(mislabeled)).toBe(false);
      const screened = getScreenedInventory();
      expect(screened.byId.has(id("SOLD"))).toBe(true);
      expect(screened.byId.has(id("NOPHOTO"))).toBe(true);
      expect(screened.quarantined.get(id("STALE"))?.join(" ")).toContain("[stale_listing]");
      expect(screened.quarantined.get(id("CHEAP"))?.join(" ")).toContain("[price_below_class_floor]");
      const keys = (result: ReturnType<typeof queryEligibleCatalog>) => result.items.map(card => card.id);
      const all = keys(queryEligibleCatalog({ sort: "price_asc" }));
      // General unscoped catalog must keep Class B, Super C, gas, Winnebago and towables intact.
      for (const key of ["OTHER", "TOW", "MISLABEL", "F-TOW", "P", "CLASSB", "SUPERC", "GAS", "MARATHON"]) {
        expect(all).toContain(id(key));
      }
      for (const key of ["SOLD", "STALE", "CHEAP", "NOPHOTO"]) expect(all).not.toContain(id(key));

      const makes = luxuryMakeScope("Tiffin,Newmar");
      expect(makes).toEqual(["Tiffin", "Newmar"]);
      const scope = { makes, luxuryOnly: true, sort: "price_asc" as const };
      const combined = queryEligibleCatalog(scope);
      expect(combined.total).toBe(2);
      expect(keys(combined)).toEqual([id("T"), id("N")]);
      expect(combined.items.map(card => card.make)).toEqual(["Tiffin", "Newmar"]);
      expect(keys(queryEligibleCatalog({ ...scope, makes: ["Tiffin"] }))).toEqual([id("T")]);
      expect(keys(queryEligibleCatalog({ ...scope, makes: ["Newmar"] }))).toEqual([id("N")]);
      expect(keys(queryEligibleCatalog({ ...scope, makes: ["Foretravel"] }))).toEqual([id("F")]);
      expect(keys(queryEligibleCatalog({ ...scope, makes: luxuryMakeScope("Tiffin,Newmar,Foretravel") }))).toEqual([id("T"), id("N"), id("F")]);
      expect(keys(queryEligibleCatalog({ ...scope, priceMaxUsd: 250_000 }))).toEqual([id("T")]);
      const first = queryEligibleCatalog({ ...scope, limit: 1 });
      expect(keys(first)).toEqual([id("T")]);
      expect(first.hasMore).toBe(true);
      expect(first.nextOffset).toBe(1);
      const second = queryEligibleCatalog({ ...scope, offset: 1, limit: 1 });
      expect(keys(second)).toEqual([id("N")]);
      expect(second.hasMore).toBe(false);

      // Full strict Luxury pool admits verified Class A diesels + >$2M Marathon conversion, rejects all controls.
      const luxuryAll = keys(queryEligibleCatalog({ luxuryOnly: true, sort: "price_asc" }));
      for (const pos of ["T", "N", "F", "MARATHON"]) expect(luxuryAll).toContain(id(pos));
      for (const neg of ["CLASSB", "SUPERC", "GAS", "P", "BAD_ESSEX", "TRANSIT_IMG", "OTHER", "TOW", "MISLABEL", "SOLD", "STALE", "CHEAP", "NOPHOTO"]) {
        expect(luxuryAll).not.toContain(id(neg));
      }
    });
    expect(currentSnapshotVersion()).toBeNull();
    expect(() => getInventory()).toThrow(/inventory snapshot not found at INVENTORY_SNAPSHOT_PATH/);
    expect(networkAttempt).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});
