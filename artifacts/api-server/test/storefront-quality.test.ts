import { describe, expect, it } from "vitest";
import type { CanonicalUnit } from "@workspace/agent-core";
import type { LuxuryEvaluatedEntry } from "../src/lib/luxury-eligibility";
import { coachExamples } from "../src/lib/coach-examples";
import { rotateDealers } from "../src/lib/dealer-mix";
import { renderLuxuryPage } from "../src/lib/luxury-seo";

describe("public inventory examples", () => {
  it("gives independent dealers a turn and retains every unit in its dealer's order", () => {
    const row = (id: string, dealerDomain: string) => ({ id, provenance: { dealerDomain } } as CanonicalUnit);
    const units = [row("a","chain.com"),row("b","www.chain.com"),row("c","independent.com"),row("d","local.com")];
    expect(rotateDealers(units).map(u => u.id)).toEqual(["a","c","d","b"]);
  });
  it("scopes prices by collection and never substitutes asking prices for withheld prices", () => {
    const coach = (manufacturer: string, isPriceOnRequest = false) => ({
      unit: { make: manufacturer, priceUsd: { value: 290000, source: "dealer_listing" }, provenance: {} },
      decision: { eligible: true, manufacturer, isPriceOnRequest, photos: { leadExterior: "https://example.com/rv.jpg" } }
    } as LuxuryEvaluatedEntry);
    const entries = [coach("Newmar",true), coach("Tiffin"), coach("Newmar")];
    expect(coachExamples(entries, "/newmar")).toEqual([entries[2]]);
    expect(coachExamples(entries, "/tiffin-diesel")).toEqual([entries[1]]);
    expect(coachExamples(entries, "/prevost")).toHaveLength(0);
  });
  it("replaces the default social description and explains screening without JavaScript", () => {
    const html = renderLuxuryPage('<head><meta data-rh="true" property="og:description" content="old"></head><div id="root"></div>', "luxury");
    expect(html.match(/property="og:description"/g)).toHaveLength(1);
    expect(html).toContain("What verified means here");
  });
});
