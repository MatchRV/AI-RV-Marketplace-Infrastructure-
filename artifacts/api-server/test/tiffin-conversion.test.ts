import { describe, expect, it } from "vitest";
import { guideHtml, guidePath, guideUrls } from "../src/lib/tiffin-guides";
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
