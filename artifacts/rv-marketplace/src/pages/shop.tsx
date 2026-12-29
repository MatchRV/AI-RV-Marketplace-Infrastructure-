import { InventoryCoverage, TypeCount } from "@/components/inventory-coverage";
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

const TYPES: Array<{
  type: "travel_trailer" | "fifth_wheel" | "class_c" | "toy_hauler" | "class_a" | "class_b" | "truck_camper" | "popup_camper";
  label: string;
  href: string;
}> = [
  { type: "travel_trailer", label: "Travel trailers", href: "/travel-trailers-for-sale" },
  { type: "fifth_wheel", label: "Fifth wheels", href: "/fifth-wheels-for-sale" },
  { type: "class_a", label: "Class A motorhomes", href: "/class-a-rvs-for-sale" },
  { type: "class_b", label: "Class B camper vans", href: "/class-b-rvs-for-sale" },
  { type: "class_c", label: "Class C motorhomes", href: "/class-c-rvs-for-sale" },
  { type: "toy_hauler", label: "Toy haulers", href: "/toy-haulers-for-sale" },
  { type: "truck_camper", label: "Truck campers", href: "/rvs-for-sale" },
  { type: "popup_camper", label: "Pop-up campers", href: "/rvs-for-sale" },
];

export function Shop({ startInSwipe = false }: { startInSwipe?: boolean }) {
  const [, navigate] = useLocation();
  const search = useShopUrlSearch();
  const [prompt, setPrompt] = useState("");
  const [showCoverage, setShowCoverage] = useState(typeof window === "undefined");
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
      <details className="mx-auto max-w-4xl p-5 text-sm" onToggle={e => setShowCoverage(e.currentTarget.open)}>
        <summary className="cursor-pointer font-semibold">Shopping tips and inventory by type</summary>
        <p className="my-4"><a href="/swipe" className="underline">Swipe to find an RV</a> or use Grid to compare up to four listings. <a className="underline" href="/rvs">Browse by state</a>.</p>
        {showCoverage && <>
          <InventoryCoverage />
          <ul className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
            {TYPES.map(({type,label}) => <li key={type}><a className="underline" href={"/shop?type=" + type}>{label}</a> <TypeCount type={type} /></li>)}
          </ul>
        </>}
      </details>
    </div>
  </Layout>;
}
