import { describe, expect, it } from "vitest";
import { knownSleeps } from "../src/lib/known-sleeps";

describe("knownSleeps", () => {
  it("keeps unknown sleeps unknown instead of defaulting to 2", () => {
    expect(knownSleeps(null)).toBeNull();
    expect(knownSleeps(undefined)).toBeNull();
    expect(knownSleeps(0)).toBeNull();
  });
  it("keeps a published sleeps value, including a real 2", () => {
    expect(knownSleeps(2)).toBe(2);
    expect(knownSleeps("6")).toBe(6);
  });
});
