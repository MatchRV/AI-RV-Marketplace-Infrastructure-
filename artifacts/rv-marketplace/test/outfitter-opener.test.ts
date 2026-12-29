import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { interpretShopInput, inventoryUrl } from "../src/lib/shop-intent";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("website Outfitter", () => {
  it("keeps internal swipe instructions, reports and guest gates out of the shopping flow", () => {
    const opener = read("../src/hooks/use-chat-session.ts");
    const page = read("../src/pages/outfitter.tsx");
    const drawer = read("../src/components/layout.tsx").split("function OutfitterFAB()")[1];
    for (const src of [opener, page, drawer]) {
      expect(src).not.toMatch(/https:\/\/matchrv\.com\/swipe|already exists|build a deck/i);
      expect(src).not.toMatch(/sign in to view|matchrv_report|href="\/match"/i);
    }
    for (const surface of [page, drawer]) expect(surface).toContain('useChatSession("shop")');
    expect(interpretShopInput("What is a fifth wheel?", undefined, true)).toBeNull();
    const filters = interpretShopInput("Show me a Holiday Rambler Class A under $250k", undefined, true);
    expect(inventoryUrl(filters!)).toBe("/shop?type=class_a&price_max=250000&q=Holiday+Rambler");
  });
});
