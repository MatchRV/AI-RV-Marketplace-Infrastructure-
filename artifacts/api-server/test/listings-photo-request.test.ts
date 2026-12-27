import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isFloorplanUrl, orderListingPhotos } from "@workspace/agent-core";
import { presentListingPhotos } from "../src/services/listing-photo-present";

const listingsSource = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../src/routes/listings.ts"),
  "utf8",
);

let server: Server;
let port = 0;
let listingImageDecodeCallCount: () => number;
let resetListingImageDecodeCallCount: () => void;
let querySnapshotListings: (q: { limit?: string }) => { rows: Array<{ id: unknown; images?: unknown }> };
let getSnapshotListingById: (id: string) => { images?: unknown } | undefined;

beforeAll(async () => {
  // Production serves listings from the snapshot. Set this before the db module loads.
  process.env.DISABLE_DB = "1";
  const app = (await import("../src/app")).default;
  ({ listingImageDecodeCallCount, resetListingImageDecodeCallCount } = await import("../src/lib/photo-look"));
  ({ querySnapshotListings, getSnapshotListingById } = await import("../src/services/snapshot-listings"));
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

function imageFetches(urls: string[]): string[] {
  return urls.filter((url) => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") return false;
      return /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(parsed.pathname) || /\/(unit_photo|unit_tech_drawing|wmphotos)\//i.test(parsed.pathname);
    } catch {
      return false;
    }
  });
}

describe("listings routes do not decode photos", () => {
  it("orders photos from the URL and keeps a floorplan off the lead when another photo exists", () => {
    const drawing = "https://assets-cdn.interactcp.com/interactrv/unit_tech_drawing/unit_tech_drawing_1.png";
    const exterior = "https://cdn.example.com/rv/exterior-front.jpg";
    const interior = "https://cdn.example.com/rv/interior-kitchen.jpg";
    expect(orderListingPhotos([drawing, interior, exterior])).toEqual([exterior, interior, drawing]);
    expect(orderListingPhotos([drawing])).toEqual([drawing]);
    expect(isFloorplanUrl(drawing)).toBe(true);
  });

  it("never calls the visual decoder while serving GET /api/listings and GET /api/listings/:id", async () => {
    expect(listingsSource).not.toMatch(/photo-look|jpeg-decode|png-decode|orderListingPhotosVisually|decodeListingImage/);

    const sample = querySnapshotListings({ limit: "8" }).rows.find((row) => Array.isArray(row.images) && row.images.length > 1);
    expect(sample).toBeTruthy();
    const listingId = String(sample!.id);
    const rawImages = (sample!.images as string[]) ?? [];

    const previousVitest = process.env.VITEST;
    const originalFetch = globalThis.fetch;
    const fetched: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      fetched.push(String(input));
      return originalFetch(input, init);
    }) as typeof fetch;

    resetListingImageDecodeCallCount();
    // Production does not set VITEST. Drop the flag so a leftover skip cannot hide a decode.
    delete process.env.VITEST;
    try {
      const list = await originalFetch(`http://127.0.0.1:${port}/api/listings?limit=5`);
      expect(list.status).toBe(200);
      const listBody = await list.json() as { listings: Array<{ id: unknown; images: string[] }> };
      expect(listBody.listings.length).toBeGreaterThan(0);
      for (const listing of listBody.listings) {
        const raw = getSnapshotListingById(String(listing.id));
        const source = Array.isArray(raw?.images) ? raw!.images as string[] : listing.images;
        expect(listing.images).toEqual(presentListingPhotos(source));
        if (listing.images.length > 1) {
          expect(isFloorplanUrl(listing.images[0])).toBe(false);
        }
      }

      const detail = await originalFetch(`http://127.0.0.1:${port}/api/listings/${encodeURIComponent(listingId)}`);
      expect(detail.status).toBe(200);
      const detailBody = await detail.json() as { images: string[]; photoStatus?: { verified: number; floorplans: number; unavailable: number; leadValid: boolean } };
      expect(detailBody.images).toEqual(presentListingPhotos(rawImages));
      expect(detailBody.photoStatus).toBeTruthy();
      expect(detailBody.photoStatus!.verified + detailBody.photoStatus!.floorplans).toBe(detailBody.images.length);
      expect(detailBody.photoStatus!.unavailable).toBe(Math.max(0, rawImages.length - detailBody.images.length));
      expect(getSnapshotListingById(listingId)?.images).toEqual(rawImages);
      if (detailBody.images.length > 1) {
        expect(isFloorplanUrl(detailBody.images[0])).toBe(false);
      }
    } finally {
      if (previousVitest === undefined) delete process.env.VITEST;
      else process.env.VITEST = previousVitest;
      globalThis.fetch = originalFetch;
    }

    expect(listingImageDecodeCallCount()).toBe(0);
    expect(imageFetches(fetched)).toEqual([]);
  });
});
