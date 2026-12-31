import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router as WouterRouter } from "wouter";
import { AuthProvider } from "@/contexts/auth-context";
import {
  catalogQueryString,
  clearShopScroll,
  defaultShopFilters,
  filterSignature,
  loadShopScroll,
  loadSwipeCursor,
  parseShopSearch,
  preserveAttributionParams,
  saveShopScroll,
  saveSwipeCursor,
  serializeShopSearch,
} from "@/lib/shop-state";
import { Shop } from "@/pages/shop";
import { Discover } from "@/pages/discover";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe("shop-state URL filters & personal scroll/swipe persistence", () => {
  it("round-trips filters, sort, page, and view cleanly through URL search params", () => {
    const qs =
      "?view=swipe&type=travel_trailer&condition=used&price_min=20000&price_max=55000&length_min=22&length_max=32&sleeps_min=6&zip=78701&radius_miles=100&sort=price_asc&q=Jayco&page=3";
    const parsed = parseShopSearch(qs, "grid");
    expect(parsed).toEqual({
      view: "swipe",
      rvType: "travel_trailer",
      fuel: "",
      condition: "used",
      priceMinUsd: 20000,
      priceMaxUsd: 55000,
      priceDisclosed: false,
      lengthMinFt: 22,
      lengthMaxFt: 32,
      sleepsMin: 6,
      slides: null,
      chassis: "",
      place: "",
      zip: "78701",
      radiusMiles: 100,
      sort: "price_asc",
      q: "Jayco",
      page: 3,
      make: "",
      series: "",
      yearMin: null,
      yearMax: null,
    });
    expect(serializeShopSearch(parsed, "grid")).toBe(qs);
    // Default view on /discover is "swipe", so view=swipe is omitted cleanly there
    expect(serializeShopSearch(parsed, "swipe")).not.toContain("view=swipe");

    const prevost = parseShopSearch("?chassis=Prevost&slides=4&price_disclosed=1&sort=priced_first", "grid", { luxuryMode: true });
    expect(prevost.chassis).toBe("Prevost");
    expect(prevost.slides).toBe(4);
    expect(prevost.priceDisclosed).toBe(true);
    expect(prevost.sort).toBe("priced_first");
    expect(serializeShopSearch(prevost, "grid")).toBe("?price_disclosed=1&slides=4&chassis=Prevost&sort=priced_first");
    const luxApi = catalogQueryString(prevost, 0, 24, { luxuryMode: true });
    expect(luxApi).toContain("chassis=Prevost");
    expect(luxApi).toContain("price_disclosed=1");
    expect(luxApi).toContain("sort=priced_first");
  });

  it("keeps grid and swipe scroll positions independent per filter signature", () => {
    const store = memoryStorage();
    const gridState = parseShopSearch("?type=fifth_wheel&page=2", "grid");
    const swipeState = { ...gridState, view: "swipe" as const };
    const sig = filterSignature(gridState);
    expect(filterSignature(swipeState)).toBe(sig);

    saveShopScroll("/shop", sig, "grid", 2, 1340, store);
    saveShopScroll("/shop", sig, "swipe", 2, 220, store);

    expect(loadShopScroll("/shop", sig, "grid", 2, store)).toBe(1340);
    expect(loadShopScroll("/shop", sig, "swipe", 2, store)).toBe(220);
    // Changing filters invalidates old scroll
    const otherSig = filterSignature(parseShopSearch("?type=class_c&page=2", "grid"));
    expect(loadShopScroll("/shop", otherSig, "grid", 2, store)).toBeNull();

    clearShopScroll("/shop", store);
    expect(loadShopScroll("/shop", sig, "grid", 2, store)).toBeNull();
  });

  it("persists personal swipe cursor locally without adding personal state to catalog queries", () => {
    const store = memoryStorage();
    const state = parseShopSearch("?type=travel_trailer&price_max=45000", "swipe");
    const sig = filterSignature(state);
    saveSwipeCursor("/discover", sig, { shownIds: ["u1", "u2", "u3"], currentId: "u3", roundLimit: 40, catalogOffset: 40 }, store);
    expect(loadSwipeCursor("/discover", sig, store)).toEqual({
      shownIds: ["u1", "u2", "u3"],
      currentId: "u3",
      roundLimit: 40,
      catalogOffset: 40,
    });

    const apiQuery = catalogQueryString(state, 24, 24);
    expect(apiQuery).toContain("type=travel_trailer");
    expect(apiQuery).toContain("price_max=45000");
    expect(apiQuery).toContain("offset=24");
    expect(apiQuery).toContain("limit=24");
    expect(apiQuery).not.toMatch(/exclude|session|token|user|like/i);
  });

  it("keeps a 40-mile ZIP 98444 radius for the Tacoma-area shop filter", () => {
    const parsed = parseShopSearch("?zip=98444&radius_miles=40", "grid");
    expect(parsed.zip).toBe("98444");
    expect(parsed.radiusMiles).toBe(40);
    expect(serializeShopSearch(parsed)).toContain("radius_miles=40");
    expect(catalogQueryString(parsed, 0, 24)).toContain("radius_miles=40");
  });

  it("ignores inverted price/length ranges and invalid values safely", () => {
    const bad = parseShopSearch("?price_min=90000&price_max=20000&length_min=40&length_max=15&page=-2&view=bogus", "grid");
    expect(bad).toEqual(defaultShopFilters("grid"));
  });

  it("preserves campaign UTM parameters across filter updates and resets without duplication", () => {
    const current = "?utm_source=youtube&utm_medium=video&utm_campaign=luxury_andrew_steele&utm_content=hero&utm_term=prevost&make=Tiffin";
    const updated = preserveAttributionParams("?make=Newmar&condition=new&sort=priced_first", current);
    const params = new URLSearchParams(updated);
    expect(params.get("make")).toBe("Newmar");
    expect(params.get("condition")).toBe("new");
    expect(params.get("sort")).toBe("priced_first");
    expect(params.get("utm_source")).toBe("youtube");
    expect(params.get("utm_medium")).toBe("video");
    expect(params.get("utm_campaign")).toBe("luxury_andrew_steele");
    expect(params.get("utm_content")).toBe("hero");
    expect(params.get("utm_term")).toBe("prevost");
    expect(params.getAll("utm_campaign")).toHaveLength(1);

    // Empty reset still keeps attribution params intact
    const reset = preserveAttributionParams("", current);
    expect(new URLSearchParams(reset).get("utm_campaign")).toBe("luxury_andrew_steele");
    expect(new URLSearchParams(reset).get("make")).toBeNull();

    // Explicit next UTM overrides old value without duplicating
    const overridden = preserveAttributionParams("?utm_campaign=new_camp", current);
    expect(new URLSearchParams(overridden).getAll("utm_campaign")).toEqual(["new_camp"]);
  });

  it("renders Shop and Discover cleanly in SSR with unified grid/swipe switches", () => {
    const qc = new QueryClient();
    const render = (path: string, node: JSX.Element) =>
      renderToStaticMarkup(
        <QueryClientProvider client={qc}>
          <HelmetProvider>
            <AuthProvider>
              <WouterRouter ssrPath={path}>{node}</WouterRouter>
            </AuthProvider>
          </HelmetProvider>
        </QueryClientProvider>,
      );

    const shopHtml = render("/shop", <Shop />);
    expect(shopHtml).toContain('data-testid="shop-explorer"');
    expect(shopHtml).toContain('data-testid="view-grid"');
    expect(shopHtml).toContain('data-testid="view-swipe"');
    expect(shopHtml).toContain("Swipe to find");
    expect(shopHtml).toContain('href="/swipe"');
    expect(shopHtml).not.toMatch(/tinder|dating/i);

    const discoverHtml = render("/discover", <Discover />);
    expect(discoverHtml).toContain('data-testid="shop-explorer"');
    expect(discoverHtml).toContain('data-testid="view-grid"');
    expect(discoverHtml).toContain('data-testid="view-swipe"');
    expect(discoverHtml).toContain('data-testid="shop-swipe-view"');
  });
});
