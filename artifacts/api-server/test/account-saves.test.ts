import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import { cleanSavedListingId, resetAccountStoreForTests } from "../src/services/account-store";
import { querySnapshotListings } from "../src/services/snapshot-listings";
import { apiPathAllowedWithoutDatabase } from "../src/app";

let server: Server;
let port = 0;

beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => resetAccountStoreForTests());

async function hit(path: string, init: { method?: string; user?: string; body?: unknown } = {}): Promise<{ status: number; json: any }> {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(init.user ? { "x-account-test-user": init.user } : {}),
      ...(init.body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

describe("saved listing ids", () => {
  it("accepts snapshot string ids and positive integers", () => {
    expect(cleanSavedListingId("vin:1Z9FT2826WR750148")).toBe("vin:1Z9FT2826WR750148");
    expect(cleanSavedListingId("stk:steinbring.com:garfield:T27-001")).toBe("stk:steinbring.com:garfield:T27-001");
    expect(cleanSavedListingId(encodeURIComponent("stk:steinbring.com:garfield:T27-001"))).toBe("stk:steinbring.com:garfield:T27-001");
    expect(cleanSavedListingId("42")).toBe("42");
    expect(cleanSavedListingId("0")).toBeNull();
    expect(cleanSavedListingId("../etc")).toBeNull();
  });

  it("keeps saved-search and favorite routes available when the database is off", () => {
    expect(apiPathAllowedWithoutDatabase("GET", "/user/searches")).toBe(true);
    expect(apiPathAllowedWithoutDatabase("POST", "/user/searches")).toBe(true);
    expect(apiPathAllowedWithoutDatabase("GET", "/user/saved-ids")).toBe(true);
    expect(apiPathAllowedWithoutDatabase("GET", "/user/saved")).toBe(true);
    expect(apiPathAllowedWithoutDatabase("POST", "/listings/stk:example.com:lot:1/save")).toBe(true);
  });
});

describe("account saves with a mocked Clerk session", () => {
  it("still returns 503 when Clerk is not configured and no test session is present", async () => {
    const res = await hit("/api/user/searches");
    expect(res.status).toBe(503);
    expect(res.json.error).toBe("auth_not_configured");
  });

  it("saves a Tiffin search and a string listing id, then lists them for that user only", async () => {
    const sample = querySnapshotListings({ limit: "1", make: "Tiffin" }).rows[0];
    expect(sample).toBeTruthy();
    const listingId = String(sample.id);
    expect(cleanSavedListingId(listingId)).toBe(listingId);
    const savedSearch = await hit("/api/user/searches", {
      method: "POST",
      user: "user_tiffin",
      body: { name: "Tiffin search", filters: { make: "Tiffin", maxPrice: 200000 } },
    });
    expect(savedSearch.status).toBe(200);
    expect(savedSearch.json.ok).toBe(true);

    const savedListing = await hit(`/api/listings/${encodeURIComponent(listingId)}/save`, {
      method: "POST",
      user: "user_tiffin",
    });
    expect(savedListing.status).toBe(200);

    const searches = await hit("/api/user/searches", { user: "user_tiffin" });
    expect(searches.status).toBe(200);
    expect(searches.json.searches).toHaveLength(1);
    expect(searches.json.searches[0].name).toBe("Tiffin search");
    expect(searches.json.searches[0].filters.make).toBe("Tiffin");

    const ids = await hit("/api/user/saved-ids", { user: "user_tiffin" });
    expect(ids.json.ids).toEqual([listingId]);

    const listings = await hit("/api/user/saved", { user: "user_tiffin" });
    expect(listings.status).toBe(200);
    expect(listings.json.listings[0].id).toBe(listingId);

    const other = await hit("/api/user/searches", { user: "user_other" });
    expect(other.json.searches).toEqual([]);

    const removed = await hit(`/api/listings/${encodeURIComponent(listingId)}/save`, {
      method: "DELETE",
      user: "user_tiffin",
    });
    expect(removed.status).toBe(200);
    const after = await hit("/api/user/saved-ids", { user: "user_tiffin" });
    expect(after.json.ids).toEqual([]);
  });

  it("rejects a numeric-only save path that is not a listing id", async () => {
    const res = await hit("/api/listings/not-a-listing/save", { method: "POST", user: "user_tiffin" });
    expect(res.status).toBe(400);
  });
});
