import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import { Search } from "lucide-react";
import {
  LuxuryFilterFields,
  LuxuryPriceDisclosedToggle,
  useShopUrlSearch,
} from "@/components/luxury-filter-fields";
import { NEWMAR_SERIES } from "@/lib/luxury-catalog-options";
import { trackLuxuryEvent } from "@/lib/luxury-analytics";
import {
  parseShopSearch,
  preserveAttributionParams,
  serializeShopSearch,
  type ShopCondition,
} from "@/lib/shop-state";

const GOLD = "bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] transition-colors";
const INPUT =
  "mt-1.5 w-full bg-[#141413] text-[#F8F5ED] rounded-md border border-[#3B362C] px-3 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9BD86]";

/**
 * Hero finder synced directly to the shared URL ShopFilters state using the exact
 * same LuxuryFilterFields component, labels, and options as ShopExplorer.
 */
export function LuxuryHeroFinder({
  basePath,
  isNewmar = false,
}: {
  basePath: "/" | "/luxury";
  isNewmar?: boolean;
}) {
  const [, setLocation] = useLocation();
  const search = useShopUrlSearch();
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
    const mergedQs = preserveAttributionParams(serializeShopSearch(next, "grid"), search);
    setLocation(`${basePath}${mergedQs}`, { replace: true });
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
          <LuxuryFilterFields
            variant="hero"
            idPrefix="hero-finder"
            testIdPrefix="hero-filter"
            showBrand={!isNewmar}
            make={make}
            onMakeChange={setMake}
            showSeries={isNewmar}
            series={series}
            onSeriesChange={setSeries}
            seriesOptions={isNewmar ? NEWMAR_SERIES : undefined}
            condition={condition}
            onConditionChange={setCondition}
            showBudget
            priceMax={priceMax}
            onPriceMaxChange={setPriceMax}
          />
          <div>
            <label htmlFor="hero-finder-zip" className="block text-sm font-semibold text-[#E6E1D6]">
              ZIP code
            </label>
            <input
              id="hero-finder-zip"
              data-testid="hero-filter-zip"
              inputMode="numeric"
              maxLength={5}
              value={zip}
              onChange={(e) => setZip(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
              className={INPUT}
              placeholder="Nationwide"
            />
          </div>
          <button
            type="submit"
            className={`flex items-center gap-2 justify-center rounded-md p-3 font-semibold ${GOLD}`}
          >
            <Search size={18} aria-hidden="true" /> View coaches
          </button>
        </div>
        {!isNewmar && (
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <LuxuryPriceDisclosedToggle
              variant="checkbox"
              testId="hero-filter-price-disclosed"
              checked={priceDisclosed}
              onToggle={setPriceDisclosed}
            />
            <span className="text-xs text-[#9C9587]">
              Filters update the URL and catalog below instantly.
            </span>
          </div>
        )}
      </form>
    </section>
  );
}
