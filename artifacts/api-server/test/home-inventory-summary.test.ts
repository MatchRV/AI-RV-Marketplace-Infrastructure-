import { describe, expect, it, vi } from "vitest";
import { createLiveListingCount, inventorySummaryForHost } from "../src/lib/home-inventory-summary";

describe("gateway inventory count contract (synthetic reader only)", () => {
  it("shares one read across gateway and JSON, and refreshes after expiry", () => {
    let clock = 0;
    const read = vi.fn().mockReturnValueOnce(12).mockReturnValueOnce(15);
    const count = createLiveListingCount(read, () => clock, 300_000);
    expect(count()).toBe(12);
    expect(inventorySummaryForHost("matchrv.com", count)).toEqual({ status: 200, count: 12 });
    clock = 299_999;
    expect(count()).toBe(12);
    expect(read).toHaveBeenCalledTimes(1);
    clock = 300_000;
    expect(inventorySummaryForHost("www.matchrv.com", count)).toEqual({ status: 200, count: 15 });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("does not read inventory on dealer, branded or unknown hosts", () => {
    const count = vi.fn(() => 12);
    for (const host of ["dealer.matchrv.com", "tiffin.matchrv.com", "luxury.matchrv.com", "newmar.matchrv.com", "unknown.invalid", "localhost"]) {
      expect(inventorySummaryForHost(host, count)).toEqual({ status: 404, count: null });
    }
    expect(count).not.toHaveBeenCalled();
  });

  it("caches failure and uses neutral fallback until a later read succeeds", () => {
    let clock = 0;
    const warn = vi.fn();
    const read = vi.fn().mockImplementationOnce(() => { throw new Error("synthetic failure"); }).mockReturnValueOnce(2);
    const count = createLiveListingCount(read, () => clock, 100, warn);
    expect(inventorySummaryForHost("matchrv.com", count)).toEqual({ status: 200, count: null });
    expect(count()).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    clock = 100;
    expect(count()).toBe(2);
  });

  it("rejects zero, negative, fractional, nonfinite and unsafe counts", () => {
    for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(createLiveListingCount(() => value)()).toBeNull();
    }
  });
});
