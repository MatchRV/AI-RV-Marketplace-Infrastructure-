import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DETAIL_MODAL_MIN_WIDTH, detailModalFitsDesktop } from "../src/components/swipe/detail-sheet";

describe("desktop details modal", () => {
  it("uses the centered modal from 1024px and keeps the phone sheet below that", () => {
    expect(DETAIL_MODAL_MIN_WIDTH).toBe(1024);
    expect(detailModalFitsDesktop(390)).toBe(false);
    expect(detailModalFitsDesktop(1023)).toBe(false);
    expect(detailModalFitsDesktop(1024)).toBe(true);
    expect(detailModalFitsDesktop(1440)).toBe(true);
  });

  it("keeps Clerk sign-in heading and subtext on the light theme colors", () => {
    const source = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
    expect(source).toContain('colorForeground: "#EAF2F5"');
    expect(source).toContain('colorMutedForeground: "#A3B5C1"');
    expect(source).toContain('headerTitle: { color: "#EAF2F5" }');
    expect(source).toContain('headerSubtitle: { color: "#A3B5C1" }');
  });
});
