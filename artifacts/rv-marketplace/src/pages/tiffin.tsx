import { useEffect, useState } from "react";
import { Link } from "wouter";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";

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

  const countLabel =
    summary != null
      ? `${summary.total.toLocaleString("en-US")} Tiffin motorhomes from dealer listings`
      : countError
        ? "Live Tiffin count is unavailable right now"
        : "Counting live Tiffin dealer listings…";

  return (
    <div className="min-h-screen bg-[#F3EEE4] text-[#1C2B22]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
      <SEO
        title={TIFFIN_TITLE}
        description={TIFFIN_DESCRIPTION}
        canonical="https://matchrv.com/tiffin"
        ogImage="/images/tiffin-og.jpg"
      />

      <header className="border-b border-[#D7CBB8] bg-[#FBF7F0]/90 backdrop-blur sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="font-extrabold tracking-tight text-lg text-[#1C2B22]" aria-label="MatchRV home">
            Match<span className="text-[#3F5C45]">RV</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm font-semibold text-[#5C6B60]">
            <Link href="/tiffin?view=swipe" className="hover:text-[#1C2B22]">Swipe</Link>
            <Link href="/tiffin" className="hover:text-[#1C2B22]">Grid</Link>
            <Link href="/shop" className="hover:text-[#1C2B22]">All RVs</Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-[#D7CBB8]">
        <img
          src="/images/tiffin-og.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1C2B22]/88 via-[#1C2B22]/70 to-[#1C2B22]/35" />
        <div className="relative max-w-6xl mx-auto px-4 py-16 sm:py-24">
          <p className="font-app-mono text-[#D7CBB8] text-xs font-bold uppercase tracking-[0.22em] mb-4">
            Ritual · swipe or grid
          </p>
          <h1
            className="text-4xl sm:text-6xl font-extrabold tracking-tight text-[#F6F1E7] max-w-3xl"
            style={{ fontFamily: "'Instrument Serif', serif" }}
          >
            Tiffin motorhomes, from live dealer listings.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-[#F3EEE4] leading-relaxed">
            Browse Allegro, Phaeton, Wayfarer, Zephyr, and the rest of the Tiffin motorhome lineup.
            Every coach here is a dealer listing on MatchRV. Confirm price and availability with the dealer.
          </p>
          <p className="mt-6 inline-flex rounded-full bg-[#F6F1E7] text-[#1C2B22] px-4 py-2 text-sm font-bold" data-testid="tiffin-live-count">
            {countLabel}
          </p>
          <p className="mt-4 text-sm text-[#D7CBB8] max-w-2xl">
            MatchRV is an independent shopping site. This page is not sponsored or endorsed by Tiffin.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/tiffin?view=swipe"
              className="rounded-full bg-[#F6F1E7] text-[#1C2B22] font-bold px-5 py-3 text-sm"
            >
              Start swiping
            </Link>
            <Link
              href="/tiffin"
              className="rounded-full border border-[#F6F1E7]/70 text-[#F6F1E7] font-bold px-5 py-3 text-sm"
            >
              Open the grid
            </Link>
          </div>
        </div>
      </section>

      <ShopExplorer
        basePath="/tiffin"
        defaultView="grid"
        sectionId="tiffin-explorer"
        heading="Shop Tiffin motorhomes"
        subheading="Same Ritual swipe and grid as MatchRV, limited to Tiffin motorhomes. Switch views without losing your filters."
        lockedMake="Tiffin"
        seriesOptions={seriesOptions}
        tone="forest"
        hideTypeFilter
      />

      <footer className="px-4 py-10 text-sm text-[#5C6B60]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p>MatchRV · dealer listings only · photos and asking prices come from the listing dealer.</p>
          <p>
            <Link href="/privacy" className="underline hover:text-[#1C2B22]">Privacy</Link>
            {" · "}
            <Link href="/contact" className="underline hover:text-[#1C2B22]">Contact</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
