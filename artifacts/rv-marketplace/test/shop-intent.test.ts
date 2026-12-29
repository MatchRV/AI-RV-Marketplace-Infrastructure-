import { describe, expect, it } from "vitest";
import { dollars, interpretShopInput, inventoryUrl } from "../src/lib/shop-intent";
import { catalogQueryString, parseShopSearch } from "../src/lib/shop-state";

describe("guest inventory search", () => {
  it.each(["im", "I'm", "I’m"])("keeps %s out of make/model and applies the motorhome cap", (prefix) => {
    const rv = interpretShopInput(prefix + " looking for a motorhome for 250k")!;
    expect(rv).toMatchObject({ rvType: "motorhome", priceMaxUsd: 250000, priceMinUsd: null, q: "" });
    const catalog = new URLSearchParams(catalogQueryString(rv, 0, 24));
    expect(catalog.get("type")).toBe("class_a,class_b,class_c");
    expect(catalog.get("motorhomes")).toBe("1");
    expect(catalog.get("price_max")).toBe("250000");
    expect(catalog.has("q")).toBe(false);
    expect(parseShopSearch("?type=motorhome&price_max=250000&q=im").q).toBe("");
  });
  it("opens the editable filters, then keeps Holiday Rambler when given a bare budget", () => {
    const rv = interpretShopInput("I want to see a Holiday Rambler Class A", undefined, true)!;
    expect(inventoryUrl(rv)).toContain("refine=1");
    const search = interpretShopInput("$250,000", rv)!;
    const url = inventoryUrl(search);
    expect(url).toBe("/shop?type=class_a&price_max=250000&q=Holiday+Rambler");
    const params = new URLSearchParams(catalogQueryString(parseShopSearch(url.slice(5)), 0, 24));
    expect(params.get("q")).toBe("Holiday Rambler");
    expect(params.get("price_max")).toBe("250000");
    expect(params.has("price_min")).toBe(false);
    expect(params.get("type")).toBe("class_a");
  });
  it("retains model, fuel, condition, radius and ZIP in the catalog request", () => {
    const filters = interpretShopInput("I’d like to see a used Holiday Rambler Endeavor Class A diesel pusher under $250k within 30 miles of 98444")!;
    expect(filters).toMatchObject({q:"Holiday Rambler Endeavor", fuel:"diesel", rvType:"class_a", condition:"used", zip:"98444", radiusMiles:30, priceMaxUsd:250000});
    const restored = parseShopSearch(inventoryUrl(filters).slice(5));
    expect(catalogQueryString(restored, 0, 24)).toBe(catalogQueryString(filters, 0, 24));
  });
  it("respects price floors, ranges and location", () => {
    expect(interpretShopInput("Newmar over $250k")).toMatchObject({priceMinUsd:250000, priceMaxUsd:null});
    expect(interpretShopInput("Fifth wheel $40k to $65k")).toMatchObject({priceMinUsd:40000, priceMaxUsd:65000, q:""});
    expect(interpretShopInput("travel trailers under 35000 near Tacoma, WA")).toMatchObject({priceMaxUsd:35000, place:"Tacoma, WA", rvType:"travel_trailer", q:""});
    expect(dollars("250k")).toBe(250000);
  });
  it("keeps ordinary phrases out of the location and model filters", () => {
    expect(interpretShopInput("I'm interested in a Holiday Rambler Class A")).toMatchObject({q:"Holiday Rambler", place:"", rvType:"class_a"});
    expect(interpretShopInput("Tiffin with a budget of 75000")).toMatchObject({zip:"", priceMaxUsd:75000});
    expect(interpretShopInput("Show me all your Class A motorhomes for no more than $250k")).toMatchObject({q:"", priceMaxUsd:250000, priceMinUsd:null});
  });
  it("does not reuse a previous RV when the buyer names another", () => {
    const first = interpretShopInput("Class A Holiday Rambler under $250,000")!;
    expect(interpretShopInput("Class B Van", first)).toMatchObject({rvType:"class_b", q:"", priceMaxUsd:null});
    expect(interpretShopInput("used only", first)).toMatchObject({condition:"used",q:"Holiday Rambler", priceMaxUsd:250000});
    expect(interpretShopInput("2024 Jayco 28BHS")).toMatchObject({q:"2024 Jayco 28BHS"});
  });
  it("distinguishes RV questions from requests phrased as questions", () => {
    for (const text of ["What is a Class A?", "How much does a Tiffin cost?", "Tiffin vs Newmar", "Can my truck tow a fifth wheel?", "What should I look for in a used RV?"]) {
      expect(interpretShopInput(text)).toBeNull();
    }
    expect(interpretShopInput("Do you have any Holiday Ramblers?")).toMatchObject({q:"Holiday Rambler"});
    expect(interpretShopInput("Can you show me a Jayco that sleeps 6?")).toMatchObject({q:"Jayco",sleepsMin:6});
    expect(interpretShopInput("Show me RVs")).toMatchObject({q:""});
    expect(interpretShopInput("Do you have any Class A motorhomes in stock?")).toMatchObject({rvType:"class_a", place:"", q:""});
  });
});
