import { describe, expect, it } from "vitest";
import { luxuryMakeScope } from "../src/lib/luxury-scope";
import { renderLuxuryPage } from "../src/lib/luxury-seo";
import { coreUrlsFor } from "../src/lib/sitemap-core-urls";

describe("Tiffin & Newmar shopping experience", () => {
  it("allows the fixed two-brand scope only", () => {
    expect(luxuryMakeScope("Tiffin,Newmar")).toEqual(["Tiffin", "Newmar"]);
    for (const make of ["Tiffin", "Newmar", "Tiffin,Jayco", "Newmar,Tiffin", ""]) expect(luxuryMakeScope(make)).toBeUndefined();
  });
  it("serves independent SEO with direct inventory and editorial links", () => {
    const html = renderLuxuryPage('<html><head><title>Old</title><link rel="canonical" href="https://matchrv.com/"></head><body><div id="root"></div></body></html>');
    expect(html).toContain('href="https://matchrv.com/luxury"');
    expect(html).toContain('href="/luxury?make=Tiffin"');
    expect(html).toContain('href="/luxury?make=Newmar"');
    expect(html).toContain('href="/luxury?view=swipe"');
    expect(html).toContain("not affiliated with either manufacturer");
    expect(html).not.toContain("<title>Old</title>");
    expect(coreUrlsFor("consumer")).toContain("https://matchrv.com/luxury");
    expect(coreUrlsFor("dealer")).not.toContain("https://matchrv.com/luxury");
    expect(coreUrlsFor("tiffin")).not.toContain("https://matchrv.com/luxury");
  });
});
