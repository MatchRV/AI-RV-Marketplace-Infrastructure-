import { expect, it, vi } from "vitest";
import type { CanonicalUnit } from "@workspace/agent-core";
import { comparison, guides } from "./shopper-comparison";
import { sanitizeProductEvent } from "../services/product-analytics";

vi.mock("./unit-insights", () => ({ advertisablePrice: (u: CanonicalUnit) => u.priceUsd?.value }));
vi.mock("./listing-seo", () => ({ listingCanonicalUrl: (id: string) => "/listing/" + id }));
vi.mock("@workspace/agent-core", async (original) => ({
  ...await original<typeof import("@workspace/agent-core")>(), publicListingId: (id: string) => id,
}));

it("keeps coarse referral signals without raw queries or unknown domains", () => {
  const e = {event:"website_entry", source:"website", path:"/listing/test?email=secret", ref_domain:"chatgpt.com", utm_source:"chatgpt"};
  expect(sanitizeProductEvent(e)).toMatchObject({$current_url:"https://matchrv.com/listing", $referring_domain:"chatgpt.com", utm_source:"chatgpt"});
  expect(JSON.stringify(sanitizeProductEvent({...e,ref_domain:"chatgpt.com.secret",utm_source:"secret"}))).not.toContain("secret");
});

it("renders local comparisons with screened prices and excludes thin pages from indexing", () => {
  const units = [10000,15000,20000].map((value,i) => ({
    id:"rv"+i,title:"<script>test</script>",priceUsd:{value},rvType:"travel_trailer",
    images:[],dealer:{state:"WA",city:"Tacoma",name:"Example"}
  })) as unknown as CanonicalUnit[];
  const html = comparison(units,"tacoma-wa",new URLSearchParams("id=rv0&id=rv1"));
  expect(html).toContain("Side by side");
  expect(html).toContain("$15,000");
  expect(html).not.toContain("<script>test");
  expect(comparison(units,"kent-wa",new URLSearchParams())).toContain("noindex");
  expect(comparison(units,"unknown",new URLSearchParams())).toBeNull();
  expect(new Set(guides.map(g=>g.slug)).size).toBe(28);
});

it("puts both makes on page one and keeps one-sided comparisons out of search", () => {
  const units = Array.from({length:30},(_,i)=>({
    id:"unit"+i, title:i===29?"Dutch Star":"Phaeton", make:i===29?"Newmar":"Tiffin Motorhomes",
    priceUsd:{value:100000+i}, rvType:"class_a", images:[], dealer:{state:"WA",name:"Dealer"}
  })) as unknown as CanonicalUnit[];
  const render = (slug:string, data=units) => comparison(data,slug,new URLSearchParams());
  expect(render("tiffin-vs-newmar")).toContain("Dutch Star");
  expect(render("tiffin-vs-newmar")).toContain("Phaeton");
  expect(render("tiffin")).not.toContain("Dutch Star");
  expect(render("tiffin-vs-newmar",units.slice(0,29))).toContain("noindex");
  expect(render("tiffin")).toContain("application/ld+json");
});
