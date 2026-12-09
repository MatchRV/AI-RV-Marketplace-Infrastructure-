import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { CanonicalUnit } from "@workspace/agent-core";
import { buildListingBodySummary, buildListingHeadInjection, buildUnitJsonLd, isGoneListing, listingPhotos } from "../src/lib/listing-seo";
import { appRoutePolicy, appUnitIdFromPath } from "../src/lib/app-shell-seo";
import { dealerDisplayName } from "../src/lib/unit-insights";

const snapshotPath = new URL("../../../lib/agent-core/data/inventory.snapshot.json", import.meta.url);
const snapshot = JSON.parse(
  existsSync(snapshotPath)
    ? readFileSync(snapshotPath, "utf8")
    : gunzipSync(readFileSync(new URL(`${snapshotPath.href}.gz`))).toString("utf8"),
);
const base = structuredClone((snapshot.units as CanonicalUnit[]).find((u) => u.images.length > 2)!);
const unit = (patch: Partial<CanonicalUnit> = {}): CanonicalUnit => ({ ...structuredClone(base), ...patch });

describe("listing page HTML for non-JS clients", () => {
  it("shows photos with alt text (first eager, rest lazy, explicit size) and a Contact Dealer link", () => {
    const html = buildListingBodySummary(unit({ status: "available" }));
    const imgs = html.match(/<img [^>]+>/g) ?? [];
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) {
      expect(img).toMatch(/alt="[^"]+photo \d+ of \d+"/);
      expect(img).toMatch(/width="\d+" height="\d+"/);
    }
    expect(imgs[0]).toContain('fetchpriority="high"');
    expect(imgs[0]).not.toContain('loading="lazy"');
    for (const img of imgs.slice(1)) expect(img).toContain('loading="lazy"');
    expect(html).toContain(`href="/app/inquiry/${encodeURIComponent(base.id)}"`);
    expect(html).toContain(">Contact Dealer</a>");
  });

  it("drops junk image entries and resized duplicates", () => {
    const photos = listingPhotos({
      images: [
        "https://d.example/product/2018-x/.png",
        "https://d.example/up/2502C002-2.jpg",
        "https://d.example/up/2502C002-2-562x422.jpg",
        "https://d.example/up/2502C002-1-562x422.jpg",
        "not a url",
      ],
    });
    expect(photos).toEqual(["https://d.example/up/2502C002-2.jpg", "https://d.example/up/2502C002-1-562x422.jpg"]);
  });

  it("sold and removed listings are gone: noindex, no Contact link, a way back to the category", () => {
    for (const status of ["sold", "removed"] as const) {
      const u = unit({ status });
      expect(isGoneListing(u)).toBe(true);
      expect(buildListingHeadInjection(u)).toContain('<meta name="robots" content="noindex, follow" />');
      const html = buildListingBodySummary(u);
      expect(html).toContain("no longer listed by the dealer");
      expect(html).not.toContain(">Contact Dealer</a>");
      expect(html).toMatch(/<a href="(https:\/\/matchrv\.com)?\/rvs[^"]*">/);
    }
    expect(isGoneListing(unit({ status: "available" }))).toBe(false);
  });

  it("JSON-LD image is a real photo, never a page URL", () => {
    const ld = buildUnitJsonLd(unit({ images: ["https://d.example/p/x/.png", "https://d.example/a.jpg"] }));
    expect(ld.image).toBe("https://d.example/a.jpg");
  });
});

describe("dealer display names", () => {
  const d = (name: string, website: string | null = null) => dealerDisplayName({ ...structuredClone(base), dealer: { ...base.dealer, name, website } });
  it("replaces a scraped page title ('Home') with the dealer's domain", () => {
    expect(d("Home", "https://markwahlbergvu.com")).toBe("Markwahlbergvu");
  });
  it("makes slugs readable and keeps real names", () => {
    expect(d("meyersrvsuperstores")).toBe("Meyers RV Superstores");
    expect(d("linkrvdirect.com")).toBe("Link RV Direct");
    expect(d("Puyallup RV - Puyallup")).toBe("Puyallup RV - Puyallup");
    expect(d("Vacationland")).toBe("Vacationland");
    expect(d("")).toBe("RV Dealer");
  });
});

describe("app route search policy", () => {
  it("indexes the public screens and keeps personal ones out", () => {
    expect(appRoutePolicy("/app/").robots).toBeNull();
    expect(appRoutePolicy("/app/pulse").robots).toBeNull();
    expect(appRoutePolicy("/app/ask").robots).toBeNull();
    for (const p of ["/app/inquiries", "/app/inquiry/x", "/app/account", "/app/saved", "/app/compare", "/app/tow-fit/x"]) {
      expect(appRoutePolicy(p).robots, p).toBe("noindex, nofollow");
    }
    expect(appUnitIdFromPath("/app/rv/vin%3AABC")).toBe("vin:ABC");
    expect(appUnitIdFromPath("/app/pulse")).toBeNull();
  });
});
