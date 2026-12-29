import { useState } from "react";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";

const ford = "https://www.ford.com/content/dam/brand_ford/en_us/brand/towing/pdf/";
const chevy = "https://www.chevrolet.com/content/dam/chevrolet/na/us/english/index/";
const guides: Record<string, Record<string, string>> = {
  Ford: {
    2026: ford + "2026-Ford-RV-and-Trailer-Towing-Guide-v6.pdf",
    2025: ford + "2025-Ford-RV-and-Trailer-Towing-Guide-v5.pdf",
    2024: ford + "2024-Ford-RV-and-Trailer-Towing-Guide-v3.pdf",
    2023: ford + "2023-Ford-RV-and-Trailer-Towing-Guide-v2.pdf",
  },
  Chevrolet: {
    2026: chevy + "trucks/trailering-and-towing/news/chevrolet-trailering-guide-three.pdf",
    2025: chevy + "vehicle-groups/trailering-and-towing/trucks/07-pdfs/CH-CAT-GEN-TRBRND020_2025%20Chevrolet%20Trailering%20Guide.indd.pdf",
    2024: chevy + "vehicle-groups/trailering-and-towing/trucks/03-pdfs/CH-CAT-GEN-TRBRND020_2024%20Chevrolet%20Trailering%20Guide_UPDATED.pdf",
  },
};

export function TowGuide() {
  const [make, setMake] = useState("");
  const [year, setYear] = useState("");
  const guide = guides[make]?.[year];
  const [rating, setRating] = useState("");
  const [loaded, setLoaded] = useState("");
  const valid = [rating, loaded].every(raw => /^\d{1,6}$/.test(raw) && Number(raw) > 0);
  const difference = Number(rating) - Number(loaded);
  const field = "block mt-2 w-full rounded-xl border border-slate-300 p-3 text-base font-normal bg-white";
  return <Layout>
    <SEO title="Tow Fit | Find towing guides by model year" description="Look up your truck’s towing guide and compare loaded trailer weight with your vehicle’s trailer rating." canonical="https://matchrv.com/tow-guide" />
    <div className="flex-1 bg-white text-[#102d47] [color-scheme:light]">
      <div className="max-w-2xl mx-auto px-5 py-10 space-y-6">
        <h1 className="font-bold text-4xl">Tow Fit</h1>
        <p>Find the maximum loaded trailer weight for your exact truck. Check the engine, cab, drivetrain, axle ratio, tow package and hitch type in the manufacturer’s guide.</p>
        <div className="grid grid-cols-2 gap-4 font-semibold">
          <label>Make<select className={field} value={make} onChange={e => { setMake(e.target.value); setYear(""); setRating(""); }}>
            <option value="">Select make</option>{Object.keys(guides).map(m => <option key={m}>{m}</option>)}
            <option value="other">Other make</option>
          </select></label>
          <label>Model year<select className={field} disabled={!guides[make]} value={year} onChange={e => { setYear(e.target.value); setRating(""); }}>
            <option value="">Select year</option>{Object.keys(guides[make] ?? {}).reverse().map(y => <option key={y}>{y}</option>)}
            <option value="other">Other year</option>
          </select></label>
        </div>
        {guide && <a className="block rounded-xl bg-[#102d47] text-white font-bold text-center p-3" href={guide} target="_blank" rel="noopener noreferrer">Open {year} {make} towing guide (PDF)</a>}
        <p className="text-sm text-slate-600">For other years or configurations, check your owner's manual or ask the manufacturer to confirm by VIN. Browse <a className="underline" href="https://www.ford.com/towing/">Ford</a> or <a className="underline" href="https://www.chevrolet.com/trucks/trailering-and-towing-guide">Chevrolet</a> guides. <a className="underline" href="https://torkliftcentral.com/towing-app">Torklift Central</a> also describes a historical lookup app. Confirm any rating with the vehicle manufacturer.</p>
        <h2 className="font-bold text-2xl">Compare trailer weight</h2>
        <div className="grid sm:grid-cols-2 gap-4 font-semibold">
          <label>Verified trailer rating (lb)<input className={field} type="text" inputMode="numeric" maxLength={6} value={rating} onChange={e => setRating(e.target.value)} /></label>
          <label>Loaded trailer weight (lb)<input className={field} type="text" inputMode="numeric" maxLength={6} value={loaded} onChange={e => setLoaded(e.target.value)} /></label>
        </div>
        <p role="status" className="bg-slate-100 rounded-xl p-4">{valid ? difference === 0 ? "At the trailer weight limit." : Math.abs(difference).toLocaleString("en-US") + (difference < 0 ? " lb over the trailer rating. Do not tow this load." : " lb below the trailer rating. Check the other limits below.") : "Enter both weights in whole pounds. Include water, gear and supplies in the loaded weight."}</p>
        <p>This checks one limit only. Check payload with passengers, cargo, hitch hardware and tongue or pin weight included. Confirm individual axle, vehicle, receiver and combined weight limits against loaded scale weights and the truck’s labels before towing.</p>
        <a href="/shop?type=travel_trailer" className="inline-block text-[#006d69] underline font-bold">Browse travel trailers</a>
      </div>
    </div>
  </Layout>;
}
