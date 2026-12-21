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
            Ritual · swipe or grid
          </p>
          <h1 className="font-app-display font-extrabold text-4xl sm:text-6xl tracking-tight mb-4">
            Tiffin motorhomes, from live dealer listings.
          </h1>
          <p className="text-[#A3B5C1] text-lg mb-8 leading-relaxed">
            Browse Allegro, Phaeton, Wayfarer, Zephyr, and the rest of the Tiffin motorhome lineup.
            Every coach here is a dealer listing on MatchRV. Confirm price and availability with the dealer.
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
              <LayoutGrid className="w-4 h-4" /> Open the grid
            </Link>
          </div>
        </div>
      </section>

      <ShopExplorer
        basePath={basePath}
        defaultView="grid"
        sectionId="tiffin-explorer"
        heading="Shop Tiffin motorhomes"
        subheading="Same Ritual swipe and grid as MatchRV, limited to Tiffin motorhomes. Switch views without losing your filters."
        lockedMake="Tiffin"
        seriesOptions={seriesOptions}
        hideTypeFilter
      />
    </Layout>
  );
}
