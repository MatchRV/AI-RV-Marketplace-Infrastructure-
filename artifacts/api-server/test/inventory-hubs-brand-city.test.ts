import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import app from "../src/app";
import { MIN_HUB_UNITS, listHubUrls, parseHubPath, renderHubPage } from "../src/lib/inventory-hubs";

const paths = () => listHubUrls().map((u) => new URL(u).pathname);

let server: Server;
let base = "";
beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("brand and dealer-city hubs", () => {
  it("parses the new shapes and still rejects junk", () => {
    expect(parseHubPath("/rvs/washington/brand/grand-design")).toMatchObject({ state: "WA", brand: "grand-design", type: null });
    expect(parseHubPath("/rvs/washington/travel-trailers/brand/grand-design")).toMatchObject({ state: "WA", type: "travel_trailer", brand: "grand-design" });
    expect(parseHubPath("/rvs/washington/city/puyallup")).toMatchObject({ state: "WA", city: "puyallup" });
    expect(parseHubPath("/rvs/washington/travel-trailers/under-40000")).toEqual({ state: "WA", type: "travel_trailer", cap: 40000 });
    expect(parseHubPath("/rvs/washington/city/")).toBeNull();
    expect(parseHubPath("/rvs/washington/brand/x/y")).toBeNull();
    expect(parseHubPath("/rvs/atlantis/brand/grand-design")).toBeNull();
  });

  it("builds brand, brand × type and city hubs from the snapshot, each with real content", () => {
    const all = paths();
    const brand = all.filter((p) => /^\/rvs\/[a-z-]+\/brand\//.test(p));
    const brandType = all.filter((p) => /^\/rvs\/[a-z-]+\/[a-z-]+\/brand\//.test(p));
    const city = all.filter((p) => /\/city\//.test(p));
    console.log(`[hubs] total=${all.length} brand=${brand.length} brand×type=${brandType.length} city=${city.length}`);
    expect(brand.length).toBeGreaterThan(0);
    expect(brandType.length).toBeGreaterThan(0);
    expect(city.length).toBeGreaterThan(0);
    expect(new Set(all).size).toBe(all.length);

    for (const p of [brand[0], brandType[0], city[0]]) {
      const html = renderHubPage(p)!;
      expect(html).toBeTruthy();
      const title = /<title>([^<]+)<\/title>/.exec(html)![1];
      const h1 = /<h1>([^<]+)/.exec(html)![1];
      expect(title).toContain(h1);
      expect(html).toContain(`<link rel="canonical" href="https://matchrv.com${p}">`);
      expect(html).toContain('"@type":"BreadcrumbList"');
      // Lists at least the minimum number of units.
      expect((html.match(/<li class="card">/g) ?? []).length).toBeGreaterThanOrEqual(Math.min(MIN_HUB_UNITS, 60));
    }
    // Brand hub titles carry the brand; city hub titles carry the city and state code.
    expect(/<title>[A-Z][^<]* RVs for Sale in [^<]+<\/title>/.test(renderHubPage(brand[0])!)).toBe(true);
    expect(/<title>RVs for Sale in [^<]+, [A-Z]{2} \| MatchRV<\/title>/.test(renderHubPage(city[0])!)).toBe(true);
  });

  it("links brands and cities from the state hub as plain crawlable links", () => {
    const stateHub = paths().find((p) => /^\/rvs\/[a-z-]+$/.test(p) && paths().some((q) => q.startsWith(`${p}/brand/`)))!;
    const html = renderHubPage(stateHub)!;
    expect(html).not.toContain("<h2>By brand</h2>");
    expect(html.match(/<h2>By make<\/h2>/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<a href="${stateHub}/brand/[a-z0-9-]+">`));
    expect(html).toMatch(new RegExp(`<a href="${stateHub}/city/[a-z0-9-]+">`));
  });

  it("titles are unique across all hubs", () => {
    const sample = paths();
    const titles = sample.map((p) => /<title>([^<]+)<\/title>/.exec(renderHubPage(p)!)![1]);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("an unknown brand or city is a real 404, not an empty page", async () => {
    const r1 = await fetch(`${base}/rvs/washington/brand/not-a-real-brand-xyz`);
    const r2 = await fetch(`${base}/rvs/washington/city/not-a-real-city-xyz`);
    expect(r1.status).toBe(404);
    expect(r2.status).toBe(404);
  });
});
