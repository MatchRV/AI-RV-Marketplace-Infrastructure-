import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Layers, LayoutGrid } from "lucide-react";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";
import { tiffinBasePath } from "@/lib/site-host";

const BASE = import.meta.env.BASE_URL || "/";

const TIFFIN_SERIES = [
  "Allegro",
  "Allegro Open Road",
  "Allegro Bus",
  "Allegro RED",
  "Allegro Breeze",
  "Allegro Bay",
  "Phaeton",
  "Zephyr",
  "Wayfarer",
  "Byway",
  "GH1",
  "GH2",
  "GT1",
  "GT2",
];

interface TiffinSummary {
  total: number;
  newCount: number;
  usedCount: number;
  series: Array<{ name: string; count: number }>;
}

export const TIFFIN_TITLE = "Tiffin motorhomes for sale";
export const TIFFIN_DESCRIPTION =
  "Swipe or browse live Tiffin motorhome dealer listings on MatchRV. Filter by series, new or used, price, year, length, and location. MatchRV is independent and is not affiliated with Tiffin.";

export function Tiffin() {
  const [summary, setSummary] = useState<TiffinSummary | null>(null);
  const [countError, setCountError] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    fetch(`${BASE}api/swipe/tiffin`)
      .then(async (res) => {
        if (!res.ok) throw new Error("count");
        return (await res.json()) as TiffinSummary;
      })
      .then((data) => {
        if (!cancelled && typeof data.total === "number") setSummary(data);
      })
      .catch(() => {
        if (!cancelled) setCountError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const seriesOptions = summary?.series?.length
    ? summary.series.map((row) => row.name)
    : TIFFIN_SERIES;
  const basePath = tiffinBasePath();
  const swipeHref = basePath === "/" ? "/?view=swipe" : "/tiffin?view=swipe";

  const countLabel =
    summary != null
      ? `${summary.total.toLocaleString("en-US")} Tiffin motorhomes from dealer listings`
      : countError
        ? "Live Tiffin count is unavailable right now"
        : "Counting live Tiffin dealer listings…";

  return (
    <Layout>
      <SEO
        title={TIFFIN_TITLE}
        description={TIFFIN_DESCRIPTION}
        canonical="https://tiffin.matchrv.com/"
        ogImage="/home-assets/hero-night.webp"
      />

      <section className="mrv-app-glow text-[#EAF2F5] px-4 py-16 sm:py-24 border-b border-white/10">
        <div className="max-w-3xl mx-auto">
          <p className="font-app-mono text-[#2DE2D2] text-xs font-bold uppercase tracking-widest mb-4">
            MatchRV · Independent buyer guide
          </p>
          <h1 className="font-app-display font-extrabold text-4xl sm:text-6xl tracking-tight mb-4">
            Find your perfect Tiffin.
          </h1>
          <p className="text-[#A3B5C1] text-lg mb-8 leading-relaxed">
            Compare Tiffin motorhomes by price, length and location. Browse and ask a dealer for availability without signing in.
          </p>
          <p
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#04211F] border border-[#086A63] text-[#8FF5EA] font-app-mono text-xs uppercase tracking-wider"
            data-testid="tiffin-live-count"
          >
            <span className="w-2 h-2 bg-[#2DE2D2] rounded-full animate-pulse" />
            {countLabel}
          </p>
          <p className="mt-4 text-sm text-[#A3B5C1] max-w-2xl">
            MatchRV is an independent shopping site. This page is not sponsored or endorsed by Tiffin.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#finder" className="rounded-xl bg-white text-[#040B12] font-bold px-6 py-3">Find my Tiffin</a>
            <Link
              href={swipeHref}
              onClick={() => {
                if (typeof document !== "undefined") {
                  document.getElementById("tiffin-explorer")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }
              }}
              className="rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold px-6 py-3 inline-flex items-center justify-center gap-2 hover:brightness-110 transition-all"
            >
              <Layers className="w-4 h-4" /> Start swiping
            </Link>
            <Link
              href={basePath}
              onClick={() => {
                if (typeof document !== "undefined") {
                  document.getElementById("tiffin-explorer")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }
              }}
              className="rounded-xl border border-white/15 bg-[#07131D] text-[#EAF2F5] font-bold px-6 py-3 inline-flex items-center justify-center gap-2 hover:border-[#2DE2D2]/50 transition-colors"
            >
              <LayoutGrid className="w-4 h-4" /> Browse all listings
            </Link>
          </div>
        </div>
      </section>

      <section id="finder" className="bg-[#07131D] text-white p-6 scroll-mt-20">
        <div className="max-w-3xl mx-auto">
          <h2 className="font-bold text-2xl">Which coaches fit your plans?</h2>
          <p className="my-2 text-sm">Choose what matters. Leave any field open to see more options.</p>
          <form action={basePath+"#tiffin-explorer"} method="get" className="grid sm:grid-cols-3 gap-4 my-5 [&_input]:block [&_select]:block [&_input]:w-full [&_select]:w-full [&_input]:rounded-lg [&_select]:rounded-lg [&_input]:p-3 [&_select]:p-3 [&_input]:bg-white [&_select]:bg-white [&_input]:text-black [&_select]:text-black">
            <label>Series<select name="series"><option value="">All series</option>{seriesOptions.map(s=><option key={s}>{s}</option>)}</select></label>
            <label>Maximum price ($)<input type="number" min="1" name="price_max" placeholder="Any budget"/></label>
            <label>Condition<select name="condition"><option value="">New or used</option><option value="used">Used</option><option value="new">New</option></select></label>
            <label>Maximum length (ft)<input type="number" min="1" name="length_max"/></label>
            <label>Sleeps at least<input type="number" min="1" name="sleeps_min"/></label>
            <label>Near ZIP code<input inputMode="numeric" name="zip" pattern="[0-9]{5}" placeholder="Optional"/></label>
            <button className="rounded-xl bg-[#2DE2D2] text-black font-bold p-3">See matching coaches</button>
          </form>
          <nav className="flex gap-4 flex-wrap text-[#8FF5EA] underline">
            <a href="/models">Browse models</a><a href="/under-150k">Under $150,000</a><a href="/used">Pre-owned</a><a href="/compare/tiffin-vs-newmar">Tiffin vs. Newmar</a><a href="https://matchrv.com/luxury">Shop both brands</a><a href="https://luxury.matchrv.com/tiffin/allegro-hd-32-ud">Allegro HD 32 UD</a><a href="#wanted">Request a search</a>
          </nav>
        </div>
      </section>
      <ShopExplorer
        basePath={basePath}
        defaultView="grid"
        sectionId="tiffin-explorer"
        heading="Shop Tiffin motorhomes"
        subheading="Compare your favorites or ask a dealer about a specific coach. Switch views without losing your filters."
        lockedMake="Tiffin"
        seriesOptions={seriesOptions}
        hideTypeFilter
      />
      <Wanted />
    </Layout>
  );
}

function Wanted() {
  const [state,setState] = useState("idle");
  const fromComparison = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("wanted") === "compare";
  return <section id="wanted" className="bg-[#07131D] text-white p-8 scroll-mt-20">
    <div className="max-w-xl mx-auto">
      <h2 className="text-2xl font-bold">{fromComparison ? "Can't find the Tiffin or Newmar you want?" : "Can't find your Tiffin?"}</h2>
      <p className="my-3">Ask the MatchRV team to look for a coach. Include your preferred {fromComparison ? "make, model, " : ""}model year, floorplan, location, budget, towing needs and timing.</p>
      {state==="done" ? <p role="status">Request received by MatchRV. No dealer has been contacted.</p> :
      <form className="grid gap-4" onSubmit={async e=>{
        e.preventDefault();
        if(state==="sending") return;
        const data = new FormData(e.currentTarget);
        setState("sending");
        try {
          const result=await fetch("/api/contact",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
            name:data.get("name"),email:data.get("email"),subject:fromComparison?"Tiffin/Newmar comparison wanted search":"Tiffin wanted search",mrv_hp:data.get("mrv_hp"),
            message:(fromComparison?"Requested email follow-up from MatchRV about a Tiffin or Newmar search. ":"Requested email follow-up from MatchRV about this Tiffin search. ")+data.get("needs")
          })});
          if(!result.ok || !(await result.json()).ok) throw Error();
          setState("done");
        } catch {setState("error");}
      }}>
        <input name="mrv_hp" hidden tabIndex={-1} autoComplete="off"/>
        <label>Name<input required name="name" autoComplete="name" maxLength={120} className="block w-full bg-white text-black rounded p-3"/></label>
        <label>Email<input required type="email" name="email" autoComplete="email" maxLength={180} className="block w-full bg-white text-black rounded p-3"/></label>
        <label>What are you looking for?<textarea required name="needs" maxLength={1800} className="block w-full bg-white text-black rounded p-3"/></label>
        <label><input required type="checkbox"/> MatchRV may email me about this search.</label>
        <button disabled={state==="sending"} className="bg-[#2DE2D2] text-black font-bold rounded p-3">{state==="sending"?"Sending…":"Request a search"}</button>
        {state==="error" && <p role="alert">We couldn't confirm your request. Please try again.</p>}
      </form>}
    </div>
  </section>;
}
