import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, ChevronDown, Layers, Scale, Search, Sparkles } from "lucide-react";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";
import { classifyHost } from "@/lib/site-host";
import { cardTitle, formatPrice, type SwipeCard } from "@/lib/swipe-deck";
import "./luxury.css";

function luxuryServiceLink(path: string) {
  if (typeof window === "undefined") return path;
  const params = new URLSearchParams(window.location.search);
  const utm = new URLSearchParams();
  for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
    const v = params.get(key);
    if (v) utm.set(key, v.slice(0, 80));
  }
  const next = new URL(path, window.location.origin);
  for (const [key, value] of utm) next.searchParams.set(key, value);
  return next.pathname + next.search + next.hash;
}

const BASE = import.meta.env.BASE_URL || "/";
const CORE_BRANDS = ["Tiffin", "Newmar", "Foretravel"] as const;
const LUXURY_BRAND_CHOICES = [
  "Tiffin",
  "Newmar",
  "Foretravel",
  "Entegra Coach",
  "American Coach",
  "Newell Coach",
  "Marathon Coach",
  "Liberty Coach",
  "Millennium Luxury Coaches",
  "Featherlite Coaches",
  "Emerald Luxury Coaches",
  "LOKI Coach",
  "Country Coach",
  "Monaco",
  "Tiffin,Newmar",
  "Tiffin,Newmar,Foretravel",
] as const;

const SPECIALTY = [
  {
    make: "Newell Coach",
    copy: "Commissioned and pre-owned custom motorcoaches. Compare layout, build documentation, service history and installed equipment.",
    models: ["P50"],
  },
  {
    make: "Prevost conversion",
    copy: "Find a finished motorcoach, not a passenger bus or bare shell. Specify your preferred platform, conversion year and layout.",
    models: ["H3-45", "X3-45", "Legacy Prevost"],
  },
  {
    make: "Entegra Coach",
    copy: "Explore flagship and premium diesel coaches by model year, including pre-owned lines.",
    models: ["Cornerstone Reserve", "Cornerstone", "Anthem", "Aspire", "Reatta XL", "Reatta"],
  },
  {
    make: "American Coach",
    copy: "Search for the floorplan and equipment you want in a premium American Coach diesel pusher.",
    models: ["American Eagle", "American Dream", "American Heritage"],
  },
] as const;

// Names from Prevost's converter-partner directory. Chassis and converter are distinct.
const CONVERTERS = [
  { make: "Marathon Coach", copy: "Request a Marathon conversion and specify the build number or desired floorplan.", href: undefined },
  { make: "Liberty Coach", copy: "Explore an Elegant Lady or a pre-owned Liberty conversion by build year.", href: undefined },
  { make: "Millennium Luxury Coaches", copy: "Specify your preferred Millennium conversion, layout and installed systems.", href: undefined },
  { make: "LOKI Coach", copy: "Explore verified H3-45 VIP motorcoach conversions by double-, triple- or quad-slide layout.", href: "/loki" },
  { make: "Featherlite Coaches", copy: "Request a completed Featherlite motorcoach conversion with your preferred configuration.", href: undefined },
  { make: "Emerald Luxury Coaches", copy: "Search for an Emerald-converted Prevost with the equipment and finish you prefer.", href: undefined },
] as const;

type RequestBrand =
  | "Any brand"
  | (typeof CORE_BRANDS)[number]
  | (typeof SPECIALTY)[number]["make"]
  | (typeof CONVERTERS)[number]["make"]
  | "Country Coach"
  | "Blue Bird Wanderlodge"
  | "Monaco"
  | "Beaver";

const NEWMAR_SERIES = [
  "Bay Star",
  "Bay Star Sport",
  "Canyon Star",
  "Kountry Star",
  "Northern Star",
  "Ventana",
  "Dutch Star",
  "New Aire",
  "Mountain Aire",
  "London Aire",
  "Essex",
  "King Aire",
  "Super Star",
  "Supreme Aire",
  "Grand Star",
];

// Strictly verified Luxury Class A diesel & completed conversion families ONLY.
// Excludes Class B, Class B+, Class C, Super C, and gas models (Wayfarer, Allegro Bay,
// Allegro Open Road, Bay Star, Bay Star Sport, Canyon Star, Super Star, Supreme Aire, Grand Star).
const LUXURY_SERIES = [
  "Zephyr",
  "Allegro Bus",
  "Phaeton",
  "Allegro RED",
  "Allegro Breeze",
  "Byway",
  "King Aire",
  "Essex",
  "London Aire",
  "Mountain Aire",
  "New Aire",
  "Dutch Star",
  "Ventana",
  "Kountry Star",
  "REALM",
  "Presidential",
  "IH-45",
  "Phenix",
  "Nimbus",
  "Cornerstone Reserve",
  "Cornerstone",
  "Anthem",
  "Aspire",
  "Reatta XL",
  "Reatta",
  "American Eagle",
  "American Dream",
  "American Heritage",
  "American Tradition",
  "P50",
  "H3-45",
  "X3-45",
];

const FLAGSHIP_SERIES: Record<string, readonly string[]> = {
  Tiffin: ["Zephyr", "Allegro Bus", "Phaeton", "Allegro RED"],
  Newmar: ["King Aire", "Essex", "London Aire", "Mountain Aire", "New Aire", "Dutch Star"],
  Foretravel: ["REALM", "Presidential", "IH-45"],
  "Entegra Coach": ["Cornerstone Reserve", "Cornerstone", "Anthem", "Aspire"],
  "American Coach": ["American Eagle", "American Dream", "American Heritage"],
  "Newell Coach": ["P50"],
  "Country Coach": ["Magna", "Affinity", "Intrigue"],
  Monaco: ["Signature", "Executive"],
};

const BRAND_COPY: Record<string, string> = {
  Tiffin: "Start with the flagship Zephyr, Allegro Bus, Phaeton and Allegro RED diesel pushers verified with exterior photography.",
  Newmar: "Discover King Aire, Essex, London Aire, Mountain Aire, New Aire, Dutch Star and Ventana diesel pushers.",
  Foretravel: "Explore REALM, Presidential, IH-45 and qualifying historical diesel motorcoaches. Verify equipment and service records for each coach.",
  "Entegra Coach": "Flagship Spartan-chassis diesel pushers including Cornerstone Reserve, Cornerstone, Anthem, Aspire and Reatta.",
  "American Coach": "Verified diesel-pusher lines including American Eagle, American Dream, American Heritage and American Tradition.",
  "Newell Coach": "Bespoke direct-built motorcoaches across modern and classic model years with verified exterior photography.",
  "Marathon Coach": "Completed luxury Prevost conversions distinguishing chassis platform year from Marathon build number.",
  "Liberty Coach": "Completed Elegant Lady and heritage Prevost conversions built on H3-45 and X3-45 platforms.",
  "Millennium Luxury Coaches": "Completed custom Prevost luxury conversions with verified exterior galleries.",
  "Featherlite Coaches": "Completed Featherlite luxury Prevost conversions — trailers and stackers strictly excluded.",
  "LOKI Coach": "Completed H3-45 VIP conversions by slide layout. Expedition and Basecamp truck campers excluded.",
  "Country Coach": "Iconic historical diesel pushers and Prevost conversions evaluated individually.",
  Monaco: "Flagship Signature, Executive, Dynasty and qualifying historical diesel-pusher motorcoaches.",
  Beaver: "Marquis, Contessa and qualifying historical luxury diesel pushers.",
};

const GUIDE = "https://tiffin.matchrv.com/compare/tiffin-vs-newmar";
const GOLD = "bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] transition-colors";
const INPUT = "mt-1.5 w-full bg-[#141413] text-[#F8F5ED] rounded-md border border-[#3B362C] px-3 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9BD86]";
const DARK_INPUT = "mt-1.5 w-full rounded-md border border-white/25 bg-[#1B1A17] p-3 text-[#F8F5ED] text-sm focus-visible:outline-2 focus-visible:outline-[#D9BD86]";

const BUDGETS = [
  ["", "Any budget"],
  ["250000", "Up to $250,000"],
  ["400000", "Up to $400,000"],
  ["600000", "Up to $600,000"],
  ["1000000", "Up to $1 million"],
  ["1500000", "Up to $1.5 million"],
  ["2000000", "Up to $2 million"],
  ["3000000", "Up to $3 million"],
  ["5000000", "Up to $5 million"],
];

const DESCRIPTION =
  "Shop verified Class A diesel pushers and completed luxury bus conversions: Tiffin, Newmar, Foretravel, Entegra Coach, American Coach, Newell Coach, and Prevost conversions including Marathon, Liberty, Millennium, Featherlite, Emerald and LOKI Coach.";
const NEWMAR_DESCRIPTION =
  "Explore new and pre-owned Newmar motorhomes from live dealer listings. Compare floorplans, model years and request a personal coach search on independent MatchRV.";

interface BrandCardSummary {
  make: string;
  total: number;
  flagshipCount?: number;
  photo?: string;
  photos?: string[];
  title?: string;
}

interface LuxuryCatalogSummaryPayload {
  total: number;
  flagshipTotal: number;
  prevostTotal?: number;
  completeGalleryTotal: number;
  duplicatesCollapsed: number;
  brands: BrandCardSummary[];
  converters: Array<{ make: string; total: number; photo?: string; photos?: string[]; title?: string }>;
  slideCounts: Record<string, number>;
  hero: { photo: string; photos: string[]; title: string } | null;
  snapshotVersion: string;
}

interface ConciergeReply {
  intent: string;
  message: string;
  coaches: SwipeCard[];
  totalMatching: number;
  comparison?: Array<{
    brand: string;
    chassisOrPlatform: string;
    flagshipModels: string[];
    keyNotes: string;
  }>;
  nextActions: Array<{ label: string; href: string }>;
  disclaimer: string;
}

function FallbackImage({
  candidates,
  alt,
  className,
  loading = "lazy",
  fetchPriority,
  onExhausted,
}: {
  candidates: string[];
  alt: string;
  className: string;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  onExhausted?: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const src = candidates[idx];
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (idx + 1 < candidates.length) {
          setIdx(idx + 1);
        } else {
          setIdx(candidates.length);
          onExhausted?.();
        }
      }}
    />
  );
}

export function Luxury() {
  const host = typeof window === "undefined" ? "local" : classifyHost(window.location.hostname);
  const isNewmar = host === "newmar";
  const basePath = host === "luxury" || isNewmar ? "/" : "/luxury";

  const [preferredBrand, setPreferredBrand] = useState<RequestBrand>("Any brand");
  const [preferredModel, setPreferredModel] = useState("");
  const [heroCoach, setHeroCoach] = useState<{ photos: string[]; title: string } | null>(null);
  const [luxurySummary, setLuxurySummary] = useState<LuxuryCatalogSummaryPayload | null>(null);
  const [newmarSummary, setNewmarSummary] = useState<BrandCardSummary | null>(null);

  const requestSearch = (brand: RequestBrand, model = "") => {
    setPreferredBrand(brand);
    setPreferredModel(model);
  };

  // Luxury: single-source verified summary endpoint (strict eligibility, deduplicated, exterior photos only).
  useEffect(() => {
    if (isNewmar) return;
    const controller = new AbortController();
    fetch(`${BASE}api/luxury/catalog/summary`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("summary");
        return (await res.json()) as LuxuryCatalogSummaryPayload;
      })
      .then((data) => {
        if (controller.signal.aborted || typeof data.total !== "number") return;
        setLuxurySummary(data);
        if (data.hero && (data.hero.photos?.length || data.hero.photo)) {
          setHeroCoach({
            photos: data.hero.photos?.length ? data.hero.photos : [data.hero.photo],
            title: data.hero.title,
          });
        }
      })
      .catch(() => {
        /* Never display invented counts or placeholder images. */
      });
    return () => controller.abort();
  }, [isNewmar]);

  // Newmar dedicated host keeps its own unaltered single-brand catalog scope.
  useEffect(() => {
    if (!isNewmar) return;
    const controller = new AbortController();
    fetch(`${BASE}api/swipe/catalog?make=Newmar&motorhomes=1&limit=1`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("catalog");
        const data = await res.json();
        if (typeof data.total !== "number") throw new Error("count");
        const item: SwipeCard | undefined = data.items?.[0];
        if (!controller.signal.aborted) {
          setNewmarSummary({
            make: "Newmar",
            total: data.total,
            photo: item?.photo,
            photos: item?.photos?.length ? item.photos : item?.photo ? [item.photo] : [],
            title: item ? cardTitle(item) : undefined,
          });
        }
      })
      .catch(() => {
        /* Never display invented counts. */
      });
    fetch(`${BASE}api/swipe/catalog?make=Newmar&series=King%20Aire&motorhomes=1&limit=1`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        const item: SwipeCard | undefined = data.items?.[0];
        if (!controller.signal.aborted && item?.photo && item.make && item.model && typeof item.year === "number") {
          setHeroCoach({
            photos: item.photos?.length ? item.photos : [item.photo],
            title: cardTitle(item),
          });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isNewmar]);

  const cardsToShow: BrandCardSummary[] = isNewmar
    ? newmarSummary
      ? [newmarSummary]
      : []
    : (luxurySummary?.brands ?? []).slice(0, 6);

  const total = isNewmar ? newmarSummary?.total : luxurySummary?.total;
  const inventoryLink = (make: string, series = "") =>
    luxuryServiceLink(
      `${basePath}?make=${encodeURIComponent(make)}${series ? "&series=" + encodeURIComponent(series) : ""}#luxury-explorer`,
    );

  return (
    <div className="luxury-experience min-h-screen bg-[#0D0D0C] text-[#F8F5ED]">
      <SEO
        title={isNewmar ? "Newmar motorhomes for sale" : "Luxury motorcoaches for sale & personal search | MatchRV"}
        description={isNewmar ? NEWMAR_DESCRIPTION : DESCRIPTION}
        canonical={isNewmar ? "https://newmar.matchrv.com/" : "https://luxury.matchrv.com/"}
        ogImage="/home-assets/hero-night.webp"
      />
      <header className="bg-[#0D0D0C] text-[#F8F5ED] border-b border-white/10">
        <div className="max-w-7xl mx-auto px-5 lg:px-10 py-5 flex flex-wrap gap-x-7 gap-y-4 items-center justify-between">
          <a href={luxuryServiceLink(basePath)} aria-label="MatchRV Luxury home" className="flex items-center gap-3">
            <span className="font-app-display text-xl font-bold tracking-tight">
              Match<span className="text-[#D9BD86]">RV</span>
            </span>
            <span className="w-px h-7 bg-white/25" aria-hidden="true" />
            <span className="text-sm tracking-[.22em] uppercase font-semibold text-[#D9BD86]">
              {isNewmar ? "Newmar" : "Luxury"}
            </span>
          </a>
          <nav aria-label="Luxury navigation" className="flex flex-wrap gap-4 sm:gap-6 text-sm items-center">
            <a href="#luxury-explorer" className="hover:text-[#D9BD86]">Inventory</a>
            {!isNewmar && <a href="#prevost-conversions" className="hover:text-[#D9BD86]">Prevost Conversions</a>}
            {!isNewmar && <a href="#collections" className="hover:text-[#D9BD86]">Collections</a>}
            {!isNewmar && <a href={luxuryServiceLink("/loki")} className="hover:text-[#D9BD86]">LOKI Coach</a>}
            {!isNewmar && <a href="#concierge-agent" className="hover:text-[#D9BD86]">Concierge</a>}
            {!isNewmar && (
              <>
                <a href={luxuryServiceLink("/factory-order")} className="hover:text-[#D9BD86]">Factory order</a>
                <a href={luxuryServiceLink("/private-collection")} className="hover:text-[#D9BD86]">Private Collection</a>
                <a href={luxuryServiceLink("/seller-application")} className="hover:text-[#D9BD86]">Sell</a>
                <a href={luxuryServiceLink("/luxury-registry")} className="hover:text-[#D9BD86]">Registry</a>
              </>
            )}
            <a href={GUIDE} className="hover:text-[#D9BD86]">Guide</a>
            <a href="/compare" className="hover:text-[#D9BD86]">Compare</a>
            <a href="#wanted" className={`rounded-md px-4 py-2 font-semibold ${GOLD}`}>Personal search</a>
          </nav>
        </div>
      </header>

      <main>
        <section className="luxury-hero bg-[#0D0D0C] text-[#F8F5ED]" aria-labelledby="luxury-hero-heading">
          <div className="max-w-[1500px] mx-auto grid lg:grid-cols-[.88fr_1.12fr]">
            <div className="px-6 lg:px-14 py-16 sm:py-24 lg:py-28 flex flex-col justify-center">
              <p className="uppercase tracking-[.22em] text-[#D9BD86] text-xs font-semibold mb-6">
                {isNewmar ? "The Newmar collection" : "Curated Class A diesel & luxury conversions"}
              </p>
              <h1 id="luxury-hero-heading" className="font-serif tracking-[-.04em] text-5xl sm:text-6xl xl:text-7xl leading-[1.03]">
                {isNewmar ? (
                  <>Find the Newmar<br /> that feels like home.</>
                ) : (
                  <>Exceptional coaches.<br /><span className="text-[#D9BD86]">Extraordinary journeys.</span></>
                )}
              </h1>
              <p className="text-base sm:text-lg text-[#D8D3C8] max-w-xl mt-6 leading-relaxed">
                {isNewmar
                  ? "Explore new and pre-owned Newmar motorhomes. Find the model, floorplan and asking price that fit your next chapter."
                  : "Verified Class A diesel pushers and completed luxury bus conversions — strictly excluding Class B, C, Super C, gas models, bare shells, and photoless listings."}
              </p>
              <div className="flex gap-3 flex-wrap mt-8">
                <a href="#finder" className={`inline-flex items-center gap-3 px-6 py-3.5 rounded-md font-semibold ${GOLD}`}>
                  Explore inventory <ArrowRight size={18} />
                </a>
                {!isNewmar ? (
                  <>
                    <a
                      href={luxuryServiceLink(`${basePath}?chassis=Prevost#luxury-explorer`)}
                      className="inline-flex items-center gap-2 border border-[#D9BD86]/60 rounded-md px-6 py-3.5 font-semibold hover:bg-white/10"
                    >
                      Prevost Conversions
                      {typeof luxurySummary?.prevostTotal === "number" && luxurySummary.prevostTotal > 0 ? (
                        <span className="text-xs font-semibold text-[#D9BD86]">({luxurySummary.prevostTotal})</span>
                      ) : null}
                    </a>
                    <a href={luxuryServiceLink("/loki")} className="inline-flex items-center border border-white/25 rounded-md px-5 py-3.5 font-semibold text-[#E7D6B5] hover:bg-white/10">
                      LOKI Coach
                    </a>
                  </>
                ) : (
                  <a href="#wanted" className="inline-flex items-center border border-[#D9BD86]/60 rounded-md px-6 py-3.5 font-semibold hover:bg-white/10">
                    Personal coach search
                  </a>
                )}
              </div>
              <p className="text-sm text-[#BDB6A8] mt-7">
                {typeof total === "number" ? `${total.toLocaleString("en-US")} verified coaches in the current catalog · ` : ""}
                Browse and compare without signing in.
              </p>
            </div>
            <div className="luxury-hero-visual min-h-[260px] sm:min-h-[380px] lg:min-h-[560px] relative overflow-hidden bg-[#141413]">
              {heroCoach ? (
                <>
                  <FallbackImage
                    candidates={heroCoach.photos}
                    alt={heroCoach.title}
                    loading="eager"
                    fetchPriority="high"
                    className="absolute inset-0 h-full w-full object-cover"
                    onExhausted={() => setHeroCoach(null)}
                  />
                  <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/85 to-transparent p-6 pt-16">
                    <p className="text-xs tracking-widest uppercase text-[#E7D6B5]">Verified flagship gallery</p>
                    <p className="mt-1 text-lg text-white font-serif">{heroCoach.title}</p>
                  </div>
                </>
              ) : (
                <div aria-hidden="true" className="absolute inset-0 luxury-hero-fallback" />
              )}
            </div>
          </div>
        </section>

        <section id="finder" className="relative max-w-7xl mx-auto px-5 lg:px-10 mt-9">
          <form className="bg-[#141413] border border-[#2C2822] p-5 sm:p-7 rounded-lg" action={basePath + "#luxury-explorer"} method="get">
            {typeof window !== "undefined" &&
              ["utm_source", "utm_medium", "utm_campaign"].map((key) => {
                const value = new URLSearchParams(window.location.search).get(key);
                return value ? <input key={key} type="hidden" name={key} value={value.slice(0, 80)} /> : null;
              })}
            <div className="flex flex-wrap justify-between gap-2 items-baseline mb-5">
              <h2 className="font-serif text-2xl text-[#F8F5ED]">Find your next motorcoach</h2>
              <span className="text-sm text-[#BDB6A8]">Verified exterior photography required</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 items-end">
              {!isNewmar ? (
                <label className="text-sm font-semibold text-[#E6E1D6]">
                  Brand or converter
                  <select name="make" className={INPUT}>
                    <option value="">All verified luxury brands</option>
                    {LUXURY_BRAND_CHOICES.map((make) => (
                      <option key={make} value={make}>
                        {make === "Tiffin,Newmar" ? "Tiffin & Newmar" : make === "Tiffin,Newmar,Foretravel" ? "Tiffin, Newmar & Foretravel" : make}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <>
                  <input type="hidden" name="make" value="Newmar" />
                  <label className="text-sm font-semibold text-[#E6E1D6]">
                    Model
                    <select name="series" className={INPUT}>
                      <option value="">Any Newmar</option>
                      {NEWMAR_SERIES.map((series) => (
                        <option key={series}>{series}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <label className="text-sm font-semibold text-[#E6E1D6]">
                Condition
                <select name="condition" className={INPUT}>
                  <option value="">New &amp; pre-owned</option>
                  <option value="new">New</option>
                  <option value="used">Pre-owned</option>
                </select>
              </label>
              <label className="text-sm font-semibold text-[#E6E1D6]">
                Budget
                <select name="price_max" className={INPUT}>
                  {BUDGETS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-[#E6E1D6]">
                ZIP code
                <input name="zip" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} className={INPUT} placeholder="Nationwide" />
              </label>
              <button className={`flex items-center gap-2 justify-center rounded-md p-3 font-semibold ${GOLD}`}>
                <Search size={18} /> View coaches
              </button>
            </div>
          </form>
        </section>

        {!isNewmar && (
          <section aria-labelledby="luxury-services-heading" className="max-w-7xl mx-auto px-5 lg:px-10 pt-14 sm:pt-20">
            <div className="mb-7">
              <h2 id="luxury-services-heading" className="font-serif tracking-tight text-4xl sm:text-5xl">
                A more personal way to buy or sell.
              </h2>
              <p className="mt-3 text-[#BDB6A8] max-w-2xl">
                Whether you are planning a new build or waiting for a particular pre-owned coach, begin with the service that fits your plans.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ["/factory-order", "Factory Order", "Design your next coach and request guidance on the appropriate factory or dealer ordering process.", "Plan a build"],
                ["/private-collection", "Private Collection", "Discover reviewed private-owner offerings. Availability and price must be reconfirmed.", "View collection"],
                ["/seller-application", "Sell your coach", "Apply to present your coach in an independently reviewed collection.", "Apply to sell"],
                ["/luxury-registry", "Luxury Registry", "Share what you seek and request consent-based matching alerts.", "Join the Registry"],
              ].map(([url, title, description, action]) => (
                <article key={url} className="bg-[#141413] border border-[#2C2822] p-6 flex flex-col rounded-lg">
                  <h3 className="font-serif text-2xl text-[#F8F5ED]">{title}</h3>
                  <p className="text-[#BDB6A8] text-sm leading-relaxed mt-3 mb-6 flex-1">{description}</p>
                  <a className="text-[#D9BD86] font-semibold inline-flex items-center gap-2 hover:text-[#E8D1A5]" href={luxuryServiceLink(url)}>
                    {action} <ArrowRight size={17} />
                  </a>
                </article>
              ))}
            </div>
          </section>
        )}

        <section id="collections" className="max-w-7xl mx-auto px-5 lg:px-10 py-14 sm:py-20">
          <div className="mb-8 flex flex-wrap justify-between items-end gap-4">
            <div>
              <h2 className="font-serif tracking-tight text-4xl sm:text-5xl">
                {isNewmar ? "Explore the Newmar lineup" : "The motorcoach collections"}
              </h2>
              <p className="mt-3 text-[#BDB6A8] max-w-xl">
                Begin with a manufacturer or conversion builder, then compare verified coaches by year, slides, layout and asking price.
              </p>
            </div>
            <a href={isNewmar ? "https://luxury.matchrv.com/" : GUIDE} className="font-semibold inline-flex gap-2 items-center text-[#D9BD86]">
              {isNewmar ? "Explore luxury coaches" : "Tiffin vs. Newmar guide"} <ArrowRight size={17} />
            </a>
          </div>
          {cardsToShow.length > 0 && (
            <div className={`grid gap-6 ${isNewmar ? "md:grid-cols-1" : "md:grid-cols-2 lg:grid-cols-3"}`}>
              {cardsToShow.map((summary) => {
                const make = summary.make;
                const photoCandidates = summary.photos?.length ? summary.photos : summary.photo ? [summary.photo] : [];
                return (
                  <article key={make} className={`bg-[#141413] border border-[#2C2822] overflow-hidden rounded-lg flex ${isNewmar ? "flex-col md:flex-row" : "flex-col"}`}>
                    {photoCandidates.length > 0 ? (
                      <FallbackImage
                        candidates={photoCandidates}
                        alt={summary.title || `${make} motorcoach from current inventory`}
                        className={`w-full object-cover h-64 sm:h-72 ${isNewmar ? "md:w-1/2 md:h-auto" : ""}`}
                      />
                    ) : null}
                    <div className="p-6 sm:p-7 flex flex-col flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="font-serif text-3xl text-[#F8F5ED]">{make}</h3>
                        <span className="text-sm text-[#D9BD86] font-semibold" data-testid={`luxury-count-${make.toLowerCase().replace(/\s+/g, "-")}`}>
                          {summary.total.toLocaleString("en-US")} verified coaches
                        </span>
                      </div>
                      <p className="text-[#BDB6A8] text-sm leading-relaxed mt-3">{BRAND_COPY[make] ?? "Verified Class A diesel motorcoaches with exterior photography."}</p>
                      {(FLAGSHIP_SERIES[make]?.length ?? 0) > 0 && (
                        <div className="flex gap-2 flex-wrap my-5">
                          {FLAGSHIP_SERIES[make]!.map((series) => (
                            <a key={series} href={inventoryLink(make, series)} className="px-3 py-1.5 text-xs font-semibold rounded border border-[#D9BD86]/35 text-[#E7D6B5] hover:bg-white/10">
                              {series}
                            </a>
                          ))}
                        </div>
                      )}
                      <a href={inventoryLink(make)} className="font-semibold inline-flex gap-2 items-center text-[#D9BD86] mt-auto hover:text-[#E8D1A5]">
                        Shop {make} <ArrowRight size={17} />
                      </a>
                      {!isNewmar && (make === "Tiffin" || make === "Newmar") && (
                        <a href={`https://${make.toLowerCase()}.matchrv.com/`} className="text-xs underline text-[#A7A093] mt-3">
                          Visit the dedicated {make} experience
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {!isNewmar && (
          <section
            id="prevost-conversions"
            aria-labelledby="prevost-conversions-heading"
            className="max-w-7xl mx-auto px-5 lg:px-10 pb-14 sm:pb-20"
          >
            <div className="mb-8 flex flex-wrap justify-between items-end gap-4">
              <div>
                <p className="uppercase tracking-[.22em] text-[#D9BD86] text-xs font-semibold mb-3">
                  Prevost chassis · Custom coachbuilders
                </p>
                <h2 id="prevost-conversions-heading" className="font-serif tracking-tight text-4xl sm:text-5xl">
                  The Prevost conversions
                </h2>
                <p className="mt-3 text-[#BDB6A8] max-w-3xl leading-relaxed">
                  Prevost supplies the underlying coach shell; the conversion builder finishes the living space and systems. Explore verified completed conversions from{" "}
                  <a href="https://prevostcar.com/motorhome/converter-partners" className="underline text-[#E7D6B5] underline-offset-4">
                    Prevost’s converter builders
                  </a>
                  . MatchRV is independent and not affiliated with these builders.
                </p>
              </div>
              <a
                href={luxuryServiceLink(`${basePath}?chassis=Prevost#luxury-explorer`)}
                className="font-semibold inline-flex gap-2 items-center text-[#D9BD86] hover:text-[#E8D1A5]"
              >
                {typeof luxurySummary?.prevostTotal === "number" && luxurySummary.prevostTotal > 0
                  ? `Shop all ${luxurySummary.prevostTotal.toLocaleString("en-US")} Prevost conversions`
                  : "Browse Prevost conversions"}{" "}
                <ArrowRight size={17} />
              </a>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {CONVERTERS.map((item) => {
                const live = luxurySummary?.converters?.find((c) => c.make === item.make);
                const liveCount = live?.total ?? 0;
                const photoCandidates = live?.photos?.length ? live.photos : live?.photo ? [live.photo] : [];
                return (
                  <article key={item.make} className="bg-[#141413] border border-[#2C2822] overflow-hidden rounded-lg flex flex-col">
                    {photoCandidates.length > 0 ? (
                      <FallbackImage
                        candidates={photoCandidates}
                        alt={live?.title || `${item.make} Prevost conversion`}
                        className="w-full h-56 object-cover"
                      />
                    ) : null}
                    <div className="p-6 flex flex-col flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-serif text-2xl sm:text-3xl text-[#F8F5ED]">{item.make}</h3>
                        {liveCount > 0 ? (
                          <span
                            className="text-xs font-semibold uppercase tracking-wider text-[#D9BD86]"
                            data-testid={`converter-count-${item.make.toLowerCase().replace(/\s+/g, "-")}`}
                          >
                            {liveCount} verified
                          </span>
                        ) : (
                          <span className="text-xs uppercase tracking-wider text-[#8E877A]">
                            Personal search
                          </span>
                        )}
                      </div>
                      <p className="mt-3 text-sm text-[#BDB6A8] leading-relaxed flex-1">{item.copy}</p>
                      {item.make === "LOKI Coach" && (
                        <div className="flex gap-2 flex-wrap mt-4">
                          {[
                            ["Double slide", "/loki?slides=2"],
                            ["Triple slide", "/loki?slides=3"],
                            ["Quad slide", "/loki?slides=4"],
                          ].map(([label, href]) => (
                            <a key={label} href={luxuryServiceLink(href)} className="px-3 py-1.5 text-xs font-semibold rounded border border-[#D9BD86]/35 text-[#E7D6B5] hover:bg-white/10">
                              {label}
                            </a>
                          ))}
                        </div>
                      )}
                      <div className="mt-5 flex flex-wrap gap-4 items-center">
                        {item.href ? (
                          <a href={luxuryServiceLink(item.href)} className="font-semibold text-sm text-[#D9BD86] inline-flex items-center gap-2 hover:text-[#E8D1A5]">
                            {liveCount > 0 ? `Shop ${liveCount} LOKI builds` : "View LOKI Coach collection"} <ArrowRight size={16} />
                          </a>
                        ) : liveCount > 0 ? (
                          <a href={inventoryLink(item.make)} className="font-semibold text-sm text-[#D9BD86] inline-flex items-center gap-2 hover:text-[#E8D1A5]">
                            Shop {item.make} <ArrowRight size={16} />
                          </a>
                        ) : (
                          <a href="#wanted" onClick={() => requestSearch(item.make)} className="font-semibold text-sm text-[#D9BD86] inline-flex items-center gap-2 hover:text-[#E8D1A5]">
                            Request a search <ArrowRight size={16} />
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <p className="mt-5 text-xs text-[#BDB6A8]">
              Bare bus shells, commercial passenger buses, LOKI Expedition/Basecamp trucks, and Featherlite trailers/stackers are strictly excluded from Luxury.
            </p>
          </section>
        )}

        <ShopExplorer
          basePath={basePath}
          defaultView="grid"
          sectionId="luxury-explorer"
          heading={isNewmar ? "Newmar motorhomes for sale" : "Verified luxury motorcoaches"}
          subheading={
            isNewmar
              ? "Filter current dealer listings by series, price, model year, size and location."
              : "Strictly Class A diesel pushers and verified completed conversions with usable exterior photography. Filter by builder, series, slide count, year, price or location."
          }
          lockedMake={isNewmar ? "Newmar" : undefined}
          brandChoices={isNewmar ? undefined : LUXURY_BRAND_CHOICES}
          brandScopeLabel="All verified luxury brands"
          seriesOptions={isNewmar ? NEWMAR_SERIES : LUXURY_SERIES}
          hideTypeFilter
          luxuryMode={!isNewmar}
          slideFilter={!isNewmar}
        />

        {!isNewmar && <ConciergeAdvisor />}

        <section className="max-w-7xl mx-auto px-5 lg:px-10 py-14">
          <div className="grid md:grid-cols-[1.1fr_1fr] gap-10 items-center">
            <div>
              <h2 className="font-serif text-4xl">Choose with confidence.</h2>
              <p className="text-[#BDB6A8] leading-relaxed mt-4">
                A coach is more than its nameplate. Evaluate the exact model year, conversion builder, chassis platform, floorplan, equipment, service history and loaded weight before making a decision.
              </p>
              <a href={GUIDE} className="mt-5 inline-flex gap-2 items-center text-[#D9BD86] font-semibold">
                <Scale size={18} /> Compare Tiffin and Newmar <ArrowRight size={17} />
              </a>
            </div>
            <div className="bg-[#141413] border border-[#2C2822] rounded-lg p-5 sm:p-7">
              <h3 className="font-serif text-2xl mb-4">Your shortlist deserves a closer look</h3>
              {[
                "Can I use the kitchen and bathroom with the slides in?",
                "Does the specific coach have the chassis, payload and towing ratings I need?",
                "What are the service history, conversion year, inspection results and actual included options?",
              ].map((question) => (
                <div key={question} className="flex items-start gap-3 border-t border-white/10 py-3 text-sm text-[#D8D3C8]">
                  <CheckCircle2 size={18} className="shrink-0 text-[#D9BD86]" />
                  {question}
                </div>
              ))}
              <div className="flex gap-5 flex-wrap pt-2">
                <a href="/compare" className="font-semibold text-[#D9BD86] text-sm inline-flex items-center gap-2">
                  <Scale size={17} /> Compare selected coaches
                </a>
                <a href={luxuryServiceLink(basePath + "?view=swipe#luxury-explorer")} className="font-semibold text-[#D9BD86] text-sm inline-flex items-center gap-2">
                  <Layers size={17} /> Swipe inventory
                </a>
              </div>
            </div>
          </div>
        </section>

        {!isNewmar && (
          <section aria-labelledby="specialty-title" className="bg-[#141413] text-[#F8F5ED] border-y border-white/10 px-5 lg:px-10 py-16 sm:py-24">
            <div className="max-w-7xl mx-auto">
              <h2 id="specialty-title" className="font-serif tracking-tight text-4xl sm:text-5xl">Beyond the catalog</h2>
              <p className="mt-4 text-[#D4D0C8] max-w-2xl leading-relaxed">
                Looking for a particular custom coach, conversion or flagship series? Tell MatchRV what you want. These are personal-search options, not a claim of current availability.
              </p>
              <div className="grid sm:grid-cols-2 gap-px bg-white/15 border border-white/15 mt-10">
                {SPECIALTY.map((item) => (
                  <article key={item.make} className="bg-[#0D0D0C] p-7 sm:p-9 flex flex-col">
                    <h3 className="font-serif text-3xl">{item.make}</h3>
                    <p className="mt-3 text-[#D4D0C8] leading-relaxed flex-1">{item.copy}</p>
                    {item.models.length > 0 && (
                      <div className="flex gap-2 flex-wrap mt-5">
                        {item.models.map((model) => (
                          <a key={model} href="#wanted" onClick={() => requestSearch(item.make, model)} className="px-3 py-2 text-sm border border-[#D9BD86]/40 text-[#E7D6B5] hover:bg-white/10">
                            {model}
                          </a>
                        ))}
                      </div>
                    )}
                    <a href="#wanted" onClick={() => requestSearch(item.make)} className="mt-6 font-semibold text-[#D9BD86] inline-flex items-center gap-2">
                      Request a search <ArrowRight size={17} />
                    </a>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        <Concierge
          isNewmar={isNewmar}
          preferredBrand={preferredBrand}
          setPreferredBrand={(value) => requestSearch(value)}
          preferredModel={preferredModel}
          setPreferredModel={setPreferredModel}
        />

        <section className="max-w-4xl mx-auto px-5 py-14">
          <h2 className="font-serif text-4xl mb-7">The details that matter</h2>
          {[
            [
              "Is MatchRV affiliated with these manufacturers?",
              "No. MatchRV is an independent RV marketplace, not a manufacturer or authorized representative. Listings come from dealers; compare the actual unit and confirm specifications, price and availability with the seller.",
            ],
            [
              "Can I compare without creating an account?",
              "Yes. Add coaches to the comparison list as you browse. An account may be required to save searches across visits or devices, but browsing and comparing do not require sign-in.",
            ],
            [
              "Why are Class B, Class C, Super C and gas motorhomes excluded here?",
              "MatchRV Luxury is curated exclusively for approved Class A diesel pushers and verified completed luxury bus conversions with usable exterior photography. You can still browse all RV categories on matchrv.com.",
            ],
            [
              "Who receives my inquiry?",
              "A listing inquiry uses MatchRV’s dealer-inquiry process for that specific coach. A personal search request goes to MatchRV first, not automatically to a dealer.",
            ],
            ...(!isNewmar
              ? [
                  [
                    "Is a Prevost the same as Marathon or LOKI Coach?",
                    "No. Prevost is the platform builder. Marathon, Liberty, Millennium, LOKI, Featherlite and Emerald are conversion builders. Check both the chassis and conversion year and the individual build documentation.",
                  ],
                ]
              : []),
          ].map(([question, answer]) => (
            <details key={question} className="border-b border-white/15 py-5 group">
              <summary className="list-none cursor-pointer flex justify-between gap-4 items-center font-semibold text-[#F8F5ED]">
                {question}
                <ChevronDown size={18} className="shrink-0 group-open:rotate-180 text-[#D9BD86]" />
              </summary>
              <p className="mt-3 leading-relaxed text-[#BDB6A8]">{answer}</p>
            </details>
          ))}
        </section>
      </main>

      <footer className="bg-[#090908] text-[#BDB6A8] border-t border-white/10 px-5 lg:px-10 py-9">
        <div className="max-w-7xl mx-auto flex flex-wrap justify-between gap-6 text-sm">
          <div>
            <p className="font-semibold text-[#D9BD86] mb-2">MatchRV Luxury</p>
            <p>Independent marketplace. No manufacturer endorsement.</p>
          </div>
          <nav aria-label="Company" className="flex flex-wrap gap-4 items-center">
            <a href="https://matchrv.com/" className="hover:text-[#F8F5ED]">All RVs</a>
            <a href={luxuryServiceLink("/loki")} className="hover:text-[#F8F5ED]">LOKI Coach</a>
            <a href="https://matchrv.com/privacy" className="hover:text-[#F8F5ED]">Privacy</a>
            <a href="https://matchrv.com/terms" className="hover:text-[#F8F5ED]">Terms</a>
            <a href="https://matchrv.com/contact" className="hover:text-[#F8F5ED]">Contact</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

const CONCIERGE_PROMPTS = [
  "Compare King Aire vs Cornerstone",
  "Quad-slide Prevost",
  "Commission a factory build",
  "Sell my luxury coach",
];

function ConciergeAdvisor() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<ConciergeReply | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ask = async (prompt: string) => {
    const trimmed = prompt.trim();
    if (!trimmed || loading) return;
    setQuery(trimmed);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BASE}api/luxury/agent/concierge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed, limit: 4 }),
      });
      const data = (await res.json().catch(() => ({}))) as ConciergeReply & { error?: string };
      if (!res.ok) throw new Error(data.error || "Concierge temporarily unavailable.");
      setReply(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Concierge temporarily unavailable.");
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(query);
  };

  return (
    <section id="concierge-agent" aria-labelledby="concierge-agent-heading" className="max-w-7xl mx-auto px-5 lg:px-10 pt-14">
      <div className="rounded-lg border border-[#D9BD86]/35 bg-[#141413] p-6 sm:p-8" data-ph-no-capture>
        <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-[.2em] text-[#D9BD86] font-semibold">
          <Sparkles size={15} /> MatchRV Luxury Concierge
        </div>
        <h2 id="concierge-agent-heading" className="font-serif text-3xl sm:text-4xl mt-2 text-[#F8F5ED]">
          Ask about coaches, comparisons, or builds.
        </h2>
        <p className="text-sm text-[#BDB6A8] mt-2 max-w-2xl">
          Grounded strictly in the verified Luxury catalog — zero fabricated listings or specs. Ask to compare flagship models, filter by slides or builder, commission a factory order, or list a private coach.
        </p>

        <div className="flex flex-wrap gap-2 mt-5">
          {CONCIERGE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void ask(prompt)}
              className="rounded-full border border-[#D9BD86]/40 px-3.5 py-1.5 text-xs font-semibold text-[#E7D6B5] hover:bg-white/10"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="mt-4 flex flex-col sm:flex-row gap-3" data-ph-no-capture>
          <input
            aria-label="Ask the Luxury Concierge"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={500}
            placeholder="e.g., Triple-slide Marathon Prevost under $1.2M or King Aire vs Zephyr"
            className="flex-1 rounded-md border border-[#3B362C] bg-[#0D0D0C] px-4 py-3 text-sm text-[#F8F5ED] placeholder:text-[#7D7669]"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className={`rounded-md px-6 py-3 text-sm font-semibold disabled:opacity-50 ${GOLD}`}
          >
            {loading ? "Searching…" : "Ask concierge"}
          </button>
        </form>

        {error && (
          <p role="alert" className="mt-4 text-sm text-[#F7D1C6]">
            {error}
          </p>
        )}

        {reply && (
          <div className="mt-6 border-t border-white/10 pt-5 space-y-4" data-testid="luxury-concierge-reply">
            <p className="text-sm sm:text-base text-[#F8F5ED] leading-relaxed">{reply.message}</p>

            {reply.comparison && reply.comparison.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {reply.comparison.map((row) => (
                  <div key={row.brand} className="rounded-md border border-white/10 bg-[#0D0D0C] p-4">
                    <h3 className="font-serif text-lg text-[#D9BD86]">{row.brand}</h3>
                    <p className="text-xs text-[#BDB6A8] mt-1">{row.chassisOrPlatform}</p>
                    <p className="text-xs text-[#E6E1D6] mt-2">{row.flagshipModels.join(" · ")}</p>
                    <p className="text-xs text-[#A7A093] mt-2 leading-relaxed">{row.keyNotes}</p>
                  </div>
                ))}
              </div>
            )}

            {reply.coaches.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {reply.coaches.map((c) => (
                  <a
                    key={c.id}
                    href={`/listing/${encodeURI(c.id)}`}
                    className="rounded-md border border-white/10 bg-[#0D0D0C] overflow-hidden hover:border-[#D9BD86]/60 transition-colors"
                  >
                    <img src={c.photo} alt={cardTitle(c)} referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
                    <div className="p-3">
                      <p className="text-sm font-semibold text-[#F8F5ED] line-clamp-1">{cardTitle(c)}</p>
                      <p className="text-xs text-[#D9BD86] font-semibold mt-1">{formatPrice(c.priceUsd, c.priceOnRequest)}</p>
                    </div>
                  </a>
                ))}
              </div>
            )}

            {reply.nextActions.length > 0 && (
              <div className="flex flex-wrap gap-3 pt-1">
                {reply.nextActions.map((action) => (
                  <a key={action.label} href={action.href.startsWith("/") ? luxuryServiceLink(action.href) : action.href} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D9BD86] hover:underline">
                    {action.label} <ArrowRight size={15} />
                  </a>
                ))}
              </div>
            )}
            <p className="text-xs text-[#8E877A]">{reply.disclaimer}</p>
          </div>
        )}
      </div>
    </section>
  );
}

function Concierge({
  isNewmar,
  preferredBrand,
  setPreferredBrand,
  preferredModel,
  setPreferredModel,
}: {
  isNewmar: boolean;
  preferredBrand: RequestBrand;
  setPreferredBrand: (value: RequestBrand) => void;
  preferredModel: string;
  setPreferredModel: (value: string) => void;
}) {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  return (
    <section id="wanted" className="scroll-mt-8 bg-[#1B1A17] text-[#F8F5ED] px-5 lg:px-10 py-14 sm:py-20">
      <div className="max-w-7xl mx-auto grid md:grid-cols-[.85fr_1.15fr] gap-10 lg:gap-20">
        <div>
          <p className="text-xs uppercase tracking-[.22em] text-[#D9BD86] font-semibold mb-4">Personal coach search</p>
          <h2 className="font-serif text-4xl sm:text-5xl tracking-tight">Let us help you find the right coach.</h2>
          <p className="text-[#D4DDD8] leading-relaxed mt-6">
            Tell us what you want, what you would like to spend and where you plan to shop. MatchRV can help identify relevant options. No obligation to buy.
          </p>
          <p className="text-sm text-[#BDB6A8] mt-4">Your request goes to MatchRV, not automatically to a dealer.</p>
        </div>
        {state === "done" ? (
          <div role="status" className="rounded-lg border border-[#D9BD86]/50 p-8 self-start">
            <CheckCircle2 className="text-[#D9BD86] mb-4" />
            <h3 className="font-serif text-2xl">Your search request is received.</h3>
            <p className="mt-3 text-[#D4DDD8]">MatchRV has your details for follow-up. No dealer has been contacted.</p>
            <a href="#luxury-explorer" className="inline-flex mt-5 font-semibold text-[#D9BD86]">
              Continue browsing <ArrowRight size={17} />
            </a>
          </div>
        ) : (
          <form
            className="grid sm:grid-cols-2 gap-4"
            data-ph-no-capture
            onSubmit={async (e) => {
              e.preventDefault();
              if (state === "sending") return;
              const data = new FormData(e.currentTarget);
              setState("sending");
              try {
                const response = await fetch(`${BASE}api/contact`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    name: data.get("name"),
                    email: data.get("email"),
                    subject: "Luxury coach search — MatchRV",
                    mrv_hp: data.get("mrv_hp"),
                    message: `Buyer consented to email follow-up about a luxury coach search. Source: ${isNewmar ? "newmar.matchrv.com" : "MatchRV Luxury"}. Preferred brand: ${isNewmar ? "Newmar" : data.get("brand")}. Preferred model or build: ${data.get("model") || "Not specified"}. Budget: ${data.get("budget")}. ZIP: ${data.get("zip") || "Not provided"}. Timing: ${data.get("timing")}. Details: ${data.get("needs")}`,
                  }),
                });
                if (!response.ok || !(await response.json()).ok) throw new Error("request");
                setState("done");
              } catch {
                setState("error");
              }
            }}
          >
            <input name="mrv_hp" hidden tabIndex={-1} autoComplete="off" />
            {!isNewmar && (
              <label className="text-sm font-semibold">
                Preferred brand
                <select name="brand" className={DARK_INPUT} value={preferredBrand} onChange={(e) => setPreferredBrand(e.target.value as RequestBrand)}>
                  <option>Any brand</option>
                  {[...CORE_BRANDS, ...SPECIALTY.map((item) => item.make), ...CONVERTERS.map((item) => item.make), "Country Coach", "Blue Bird Wanderlodge", "Monaco", "Beaver"].map((make) => (
                    <option key={make}>{make}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-sm font-semibold">
              Model or build (optional)
              <input name="model" maxLength={120} value={preferredModel} onChange={(e) => setPreferredModel(e.target.value)} placeholder="Series, build number or layout" className={DARK_INPUT} />
            </label>
            <label className="text-sm font-semibold">
              Budget
              <select name="budget" required className={DARK_INPUT}>
                <option value="">Select budget</option>
                {["$150,000–$250,000", "$250,000–$400,000", "$400,000–$600,000", "$600,000–$1 million", "$1–2 million", "$2–3 million", "$3 million+", "Still deciding"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold">
              ZIP code (optional)
              <input name="zip" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} autoComplete="postal-code" className={DARK_INPUT} />
            </label>
            <label className="text-sm font-semibold">
              Buying timeline
              <select name="timing" className={DARK_INPUT}>
                {["Actively shopping", "Within 30 days", "1–3 months", "3–6 months", "Just researching"].map((timing) => (
                  <option key={timing}>{timing}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold">
              Name
              <input name="name" required autoComplete="name" maxLength={120} className={DARK_INPUT} />
            </label>
            <label className="text-sm font-semibold">
              Email
              <input name="email" type="email" required autoComplete="email" maxLength={180} className={DARK_INPUT} />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Your ideal coach
              <textarea name="needs" required maxLength={1500} rows={3} placeholder="Year range, preferred platform, slide count, features, new or used…" className={DARK_INPUT} />
            </label>
            <label className="sm:col-span-2 flex items-start gap-2 text-sm text-[#D4DDD8]">
              <input type="checkbox" required className="mt-1" />{" "}
              <span>
                MatchRV may email me about this coach search.{" "}
                <a className="underline" href="https://matchrv.com/privacy">
                  Privacy policy
                </a>
                .
              </span>
            </label>
            <button disabled={state === "sending"} className={`sm:col-span-2 font-semibold p-3.5 rounded-md disabled:opacity-50 ${GOLD}`}>
              {state === "sending" ? "Sending…" : "Request my personal search"}
            </button>
            {state === "error" && (
              <p role="alert" className="sm:col-span-2 text-[#F7D1C6]">
                We couldn't confirm your request. Please try again.
              </p>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
