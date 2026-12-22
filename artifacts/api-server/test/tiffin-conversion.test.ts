import { describe, expect, it } from "vitest";
import { guideHtml, guidePath, guideUrls, matchesGuideModel } from "../src/lib/tiffin-guides";
import { buildInquiryOutcomeEvent, sanitizeProductEvent } from "../src/services/product-analytics";

describe("Tiffin discovery and attribution", () => {
  it("serves only recognized shopper guides", () => {
    expect(guidePath("/compare/tiffin-vs-newmar/")).toBe("/compare/tiffin-vs-newmar");
    expect(guidePath("/listing/vin:123")).toBeNull();
    expect(guidePath("/account")).toBeNull();
    expect(guidePath("/")).toBeNull();
    expect(guideUrls()).toContain("https://tiffin.matchrv.com/models");
    expect(guideHtml("/models")).toContain("https://tiffin.matchrv.com/listing/");
    expect(guideHtml("/compare/tiffin-vs-newmar")).toContain("Dutch Star");
  });
  it("shows all five editorial comparisons with dated examples, neutral CTAs and primary sources", () => {
    const html=guideHtml("/compare/tiffin-vs-newmar");
    for(const anchor of ["allegro-bus-vs-dutch-star","phaeton-vs-ventana","open-road-vs-bay-star","allegro-red-vs-kountry-star","zephyr-vs-king-aire"]) {
      expect(html).toContain('id="'+anchor+'"');
    }
    expect(html).toContain("2023 Kountry Star 3426");
    expect(html).toContain("2025 Northern Star 3418");
    expect(html).toContain("2025 Dutch Star 4081");
    expect(html).toContain("Manufacturer sources");
    expect(html).toContain("Frequently asked questions");
    expect(html).toContain('href="/newmar/dutch-star"');
    expect(html).toContain('href="/?wanted=compare#wanted"');
    expect(html).not.toContain('content="noindex,follow"');
  });
  it("recognizes exact model guides without grouping separate product lines", () => {
    const bay={brand:"Newmar" as const,series:"Bay Star",path:"/newmar/bay-star"};
    const red={brand:"Tiffin" as const,series:"Allegro RED",path:"/allegro-red"};
    const open={brand:"Tiffin" as const,series:"Allegro Open Road",path:"/open-road-allegro"};
    expect(guidePath("/newmar/dutch-star/")).toBe("/newmar/dutch-star");
    expect(guidePath("/newmar/northern-star")).toBe("/newmar/northern-star");
    expect(guidePath("/newmar/unknown")).toBeNull();
    expect(matchesGuideModel("Newmar",null,"Bay Star 3423",bay)).toBe(true);
    expect(matchesGuideModel("Tiffin",null,"Bay Star 3423",bay)).toBe(false);
    expect(matchesGuideModel("Newmar","Bay Star","Bay Star Sport 2813",bay)).toBe(false);
    expect(matchesGuideModel("Tiffin","Allegro RED 360","33 AA",red)).toBe(true);
    expect(matchesGuideModel("Tiffin","Allegro RED","Allegro RED 340 33 AL",red)).toBe(false);
    expect(matchesGuideModel("Tiffin",null,"Open Road Allegro 34 PA",open)).toBe(true);
  });
  it("does not let browser payloads supply the host", () => {
    const event = sanitizeProductEvent({event:"website_page_view",source:"website",path:"/",source_host:"tiffin.matchrv.com"});
    expect(event).toBeTruthy();
    expect(event).not.toHaveProperty("source_host");
  });
  it("keeps queued, replayed and delivered results separate", () => {
    const base = { source:"website" as const, channel:"email", status:"queued_for_matchrv", duplicate:false, dryRun:false, siteHost:"tiffin.matchrv.com" };
    expect(buildInquiryOutcomeEvent(base)).toMatchObject({source_host:base.siteHost,counts_as_queued:true,counts_as_delivered:false});
    expect(buildInquiryOutcomeEvent({...base,duplicate:true})).toMatchObject({counts_as_submitted:false});
    expect(buildInquiryOutcomeEvent({...base,status:"delivered"})).toMatchObject({counts_as_delivered:true});
    expect(buildInquiryOutcomeEvent({...base,siteHost:"untrusted.example"})).not.toHaveProperty("source_host");
  });
});
