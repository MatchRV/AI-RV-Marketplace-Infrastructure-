import { useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { RADIUS_STOPS, RV_TYPE_LABELS, initialTravelRadius, radiusLabel, radiusStopIndex, type RvType } from "@/lib/swipe-deck";
import { NAVY, TEAL, LINE } from "./tokens";

export interface DeckFilter {
  rvType: RvType | "";
  makes?: string[];
  sleepsMin?: number;
  fuelType?: "gas" | "diesel";
  priceMinUsd: number | null;
  priceMaxUsd: number | null;
  priceTargetUsd: number | null;
  lengthMinFt: number | null;
  lengthMaxFt: number | null;
  place: string;
  zip: string;
  coords: { lat: number; lng: number } | null;
  /** How far they'll travel, 5 miles up to nationwide. Null = the server's default. */
  radiusMiles: number | null;
}
export const defaultFilter = (): DeckFilter => ({
  rvType: "", priceMinUsd: null, priceMaxUsd: null, priceTargetUsd: null,
  lengthMinFt: null, lengthMaxFt: null, place: "", zip: "", coords: null, radiusMiles: null,
});

export function PreFilter({ initial, onStart, busy }: { initial: DeckFilter; onStart: (f: DeckFilter) => void; busy: boolean }) {
  const [f, setF] = useState<DeckFilter>(initial);
  const [minText, setMinText] = useState(initial.priceMinUsd?.toString() ?? "");
  const [maxText, setMaxText] = useState(initial.priceMaxUsd?.toString() ?? "");
  const [lenMinText, setLenMinText] = useState(initial.lengthMinFt?.toString() ?? "");
  const [lenMaxText, setLenMaxText] = useState(initial.lengthMaxFt?.toString() ?? "");
  const [radiusMiles, setRadiusMiles] = useState(() => initialTravelRadius(initial.radiusMiles));
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const label = "block text-xs font-bold uppercase tracking-wider mb-1.5";
  const field = "w-full rounded-xl px-3 py-3 bg-white text-base";
  const locationRequest = useRef(0);
  const zipInput = useRef<HTMLInputElement>(null);
  const manual = (place: string, zip: string) => {
    locationRequest.current++;
    setLocating(false);
    setLocError(null);
    setF(x => ({ ...x, place, zip, coords: null }));
  };
  const nearMe = () => {
    const request = ++locationRequest.current;
    setLocError(null);
    const failed = () => {
      if (request !== locationRequest.current) return;
      setLocating(false);
      setLocError("We couldn't get your location. Enter a city or ZIP instead.");
      zipInput.current?.focus();
    };
    if (!navigator.geolocation) return failed();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request !== locationRequest.current) return;
        setLocating(false);
        setF(x => ({ ...x, place: "", zip: "", coords: { lat: coords.latitude, lng: coords.longitude } }));
      },
      failed, { timeout: 8000, maximumAge: 600_000 },
    );
  };
  const num = (raw: string, min: number, max: number) => {
    const value = raw.trim();
    const price = min === 1000;
    const valid = price ? /^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?k?$/i : /^\d+(?:\.\d+)?$/;
    if (!valid.test(value)) return null;
    const n = Number(value.replace(/[$,k]/gi, "")) * (/k$/i.test(value) ? 1000 : 1);
    return n >= min && n <= max && (!price || Number.isInteger(n)) ? n : null;
  };
  const priceMin = num(minText, 1000, 2_000_000);
  const priceMax = num(maxText, 1000, 2_000_000);
  const lengthMin = num(lenMinText, 8, 60);
  const lengthMax = num(lenMaxText, 8, 60);
  const city = f.place.trim();
  const zip = /^\d{5}$/.test(city) ? city : f.zip;
  const placeOk = f.coords !== null || /^\d{5}$/.test(zip) || (/^[A-Za-z0-9 .,'-]{2,80}$/.test(city) && /[a-z]/i.test(city));
  const priceOk = (minText.trim() === "" || priceMin != null) && (maxText.trim() === "" || priceMax != null) && (priceMin == null || priceMax == null || priceMin <= priceMax);
  const lengthOk = (lenMinText.trim() === "" || lengthMin != null) && (lenMaxText.trim() === "" || lengthMax != null) && (lengthMin == null || lengthMax == null || lengthMin <= lengthMax);

  return (
    <form className="rounded-3xl bg-white p-5" style={{ border: `1px solid ${LINE}`, boxShadow: "0 10px 30px rgba(11,31,58,.08)" }}
      onSubmit={(e) => { e.preventDefault(); if (!busy && !locating && placeOk && priceOk && lengthOk) onStart({ ...f, zip, place: zip ? "" : city, priceMinUsd: priceMin, priceMaxUsd: priceMax, lengthMinFt: lengthMin, lengthMaxFt: lengthMax, radiusMiles }); }}>
      <p className="text-sm text-slate-600 mb-4">Swipe right to like and left to pass. Your likes stay when you change filters.</p>
      <label className={label} style={{ color: NAVY }} htmlFor="swipe-type">RV type</label>
      <select id="swipe-type" className={field} style={{ border: `1px solid ${LINE}`, color: NAVY }} value={f.rvType} onChange={(e) => setF({ ...f, rvType: e.target.value as RvType | "" })}>
        <option value="">Any type</option>
        {(Object.keys(RV_TYPE_LABELS) as RvType[]).map((t) => <option key={t} value={t}>{RV_TYPE_LABELS[t]}</option>)}
      </select>
      <label className={label} style={{ color: NAVY }} htmlFor="swipe-sleeps">Minimum sleeping capacity</label>
      <select id="swipe-sleeps" className={field} value={f.sleepsMin ?? ""} onChange={e => setF({ ...f, sleepsMin: Number(e.target.value) || undefined })}>
        <option value="">Any capacity</option>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}+</option>)}
      </select>
      <div className="mt-3 flex flex-wrap gap-2">
        {f.makes?.map((make, index) => (
          <button type="button" className="rounded-full border px-3 py-1 text-sm" key={index}
            aria-label={`Remove ${make}`} onClick={() => setF({ ...f, makes: f.makes?.filter(m => m !== make) })}>
            {make} ×
          </button>
        ))}
        {f.fuelType && <button type="button" className="rounded-full border px-3 py-1 text-sm capitalize"
          aria-label="Remove fuel filter" onClick={() => setF({ ...f, fuelType: undefined })}>{f.fuelType} ×</button>}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className={label} style={{ color: NAVY }} htmlFor="swipe-min">Lowest price</label>
          <input id="swipe-min" inputMode="numeric" placeholder="No floor" className={field} style={{ border: `1px solid ${LINE}`, color: NAVY }}
            value={minText} onChange={(e) => setMinText(e.target.value)} />
        </div>
        <div>
          <label className={label} style={{ color: NAVY }} htmlFor="swipe-max">Highest price</label>
          <input id="swipe-max" inputMode="numeric" placeholder="No ceiling" className={field} style={{ border: `1px solid ${LINE}`, color: NAVY }}
            value={maxText} onChange={(e) => setMaxText(e.target.value)} />
        </div>
      </div>
      {f.priceTargetUsd != null && <p className="mt-2 text-sm text-slate-600">Around ${f.priceTargetUsd.toLocaleString("en-US")} is a rough target, not a hard range, until you set a floor or ceiling.</p>}
      {!priceOk && <div role="alert" className="mt-2 text-sm text-rose-700">
        {priceMin != null && priceMax != null ? <>
          The lowest price is higher than the highest price.
          <button type="button" className="min-h-11 px-3 font-bold underline" onClick={() => { setMinText(maxText); setMaxText(minText); }}>Swap prices</button>
        </> : "Use $1,000 to $2,000,000, or leave either price blank. You can enter 50k for $50,000."}
      </div>}
      {priceOk && (priceMin || priceMax) && <p className="mt-2 text-sm text-slate-600" aria-live="polite">
        {priceMin ? "From $" + priceMin.toLocaleString("en-US") + " " : ""}
        {priceMax ? "Up to $" + priceMax.toLocaleString("en-US") : ""}
      </p>}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className={label} style={{ color: NAVY }} htmlFor="swipe-len-min">Shortest length (ft)</label>
          <input id="swipe-len-min" inputMode="decimal" placeholder="Any" className={field} style={{ border: `1px solid ${LINE}`, color: NAVY }}
            value={lenMinText} onChange={(e) => setLenMinText(e.target.value)} />
        </div>
        <div>
          <label className={label} style={{ color: NAVY }} htmlFor="swipe-len-max">Longest length (ft)</label>
          <input id="swipe-len-max" inputMode="decimal" placeholder="Any" className={field} style={{ border: `1px solid ${LINE}`, color: NAVY }}
            value={lenMaxText} onChange={(e) => setLenMaxText(e.target.value)} />
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-500">Length uses published lengths only.</p>
      {!lengthOk && <p role="alert" className="mt-1 text-sm text-rose-700">Enter 8 to 60 feet, shortest length first.</p>}
      <label className={`${label} mt-4`} style={{ color: NAVY }} htmlFor="swipe-place">Where are you shopping?</label>
      <input id="swipe-place" placeholder="City, or leave blank and use ZIP" className={field} style={{ border: `1px solid ${LINE}`, color: NAVY }}
        value={f.place} onChange={(e) => manual(e.target.value, "")} />
      <div className="mt-3 flex gap-2">
        <input id="swipe-zip" ref={zipInput} inputMode="numeric" maxLength={5} placeholder={f.coords ? "Using your location" : "ZIP code"} className={field} style={{ border: `1px solid ${LINE}`, color: NAVY }}
          value={f.zip} onChange={(e) => manual("", e.target.value.replace(/\D/g, "").slice(0, 5))} aria-label="ZIP code" />
        <button type="button" onClick={nearMe} disabled={locating || busy} aria-busy={locating} className="shrink-0 flex items-center gap-1.5 rounded-xl px-3 text-sm font-bold" style={{ border: `1.5px solid ${NAVY}`, color: NAVY }}>
          <LocateFixed size={16} /> {locating ? "Locating…" : f.coords ? "Located" : "Near me"}
        </button>
      </div>
      {locError && <p role="alert" className="mt-2 text-sm text-rose-700">{locError}</p>}
      <div className="mt-4 flex items-baseline justify-between">
        <label className={label} style={{ color: NAVY }} htmlFor="swipe-radius">How far will you travel?</label>
        <span className="text-sm font-bold" style={{ color: NAVY }} data-testid="swipe-radius-value">{radiusLabel(radiusMiles)}</span>
      </div>
      <input id="swipe-radius" type="range" min={0} max={RADIUS_STOPS.length - 1} step={1} value={radiusStopIndex(radiusMiles)}
        aria-valuetext={radiusLabel(radiusMiles)} className="w-full h-11" style={{ accentColor: NAVY }}
        onChange={(e) => setRadiusMiles(RADIUS_STOPS[Number(e.target.value)] ?? radiusMiles)} />
      <div className="flex justify-between text-xs text-slate-500"><span>5 miles</span><span>Nationwide</span></div>
      {!placeOk && !locError && !locating && <p className="mt-2 text-sm text-slate-600">Enter a city or ZIP, or choose Near me. We don't pick a city for you.</p>}
      <button type="submit" disabled={locating || !placeOk || !priceOk || !lengthOk || busy} className="mt-5 w-full rounded-full py-3.5 text-base font-extrabold disabled:opacity-50" style={{ background: NAVY, color: TEAL }}>
        {busy ? "Finding RVs…" : "Start swiping"}
      </button>
    </form>
  );
}
