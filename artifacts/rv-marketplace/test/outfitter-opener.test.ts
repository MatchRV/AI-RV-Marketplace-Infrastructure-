import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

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
});
