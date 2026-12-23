import { useEffect, useState } from "react";
import { ArrowRight, Layers, Scale, Search, CheckCircle2, ChevronDown } from "lucide-react";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";
import { classifyHost } from "@/lib/site-host";

const BASE = import.meta.env.BASE_URL || "/";
const BRANDS = ["Tiffin", "Newmar", "Foretravel"] as const;
const ALL_SCOPE = BRANDS.join(",");
const BRAND_CHOICES = [...BRANDS, "Tiffin,Newmar"];
const SPECIALTY = [
  { make: "Newell", copy: "Compare custom-built coaches on their individual merits: layout, build documentation, maintenance and installed equipment." },
  { make: "Prevost conversion", copy: "Search for a completed motorcoach conversion, not a passenger bus or empty shell. Specify your preferred converter and chassis." },
  { make: "LOKI Coach", copy: "Request a search for a LOKI Coach motorcoach conversion. This is separate from LOKI Expedition and Basecamp truck campers." },
] as const;
type RequestBrand = "Any brand" | typeof BRANDS[number] | typeof SPECIALTY[number]["make"];
const TIFFIN_SERIES = ["Allegro Open Road", "Allegro Breeze", "Allegro RED", "Phaeton", "Allegro Bus", "Zephyr", "Wayfarer", "Byway", "Allegro Bay"];
const NEWMAR_SERIES = ["Bay Star", "Bay Star Sport", "Canyon Star", "Kountry Star", "Northern Star", "Ventana", "Dutch Star", "New Aire", "Mountain Aire", "London Aire", "Essex", "King Aire", "Super Star", "Supreme Aire", "Grand Star"];
const SERIES = [...TIFFIN_SERIES, ...NEWMAR_SERIES, "REALM"];
const GUIDE = "https://tiffin.matchrv.com/compare/tiffin-vs-newmar";
const GOLD = "bg-[#D9BD86] text-[#122027] hover:bg-[#E8D1A5] transition-colors";
const INPUT = "mt-1.5 w-full bg-[#F9F7F2] text-[#18262B] rounded-md border border-[#D5CFC3] px-3 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9D793F]";
const DARK_INPUT = "mt-1.5 w-full rounded-md border border-white/25 bg-[#14252B] p-3 text-[#F9F7F2] text-sm";
type Brand = typeof BRANDS[number];
type Summary = { total: number; photo?: string; title?: string };
const BRAND_COPY: Record<Brand, string> = {
  Tiffin: "From compact touring coaches to spacious diesel pushers, explore the Allegro family, Phaeton, Allegro Bus and more.",
  Newmar: "Explore the Bay Star, Ventana, Dutch Star, New Aire, Mountain Aire and Newmar's other gas and diesel coach lines.",
  Foretravel: "Explore Foretravel motorcoaches, including the REALM line. Compare the actual coach’s equipment, condition and service records.",
};
const BUDGETS = [["", "Any budget"], ["150000", "Up to $150,000"], ["250000", "Up to $250,000"], ["400000", "Up to $400,000"], ["600000", "Up to $600,000"], ["1000000", "Up to $1 million"], ["1500000", "Up to $1.5 million"], ["2000000", "Up to $2 million"]];
const DESCRIPTION = "Shop Tiffin, Newmar and Foretravel motorhomes side by side. Compare model years, floorplans and dealer inventory, or request a specialty coach search with independent MatchRV.";
const NEWMAR_DESCRIPTION = "Explore new and pre-owned Newmar motorhomes from live dealer listings. Compare floorplans, model years and request a personal coach search on independent MatchRV.";

export function Luxury() {
  const host = typeof window === "undefined" ? "local" : classifyHost(window.location.hostname);
  const isNewmar = host === "newmar";
  const brands: readonly Brand[] = isNewmar ? ["Newmar"] : BRANDS;
  const basePath = host === "luxury" || isNewmar ? "/" : "/luxury";
  const [preferredBrand, setPreferredBrand] = useState<RequestBrand>("Any brand");
  const [summaries, setSummaries] = useState<Partial<Record<Brand, Summary>>>({});
  useEffect(() => {
    const controller = new AbortController();
    for (const make of isNewmar ? ["Newmar"] as const : BRANDS) {
      fetch(`${BASE}api/swipe/catalog?make=${make}&motorhomes=1&limit=1`, { signal: controller.signal })
        .then(async res => {
          if (!res.ok) throw Error("catalog");
          const data = await res.json();
          if (typeof data.total !== "number") throw Error("count");
          const item = data.items?.[0];
          return { total: data.total, photo: item?.photo, title: item?.title };
        })
        .then(data => { if (!controller.signal.aborted) setSummaries(previous => ({ ...previous, [make]: data })); })
        .catch(() => { /* Never display invented counts or images. */ });
    }
    return () => controller.abort();
  }, [isNewmar]);
  const allLoaded = brands.every(make => summaries[make] !== undefined);
  const total = brands.reduce((count, make) => count + (summaries[make]?.total ?? 0), 0);
  const inventoryLink = (make: string, series = "") => `${basePath}?make=${encodeURIComponent(make)}${series ? "&series=" + encodeURIComponent(series) : ""}#luxury-explorer`;

  return <div className="min-h-screen bg-[#F5F2EB] text-[#192A30]">
    <SEO title={isNewmar ? "Newmar motorhomes for sale" : "Luxury motorhomes for sale — Tiffin, Newmar & Foretravel"} description={isNewmar ? NEWMAR_DESCRIPTION : DESCRIPTION} canonical={isNewmar ? "https://newmar.matchrv.com/" : "https://luxury.matchrv.com/"} ogImage="/home-assets/hero-night.webp" />
    <header className="bg-[#102027] text-[#F8F5ED] border-b border-white/10">
      <div className="max-w-7xl mx-auto px-5 lg:px-10 py-5 flex flex-wrap gap-x-7 gap-y-4 items-center justify-between">
        <a href={basePath} aria-label="MatchRV Luxury home" className="flex items-center gap-3">
          <span className="font-app-display text-xl font-bold tracking-tight">Match<span className="text-[#D9BD86]">RV</span></span>
          <span className="w-px h-7 bg-white/25" aria-hidden="true"/>
          <span className="text-sm tracking-[.22em] uppercase font-semibold text-[#D9BD86]">{isNewmar ? "Newmar" : "Luxury"}</span>
        </a>
        <nav aria-label="Luxury navigation" className="flex flex-wrap gap-4 sm:gap-6 text-sm items-center">
          <a href="#luxury-explorer" className="hover:text-[#D9BD86]">Inventory</a>
          <a href={GUIDE} className="hover:text-[#D9BD86]">Buying guide</a>
          <a href="/compare" className="hover:text-[#D9BD86]">Compare</a>
          <a href="#wanted" className={`rounded-md px-4 py-2 font-semibold ${GOLD}`}>Personal search</a>
        </nav>
      </div>
    </header>
    <main>
      <section className="relative isolate overflow-hidden bg-[#102027] text-[#F8F5ED]">
        <div className="absolute inset-0 -z-10 bg-cover bg-[center_right]" style={{backgroundImage:`linear-gradient(90deg,rgba(10,26,31,.98),rgba(10,26,31,.82) 47%,rgba(10,26,31,.30)),url('${BASE}home-assets/hero-night.webp')`}} />
        <div className="max-w-7xl mx-auto px-5 lg:px-10 pt-16 sm:pt-24 pb-20 sm:pb-28">
          <p className="uppercase tracking-[.23em] text-[#D9BD86] text-xs font-semibold mb-6">{isNewmar ? "The Newmar collection" : "The luxury motorcoach collection"}</p>
          <h1 className="font-serif tracking-[-.035em] text-5xl sm:text-6xl lg:text-7xl leading-[1.04] max-w-3xl">{isNewmar ? <>Find the Newmar<br/> that feels like home.</> : <>The road ahead.<br/><span className="text-[#E0C99F]">Your way.</span></>}</h1>
          <p className="text-lg text-[#E0E3DF] max-w-xl mt-6 leading-relaxed">{isNewmar ? "Explore new and pre-owned Newmar motorhomes from dealers nationwide. Find the model, floorplan and price that fit your next chapter." : "Explore Tiffin, Newmar and Foretravel in one place. Search dealer listings, compare your shortlist and request help finding a specialty coach."}</p>
          <div className="flex gap-3 flex-wrap mt-8">
            <a href="#finder" className={`inline-flex items-center gap-3 rounded-md px-6 py-3.5 font-semibold ${GOLD}`}>Find my coach <ArrowRight size={18}/></a>
            <a href="#wanted" className="inline-flex items-center rounded-md border border-[#E0C99F]/70 px-6 py-3.5 font-semibold hover:bg-white/10">Request personal search</a>
          </div>
          <p className="text-sm text-[#E0E3DF] mt-6">{allLoaded ? `${total.toLocaleString("en-US")} coaches in the current catalog · ` : ""}No sign-in required to browse or compare.</p>
        </div>
      </section>

      <section id="finder" className="relative max-w-7xl mx-auto px-5 lg:px-10 -mt-9 z-10">
        <form className="bg-[#FFFEFA] rounded-lg shadow-xl shadow-[#18262B]/10 border border-[#E2DBCE] p-5 sm:p-7" action={basePath + "#luxury-explorer"} method="get">
          <div className="flex flex-wrap justify-between gap-2 items-baseline mb-5">
            <h2 className="font-serif text-2xl">Find your next motorhome</h2><span className="text-sm text-[#665D4F]">Search actual dealer listings</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 items-end">
            {!isNewmar ? <label className="text-sm font-semibold">Brand<select name="make" className={INPUT}><option value={ALL_SCOPE}>All catalog brands</option><option value="Tiffin,Newmar">Tiffin &amp; Newmar</option>{BRANDS.map(make => <option key={make}>{make}</option>)}</select></label> : <><input type="hidden" name="make" value="Newmar"/><label className="text-sm font-semibold">Model<select name="series" className={INPUT}><option value="">Any Newmar</option>{NEWMAR_SERIES.map(series => <option key={series}>{series}</option>)}</select></label></>}
            <label className="text-sm font-semibold">Condition<select name="condition" className={INPUT}><option value="">New &amp; pre-owned</option><option value="new">New</option><option value="used">Pre-owned</option></select></label>
            <label className="text-sm font-semibold">Budget<select name="price_max" className={INPUT}>{BUDGETS.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="text-sm font-semibold">ZIP code<input name="zip" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} className={INPUT} placeholder="Nationwide"/></label>
            <button className="flex items-center gap-2 justify-center bg-[#183238] hover:bg-[#25454A] text-white rounded-md p-3 font-semibold"><Search size={18}/> View coaches</button>
          </div>
        </form>
      </section>

      <section className="max-w-7xl mx-auto px-5 lg:px-10 py-14 sm:py-20">
        <div className="mb-8 flex flex-wrap justify-between items-end gap-4">
          <div><h2 className="font-serif tracking-tight text-4xl sm:text-5xl">{isNewmar ? "Explore the Newmar lineup" : "Find your kind of luxury."}</h2><p className="mt-3 text-[#536164] max-w-xl">Begin with a brand or model, then compare individual coaches by year, layout, condition and asking price.</p></div>
          <a href={isNewmar ? "https://luxury.matchrv.com/" : GUIDE} className="font-semibold inline-flex gap-2 items-center text-[#72562E]">{isNewmar ? "Explore luxury coaches" : "Tiffin vs. Newmar guide"} <ArrowRight size={17}/></a>
        </div>
        <div className={`grid gap-6 ${isNewmar ? "md:grid-cols-1" : "md:grid-cols-2 lg:grid-cols-3"}`}>
          {brands.map(make => {
            const summary = summaries[make];
            return <article key={make} className={`bg-[#FFFEFA] border border-[#DFD8CB] rounded-lg overflow-hidden flex ${isNewmar ? "flex-col md:flex-row" : "flex-col"}`}>
              {summary?.photo ? <img src={summary.photo} alt={summary.title || `${make} motorhome from current inventory`} className={`w-full object-cover h-56 sm:h-72 ${isNewmar ? "md:w-1/2 md:h-auto" : ""}`} loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = "none"; }} /> : null}
              <div className="p-6 sm:p-8 flex flex-col flex-1">
                <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-serif text-4xl">{make}</h3>{summary && <span className="text-sm text-[#72562E] font-semibold" data-testid={`luxury-count-${make.toLowerCase()}`}>{summary.total.toLocaleString("en-US")} listed coaches</span>}</div>
                <p className="text-[#536164] leading-relaxed mt-3">{BRAND_COPY[make]}</p>
                <div className="flex gap-2 flex-wrap my-5">{(make === "Tiffin" ? ["Phaeton","Allegro Bus","Allegro RED","Allegro Breeze"] : make === "Newmar" ? ["Dutch Star", "Ventana", "New Aire", "Mountain Aire"] : ["REALM"]).map(series => <a key={series} href={inventoryLink(make,series)} className="px-3 py-2 text-xs font-semibold rounded border border-[#D9CDBA] text-[#514830] hover:bg-[#F0E8D9]">{series}</a>)}</div>
                <a href={inventoryLink(make)} className="font-semibold inline-flex gap-2 items-center text-[#72562E] mt-auto">Shop {make} <ArrowRight size={17}/></a>
                {!isNewmar && make !== "Foretravel" && <a href={`https://${make.toLowerCase()}.matchrv.com/`} className="text-sm underline text-[#536164] mt-3">Visit the dedicated {make} experience</a>}
              </div>
            </article>;
          })}
        </div>
      </section>
      <ShopExplorer basePath={basePath} defaultView="grid" sectionId="luxury-explorer" heading={isNewmar ? "Newmar motorhomes for sale" : "Luxury motorhomes for sale"} subheading="Filter current dealer listings by series, price, model year, size and location. Shortlist coaches, compare side by side, or inquire about a specific listing." lockedMake={isNewmar ? "Newmar" : ALL_SCOPE} brandChoices={isNewmar ? undefined : BRAND_CHOICES} brandScopeLabel="All catalog brands" seriesOptions={isNewmar ? NEWMAR_SERIES : SERIES} hideTypeFilter />
      <section className="max-w-7xl mx-auto px-5 lg:px-10 py-14">
        <div className="grid md:grid-cols-[1.1fr_1fr] gap-10 items-center">
          <div><h2 className="font-serif text-4xl">Choose with confidence.</h2><p className="text-[#536164] leading-relaxed mt-4">A coach is more than its nameplate. Evaluate the exact model year, floorplan, equipment, service history and loaded weight before making a decision. Our independent guide helps you ask better questions.</p><a href={GUIDE} className="mt-5 inline-flex gap-2 items-center text-[#72562E] font-semibold"><Scale size={18}/> Compare Tiffin and Newmar <ArrowRight size={17}/></a></div>
          <div className="bg-[#FFFEFA] border border-[#DFD8CB] rounded-lg p-5 sm:p-7">
            <h3 className="font-serif text-2xl mb-4">Your shortlist deserves a closer look</h3>
            {["Can I use the kitchen and bathroom with the slides in?", "Does the specific coach have the chassis, payload and towing ratings I need?", "What are the service history, inspection results and actual included options?"].map(question => <div key={question} className="flex items-start gap-3 border-t border-[#E5DED2] py-3 text-sm text-[#536164]"><CheckCircle2 size={18} className="shrink-0 text-[#95733D]"/>{question}</div>)}
            <div className="flex gap-5 flex-wrap"><a href="/compare" className="font-semibold text-[#72562E] text-sm inline-flex items-center gap-2"><Scale size={17}/> Compare selected coaches</a><a href={basePath + "?view=swipe#luxury-explorer"} className="font-semibold text-[#72562E] text-sm inline-flex items-center gap-2"><Layers size={17}/> Swipe inventory</a></div>
          </div>
        </div>
      </section>
      {!isNewmar && <section aria-labelledby="specialty-title" className="max-w-7xl mx-auto px-5 lg:px-10 pb-14">
        <h2 id="specialty-title" className="font-serif text-4xl">Specialty motorcoach searches</h2>
        <p className="mt-3 text-[#536164] max-w-2xl">Looking beyond our browsable catalog? Tell MatchRV what you want. These are personal-search options, not a claim of current availability.</p>
        <div className="grid md:grid-cols-3 gap-5 mt-7">{SPECIALTY.map(item => <article key={item.make} className="rounded-lg border border-[#DFD8CB] bg-[#FFFEFA] p-6 flex flex-col">
          <h3 className="font-serif text-3xl">{item.make}</h3><p className="mt-3 text-[#536164] leading-relaxed flex-1">{item.copy}</p>
          <a href="#wanted" onClick={() => setPreferredBrand(item.make)} className="mt-5 font-semibold text-[#72562E] inline-flex items-center gap-2">Request a search <ArrowRight size={17}/></a>
        </article>)}</div>
      </section>}
      <Concierge isNewmar={isNewmar} preferredBrand={preferredBrand} setPreferredBrand={setPreferredBrand}/>
      <section className="max-w-4xl mx-auto px-5 py-14">
        <h2 className="font-serif text-4xl mb-7">The details that matter</h2>
        {[
          ["Is MatchRV affiliated with these manufacturers?", "No. MatchRV is an independent RV marketplace, not a manufacturer or authorized representative. Listings come from dealers; compare the actual unit and confirm specifications, price and availability with the seller."],
          ["Can I compare without creating an account?", "Yes. Add coaches to the comparison list as you browse. An account may be required to save searches across visits or devices, but browsing and comparing do not require sign-in."],
          ["What if I cannot find my exact floorplan?", "Request a personal coach search. Share your target series, budget, ZIP code and timing so MatchRV can follow up about relevant listings."],
          ["Who receives my inquiry?", "A listing inquiry uses MatchRV’s dealer-inquiry process for that specific coach. A personal search request goes to MatchRV first, not automatically to a dealer."],
        ].map(([question,answer]) => <details key={question} className="border-b border-[#DAD1C3] py-5 group"><summary className="list-none cursor-pointer flex justify-between gap-4 items-center font-semibold">{question}<ChevronDown size={18} className="shrink-0 group-open:rotate-180"/></summary><p className="mt-3 leading-relaxed text-[#536164]">{answer}</p></details>)}
      </section>
    </main>
    <footer className="bg-[#102027] text-[#C8D1CC] px-5 lg:px-10 py-9">
      <div className="max-w-7xl mx-auto flex flex-wrap justify-between gap-6 text-sm"><div><p className="font-semibold text-[#D9BD86] mb-2">MatchRV Luxury</p><p>Independent marketplace. No manufacturer endorsement.</p></div><nav aria-label="Company" className="flex flex-wrap gap-4 items-center"><a href="https://matchrv.com/">All RVs</a><a href="https://matchrv.com/privacy">Privacy</a><a href="https://matchrv.com/terms">Terms</a><a href="https://matchrv.com/contact">Contact</a></nav></div>
    </footer>
  </div>;
}

function Concierge({ isNewmar, preferredBrand, setPreferredBrand }: { isNewmar: boolean; preferredBrand: RequestBrand; setPreferredBrand: (value: RequestBrand) => void }) {
  const [state, setState] = useState<"idle"|"sending"|"done"|"error">("idle");
  return <section id="wanted" className="scroll-mt-8 bg-[#102027] text-[#F8F5ED] px-5 lg:px-10 py-14 sm:py-20">
    <div className="max-w-7xl mx-auto grid md:grid-cols-[.85fr_1.15fr] gap-10 lg:gap-20">
      <div><p className="text-xs uppercase tracking-[.22em] text-[#D9BD86] font-semibold mb-4">Personal coach search</p>
        <h2 className="font-serif text-4xl sm:text-5xl tracking-tight">Let us help you find the right coach.</h2>
        <p className="text-[#D4DDD8] leading-relaxed mt-6">Tell us what you want, what you would like to spend and where you plan to shop. MatchRV can help identify relevant options. No obligation to buy.</p>
        <p className="text-sm text-[#D4DDD8] mt-4">Your request goes to MatchRV, not automatically to a dealer.</p></div>
      {state === "done" ? <div role="status" className="rounded-lg border border-[#D9BD86]/50 p-8 self-start"><CheckCircle2 className="text-[#D9BD86] mb-4"/><h3 className="font-serif text-2xl">Your search request is received.</h3><p className="mt-3 text-[#D4DDD8]">MatchRV has your details for follow-up. No dealer has been contacted.</p><a href="#luxury-explorer" className="inline-flex mt-5 font-semibold text-[#D9BD86]">Continue browsing <ArrowRight size={17}/></a></div> :
      <form className="grid sm:grid-cols-2 gap-4" onSubmit={async e => {
        e.preventDefault();
        if (state === "sending") return;
        const data = new FormData(e.currentTarget);
        setState("sending");
        try {
          const response = await fetch(`${BASE}api/contact`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
            name:data.get("name"), email:data.get("email"), subject:"Luxury coach search — MatchRV", mrv_hp:data.get("mrv_hp"),
            message:`Buyer consented to email follow-up about a luxury coach search. Source: ${isNewmar ? "newmar.matchrv.com" : "MatchRV Luxury"}. Preferred brand: ${isNewmar ? "Newmar" : data.get("brand")}. Budget: ${data.get("budget")}. ZIP: ${data.get("zip") || "Not provided"}. Timing: ${data.get("timing")}. Details: ${data.get("needs")}`
          })});
          if (!response.ok || !(await response.json()).ok) throw Error("request");
          setState("done");
        } catch { setState("error"); }
      }}>
        <input name="mrv_hp" hidden tabIndex={-1} autoComplete="off" />
        {!isNewmar && <label className="text-sm font-semibold">Preferred brand<select name="brand" className={DARK_INPUT} value={preferredBrand} onChange={e => setPreferredBrand(e.target.value as RequestBrand)}><option>Any brand</option>{[...BRANDS, ...SPECIALTY.map(item => item.make)].map(make => <option key={make}>{make}</option>)}</select></label>}
        <label className="text-sm font-semibold">Budget<select name="budget" required className={DARK_INPUT}><option value="">Select budget</option>{["Under $150,000","$150,000–$250,000","$250,000–$400,000","$400,000–$600,000","$600,000–$1 million","$1 million+","Still deciding"].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="text-sm font-semibold">ZIP code (optional)<input name="zip" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} autoComplete="postal-code" className={DARK_INPUT}/></label>
        <label className="text-sm font-semibold">Buying timeline<select name="timing" className={DARK_INPUT}>{["Actively shopping","Within 30 days","1–3 months","3–6 months","Just researching"].map(timing => <option key={timing}>{timing}</option>)}</select></label>
        <label className="text-sm font-semibold">Name<input name="name" required autoComplete="name" maxLength={120} className={DARK_INPUT}/></label>
        <label className="text-sm font-semibold">Email<input name="email" type="email" required autoComplete="email" maxLength={180} className={DARK_INPUT}/></label>
        <label className="text-sm font-semibold sm:col-span-2">Your ideal coach<textarea name="needs" required maxLength={1500} rows={3} placeholder="Model or floorplan, year range, features, new or used…" className={DARK_INPUT}/></label>
        <label className="sm:col-span-2 flex items-start gap-2 text-sm text-[#D4DDD8]"><input type="checkbox" required className="mt-1"/> MatchRV may email me about this coach search.</label>
        <button disabled={state==="sending"} className={`sm:col-span-2 font-semibold p-3.5 rounded-md disabled:opacity-50 ${GOLD}`}>{state==="sending"?"Sending…":"Request my personal search"}</button>
        {state==="error" && <p role="alert" className="sm:col-span-2 text-[#F7D1C6]">We couldn't confirm your request. Please try again.</p>}
      </form>}
    </div>
  </section>;
}
