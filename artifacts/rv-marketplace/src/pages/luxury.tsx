import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Layers,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { SEO } from "@/components/seo";
import { ShopExplorer } from "@/components/shop-explorer";
import {
  LuxuryAdvisorContactStrip,
  LuxuryFooter,
  LuxuryHeader,
  luxuryServiceLink,
} from "@/components/luxury-chrome";
import { LuxuryHeroFinder } from "@/components/luxury-hero-finder";
import { trackLuxuryConversion, trackLuxuryEvent } from "@/lib/luxury-analytics";
import {
  LUXURY_BRAND_CHOICES,
  LUXURY_SERIES,
  LUXURY_TRUST_CONTACT,
  NEWMAR_SERIES,
} from "@/lib/luxury-catalog-options";
import { classifyHost } from "@/lib/site-host";
import { cardTitle, formatLuxuryPriceMeta, type SwipeCard } from "@/lib/swipe-deck";
import "./luxury.css";

const BASE = import.meta.env.BASE_URL || "/";
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CORE_BRANDS = ["Tiffin", "Newmar", "Foretravel"] as const;

const SPECIALTY = [
  {
    make: "Newell Coach",
    copy: "Commissioned and pre-owned custom motorcoaches. Compare layout, build documentation, service history and installed equipment.",
    models: ["P50"],
    href: "/newell" as string | undefined,
  },
  {
    make: "Prevost conversion",
    copy: "Find a finished motorcoach, not a passenger bus or bare shell. Specify your preferred platform, conversion year and layout.",
    models: ["H3-45", "X3-45", "Legacy Prevost"],
    href: "/prevost" as string | undefined,
  },
  {
    make: "Entegra Coach",
    copy: "Explore flagship and premium diesel coaches by model year, including pre-owned lines.",
    models: ["Cornerstone Reserve", "Cornerstone", "Anthem", "Aspire", "Reatta XL", "Reatta"],
    href: "/entegra" as string | undefined,
  },
  {
    make: "American Coach",
    copy: "Search for the floorplan and equipment you want in a premium American Coach diesel pusher.",
    models: ["American Eagle", "American Dream", "American Heritage"],
    href: "/american-coach" as string | undefined,
  },
] as const;

// Names from Prevost's converter-partner directory. Chassis and converter are distinct.
const CONVERTERS = [
  { make: "Marathon Coach", copy: "Explore Marathon Prevost conversions and distinguish build number from chassis year.", href: "/marathon" as string | undefined },
  { make: "Liberty Coach", copy: "Explore an Elegant Lady or a pre-owned Liberty conversion by build year.", href: "/liberty" as string | undefined },
  { make: "Millennium Luxury Coaches", copy: "Specify your preferred Millennium conversion, layout and installed systems.", href: "/millennium" as string | undefined },
  { make: "LOKI Coach", copy: "Explore verified H3-45 VIP motorcoach conversions by double-, triple- or quad-slide layout.", href: "/loki" as string | undefined },
  { make: "Featherlite Coaches", copy: "Request a completed Featherlite motorcoach conversion with your preferred configuration.", href: "/featherlite" as string | undefined },
  { make: "Emerald Luxury Coaches", copy: "Search for an Emerald-converted Prevost with the equipment and finish you prefer.", href: "/emerald" as string | undefined },
] as const;

type RequestBrand =
  | "Any qualifying luxury brand"
  | (typeof CORE_BRANDS)[number]
  | "Newell"
  | "Entegra Coach"
  | "American Coach"
  | (typeof CONVERTERS)[number]["make"]
  | "Country Coach"
  | "Blue Bird Wanderlodge"
  | "Monaco"
  | "Beaver"
  | "Other Prevost conversion";

const REGISTRY_BRAND_MAP: Record<string, RequestBrand> = {
  "Any brand": "Any qualifying luxury brand",
  "Any qualifying luxury brand": "Any qualifying luxury brand",
  "Newell Coach": "Newell",
  Newell: "Newell",
  "Prevost conversion": "Other Prevost conversion",
};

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

const VERIFIED_CHECKS = [
  {
    title: "Class A diesel & completed conversions only",
    detail: "Cross-checked by manufacturer, model family, powertrain, chassis, and title — strictly excluding Class B, B+, C, Super C, gas models, towables, bare shells, and expedition trucks.",
  },
  {
    title: "Usable exterior photograph required",
    detail: "Listings without real exterior imagery, floorplan-only cards, dealer logos, placeholders, or coming-soon graphics are quarantined. Broken images fail over or drop automatically.",
  },
  {
    title: "Chassis vs. conversion builder separated",
    detail: "Prevost supplies the coach shell; Marathon, Liberty, Millennium, LOKI, Featherlite, and Emerald convert the interior and systems. Each coach clearly distinguishes both.",
  },
  {
    title: "Active availability & freshness checks",
    detail: "Sold, reserved, sale-pending, delivered, and stale listings are automatically filtered out. Specialist converter feeds re-sync every 6 hours.",
  },
  {
    title: "Cross-dealer duplicate suppression",
    detail: "Coaches are deduplicated by VIN, builder-scoped build/stock number, and normalized listing URL so buyers see accurate counts instead of padded results.",
  },
  {
    title: "Honest pricing — zero fabricated quotes",
    detail: "When a builder lists pricing privately, we show a verified range from current priced listings of that builder or offer a direct price request with a 1-business-day reply.",
  },
] as const;

const GOAL_OPTIONS = [
  {
    id: "browse_buy",
    label: "Find an available coach",
    recommendation: "Use Find My Coach to search live verified inventory or register for consent-based alerts on rare builds.",
    actionLabel: "Start my coach search",
    href: "#find-my-coach",
  },
  {
    id: "build_new",
    label: "Commission a new build",
    recommendation: "Factory Order Concierge helps clarify your floorplan, systems, budget, and the right dealer or direct ordering path.",
    actionLabel: "Plan a build",
    href: "/factory-order",
  },
  {
    id: "sell_coach",
    label: "Sell my luxury coach",
    recommendation: "Submit your coach for independent review in our Private Collection — nothing publishes without manual approval.",
    actionLabel: "Apply to sell",
    href: "/seller-application",
  },
  {
    id: "private_buy",
    label: "View Private Collection",
    recommendation: "Browse owner-submitted coaches that passed ownership, condition, and permission review before publication.",
    actionLabel: "View collection",
    href: "/private-collection",
  },
] as const;

const GUIDE_TIFFIN_NEWMAR = "https://tiffin.matchrv.com/compare/tiffin-vs-newmar";
const GOLD = "bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] transition-colors";
const DARK_INPUT =
  "mt-1.5 w-full rounded-md border border-white/25 bg-[#1B1A17] p-3 text-[#F8F5ED] text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9BD86]";

const FIND_BUDGETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: "$150,000–$250,000", value: 250_000 },
  { label: "$250,000–$400,000", value: 400_000 },
  { label: "$400,000–$600,000", value: 600_000 },
  { label: "$600,000–$1 million", value: 1_000_000 },
  { label: "$1–2 million", value: 2_000_000 },
  { label: "$2–3 million", value: 3_000_000 },
  { label: "$3 million+", value: 5_000_000 },
  { label: "Still deciding (up to $10M)", value: 10_000_000 },
];

const DESCRIPTION =
  "Shop verified Class A diesel pushers and completed luxury bus conversions: Tiffin, Newmar, Foretravel, Entegra Coach, American Coach, Newell Coach, and Prevost conversions including Marathon, Liberty, Millennium, Featherlite, Emerald and LOKI Coach.";
const NEWMAR_DESCRIPTION =
  "Explore new and pre-owned Newmar motorhomes from live dealer listings. Compare floorplans, model years and request a personal coach search on independent MatchRV.";

interface PriceRangeSummary {
  minUsd: number;
  maxUsd: number;
  count: number;
  label: string;
}

interface BrandCardSummary {
  make: string;
  total: number;
  flagshipCount?: number;
  photo?: string;
  photos?: string[];
  title?: string;
  priceRange?: PriceRangeSummary;
}

interface LuxuryCatalogSummaryPayload {
  total: number;
  flagshipTotal: number;
  prevostTotal?: number;
  completeGalleryTotal: number;
  duplicatesCollapsed: number;
  brands: BrandCardSummary[];
  converters: Array<{
    make: string;
    total: number;
    photo?: string;
    photos?: string[];
    title?: string;
    priceRange?: PriceRangeSummary;
  }>;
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
      decoding="async"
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
  const basePath: "/" | "/luxury" = host === "luxury" || isNewmar ? "/" : "/luxury";

  const [preferredBrand, setPreferredBrand] = useState<RequestBrand>("Any qualifying luxury brand");
  const [preferredModel, setPreferredModel] = useState("");
  const [selectedGoal, setSelectedGoal] = useState<string>(GOAL_OPTIONS[0].id);
  const [heroCoach, setHeroCoach] = useState<{ photos: string[]; title: string } | null>(null);
  const [luxurySummary, setLuxurySummary] = useState<LuxuryCatalogSummaryPayload | null>(null);
  const [newmarSummary, setNewmarSummary] = useState<BrandCardSummary | null>(null);

  const requestSearch = (brand: string, model = "") => {
    setPreferredBrand(REGISTRY_BRAND_MAP[brand] ?? (brand as RequestBrand));
    setPreferredModel(model);
  };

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
      .catch(() => {});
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

  const faqItems = [
    {
      question: "Is MatchRV affiliated with these manufacturers?",
      answer:
        "No. MatchRV is an independent RV marketplace, not a manufacturer or authorized representative. Listings come from dealers and verified public converter catalogs; confirm specifications, price and availability with the seller.",
    },
    {
      question: "What does 'Price on request' mean?",
      answer:
        "Several Prevost conversion builders publish pricing privately rather than listing an asking figure online. Where other coaches from that builder have disclosed pricing, MatchRV displays that verified live range; otherwise you can request verified pricing and receive a reply within 1 business day.",
    },
    {
      question: "Can I compare without creating an account?",
      answer:
        "Yes. Add coaches to the comparison list as you browse. An account is only needed to save searches across devices.",
    },
    {
      question: "Why are Class B, Class C, Super C and gas motorhomes excluded here?",
      answer:
        "MatchRV Luxury is curated exclusively for approved Class A diesel pushers and verified completed luxury bus conversions with usable exterior photography. All other RV categories remain available on matchrv.com.",
    },
    {
      question: "Who receives my inquiry?",
      answer:
        "A listing inquiry goes through MatchRV’s dealer-inquiry process for that specific coach. A Find My Coach request goes to MatchRV first — never automatically to a dealer or manufacturer.",
    },
    ...(!isNewmar
      ? [
          {
            question: "Is a Prevost the same as Marathon or LOKI Coach?",
            answer:
              "No. Prevost builds the coach shell and chassis. Marathon, Liberty, Millennium, LOKI, Featherlite and Emerald convert the living space and systems. Always confirm both chassis year and conversion build year.",
          },
        ]
      : []),
  ];

  const jsonLd = !isNewmar
    ? [
        {
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "MatchRV Luxury",
          url: "https://luxury.matchrv.com/",
          telephone: "+1-253-330-8317",
          email: LUXURY_TRUST_CONTACT.email,
          founder: {
            "@type": "Person",
            name: LUXURY_TRUST_CONTACT.advisorName,
          },
        },
        ...(luxurySummary?.brands?.length
          ? [
              {
                "@context": "https://schema.org",
                "@type": "ItemList",
                name: "Verified Luxury Motorcoach Collections",
                numberOfItems: luxurySummary.brands.length,
                itemListElement: luxurySummary.brands.slice(0, 10).map((brand, idx) => ({
                  "@type": "ListItem",
                  position: idx + 1,
                  name: `${brand.make} (${brand.total} verified coaches)`,
                  url: `https://luxury.matchrv.com/?make=${encodeURIComponent(brand.make)}`,
                })),
              },
            ]
          : []),
      ]
    : undefined;

  const activeGoal = GOAL_OPTIONS.find((g) => g.id === selectedGoal) ?? GOAL_OPTIONS[0];

  return (
    <div className="luxury-experience min-h-screen bg-[#0D0D0C] text-[#F8F5ED]">
      <SEO
        title={isNewmar ? "Newmar motorhomes for sale" : "Luxury motorcoaches for sale & personal search | MatchRV"}
        description={isNewmar ? NEWMAR_DESCRIPTION : DESCRIPTION}
        canonical={isNewmar ? "https://newmar.matchrv.com/" : "https://luxury.matchrv.com/"}
        ogImage="/home-assets/hero-night.webp"
        faqs={faqItems}
        jsonLd={jsonLd}
      />
      <LuxuryHeader basePath={basePath} isNewmar={isNewmar} />

      <main>
        <section className="luxury-hero bg-[#0D0D0C] text-[#F8F5ED]" aria-labelledby="luxury-hero-heading">
          <div className="max-w-[1500px] mx-auto grid lg:grid-cols-[.88fr_1.12fr]">
            <div className="px-6 lg:px-14 py-14 sm:py-20 lg:py-24 flex flex-col justify-center">
              <p className="uppercase tracking-[.22em] text-[#D9BD86] text-xs font-semibold mb-5">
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
                <a
                  href="#luxury-explorer"
                  className={`inline-flex items-center gap-3 px-6 py-3.5 rounded-md font-semibold ${GOLD}`}
                >
                  Explore inventory <ArrowRight size={18} />
                </a>
                {!isNewmar ? (
                  <a
                    href="#find-my-coach"
                    onClick={() => trackLuxuryEvent("luxury_cta_click", { placement: "hero_secondary" })}
                    className="inline-flex items-center gap-2 border border-[#D9BD86]/60 rounded-md px-6 py-3.5 font-semibold hover:bg-white/10"
                  >
                    Start my coach search
                  </a>
                ) : (
                  <a href="#wanted" className="inline-flex items-center border border-[#D9BD86]/60 rounded-md px-6 py-3.5 font-semibold hover:bg-white/10">
                    Start my coach search
                  </a>
                )}
              </div>
              <p className="text-sm text-[#BDB6A8] mt-6">
                {typeof total === "number" ? `${total.toLocaleString("en-US")} verified coaches live · ` : ""}
                {!isNewmar && typeof luxurySummary?.prevostTotal === "number" && luxurySummary.prevostTotal > 0
                  ? `${luxurySummary.prevostTotal} Prevost conversions · `
                  : ""}
                Independent, no sign-in required to browse.
              </p>
            </div>
            <div className="luxury-hero-visual min-h-[260px] sm:min-h-[380px] lg:min-h-[540px] relative overflow-hidden bg-[#141413]">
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

        <LuxuryHeroFinder basePath={basePath} isNewmar={isNewmar} />

        {!isNewmar && (
          <section aria-labelledby="luxury-services-heading" className="max-w-7xl mx-auto px-5 lg:px-10 pt-14 sm:pt-20">
            <div className="mb-7">
              <h2 id="luxury-services-heading" className="font-serif tracking-tight text-4xl sm:text-5xl">
                A more personal way to buy or sell.
              </h2>
              <p className="mt-3 text-[#BDB6A8] max-w-2xl">
                Choose your goal below to go straight to the right path — no overlapping forms or dead ends.
              </p>
            </div>

            {/* Interactive "Which option is right for me?" selector */}
            <div
              data-testid="service-goal-selector"
              className="rounded-lg border border-[#D9BD86]/30 bg-[#141413] p-5 sm:p-6 mb-7"
            >
              <p className="text-xs uppercase tracking-[.2em] text-[#D9BD86] font-semibold mb-3">
                Which option is right for me?
              </p>
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Choose your goal">
                {GOAL_OPTIONS.map((goal) => {
                  const active = goal.id === activeGoal.id;
                  return (
                    <button
                      key={goal.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedGoal(goal.id)}
                      className={`rounded-md border px-4 py-2 text-sm font-semibold transition-colors ${
                        active
                          ? "bg-[#D9BD86] border-[#D9BD86] text-[#0D0D0C]"
                          : "border-white/15 bg-[#0D0D0C] text-[#E6E1D6] hover:border-[#D9BD86]/60"
                      }`}
                    >
                      {goal.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-[#CFC9BC] max-w-2xl">{activeGoal.recommendation}</p>
                <a
                  href={activeGoal.href.startsWith("/") ? luxuryServiceLink(activeGoal.href) : activeGoal.href}
                  className={`shrink-0 inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-sm font-semibold ${GOLD}`}
                >
                  {activeGoal.actionLabel} <ArrowRight size={15} />
                </a>
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-5">
              <article className="bg-[#141413] border border-[#2C2822] p-6 flex flex-col rounded-lg">
                <p className="text-[11px] uppercase tracking-[.2em] text-[#D9BD86] font-semibold mb-2">
                  Merged Search + Registry
                </p>
                <h3 className="font-serif text-2xl text-[#F8F5ED]">Find My Coach</h3>
                <p className="text-[#BDB6A8] text-sm leading-relaxed mt-3 mb-6 flex-1">
                  One streamlined request combining personal coach sourcing and optional Luxury Registry matching alerts. Confirm your mailbox before automated alerts begin.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <a className="text-[#D9BD86] font-semibold inline-flex items-center gap-2 hover:text-[#E8D1A5]" href="#find-my-coach">
                    Start my coach search <ArrowRight size={17} />
                  </a>
                  <a className="text-xs underline text-[#A7A093] hover:text-[#E7D6B5]" href={luxuryServiceLink("/luxury-registry")}>
                    Manage alerts
                  </a>
                </div>
              </article>

              <article className="bg-[#141413] border border-[#2C2822] p-6 flex flex-col rounded-lg">
                <p className="text-[11px] uppercase tracking-[.2em] text-[#D9BD86] font-semibold mb-2">
                  New Custom Build
                </p>
                <h3 className="font-serif text-2xl text-[#F8F5ED]">Factory Order</h3>
                <p className="text-[#BDB6A8] text-sm leading-relaxed mt-3 mb-6 flex-1">
                  Design your next coach and request guidance on the appropriate factory or authorized dealer ordering process. No deposits collected here.
                </p>
                <a className="text-[#D9BD86] font-semibold inline-flex items-center gap-2 hover:text-[#E8D1A5]" href={luxuryServiceLink("/factory-order")}>
                  Plan a build <ArrowRight size={17} />
                </a>
              </article>

              <article className="bg-[#141413] border border-[#2C2822] p-6 flex flex-col rounded-lg">
                <p className="text-[11px] uppercase tracking-[.2em] text-[#D9BD86] font-semibold mb-2">
                  Owner-to-Buyer
                </p>
                <h3 className="font-serif text-2xl text-[#F8F5ED]">Private Collection &amp; Sell</h3>
                <p className="text-[#BDB6A8] text-sm leading-relaxed mt-3 mb-6 flex-1">
                  Explore manually reviewed owner listings or apply to sell your coach in an independent collection. Nothing publishes before ownership and photo review.
                </p>
                <div className="flex flex-wrap gap-4 items-center">
                  <a className="text-[#D9BD86] font-semibold inline-flex items-center gap-1.5 hover:text-[#E8D1A5]" href={luxuryServiceLink("/seller-application")}>
                    Apply to sell <ArrowRight size={16} />
                  </a>
                  <a className="text-xs underline text-[#E7D6B5]" href={luxuryServiceLink("/private-collection")}>
                    View collection
                  </a>
                </div>
              </article>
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
            <a
              href={isNewmar ? "https://luxury.matchrv.com/" : luxuryServiceLink("/luxury-guides")}
              className="font-semibold inline-flex gap-2 items-center text-[#D9BD86]"
            >
              {isNewmar ? "Explore luxury coaches" : "Read luxury buyer guides"} <ArrowRight size={17} />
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
                      <div className={`relative bg-[#1B1A17] ${isNewmar ? "md:w-1/2" : ""}`} style={{ aspectRatio: "4 / 3" }}>
                        <FallbackImage
                          candidates={photoCandidates}
                          alt={summary.title || `${make} motorcoach from current inventory`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : null}
                    <div className="p-6 sm:p-7 flex flex-col flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-serif text-3xl text-[#F8F5ED]">{make}</h3>
                        <span className="text-sm text-[#D9BD86] font-semibold" data-testid={`luxury-count-${make.toLowerCase().replace(/\s+/g, "-")}`}>
                          {summary.total.toLocaleString("en-US")} verified coaches
                        </span>
                      </div>
                      {summary.priceRange?.label && (
                        <p className="text-xs font-app-mono text-[#E7D6B5] mt-1.5">
                          {summary.priceRange.label}
                        </p>
                      )}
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
                      {!isNewmar && make === "Tiffin" && (
                        <a href={luxuryServiceLink("/tiffin-diesel")} className="text-xs underline text-[#A7A093] mt-3">
                          View Tiffin Diesel landing page
                        </a>
                      )}
                      {!isNewmar && make === "Newmar" && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
                          <a href={luxuryServiceLink("/newmar-diesel")} className="text-xs underline text-[#A7A093]">
                            View Newmar Diesel landing page
                          </a>
                          <a href="https://newmar.matchrv.com/" className="text-xs underline text-[#A7A093]">
                            Visit dedicated Newmar storefront
                          </a>
                        </div>
                      )}
                      {!isNewmar && make === "Foretravel" && (
                        <a href={luxuryServiceLink("/foretravel")} className="text-xs underline text-[#A7A093] mt-3">
                          View Foretravel landing page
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
                href={luxuryServiceLink("/prevost")}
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
                      <div className="bg-[#1B1A17]" style={{ aspectRatio: "4 / 3" }}>
                        <FallbackImage
                          candidates={photoCandidates}
                          alt={live?.title || `${item.make} Prevost conversion`}
                          className="w-full h-full object-cover"
                        />
                      </div>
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
                      {live?.priceRange?.label && (
                        <p className="text-xs font-app-mono text-[#E7D6B5] mt-1">
                          {live.priceRange.label}
                        </p>
                      )}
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
                            {liveCount > 0 ? `Explore ${liveCount} ${item.make.split(" ")[0]} builds` : `Explore ${item.make}`} <ArrowRight size={16} />
                          </a>
                        ) : liveCount > 0 ? (
                          <a href={inventoryLink(item.make)} className="font-semibold text-sm text-[#D9BD86] inline-flex items-center gap-2 hover:text-[#E8D1A5]">
                            Shop {item.make} <ArrowRight size={16} />
                          </a>
                        ) : (
                          <a href="#find-my-coach" onClick={() => requestSearch(item.make)} className="font-semibold text-sm text-[#D9BD86] inline-flex items-center gap-2 hover:text-[#E8D1A5]">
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
              : "Strictly Class A diesel pushers and verified completed conversions with usable exterior photography. Filter by builder, series, slide count, disclosed price, year or location."
          }
          lockedMake={isNewmar ? "Newmar" : undefined}
          brandChoices={isNewmar ? undefined : LUXURY_BRAND_CHOICES}
          brandScopeLabel="All verified luxury brands"
          seriesOptions={isNewmar ? NEWMAR_SERIES : LUXURY_SERIES}
          hideTypeFilter
          useLuxuryLabels
          luxuryMode={!isNewmar}
          slideFilter={!isNewmar}
        />

        {!isNewmar && <ConciergeAdvisor />}

        {!isNewmar && (
          <section
            id="verified-standards"
            aria-labelledby="verified-standards-heading"
            className="max-w-7xl mx-auto px-5 lg:px-10 pt-16 sm:pt-20"
          >
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="uppercase tracking-[.22em] text-[#D9BD86] text-xs font-semibold mb-2">
                  Curation standards
                </p>
                <h2 id="verified-standards-heading" className="font-serif text-4xl sm:text-5xl tracking-tight">
                  What &ldquo;verified&rdquo; means on MatchRV Luxury
                </h2>
              </div>
              <p className="text-xs text-[#BDB6A8] max-w-sm">
                Every automated check runs before a listing is eligible to appear in browse, swipe, search, or concierge recommendations.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {VERIFIED_CHECKS.map((check) => (
                <article key={check.title} className="rounded-lg border border-[#2C2822] bg-[#141413] p-6">
                  <div className="flex items-start gap-3">
                    <ShieldCheck size={20} className="text-[#D9BD86] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <h3 className="font-serif text-xl text-[#F8F5ED]">{check.title}</h3>
                      <p className="mt-2 text-sm text-[#BDB6A8] leading-relaxed">{check.detail}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <section
          id="about-matchrv"
          aria-labelledby="about-matchrv-heading"
          className="max-w-7xl mx-auto px-5 lg:px-10 py-14 sm:py-20 space-y-8"
        >
          <LuxuryAdvisorContactStrip surface={isNewmar ? "newmar_home" : "luxury_home"} />

          {!isNewmar && (
            <div className="grid lg:grid-cols-[1.15fr_.85fr] gap-8 items-start">
              <div className="rounded-lg border border-[#2C2822] bg-[#141413] p-6 sm:p-8">
                <p className="text-xs uppercase tracking-[.22em] text-[#D9BD86] font-semibold mb-2">
                  About MatchRV
                </p>
                <h2 id="about-matchrv-heading" className="font-serif text-3xl sm:text-4xl">
                  Built by an RV industry insider — not a classifieds portal.
                </h2>
                <p className="mt-4 text-sm sm:text-base text-[#CFC9BC] leading-relaxed">
                  MatchRV Inc. was founded by {LUXURY_TRUST_CONTACT.advisorName}, bringing roughly ten years of hands-on RV industry sales experience to luxury motorcoach shopping. Profiled in RVBusiness for transparent, AI-ready inventory curation, MatchRV exists to save affluent buyers from dead links, mislabeled Class B/C listings, and unsolicited dealer spam.
                </p>
                <p className="mt-3 text-xs text-[#A7A093] leading-relaxed">
                  {LUXURY_TRUST_CONTACT.independentDisclosure} Verified catalog metrics reflect the live filtered snapshot; MatchRV does not display synthetic reviews or unverified sales testimonials.
                </p>
                <div className="mt-5 flex flex-wrap gap-5 text-sm">
                  <a href={luxuryServiceLink("/luxury-guides")} className="font-semibold text-[#D9BD86] inline-flex items-center gap-1.5 hover:underline">
                    Read buyer guides <ArrowRight size={15} />
                  </a>
                  <a href="/compare" className="font-semibold text-[#D9BD86] inline-flex items-center gap-1.5 hover:underline">
                    <Scale size={15} /> Compare selected coaches
                  </a>
                  <a href={luxuryServiceLink(basePath + "?view=swipe#luxury-explorer")} className="font-semibold text-[#D9BD86] inline-flex items-center gap-1.5 hover:underline">
                    <Layers size={15} /> Swipe inventory
                  </a>
                </div>
              </div>

              <div className="rounded-lg border border-[#2C2822] bg-[#141413] p-6 sm:p-8">
                <p className="text-xs uppercase tracking-[.22em] text-[#D9BD86] font-semibold mb-4">
                  Live catalog audit
                </p>
                <dl className="grid grid-cols-2 gap-4">
                  <div className="border-t border-white/10 pt-3">
                    <dt className="text-xs text-[#9C9587]">Verified coaches</dt>
                    <dd className="font-serif text-3xl text-[#F8F5ED] mt-1">
                      {typeof luxurySummary?.total === "number" ? luxurySummary.total.toLocaleString("en-US") : "—"}
                    </dd>
                  </div>
                  <div className="border-t border-white/10 pt-3">
                    <dt className="text-xs text-[#9C9587]">Prevost conversions</dt>
                    <dd className="font-serif text-3xl text-[#D9BD86] mt-1">
                      {typeof luxurySummary?.prevostTotal === "number" ? luxurySummary.prevostTotal.toLocaleString("en-US") : "—"}
                    </dd>
                  </div>
                  <div className="border-t border-white/10 pt-3">
                    <dt className="text-xs text-[#9C9587]">Complete galleries</dt>
                    <dd className="font-serif text-3xl text-[#F8F5ED] mt-1">
                      {typeof luxurySummary?.completeGalleryTotal === "number" ? luxurySummary.completeGalleryTotal.toLocaleString("en-US") : "—"}
                    </dd>
                  </div>
                  <div className="border-t border-white/10 pt-3">
                    <dt className="text-xs text-[#9C9587]">Duplicates collapsed</dt>
                    <dd className="font-serif text-3xl text-[#F8F5ED] mt-1">
                      {typeof luxurySummary?.duplicatesCollapsed === "number" ? luxurySummary.duplicatesCollapsed.toLocaleString("en-US") : "—"}
                    </dd>
                  </div>
                </dl>
                <p className="mt-4 text-xs text-[#9C9587]">
                  0 non-Class A · 0 gas motorhomes · 0 photoless listings admitted to Luxury.
                </p>
              </div>
            </div>
          )}
        </section>

        {!isNewmar && (
          <section aria-labelledby="specialty-title" className="bg-[#141413] text-[#F8F5ED] border-y border-white/10 px-5 lg:px-10 py-14 sm:py-20">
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
                          <a
                            key={model}
                            href="#find-my-coach"
                            onClick={() => requestSearch(item.make, model)}
                            className="px-3 py-2 text-sm border border-[#D9BD86]/40 text-[#E7D6B5] hover:bg-white/10"
                          >
                            {model}
                          </a>
                        ))}
                      </div>
                    )}
                    <div className="mt-6 flex flex-wrap gap-5 items-center">
                      <a href="#find-my-coach" onClick={() => requestSearch(item.make)} className="font-semibold text-[#D9BD86] inline-flex items-center gap-2">
                        Request a search <ArrowRight size={17} />
                      </a>
                      {item.href && (
                        <a href={luxuryServiceLink(item.href)} className="text-xs underline text-[#CFC9BC] hover:text-[#E7D6B5]">
                          View {item.make} page
                        </a>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        <FindMyCoachForm
          isNewmar={isNewmar}
          preferredBrand={preferredBrand}
          setPreferredBrand={(value) => setPreferredBrand(value)}
          preferredModel={preferredModel}
          setPreferredModel={setPreferredModel}
        />

        <section className="max-w-4xl mx-auto px-5 py-14">
          <h2 className="font-serif text-4xl mb-7">The details that matter</h2>
          {faqItems.map(({ question, answer }) => (
            <details key={question} className="border-b border-white/15 py-5 group">
              <summary className="list-none cursor-pointer flex justify-between gap-4 items-center font-semibold text-[#F8F5ED]">
                {question}
                <ChevronDown size={18} className="shrink-0 group-open:rotate-180 text-[#D9BD86]" />
              </summary>
              <p className="mt-3 leading-relaxed text-[#BDB6A8]">{answer}</p>
            </details>
          ))}
          {!isNewmar && (
            <p className="mt-6 text-sm text-[#BDB6A8]">
              Explore more: <a className="underline text-[#D9BD86]" href={GUIDE_TIFFIN_NEWMAR}>Tiffin vs. Newmar guide</a> ·{" "}
              <a className="underline text-[#D9BD86]" href={luxuryServiceLink("/luxury-guides")}>All Luxury Buyer Guides</a>
            </p>
          )}
        </section>
      </main>

      <LuxuryFooter basePath={basePath} isNewmar={isNewmar} />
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
                {reply.coaches.map((c) => {
                  const lp = formatLuxuryPriceMeta(c);
                  return (
                    <a
                      key={c.id}
                      href={`/listing/${encodeURI(c.id)}`}
                      className="rounded-md border border-white/10 bg-[#0D0D0C] overflow-hidden hover:border-[#D9BD86]/60 transition-colors"
                    >
                      <img src={c.photo} alt={cardTitle(c)} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
                      <div className="p-3">
                        <p className="text-sm font-semibold text-[#F8F5ED] line-clamp-1">{cardTitle(c)}</p>
                        <p className="text-xs text-[#D9BD86] font-semibold mt-1">{lp.primary}</p>
                      </div>
                    </a>
                  );
                })}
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

/**
 * Merged 2-step "Find My Coach" flow (Personal Search + optional Luxury Registry alerts):
 * - Step 1: Brand, Budget, Email, and explicit Consent checkbox.
 * - Step 2 (expandable, optional): Name, Model/Build, ZIP, Timeline, "Your ideal coach" (optional!).
 * - Zero premature aria-invalid states before user blur/submit.
 */
function FindMyCoachForm({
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
  const [showStep2, setShowStep2] = useState(false);
  const [budgetLabel, setBudgetLabel] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [zip, setZip] = useState("");
  const [timing, setTiming] = useState("Actively shopping");
  const [needs, setNeeds] = useState("");
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [receipt, setReceipt] = useState<{ id?: string; withdrawalCode?: string } | null>(null);

  const selectedBudget = FIND_BUDGETS.find((b) => b.label === budgetLabel);
  const budgetErr = !budgetLabel ? "Select a budget range." : "";
  const emailErr = !email.trim()
    ? "Enter your email address."
    : !EMAIL_RX.test(email.trim())
      ? "Enter a valid email address."
      : "";
  const consentErr = !consent ? "Confirm MatchRV may email you about matching coaches." : "";

  const showBudgetErr = (touched.budget || submitted) && Boolean(budgetErr);
  const showEmailErr = (touched.email || submitted) && Boolean(emailErr);
  const showConsentErr = (touched.consent || submitted) && Boolean(consentErr);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setErrorMsg("");
    if (budgetErr || emailErr || consentErr || state === "sending") return;

    setState("sending");
    try {
      const utm = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      if (isNewmar) {
        const res = await fetch(`${BASE}api/contact`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim() || "MatchRV Newmar Shopper",
            email: email.trim(),
            subject: "Newmar coach search — MatchRV",
            message: [
              "Buyer consented to email follow-up about a Newmar coach search.",
              `Budget: ${budgetLabel}`,
              preferredModel.trim() ? `Model: ${preferredModel.trim()}` : "",
              zip.trim() ? `ZIP: ${zip.trim()}` : "",
              `Timing: ${timing}`,
              needs.trim() ? `Details: ${needs.trim()}` : "",
            ]
              .filter(Boolean)
              .join("\n"),
          }),
        });
        const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !body.ok) throw new Error(body.error || "Unable to save your request.");
        setReceipt({});
        setState("done");
        return;
      }

      const notesParts = [
        zip.trim() ? `ZIP: ${zip.trim()}` : "",
        timing ? `Timeline: ${timing}` : "",
        needs.trim() ? `Ideal coach: ${needs.trim()}` : "",
      ].filter(Boolean);

      const response = await fetch(`${BASE}api/luxury/requests/registry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "MatchRV Luxury Shopper",
          email: email.trim(),
          make: preferredBrand,
          model: preferredModel.trim().slice(0, 100),
          budget: selectedBudget?.value ?? 10_000_000,
          notes: notesParts.join(" | ").slice(0, 1000),
          consent: true,
          mrv_hp: "",
          utm_source: utm?.get("utm_source") ?? "",
          utm_medium: utm?.get("utm_medium") ?? "",
          utm_campaign: utm?.get("utm_campaign") ?? "",
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        id?: string;
        withdrawalCode?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(body.error || "Unable to save your request.");
      setReceipt({ id: body.id, withdrawalCode: body.withdrawalCode });
      setState("done");
      trackLuxuryConversion("find_my_coach", {
        make: preferredBrand,
        budgetUsd: selectedBudget?.value ?? null,
        dedupeKey: body.id ?? "find_my_coach",
        surface: "luxury_home",
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "We couldn't confirm your request. Please try again.");
      setState("error");
    }
  };

  return (
    <section
      id="find-my-coach"
      className="scroll-mt-24 bg-[#1B1A17] text-[#F8F5ED] px-5 lg:px-10 py-14 sm:py-20"
    >
      <div id="wanted" className="scroll-mt-24 max-w-7xl mx-auto grid md:grid-cols-[.85fr_1.15fr] gap-10 lg:gap-20">
        <div>
          <p className="text-xs uppercase tracking-[.22em] text-[#D9BD86] font-semibold mb-4">
            Find my coach · Search + Registry
          </p>
          <h2 className="font-serif text-4xl sm:text-5xl tracking-tight">
            Start with 3 details. We handle the legwork.
          </h2>
          <p className="text-[#D4DDD8] leading-relaxed mt-5">
            Share your preferred brand, budget, and email. We review live verified inventory, check upcoming builds, and reply within 1 business day — never forwarding your contact info to dealers automatically.
          </p>
          <ul className="mt-6 space-y-2.5 text-sm text-[#CFC9BC]">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 size={16} className="text-[#D9BD86] shrink-0 mt-0.5" />
              <span>Optional private Registry alerts (90-day expiry, withdraw anytime)</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 size={16} className="text-[#D9BD86] shrink-0 mt-0.5" />
              <span>Direct response from {LUXURY_TRUST_CONTACT.advisorName}, Founder</span>
            </li>
          </ul>
        </div>

        {state === "done" ? (
          <div role="status" className="rounded-lg border border-[#D9BD86]/50 bg-[#141413] p-7 sm:p-8 self-start" data-ph-no-capture>
            <CheckCircle2 className="text-[#D9BD86] mb-3" size={26} />
            <h3 className="font-serif text-3xl text-[#F8F5ED]">Your coach search is underway.</h3>
            <p className="mt-2 text-sm text-[#D4DDD8]">Here is what happens next:</p>
            <ol className="mt-3 space-y-2 text-sm text-[#CFC9BC] list-decimal list-inside">
              <li>MatchRV screens current verified inventory and specialist feeds against your budget.</li>
              <li>{LUXURY_TRUST_CONTACT.advisorName} emails matching options within 1 business day.</li>
              <li>No dealer receives your name or email unless you approve an introduction.</li>
            </ol>
            {receipt?.id && (
              <p className="mt-4 text-xs text-[#E7D6B5] break-all">
                Reference: <span className="font-mono">{receipt.id}</span>
              </p>
            )}
            {receipt?.withdrawalCode && (
              <div className="mt-3 rounded border border-white/10 bg-[#0D0D0C] p-3 text-xs text-[#BDB6A8]" data-ph-no-capture>
                <p className="font-semibold text-[#E6E1D6]">Private Registry withdrawal code</p>
                <p className="font-mono break-all mt-1">{receipt.withdrawalCode}</p>
                <p className="mt-1">
                  Save this code to withdraw alerts anytime on{" "}
                  <a className="underline text-[#D9BD86]" href={luxuryServiceLink("/luxury-registry")}>
                    Manage Registry alerts
                  </a>
                  . Enrollment expires in 90 days.
                </p>
              </div>
            )}
            <a href="#luxury-explorer" className="inline-flex items-center gap-2 mt-6 font-semibold text-[#D9BD86]">
              Continue browsing <ArrowRight size={17} />
            </a>
          </div>
        ) : (
          <form
            noValidate
            data-testid="find-my-coach-form"
            data-ph-no-capture
            onSubmit={(e) => void handleSubmit(e)}
            className="grid sm:grid-cols-2 gap-4 rounded-lg border border-white/10 bg-[#141413] p-6 sm:p-7"
          >
            <input name="mrv_hp" hidden tabIndex={-1} autoComplete="off" />
            {!isNewmar && (
              <div>
                <label htmlFor="fmc-brand" className="block text-sm font-semibold text-[#F8F5ED]">
                  Preferred brand or converter
                </label>
                <select
                  id="fmc-brand"
                  name="brand"
                  className={DARK_INPUT}
                  value={preferredBrand}
                  onChange={(e) => setPreferredBrand(e.target.value as RequestBrand)}
                >
                  <option value="Any qualifying luxury brand">Any qualifying luxury brand</option>
                  {[
                    ...CORE_BRANDS,
                    "Newell",
                    "Entegra Coach",
                    "American Coach",
                    ...CONVERTERS.map((c) => c.make),
                    "Country Coach",
                    "Blue Bird Wanderlodge",
                    "Monaco",
                    "Beaver",
                    "Other Prevost conversion",
                  ].map((make) => (
                    <option key={make} value={make}>
                      {make === "Newell" ? "Newell Coach" : make}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="fmc-budget" className="block text-sm font-semibold text-[#F8F5ED]">
                Budget <span className="text-[#D9BD86]">*</span>
              </label>
              <select
                id="fmc-budget"
                name="budget"
                value={budgetLabel}
                onChange={(e) => setBudgetLabel(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, budget: true }))}
                aria-invalid={showBudgetErr ? "true" : undefined}
                aria-describedby={showBudgetErr ? "fmc-budget-err" : undefined}
                className={DARK_INPUT}
              >
                <option value="">Select budget</option>
                {FIND_BUDGETS.map((b) => (
                  <option key={b.label} value={b.label}>
                    {b.label}
                  </option>
                ))}
              </select>
              {showBudgetErr && (
                <p id="fmc-budget-err" role="alert" className="mt-1 text-xs text-[#F7D1C6]">
                  {budgetErr}
                </p>
              )}
            </div>

            <div className={isNewmar ? "sm:col-span-1" : "sm:col-span-2"}>
              <label htmlFor="fmc-email" className="block text-sm font-semibold text-[#F8F5ED]">
                Email <span className="text-[#D9BD86]">*</span>
              </label>
              <input
                id="fmc-email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={180}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                aria-invalid={showEmailErr ? "true" : undefined}
                aria-describedby={showEmailErr ? "fmc-email-err" : undefined}
                placeholder="you@domain.com"
                className={DARK_INPUT}
              />
              {showEmailErr && (
                <p id="fmc-email-err" role="alert" className="mt-1 text-xs text-[#F7D1C6]">
                  {emailErr}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <button
                type="button"
                data-testid="find-my-coach-step2-toggle"
                onClick={() => setShowStep2((v) => !v)}
                className="text-xs font-semibold text-[#D9BD86] hover:text-[#E8D1A5] underline underline-offset-4"
              >
                {showStep2
                  ? "− Hide optional coach details"
                  : "+ Add optional coach details (model, slides, timeline, notes)"}
              </button>
            </div>

            {showStep2 && (
              <>
                <div>
                  <label htmlFor="fmc-name" className="block text-sm font-semibold text-[#F8F5ED]">
                    Name <span className="text-xs font-normal text-[#9C9587]">(optional)</span>
                  </label>
                  <input
                    id="fmc-name"
                    name="name"
                    autoComplete="name"
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={DARK_INPUT}
                  />
                </div>
                <div>
                  <label htmlFor="fmc-model" className="block text-sm font-semibold text-[#F8F5ED]">
                    Model or build <span className="text-xs font-normal text-[#9C9587]">(optional)</span>
                  </label>
                  <input
                    id="fmc-model"
                    name="model"
                    maxLength={100}
                    value={preferredModel}
                    onChange={(e) => setPreferredModel(e.target.value)}
                    placeholder="King Aire, LC039, H3-45…"
                    className={DARK_INPUT}
                  />
                </div>
                <div>
                  <label htmlFor="fmc-zip" className="block text-sm font-semibold text-[#F8F5ED]">
                    ZIP code <span className="text-xs font-normal text-[#9C9587]">(optional)</span>
                  </label>
                  <input
                    id="fmc-zip"
                    name="zip"
                    inputMode="numeric"
                    maxLength={5}
                    value={zip}
                    onChange={(e) => setZip(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
                    autoComplete="postal-code"
                    className={DARK_INPUT}
                  />
                </div>
                <div>
                  <label htmlFor="fmc-timing" className="block text-sm font-semibold text-[#F8F5ED]">
                    Buying timeline <span className="text-xs font-normal text-[#9C9587]">(optional)</span>
                  </label>
                  <select
                    id="fmc-timing"
                    name="timing"
                    value={timing}
                    onChange={(e) => setTiming(e.target.value)}
                    className={DARK_INPUT}
                  >
                    {["Actively shopping", "Within 30 days", "1–3 months", "3–6 months", "Just researching"].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="fmc-needs" className="block text-sm font-semibold text-[#F8F5ED]">
                    Your ideal coach <span className="text-xs font-normal text-[#9C9587]">(optional)</span>
                  </label>
                  <textarea
                    id="fmc-needs"
                    name="needs"
                    maxLength={800}
                    rows={3}
                    value={needs}
                    onChange={(e) => setNeeds(e.target.value)}
                    placeholder="Year range, slide count, bath layout, lithium/solar, or new vs. pre-owned…"
                    className={DARK_INPUT}
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2">
              <label className="flex items-start gap-2.5 text-sm text-[#D4DDD8]">
                <input
                  type="checkbox"
                  name="consent"
                  checked={consent}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    setTouched((t) => ({ ...t, consent: true }));
                  }}
                  aria-invalid={showConsentErr ? "true" : undefined}
                  aria-describedby={showConsentErr ? "fmc-consent-err" : undefined}
                  className="mt-1"
                />
                <span>
                  MatchRV may email me about matching coaches. Alerts remain subject to confirmation, expire in 90 days, and can be withdrawn anytime.{" "}
                  <a className="underline text-[#E7D6B5]" href="https://matchrv.com/privacy">
                    Privacy policy
                  </a>
                  .
                </span>
              </label>
              {showConsentErr && (
                <p id="fmc-consent-err" role="alert" className="mt-1 text-xs text-[#F7D1C6]">
                  {consentErr}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={state === "sending"}
              className={`sm:col-span-2 font-semibold p-3.5 rounded-md disabled:opacity-50 ${GOLD}`}
            >
              {state === "sending" ? "Sending…" : "Start my coach search"}
            </button>

            {state === "error" && (
              <p role="alert" className="sm:col-span-2 text-sm text-[#F7D1C6]">
                {errorMsg || "We couldn't confirm your request. Please try again."}
              </p>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
