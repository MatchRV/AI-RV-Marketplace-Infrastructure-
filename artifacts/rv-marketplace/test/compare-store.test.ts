import { describe, expect, it } from "vitest";
import { COMPARE_LIMIT, compareFact, loadCompare, saveCompare, toggleCompare, type CompareItem } from "../src/lib/compare-store";
import { stashPendingListing, stashPendingSearch, takePendingListing, takePendingSearch } from "../src/lib/pending-search";
import { clerkSignInConfigured } from "../src/lib/clerk-config";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

const item = (id: string): CompareItem => ({
  id, year: 2024, make: "Tiffin", model: "Wayfarer", priceUsd: 120000, city: "Thousand Oaks", state: "CA", photo: "/x.jpg", lengthFt: 25, sleeps: 4,
});

describe("guest compare", () => {
  it("adds, removes, and refuses a fifth RV without an account", () => {
    const store = memory();
    saveCompare([], store);
    let current = loadCompare(store);
    for (let i = 0; i < COMPARE_LIMIT; i++) {
      const result = toggleCompare(item(`u${i}`), current);
      expect(result.added).toBe(true);
      current = result.items;
      saveCompare(current, store);
    }
    const full = toggleCompare(item("u4"), current);
    expect(full.full).toBe(true);
    expect(full.items).toHaveLength(4);
    const removed = toggleCompare(item("u1"), full.items);
    expect(removed.added).toBe(false);
    expect(removed.items.map((row) => row.id)).toEqual(["u0", "u2", "u3"]);
  });

  it("shows the listing sleep count when the swipe card and dealer specs omit it", () => {
    expect(compareFact(undefined, undefined, 2)).toBe("2");
    expect(compareFact("Unknown", undefined, 2)).toBe("2");
    expect(compareFact("19.5 ft", "20 ft", 19)).toBe("19.5 ft");
  });
});

describe("pending saved search", () => {
  it("keeps the search until sign-in completes, then clears it", () => {
    const store = memory();
    stashPendingSearch({ name: "Tiffin search", filters: { make: "Tiffin" } }, store);
    expect(takePendingSearch(store)).toEqual({ name: "Tiffin search", filters: { make: "Tiffin" } });
    expect(takePendingSearch(store)).toBeNull();
  });

  it("keeps a listing id until sign-in completes", () => {
    const store = memory();
    stashPendingListing("vin:1Z9FT2826WR750148", store);
    expect(takePendingListing(store)).toBe("vin:1Z9FT2826WR750148");
    expect(takePendingListing(store)).toBeNull();
  });
});

describe("clerk sign-in gate", () => {
  it("treats a missing or placeholder key as not configured", () => {
    expect(clerkSignInConfigured(undefined)).toBe(false);
    expect(clerkSignInConfigured("pk_test_placeholder")).toBe(false);
    expect(clerkSignInConfigured("pk_test_abc")).toBe(true);
  });
});
