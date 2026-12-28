/**
 * Saved searches and saved RVs.
 *
 * Production runs with DISABLE_DB=1 and no DATABASE_URL, so these rows cannot
 * live in Postgres. With no database they are a JSON file on the same durable
 * disk as inquiries. When a database is present, the existing saved_searches
 * and saved_listings tables are used, after listing_id is widened to text so
 * snapshot ids such as vin: and stk: can be stored.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { and, desc, eq, sql } from "drizzle-orm";
import { DB_MODE, db, ensureDbReady, savedListingsTable, savedSearchesTable } from "@workspace/db";
import { getSnapshotListingById } from "./snapshot-listings";
import { presentListingPhotos } from "./listing-photo-present";
import { dataDirAcceptsWrites, registerDataWriter } from "./data-dir-freeze";
import { knownSleeps } from "../lib/known-sleeps";

export interface SavedSearchRow {
  id: number;
  userId: string;
  name: string;
  filters: Record<string, unknown>;
  createdAt: string;
}

interface SavedListingRow {
  userId: string;
  listingId: string;
  createdAt: string;
}

interface FileShape {
  nextSearchId: number;
  listings: SavedListingRow[];
  searches: SavedSearchRow[];
}

const memory: FileShape = { nextSearchId: 1, listings: [], searches: [] };
let loaded = false;

export function cleanSavedListingId(raw: string): string | null {
  let id = raw.trim();
  try { id = decodeURIComponent(id).trim(); } catch { /* keep the raw value */ }
  if (!id || id.length > 200 || /[\s/]/.test(id)) return null;
  if (/^[1-9]\d*$/.test(id)) return id;
  if (/^(vin|stk):[A-Za-z0-9._:-]+$/.test(id)) return id;
  return null;
}

function usesFileStore(): boolean {
  return DB_MODE === "none" || Boolean(process.env.ACCOUNT_STORE_PATH);
}

function storePath(): string {
  if (process.env.ACCOUNT_STORE_PATH) return resolve(process.env.ACCOUNT_STORE_PATH);
  if (process.env.INQUIRIES_PATH) return resolve(dirname(resolve(process.env.INQUIRIES_PATH)), "account-store.json");
  if (process.env.LEARNED_FACTS_PATH) return resolve(dirname(resolve(process.env.LEARNED_FACTS_PATH)), "account-store.json");
  if (existsSync("/var/data")) return "/var/data/account-store.json";
  return resolve("data/account-store.json");
}

function persistenceEnabled(): boolean {
  if (process.env.ACCOUNT_STORE_PATH) return true;
  return process.env.NODE_ENV !== "test" && !process.env.VITEST;
}

function loadFile(): void {
  if (loaded) return;
  loaded = true;
  if (!persistenceEnabled()) return;
  try {
    const path = storePath();
    if (!existsSync(path)) return;
    const parsed = JSON.parse(readFileSync(path, "utf8")) as FileShape;
    memory.nextSearchId = Number(parsed.nextSearchId) || 1;
    memory.listings = Array.isArray(parsed.listings) ? parsed.listings : [];
    memory.searches = Array.isArray(parsed.searches) ? parsed.searches : [];
  } catch (err) {
    console.warn("[account] could not restore store:", err instanceof Error ? err.message : err);
  }
}

function persistFile(): void {
  if (!persistenceEnabled()) return;
  if (!dataDirAcceptsWrites()) return;
  const path = storePath();
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(memory));
  renameSync(tmp, path);
}

registerDataWriter({
  name: "account-store",
  pending: () => false,
  flush: () => { if (usesFileStore()) persistFile(); },
});

let schemaReady: Promise<void> | null = null;

/** Widen saved_listings.listing_id so snapshot string ids fit. No-op without a database. */
export function ensureSavedListingSchema(): Promise<void> {
  if (DB_MODE === "none") return Promise.resolve();
  if (!schemaReady) {
    schemaReady = (async () => {
      await ensureDbReady();
      await db.execute(sql`ALTER TABLE saved_listings DROP CONSTRAINT IF EXISTS saved_listings_listing_id_listings_id_fk`);
      await db.execute(sql`ALTER TABLE saved_listings ALTER COLUMN listing_id TYPE text USING listing_id::text`);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

function formatSnapshotListing(row: Record<string, unknown>) {
  const price = Number(row.price);
  return {
    id: row.id,
    title: row.title,
    make: row.make,
    model: row.model,
    year: row.year,
    type: row.type,
    price,
    marketValue: Number(row.market_value ?? price),
    dealScore: "fair_deal",
    dealSavings: 0,
    length: Number(row.length) || undefined,
    slides: row.slides == null || row.slides === "" ? null : Number(row.slides),
    sleeps: knownSleeps(row.sleeps),
    location: row.location,
    state: row.state,
    dealerName: row.dealer_name,
    dealerId: row.dealer_id,
    images: presentListingPhotos((row.images as string[]) ?? []),
    condition: row.condition ?? "used",
    isNew: Boolean(row.is_new),
    vin: row.vin,
  };
}

export async function listSavedIds(userId: string): Promise<string[]> {
  if (usesFileStore()) {
    loadFile();
    return memory.listings.filter((row) => row.userId === userId).map((row) => row.listingId);
  }
  await ensureSavedListingSchema();
  const rows = await db
    .select({ listingId: savedListingsTable.listingId })
    .from(savedListingsTable)
    .where(eq(savedListingsTable.userId, userId));
  return rows.map((row) => String(row.listingId));
}

export async function listSavedListings(userId: string): Promise<Record<string, unknown>[]> {
  const ids = await listSavedIds(userId);
  const listings: Record<string, unknown>[] = [];
  for (const id of ids) {
    const row = getSnapshotListingById(id);
    if (row) listings.push(formatSnapshotListing(row));
  }
  return listings;
}

export async function saveListing(userId: string, listingId: string): Promise<void> {
  if (usesFileStore()) {
    loadFile();
    if (!memory.listings.some((row) => row.userId === userId && row.listingId === listingId)) {
      memory.listings.push({ userId, listingId, createdAt: new Date().toISOString() });
      persistFile();
    }
    return;
  }
  await ensureSavedListingSchema();
  await db.insert(savedListingsTable).values({ userId, listingId }).onConflictDoNothing();
}

export async function unsaveListing(userId: string, listingId: string): Promise<void> {
  if (usesFileStore()) {
    loadFile();
    memory.listings = memory.listings.filter((row) => !(row.userId === userId && row.listingId === listingId));
    persistFile();
    return;
  }
  await ensureSavedListingSchema();
  await db.delete(savedListingsTable).where(and(
    eq(savedListingsTable.userId, userId),
    eq(savedListingsTable.listingId, listingId),
  ));
}

export async function listSearches(userId: string): Promise<SavedSearchRow[]> {
  if (usesFileStore()) {
    loadFile();
    return memory.searches
      .filter((row) => row.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  await ensureDbReady();
  const rows = await db
    .select()
    .from(savedSearchesTable)
    .where(eq(savedSearchesTable.userId, userId))
    .orderBy(desc(savedSearchesTable.createdAt));
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    name: row.name,
    filters: (row.filters ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  }));
}

export async function saveSearch(userId: string, name: string, filters: Record<string, unknown>): Promise<SavedSearchRow> {
  if (usesFileStore()) {
    loadFile();
    const row: SavedSearchRow = {
      id: memory.nextSearchId++,
      userId,
      name,
      filters,
      createdAt: new Date().toISOString(),
    };
    memory.searches.push(row);
    persistFile();
    return row;
  }
  await ensureDbReady();
  const [row] = await db.insert(savedSearchesTable).values({ userId, name, filters }).returning();
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    filters: (row.filters ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

export async function deleteSearch(userId: string, id: number): Promise<void> {
  if (usesFileStore()) {
    loadFile();
    memory.searches = memory.searches.filter((row) => !(row.userId === userId && row.id === id));
    persistFile();
    return;
  }
  await ensureDbReady();
  await db.delete(savedSearchesTable).where(and(eq(savedSearchesTable.id, id), eq(savedSearchesTable.userId, userId)));
}

/** Test helper: drop in-memory rows between cases. */
export function resetAccountStoreForTests(): void {
  memory.nextSearchId = 1;
  memory.listings = [];
  memory.searches = [];
  loaded = true;
}
