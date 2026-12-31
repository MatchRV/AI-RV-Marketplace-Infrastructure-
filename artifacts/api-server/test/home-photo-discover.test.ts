import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../home/index.html", import.meta.url), "utf8");
describe("photo-first consumer home", () => {
  it("links every category to the matching grid with one-time refinement", () => {
    const types = ["travel_trailer", "fifth_wheel", "class_a", "class_c", "class_b", "truck_camper", "toy_hauler", "popup_camper"];
    for (const type of types) {
      expect(html).toContain(`href="/shop?type=${type}&amp;refine=1" data-cta="rv_type_select" data-rv-type="${type}"`);
    }
    expect(html.match(/class="rv-tile"/g)).toHaveLength(types.length);
    expect(html).toContain('href="/outfitter" data-cta="ask_ai"');
    expect(html).not.toContain('aria-label="Choose your RV filters"');
  });
  it("records taps immediately, honors privacy, and keeps local campaign context", () => {
    expect(html).toContain('document.addEventListener("click"');
    expect(html).not.toContain("requestIdleCallback");
    expect(html).toContain("navigator.globalPrivacyControl");
    expect(html).toContain("mrv_privacy_optout");
    expect(html).toContain('body.rv_type = rvType');
    expect(html).toContain('url.searchParams.set("zip", zip)');
    expect(html).toContain('url.searchParams.set("condition", condition)');
    expect(html).toContain("keepalive: true");
  });
});
