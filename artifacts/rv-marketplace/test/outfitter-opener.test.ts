import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { interpretShopInput, inventoryAskUrl, inventoryUrl } from "../src/lib/shop-intent";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("website Outfitter offers the existing swipe page", () => {
  it("the greeting links to inventory in both chat surfaces without implementation chatter", () => {
    const opener = read("../src/hooks/use-chat-session.ts");
    const page = read("../src/pages/outfitter.tsx");
    const floating = read("../src/components/layout.tsx");
    for (const src of [floating, page]) expect(src).toContain("<OutfitterReply");
    expect(opener).toContain("https://matchrv.com/swipe");
    expect(opener).not.toMatch(/already exists|build a deck|build one here/i);
    expect(opener).toMatch(/what kind of RV/i);
    expect(opener).toMatch(/rough price range/i);
  });

  it("routes inventory requests to editable shop filters and keeps RV questions out of the catalog", () => {
    expect(interpretShopInput("What is a fifth wheel?", undefined, true)).toBeNull();
    const filters = interpretShopInput("Show me a Holiday Rambler Class A under $250k", undefined, true);
    expect(inventoryUrl(filters!)).toBe("/shop?type=class_a&price_max=250000&q=Holiday+Rambler");
    expect(inventoryAskUrl("Show me a Holiday Rambler Class A under $250k")).toBe("/shop?type=class_a&price_max=250000&q=Holiday+Rambler");
    expect(inventoryAskUrl("Class A")).toBeNull();
    expect(inventoryAskUrl("What is a fifth wheel?")).toBeNull();
  });
});
