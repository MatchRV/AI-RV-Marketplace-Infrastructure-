import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { useLocation } from "wouter";
import { Search } from "lucide-react";
import {
  LUXURY_BRAND_CHOICES,
  LUXURY_BUDGET_OPTIONS,
  LUXURY_CONDITION_OPTIONS,
  NEWMAR_SERIES,
  formatLuxuryBrandLabel,
} from "@/lib/luxury-catalog-options";
import { trackLuxuryEvent } from "@/lib/luxury-analytics";
import {
  parseShopSearch,
  serializeShopSearch,
  type ShopCondition,
} from "@/lib/shop-state";

const GOLD = "bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] transition-colors";
const INPUT =
  "mt-1.5 w-full bg-[#141413] text-[#F8F5ED] rounded-md border border-[#3B362C] px-3 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9BD86]";

const URL_EVENTS = ["popstate", "pushState", "replaceState", "hashchange"] as const;
function subscribeSearch(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  for (const evt of URL_EVENTS) window.addEventListener(evt, cb);
  return () => {
    for (const evt of URL_EVENTS) window.removeEventListener(evt, cb);
  };
}
const getSearch = () => (typeof window === "undefined" ? "" : window.location.search);
const getServerSearch = () => "";

/**
 * Hero finder synced directly to the shared URL ShopFilters state using the exact
 * same labels and options as ShopExplorer (eliminating New & pre-owned vs New & Used drift).
 */
export function LuxuryHeroFinder({
  basePath,
  isNewmar = false,
}: {
  basePath: "/" | "/luxury";
  isNewmar?: boolean;
}) {
  const [, setLocation] = useLocation();
  const search = useSyncExternalStore(subscribeSearch, getSearch, getServerSearch);
  const urlFilters = parseShopSearch(search, "grid", { luxuryMode: !isNewmar });

  const [make, setMake] = useState(isNewmar ? "Newmar" : urlFilters.make);
  const [series, setSeries] = useState(urlFilters.series);
  const [condition, setCondition] = useState<ShopCondition>(urlFilters.condition);
  const [priceMax, setPriceMax] = useState(urlFilters.priceMaxUsd != null ? String(urlFilters.priceMaxUsd) : "");
  const [zip, setZip] = useState(urlFilters.zip);
  const [priceDisclosed, setPriceDisclosed] = useState(urlFilters.priceDisclosed);

  useEffect(() => {
    const parsed = parseShopSearch(search, "grid", { luxuryMode: !isNewmar });
    setMake(isNewmar ? "Newmar" : parsed.make);
    setSeries(parsed.series);
    setCondition(parsed.condition);
    setPriceMax(parsed.priceMaxUsd != null ? String(parsed.priceMaxUsd) : "");
    setZip(parsed.zip);
    setPriceDisclosed(parsed.priceDisclosed);
  }, [search, isNewmar]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedZip = /^\d{5}$/.test(zip.trim()) ? zip.trim() : "";
    const parsedMax = priceMax ? Number(priceMax) : null;
    const next = {
      ...urlFilters,
      make: isNewmar ? "Newmar" : make,
      series: isNewmar ? series : "",
      condition,
      priceMaxUsd: parsedMax && Number.isInteger(parsedMax) && parsedMax >= 1000 ? parsedMax : null,
      priceDisclosed: !isNewmar && priceDisclosed,
      zip: cleanedZip,
      place: cleanedZip ? "" : urlFilters.place,
      radiusMiles: cleanedZip ? (urlFilters.radiusMiles ?? 250) : null,
      page: 1,
    };
    const qs = serializeShopSearch(next, "grid");
    const params = new URLSearchParams(qs.startsWith("?") ? qs.slice(1) : qs);
    const currentParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
      const val = currentParams.get(key);
      if (val) params.set(key, val.slice(0, 80));
    }
    const mergedQs = params.toString();
    setLocation(`${basePath}${mergedQs ? `?${mergedQs}` : ""}`, { replace: true });
    if (!isNewmar) {
      trackLuxuryEvent("luxury_filter_change", {
        surface: "hero_finder",
        make: next.make || "all",
        condition: next.condition || "all",
        price_disclosed: next.priceDisclosed,
      });
    }
    if (typeof window !== "undefined") {
      document.getElementById("luxury-explorer")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <section id="finder" className="relative max-w-7xl mx-auto px-5 lg:px-10 mt-9">
      <form
        onSubmit={handleSubmit}
        data-testid="luxury-hero-finder"
        className="bg-[#141413] border border-[#2C2822] p-5 sm:p-7 rounded-lg"
      >
        <div className="flex flex-wrap justify-between gap-2 items-baseline mb-5">
          <h2 className="font-serif text-2xl text-[#F8F5ED]">Find your next motorcoach</h2>
          <span className="text-sm text-[#BDB6A8]">Verified exterior photography only · synced with catalog filters</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 items-end">
          {!isNewmar ? (
            <label className="text-sm font-semibold text-[#E6E1D6]">
              Brand or converter
              <select
                data-testid="hero-filter-brand"
                value={make}
                onChange={(e) => setMake(e.target.value)}
                className={INPUT}
              >
                <option value="">All verified luxury brands</option>
                {LUXURY_BRAND_CHOICES.map((choice) => (
                  <option key={choice} value={choice}>
                    {formatLuxuryBrandLabel(choice)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="text-sm font-semibold text-[#E6E1D6]">
              Series
              <select
                data-testid="hero-filter-series"
                value={series}
                onChange={(e) => setSeries(e.target.value)}
                className={INPUT}
              >
                <option value="">All series</option>
                {NEWMAR_SERIES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="text-sm font-semibold text-[#E6E1D6]">
            Condition
            <select
              data-testid="hero-filter-condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value as ShopCondition)}
              className={INPUT}
            >
              {LUXURY_CONDITION_OPTIONS.map((opt) => (
                <option key={opt.value || "all"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-[#E6E1D6]">
            Budget
            <select
              data-testid="hero-filter-budget"
              value={priceMax}
              onChange={(e) => setPriceMax(e.target.value)}
              className={INPUT}
            >
              {LUXURY_BUDGET_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-[#E6E1D6]">
            ZIP code
            <input
              data-testid="hero-filter-zip"
              inputMode="numeric"
              maxLength={5}
              value={zip}
              onChange={(e) => setZip(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
              className={INPUT}
              placeholder="Nationwide"
            />
          </label>
          <button
            type="submit"
            className={`flex items-center gap-2 justify-center rounded-md p-3 font-semibold ${GOLD}`}
          >
            <Search size={18} aria-hidden="true" /> View coaches
          </button>
        </div>
        {!isNewmar && (
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#E6E1D6] cursor-pointer">
              <input
                type="checkbox"
                data-testid="hero-filter-price-disclosed"
                checked={priceDisclosed}
                onChange={(e) => setPriceDisclosed(e.target.checked)}
              />
              Price disclosed only
            </label>
            <span className="text-xs text-[#9C9587]">
              Filters update the URL and catalog below instantly.
            </span>
          </div>
        )}
      </form>
    </section>
  );
}
