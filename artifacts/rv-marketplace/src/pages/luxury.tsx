import { useEffect, useState } from "react";
import { ArrowRight, Layers, LayoutGrid, Scale } from "lucide-react";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";

const BASE = import.meta.env.BASE_URL || "/";
const BRANDS = ["Tiffin", "Newmar"] as const;
const BOTH = "Tiffin,Newmar";
const GUIDE = "https://tiffin.matchrv.com/compare/tiffin-vs-newmar";
const SERIES = [
  "Allegro Open Road", "Allegro Breeze", "Allegro RED", "Phaeton", "Allegro Bus", "Zephyr", "Wayfarer", "Byway", "Allegro Bay",
  "Bay Star", "Bay Star Sport", "Canyon Star", "Kountry Star", "Northern Star", "Ventana", "Dutch Star", "New Aire", "Mountain Aire", "London Aire", "Essex", "King Aire", "Super Star", "Supreme Aire", "Grand Star",
];
const DESCRIPTION = "Shop Tiffin and Newmar motorhomes side by side. Browse live dealer inventory, compare model years and floorplans, and request help finding your next coach. Independent MatchRV shopping experience.";
type Brand = typeof BRANDS[number];
type Summary = { total: number; photo?: string; title?: string };
const BRAND_COPY: Record<Brand, string> = {
  Tiffin: "Explore the Allegro family, Phaeton, Allegro Bus, Zephyr and more.",
  Newmar: "Explore Bay Star, Ventana, Dutch Star, New Aire, Mountain Aire and more.",
};

export function Luxury() {
  const [summaries, setSummaries] = useState<Partial<Record<Brand, Summary>>>({});
  useEffect(() => {
    const controller = new AbortController();
    for (const make of BRANDS) {
      fetch(`${BASE}api/swipe/catalog?make=${make}&motorhomes=1&limit=1`, { signal: controller.signal })
        .then(async res => {
          if (!res.ok) throw Error("catalog");
          const data = await res.json();
          if (typeof data.total !== "number") throw Error("count");
          const item = data.items?.[0];
          return { total: data.total, photo: item?.photo, title: item?.title };
        })
        .then(data => setSummaries(previous => ({ ...previous, [make]: data })))
        .catch(() => { /* Never display invented counts or images. */ });
    }
    return () => controller.abort();
  }, []);

  return <Layout>
    <SEO title="Tiffin & Newmar motorhomes for sale" description={DESCRIPTION} canonical="https://matchrv.com/luxury" ogImage="/home-assets/hero-night.webp" />
    <main className="bg-[#08131b] text-[#F4EFE6]">
      <section className="relative isolate overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 -z-10 bg-cover bg-center" style={{backgroundImage:`linear-gradient(90deg,rgba(4,11,18,.97),rgba(4,11,18,.78) 50%,rgba(4,11,18,.42)),url('${BASE}home-assets/hero-night.webp')`}} />
        <div className="mx-auto max-w-6xl px-5 py-16 sm:py-24">
          <p className="text-xs tracking-[.24em] uppercase text-[#D7BB84] font-semibold mb-6">MatchRV Luxury</p>
          <h1 className="max-w-3xl font-app-display text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight">Two exceptional brands.<br /><span className="text-[#D7BB84]">One smarter search.</span></h1>
          <p className="max-w-xl mt-6 text-lg leading-relaxed text-[#C2CCD0]">Discover Tiffin and Newmar motorhomes. Compare real choices by model year, budget, floorplan and location — without visiting dozens of dealer websites.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/luxury#luxury-explorer" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D7BB84] text-[#08131b] font-bold"><LayoutGrid className="w-4 h-4" /> Shop both brands</a>
            <a href="/luxury?view=swipe#luxury-explorer" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-white/25 font-bold"><Layers className="w-4 h-4" /> Swipe coaches</a>
            <a href={GUIDE} className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-white/25 font-bold"><Scale className="w-4 h-4" /> Compare brands</a>
          </div>
          <p className="mt-6 text-sm text-[#C2CCD0]">Independent marketplace. No manufacturer sponsorship or endorsement. Browse and contact dealers without signing in.</p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-12 sm:py-16">
        <h2 className="font-app-display text-3xl font-bold mb-6">Explore the brands</h2>
        <div className="grid sm:grid-cols-2 gap-5">
          {BRANDS.map(make => {
            const summary = summaries[make];
            return <article key={make} className="rounded-2xl overflow-hidden bg-[#101e28] border border-white/10 flex flex-col">
              {summary?.photo ? <img src={summary.photo} alt={`Representative ${make} motorhome from current inventory`} className="w-full h-52 sm:h-64 object-cover" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = "none"; }} /> : <div className="h-16 bg-gradient-to-r from-[#162833] to-[#3f3528]" aria-hidden="true" />}
              <div className="p-6 flex flex-col flex-1">
                <div className="flex flex-wrap items-center gap-3 justify-between"><h3 className="text-3xl font-bold">{make}</h3>{summary && <span className="text-sm text-[#D7BB84] font-semibold" data-testid={`luxury-count-${make.toLowerCase()}`}>{summary.total.toLocaleString("en-US")} listed coaches</span>}</div>
                <p className="mt-3 text-[#C2CCD0] flex-1">{BRAND_COPY[make]}</p>
                <a className="mt-5 font-bold text-[#D7BB84] inline-flex items-center gap-2" href={`/luxury?make=${make}#luxury-explorer`}>Shop {make}<ArrowRight size={17}/></a>
                {make === "Tiffin" && <a className="mt-2 text-sm underline text-[#C2CCD0]" href="https://tiffin.matchrv.com/">Visit the dedicated Tiffin experience</a>}
              </div>
            </article>;
          })}
        </div>
        <div className="mt-6 border border-[#D7BB84]/30 rounded-2xl p-6 sm:p-8 bg-[#16212b] flex flex-col sm:flex-row sm:items-center gap-5 justify-between">
          <div><h2 className="text-2xl font-bold">Which coach fits the way you travel?</h2><p className="text-[#C2CCD0] mt-2 max-w-xl">Use the model-year comparisons to weigh chassis, floorplans, storage, towing ratings and options against your own requirements.</p></div>
          <a href={GUIDE} className="shrink-0 inline-flex gap-2 items-center text-[#08131b] bg-[#D7BB84] font-bold rounded-xl px-5 py-3">Read the comparison <ArrowRight size={17}/></a>
        </div>
      </section>

      <ShopExplorer basePath="/luxury" defaultView="grid" sectionId="luxury-explorer" heading="Shop Tiffin & Newmar motorhomes" subheading="Filter the same live dealer inventory by make, series, price, year, length and location. Save favorites to compare or inquire about a specific coach." lockedMake={BOTH} brandChoices={BRANDS} seriesOptions={SERIES} hideTypeFilter />
      <Concierge />
    </main>
  </Layout>;
}

function Concierge() {
  const [state, setState] = useState<"idle"|"sending"|"done"|"error">("idle");
  return <section id="wanted" className="scroll-mt-20 border-t border-white/10 bg-[#101e28] px-5 py-14">
    <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-10">
      <div><p className="text-sm uppercase tracking-widest text-[#D7BB84] font-semibold mb-4">Personal coach search</p>
        <h2 className="font-app-display text-3xl sm:text-4xl font-bold mb-4">Tell us what you're looking for.</h2>
        <p className="text-[#C2CCD0] leading-relaxed">Have a specific coach in mind? Tell MatchRV your preferred brand, floorplan, budget, location and purchase timeline. We'll use your request to help find relevant options. There is no obligation to buy.</p>
        <p className="text-sm text-[#C2CCD0] mt-4">Your request goes to MatchRV, not automatically to a dealer.</p></div>
      {state === "done" ? <p role="status" className="rounded-xl bg-[#0a2925] p-6 text-[#A9F4E5]">Request received by MatchRV. No dealer has been contacted.</p> :
      <form className="grid gap-4" onSubmit={async e => {
        e.preventDefault();
        if (state === "sending") return;
        const data = new FormData(e.currentTarget);
        setState("sending");
        try {
          const response = await fetch(`${BASE}api/contact`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
            name:data.get("name"), email:data.get("email"), subject:"Luxury coach search — MatchRV", mrv_hp:data.get("mrv_hp"),
            message:`Buyer consented to email follow-up about a luxury coach search. Preferred brand: ${data.get("brand")}. Details: ${data.get("needs")}`
          })});
          if (!response.ok || !(await response.json()).ok) throw Error("request");
          setState("done");
        } catch { setState("error"); }
      }}>
        <input name="mrv_hp" hidden tabIndex={-1} autoComplete="off" />
        <label className="text-sm font-semibold">Preferred brand<select name="brand" className="mt-1 w-full rounded-lg text-[#EAF2F5] bg-[#08131b] border border-white/20 p-3"><option>Either brand</option>{BRANDS.map(make => <option key={make}>{make}</option>)}</select></label>
        <label className="text-sm font-semibold">Name<input name="name" required autoComplete="name" maxLength={120} className="mt-1 w-full rounded-lg text-[#EAF2F5] bg-[#08131b] border border-white/20 p-3"/></label>
        <label className="text-sm font-semibold">Email<input name="email" type="email" required autoComplete="email" maxLength={180} className="mt-1 w-full rounded-lg text-[#EAF2F5] bg-[#08131b] border border-white/20 p-3"/></label>
        <label className="text-sm font-semibold">What matters most?<textarea name="needs" required maxLength={1800} rows={4} placeholder="Model, budget, floorplan, location and timing" className="mt-1 w-full rounded-lg text-[#EAF2F5] bg-[#08131b] border border-white/20 p-3"/></label>
        <label className="flex items-start gap-2 text-sm text-[#C2CCD0]"><input type="checkbox" required className="mt-1"/> MatchRV may email me about this coach search.</label>
        <button disabled={state==="sending"} className="font-bold bg-[#D7BB84] text-[#08131b] p-3 rounded-xl disabled:opacity-50">{state==="sending"?"Sending…":"Request a coach search"}</button>
        {state==="error" && <p role="alert">We couldn't confirm your request. Please try again.</p>}
      </form>}
    </div>
  </section>;
}
