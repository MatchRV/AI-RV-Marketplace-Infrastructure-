import { useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";
import { useShopUrlSearch } from "@/components/luxury-filter-fields";
import { interpretShopInput } from "@/lib/shop-intent";
import { parseShopSearch, preserveAttributionParams, serializeShopSearch } from "@/lib/shop-state";
import { OUTFITTER_PROMPT_KEY } from "@/lib/site-host";
import "./discover.css";

export function Shop({ startInSwipe = false }: { startInSwipe?: boolean }) {
  const [, navigate] = useLocation();
  const search = useShopUrlSearch();
  const [prompt, setPrompt] = useState("");
  const current = parseShopSearch(search, startInSwipe ? "swipe" : "grid");

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = prompt.trim();
    if (!text) return;
    const next = interpretShopInput(text, current);
    if (!next) {
      try { sessionStorage.setItem(OUTFITTER_PROMPT_KEY, text); } catch { /* private browsing */ }
      navigate("/outfitter");
      return;
    }
    setPrompt("");
    navigate("/shop" + preserveAttributionParams(serializeShopSearch(next), search));
    window.scrollTo(0, 0);
  }

  return <Layout>
    <SEO title="Discover RVs for sale" description="Search by type, location and price, then swipe or compare dealer listings in a grid."
      canonical={startInSwipe ? "https://matchrv.com/discover" : "https://matchrv.com/shop"} />
    <div className="mrv-discovery flex-1">
      <h1 className="sr-only">Discover RVs</h1>
      <form role="search" onSubmit={submit} className="mx-auto flex max-w-3xl gap-2 px-4 pt-5">
        <input id="shop-search" type="search" required maxLength={120} aria-label="Describe the RV you want"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-3 text-base"
          placeholder="Motorhome under $250k" value={prompt} onChange={e => setPrompt(e.target.value)} />
        <button type="submit" className="rounded-xl bg-[#102d47] px-5 font-bold text-white">Search</button>
      </form>
      <ShopExplorer basePath={startInSwipe ? "/discover" : "/shop"} defaultView={startInSwipe ? "swipe" : "grid"}
        heading="Discover" subheading="" />
    </div>
  </Layout>;
}
