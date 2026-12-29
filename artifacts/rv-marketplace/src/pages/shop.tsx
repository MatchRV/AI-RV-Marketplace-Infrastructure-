import { FormEvent, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { InventoryCoverage, TypeCount } from "@/components/inventory-coverage";
import { ShopExplorer } from "@/components/shop-explorer";
import { interpretShopInput, inventoryUrl } from "@/lib/shop-intent";
import { OUTFITTER_PROMPT_KEY } from "@/lib/site-host";
import { ArrowRight, GitCompare, MapPin, MessageCircle, Scale, Search, Sparkles } from "lucide-react";

interface HubStateSummary {
  code: string;
  name: string;
  slug: string;
  url: string;
  units: number;
  dealers: number;
}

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

const BUDGETS = [20000, 35000, 50000, 75000, 100000];

export function Shop() {
  const [, navigate] = useLocation();
  const [prompt, setPrompt] = useState("");
  const [place, setPlace] = useState("");
  const [stateHubs, setStateHubs] = useState<HubStateSummary[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search).get("q")?.trim();
    if (q) setPrompt(q);

    let cancelled = false;
    fetch("/api/hubs/summary")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.states)) {
          setStateHubs(data.states.slice(0, 16));
        }
      })
      .catch(() => {
        /* hub summary is additive */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function askOutfitter(event: FormEvent) {
    event.preventDefault();
    const text = prompt.trim();
    const filters = text ? interpretShopInput(text) : null;
    if (filters) {
      navigate(inventoryUrl(filters));
      return;
    }
    if (text) {
      try {
        sessionStorage.setItem(OUTFITTER_PROMPT_KEY, text);
      } catch {
        /* private mode */
      }
    }
    navigate("/outfitter");
  }

  function shopPlace(event: FormEvent) {
    event.preventDefault();
    const value = place.trim();
    if (!value) {
      navigate("/shop");
    } else if (/^\d{5}$/.test(value)) {
      navigate(`/shop?zip=${encodeURIComponent(value)}`);
    } else {
      navigate(`/shop?place=${encodeURIComponent(value)}`);
    }
    if (typeof document !== "undefined") {
      document.getElementById("shop-explorer")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <Layout>
      <SEO
        title="Shop RVs — Search, Compare, and Ask the Dealer"
        description="Search MatchRV inventory in your own words. Browse by type, state, location, and budget, then compare RVs and ask the dealer if one is still available."
        canonical="https://matchrv.com/shop"
      />
      <section className="mrv-app-glow text-[#EAF2F5] px-4 py-16 sm:py-24 border-b border-white/10">
        <div className="max-w-3xl mx-auto">
          <p className="font-app-mono text-[#2DE2D2] text-xs font-bold uppercase tracking-widest mb-4">Shop RVs</p>
          <h1 className="font-app-display font-extrabold text-4xl sm:text-6xl tracking-tight mb-4">
            Find an RV in your own words.
          </h1>
          <p className="text-[#A3B5C1] text-lg mb-8 leading-relaxed">
            Tell MatchRV who is traveling, what you tow, and what you want to spend. Then compare real dealer inventory
            and ask the dealer about the one you like.
          </p>
          <form onSubmit={askOutfitter} className="flex flex-col sm:flex-row gap-3">
            <label className="sr-only" htmlFor="shop-search">
              Describe the RV you want
            </label>
            <input
              id="shop-search"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Bunkhouse trailer under $40,000"
              className="flex-1 rounded-2xl bg-[#07131D] border border-white/15 px-4 py-4 text-[#EAF2F5] placeholder:text-[#A3B5C1]/50 outline-none focus:border-[#2DE2D2]"
            />
            <button
              type="submit"
              className="rounded-2xl bg-[#2DE2D2] text-[#040B12] font-bold px-6 py-4 inline-flex items-center justify-center gap-2 hover:brightness-110 transition-all"
            >
              <Search className="w-5 h-5" /> Search
            </button>
          </form>
          <div className="mt-8 shop-coverage">
            <InventoryCoverage />
          </div>
        </div>
      </section>

      <ShopExplorer basePath="/shop" defaultView="grid" sectionId="shop-explorer" />

      <section className="bg-[#07131D] text-[#EAF2F5] px-4 py-16 border-b border-white/10" aria-labelledby="type-title">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <h2 id="type-title" className="font-app-display font-extrabold text-3xl text-[#EAF2F5]">
              Browse by type
            </h2>
            <a href="/rvs" className="text-sm font-bold text-[#2DE2D2] hover:text-[#8FF5EA] inline-flex items-center gap-1.5">
              Browse all states <ArrowRight className="w-4 h-4" />
            </a>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {TYPES.map((item) => (
              <li key={item.type}>
                <Link
                  href={item.href}
                  className="block rounded-2xl bg-[#0A1A27] border border-white/10 p-5 hover:border-[#2DE2D2]/50 transition-colors"
                >
                  <h3 className="font-app-display font-bold text-[#EAF2F5]">{item.label}</h3>
                  <p className="font-app-mono text-xs text-[#8FF5EA] mt-2">
                    <TypeCount type={item.type} /> listed
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="px-4 py-16 bg-[#040B12] text-[#EAF2F5] border-b border-white/10" aria-labelledby="budget-title">
        <div className="max-w-6xl mx-auto">
          <h2 id="budget-title" className="font-app-display font-extrabold text-3xl text-[#EAF2F5] mb-3">
            Shop by budget
          </h2>
          <p className="text-[#A3B5C1] mb-6">
            Open the swipe deck at a price ceiling, or explore state budget pages in the state directory. Confirm final pricing with the dealership.
          </p>
          <div className="flex flex-wrap gap-3">
            {BUDGETS.map((amount) => (
              <Link
                key={amount}
                href={`/shop?price_max=${amount}`}
                onClick={() => {
                  if (typeof document !== "undefined") {
                    document.getElementById("shop-explorer")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }
                }}
                className="rounded-full border border-white/15 bg-[#07131D] px-4 py-2 font-bold text-sm text-[#EAF2F5] hover:border-[#2DE2D2] hover:text-[#2DE2D2] transition-colors"
              >
                Under ${amount.toLocaleString("en-US")}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 py-16 bg-[#07131D] text-[#EAF2F5] border-b border-white/10" aria-labelledby="place-title">
        <div className="max-w-6xl mx-auto">
          <div className="max-w-3xl mb-8">
            <h2 id="place-title" className="font-app-display font-extrabold text-3xl text-[#EAF2F5] mb-3">
              Shop by location or state
            </h2>
            <p className="text-[#A3B5C1] mb-6">
              Start from a city, state, or ZIP — or jump straight into a crawlable state inventory hub.
            </p>
            <form onSubmit={shopPlace} className="flex flex-col sm:flex-row gap-3">
              <label className="sr-only" htmlFor="shop-place">
                City, state, or ZIP
              </label>
              <input
                id="shop-place"
                value={place}
                onChange={(event) => setPlace(event.target.value)}
                placeholder="Austin, TX or 78701"
                className="flex-1 rounded-xl bg-[#040B12] border border-white/15 px-4 py-3 text-[#EAF2F5] placeholder:text-[#A3B5C1]/50 outline-none focus:border-[#2DE2D2]"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold px-5 py-3 inline-flex items-center justify-center gap-2 hover:brightness-110 transition-all"
              >
                <MapPin className="w-4 h-4" /> See RVs
              </button>
            </form>
          </div>

          {stateHubs.length > 0 && (
            <div>
              <p className="font-app-mono text-xs uppercase tracking-wider text-[#2DE2D2] mb-3">
                Active state inventory hubs
              </p>
              <div className="flex flex-wrap gap-2.5">
                {stateHubs.map((st) => (
                  <a
                    key={st.code}
                    href={st.url}
                    className="rounded-full bg-[#0A1A27] border border-white/10 px-3.5 py-1.5 text-xs font-semibold text-[#EAF2F5] hover:border-[#2DE2D2]/60 hover:text-[#2DE2D2] transition-colors"
                  >
                    {st.name} <span className="text-[#A3B5C1] font-app-mono">({st.units.toLocaleString("en-US")})</span>
                  </a>
                ))}
                <a
                  href="/rvs"
                  className="rounded-full bg-[#04211F] border border-[#086A63] px-3.5 py-1.5 text-xs font-bold text-[#8FF5EA] hover:border-[#2DE2D2]"
                >
                  All states →
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="px-4 py-16 bg-[#040B12] text-[#EAF2F5] border-b border-white/10" id="swipe" aria-labelledby="swipe-title">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <p className="font-app-mono text-[#2DE2D2] text-xs font-bold uppercase tracking-widest mb-3">
              Already know the type?
            </p>
            <h2 id="swipe-title" className="font-app-display font-extrabold text-4xl text-[#EAF2F5] mb-4">
              Swipe to find your RV.
            </h2>
            <p className="text-[#A3B5C1] text-lg mb-6">
              Pass or save one RV at a time, then compare the ones you kept side by side.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Link
                href="/swipe"
                className="rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold px-6 py-3 inline-flex items-center justify-center gap-2 hover:brightness-110 transition-all"
              >
                Start swiping <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/match"
                className="rounded-xl border border-white/15 bg-[#07131D] text-[#EAF2F5] font-bold px-6 py-3 inline-flex items-center justify-center hover:border-[#2DE2D2]/50 transition-colors"
              >
                Help me choose instead
              </Link>
            </div>
          </div>
          <ul className="grid grid-cols-2 gap-3 text-sm text-[#EAF2F5]">
            <li className="rounded-2xl bg-[#07131D] p-5 border border-white/10">
              <strong className="font-app-display block mb-1">Travel trailers</strong>
              <span className="font-app-mono text-xs text-[#8FF5EA]">
                <TypeCount type="travel_trailer" /> in inventory
              </span>
            </li>
            <li className="rounded-2xl bg-[#07131D] p-5 border border-white/10">
              <strong className="font-app-display block mb-1">Pop-up campers</strong>
              <span className="font-app-mono text-xs text-[#8FF5EA]">
                <TypeCount type="popup_camper" /> in inventory
              </span>
            </li>
          </ul>
        </div>
      </section>

      <section className="px-4 py-16 bg-[#07131D] text-[#EAF2F5]" aria-labelledby="tools-title">
        <div className="max-w-6xl mx-auto">
          <h2 id="tools-title" className="font-app-display font-extrabold text-3xl text-[#EAF2F5] mb-8">
            Compare, tow-check, then ask the dealer
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Link href="/outfitter" className="rounded-2xl bg-[#0A1A27] border border-white/10 p-5 hover:border-[#2DE2D2]/50 transition-colors">
              <Sparkles className="w-5 h-5 text-[#2DE2D2] mb-3" />
              <h3 className="font-app-display font-bold text-[#EAF2F5]">AI Outfitter</h3>
              <p className="text-sm text-[#A3B5C1] mt-2">A short conversation that narrows the search.</p>
            </Link>
            <Link href="/match" className="rounded-2xl bg-[#0A1A27] border border-white/10 p-5 hover:border-[#2DE2D2]/50 transition-colors">
              <Scale className="w-5 h-5 text-[#2DE2D2] mb-3" />
              <h3 className="font-app-display font-bold text-[#EAF2F5]">Match Report</h3>
              <p className="text-sm text-[#A3B5C1] mt-2">Three RVs, with the tradeoffs written down.</p>
            </Link>
            <Link href="/swipe" className="rounded-2xl bg-[#0A1A27] border border-white/10 p-5 hover:border-[#2DE2D2]/50 transition-colors">
              <GitCompare className="w-5 h-5 text-[#2DE2D2] mb-3" />
              <h3 className="font-app-display font-bold text-[#EAF2F5]">Side by side</h3>
              <p className="text-sm text-[#A3B5C1] mt-2">Compare the RVs you saved in the deck.</p>
            </Link>
            <Link href="/tow-guide" className="rounded-2xl bg-[#0A1A27] border border-white/10 p-5 hover:border-[#2DE2D2]/50 transition-colors">
              <MessageCircle className="w-5 h-5 text-[#2DE2D2] mb-3" />
              <h3 className="font-app-display font-bold text-[#EAF2F5]">Tow check</h3>
              <p className="text-sm text-[#A3B5C1] mt-2">See whether a tow vehicle fits before you inquire.</p>
            </Link>
          </div>
        </div>
      </section>
    </Layout>
  );
}
