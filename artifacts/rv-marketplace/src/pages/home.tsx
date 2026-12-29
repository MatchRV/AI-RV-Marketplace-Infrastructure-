import { FormEvent, useState } from "react";
import { Link, useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { AppShowcase } from "@/components/app-showcase";
import { useGetListings } from "@workspace/api-client-react";
import { photoLedLead } from "@workspace/agent-core";
import { trackEvent } from "@/lib/analytics";
import { InventoryCoverage, TypeCount } from "@/components/inventory-coverage";
import { useInventoryTotal } from "@/hooks/use-inventory-total";
import { interpretShopInput, inventoryUrl } from "@/lib/shop-intent";
import { OUTFITTER_PROMPT_KEY } from "@/lib/site-host";
import {
  RV_COUNT_PLACEHOLDER,
  RV_COUNT_LIVE_STATUS,
  RV_COUNT_UNAVAILABLE_STATUS,
  formatCount,
} from "@/config/site";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Compass,
  GitCompare,
  Layers,
  MapPin,
  MessageSquare,
  Ruler,
  Scale,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
  Users,
} from "lucide-react";

const HERO_PROMPTS = [
  "Bunkhouse trailer under $40,000 I can tow with a half-ton",
  "Class C motorhome that sleeps 6 under $65,000",
  "Lightweight couple's trailer under 25 ft",
];

const SHOP_TYPES: Array<{
  type: "travel_trailer" | "fifth_wheel" | "class_a" | "class_b" | "class_c" | "toy_hauler";
  label: string;
  tagline: string;
  href: string;
}> = [
  { type: "travel_trailer", label: "Travel Trailers", tagline: "Unhitch at camp and explore", href: "/travel-trailers-for-sale" },
  { type: "fifth_wheel", label: "Fifth Wheels", tagline: "Residential space & towing stability", href: "/fifth-wheels-for-sale" },
  { type: "class_a", label: "Class A Motorhomes", tagline: "Coach comfort for long stretches", href: "/class-a-rvs-for-sale" },
  { type: "class_b", label: "Class B Camper Vans", tagline: "Park anywhere, camp anywhere", href: "/class-b-rvs-for-sale" },
  { type: "class_c", label: "Class C Motorhomes", tagline: "Drivable family floorplans", href: "/class-c-rvs-for-sale" },
  { type: "toy_hauler", label: "Toy Haulers", tagline: "Garage bay for bikes, kayaks & gear", href: "/toy-haulers-for-sale" },
];

const BUDGET_LINKS = [
  { cap: 20000, label: "Under $20k" },
  { cap: 35000, label: "Under $35k" },
  { cap: 50000, label: "Under $50k" },
  { cap: 75000, label: "Under $75k" },
  { cap: 100000, label: "Under $100k" },
];

const FAQS = [
  {
    question: "How is MatchRV different from traditional RV listing websites?",
    answer:
      "Traditional classified sites hand you tens of thousands of unsorted listings and make you open dozens of tabs to check weights, sleeping capacity, and fair pricing. MatchRV structures dealer listings so you can describe your trip in plain English, swipe or browse in a clean grid, verify tow fit against your truck, compare finalists side by side, and ask the dealer directly.",
  },
  {
    question: "What is inside the new MatchRV mobile app?",
    answer:
      "The MatchRV app brings the full dark-first shopping flow to iOS and Android: Swipe and Grid discovery over nationwide dealer listings, Ask AI plain-language deck curation, Saved favorites with side-by-side spec comparison, Tow-Fit weight checks, and direct dealer inquiry tracking with price-drop alerts.",
  },
  {
    question: "Is MatchRV free for RV shoppers?",
    answer:
      "Yes — searching dealer listings, swiping, using AI Outfitter, checking tow fit, comparing units, and getting a Match Report are all free for shoppers with no account required to browse.",
  },
  {
    question: "How does MatchRV handle missing specs or tow weights?",
    answer:
      "MatchRV never guesses or fills in missing manufacturer specs. Every critical number — dry weight, GVWR, hitch weight, length, sleeping capacity, and price — is tied to what the dealership or spec source actually published, and anything missing is clearly labeled unknown so you know what to confirm before visiting.",
  },
  {
    question: "Can I use MatchRV inside ChatGPT or Claude too?",
    answer:
      "Yes. MatchRV publishes a public Model Context Protocol (MCP) server at matchrv.com/mcp so you can search dealer listings, compare RVs, and run tow-fit checks inside AI assistants like ChatGPT and Claude, or right here on matchrv.com.",
  },
  {
    question: "What happens when I ask a dealer about an RV on MatchRV?",
    answer:
      "Your inquiry goes only to the specific dealership holding that stock unit — never blasted to unrelated lead farms. You preview every detail before sending, and prices and availability should always be confirmed directly with the dealership.",
  },
];

function FAQItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-white/10 last:border-0">
      <button
        type="button"
        className="w-full flex items-center justify-between py-5 text-left gap-4"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="font-app-display font-semibold text-[#EAF2F5] text-base sm:text-lg">{question}</span>
        {open ? (
          <ChevronUp className="w-5 h-5 text-[#2DE2D2] flex-shrink-0" />
        ) : (
          <ChevronDown className="w-5 h-5 text-[#A3B5C1] flex-shrink-0" />
        )}
      </button>
      <div hidden={!open} className="pb-5 text-[#A3B5C1] text-sm sm:text-base leading-relaxed">
        {answer}
      </div>
    </div>
  );
}

function formatType(t: string): string {
  return t.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function HomepageListingCard({
  listing,
}: {
  listing: {
    id: number | string;
    title: string;
    make: string;
    model: string;
    year: number;
    type: string;
    price: number;
    sleeps: number;
    dryWeight?: number | null;
    length?: number | null;
    images: string[];
    dealScore: string;
    isFeatured?: boolean;
    location?: string;
  };
}) {
  const hasImage = Boolean(photoLedLead(listing.images));
  const badgeLabel =
    listing.dealScore === "great_deal"
      ? "Great Value"
      : listing.dealScore === "good_deal"
        ? "Strong Match"
        : listing.isFeatured
          ? "Featured"
          : null;

  return (
    <Link href={`/listing/${listing.id}`}>
      <article className="rounded-2xl bg-[#07131D] border border-white/12 overflow-hidden flex flex-col group h-full cursor-pointer hover:border-[#2DE2D2]/50 transition-all">
        <div className="relative aspect-[4/3] overflow-hidden bg-[#0E2231]">
          {hasImage ? (
            <img
              src={photoLedLead(listing.images)}
              alt={listing.title}
              width={400}
              height={300}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[#A3B5C1]/40">
              <Compass className="w-12 h-12" />
            </div>
          )}
          {badgeLabel && (
            <span className="absolute top-3 left-3 rounded-full bg-[#04211F]/95 border border-[#086A63] text-[#8FF5EA] font-app-mono text-[10px] font-medium px-2.5 py-1 uppercase tracking-wider">
              {badgeLabel}
            </span>
          )}
        </div>
        <div className="p-4 flex flex-col flex-grow">
          <p className="font-app-mono text-[11px] text-[#A3B5C1] uppercase tracking-wider mb-1">
            {listing.year} · {formatType(listing.type)}
          </p>
          <h3 className="font-app-display font-bold text-[#EAF2F5] leading-snug text-base line-clamp-2 mb-2">
            {listing.make} {listing.model}
          </h3>
          <p className="font-app-display font-bold text-xl text-[#2DE2D2] mb-3">
            ${listing.price.toLocaleString("en-US")}
          </p>
          <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1.5 border-t border-white/10 pt-3 text-xs text-[#A3B5C1]">
            {listing.sleeps > 0 && (
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#2DE2D2]" /> Sleeps {listing.sleeps}
              </span>
            )}
            {listing.dryWeight && (
              <span className="inline-flex items-center gap-1">
                <Scale className="w-3.5 h-3.5 text-[#2DE2D2]" /> {listing.dryWeight.toLocaleString("en-US")} lbs
              </span>
            )}
            {listing.length && (
              <span className="inline-flex items-center gap-1">
                <Ruler className="w-3.5 h-3.5 text-[#2DE2D2]" /> {listing.length} ft
              </span>
            )}
          </div>
        </div>
      </article>
    </Link>
  );
}

export function Home() {
  const [, navigate] = useLocation();
  const [prompt, setPrompt] = useState("");
  const liveTotal = useInventoryTotal();
  const { data: listingsData } = useGetListings(
    { limit: 4 },
    {
      query: {
        queryKey: ["/api/listings", { limit: 4, scope: "home-strip" }],
      },
    },
  );
  const featuredListings = listingsData?.listings ?? [];

  function launchOutfitter(text: string) {
    const clean = text.trim();
    const filters = clean ? interpretShopInput(clean) : null;
    if (filters) {
      navigate(inventoryUrl(filters));
      return;
    }
    if (clean) {
      try {
        sessionStorage.setItem(OUTFITTER_PROMPT_KEY, clean);
      } catch {
        /* private mode */
      }
    }
    navigate("/outfitter");
  }

  function askOutfitter(event: FormEvent) {
    event.preventDefault();
    launchOutfitter(prompt);
  }

  const appSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "MatchRV",
    applicationCategory: "ShoppingApplication",
    operatingSystem: "iOS, Android, Web",
    url: "https://matchrv.com/",
    description:
      "Swipe or browse nationwide RV listings from dealer websites, ask AI in plain words, verify tow-vehicle weight fit, compare saved RVs side by side, and message dealers directly.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  };

  return (
    <Layout>
      <SEO
        title="Search, Swipe & Compare RV Listings"
        description="Search nationwide RV listings from dealer websites in your own words. Preview the new MatchRV app, swipe or browse by type and state, verify tow fit, compare RVs side by side, and ask the dealer directly."
        canonical="https://matchrv.com/"
        jsonLd={appSchema}
        faqs={FAQS}
      />

      {/* ── Section 1: Dark App-First Poster Hero + Interactive App Sneak Peek ── */}
      <section className="relative overflow-hidden mrv-app-glow text-[#EAF2F5] border-b border-white/10">
        <div className="absolute inset-0 mrv-poster-grid pointer-events-none" aria-hidden="true" />
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 pt-12 pb-16 sm:pt-16 sm:pb-24">
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left column: Poster headline + live AI search + CTAs */}
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2.5 mb-6">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#04211F] border border-[#086A63] text-[#8FF5EA] font-app-mono text-xs uppercase tracking-wider">
                  <span className="w-2 h-2 bg-[#2DE2D2] rounded-full animate-pulse" />
                  <strong data-rv-count="total">
                    over 150,000
                  </strong>
                  <span>RVs from dealer websites</span>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0A1A27] border border-white/12 text-[#FFB561] font-app-mono text-xs uppercase tracking-wider">
                  <Smartphone className="w-3.5 h-3.5" /> New MatchRV App Experience
                </span>
              </div>
              <p className="sr-only">
                <span data-rv-count-status="total">
                  {liveTotal.live ? RV_COUNT_LIVE_STATUS : RV_COUNT_UNAVAILABLE_STATUS}
                </span>
              </p>

              <h1 className="font-app-display font-extrabold text-4xl sm:text-6xl xl:text-[4.25rem] leading-[1.03] tracking-tight text-[#EAF2F5] mb-5">
                Search in your own words.{" "}
                <span className="text-[#2DE2D2]">Swipe. Compare. Ask the dealer.</span>
              </h1>

              <p className="text-base sm:text-xl text-[#A3B5C1] max-w-2xl leading-relaxed mb-7">
                RV shopping rebuilt from the hitch up. Describe your trip, who’s coming, and what you tow — MatchRV
                turns nationwide dealer listings into a fast, honest shortlist on the web and in the new MatchRV app.
              </p>

              {/* Plain-English AI Search Bar */}
              <form onSubmit={askOutfitter} className="flex flex-col sm:flex-row gap-3 max-w-2xl mb-3">
                <label className="sr-only" htmlFor="home-search">
                  Describe the RV you want
                </label>
                <input
                  id="home-search"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder="Family bunkhouse under $40k I can tow with a half-ton"
                  className="flex-1 rounded-2xl bg-[#07131D] border border-white/15 px-4 py-4 text-[#EAF2F5] placeholder:text-[#A3B5C1]/55 outline-none focus:border-[#2DE2D2] transition-colors"
                />
                <button
                  type="submit"
                  className="rounded-2xl bg-[#2DE2D2] text-[#040B12] font-app-display font-bold px-6 py-4 inline-flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] transition-all shadow-[0_0_28px_rgba(45,226,210,0.28)]"
                >
                  <Search className="w-5 h-5" /> Ask MatchRV AI
                </button>
              </form>

              {/* Quick prompt chips modeled on MatchRV-APP Ask AI */}
              <div className="flex flex-wrap gap-2 mb-7">
                {HERO_PROMPTS.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => launchOutfitter(example)}
                    className="rounded-full bg-[#0A1A27]/90 border border-white/10 px-3 py-1.5 text-xs text-[#A3B5C1] hover:border-[#2DE2D2]/50 hover:text-[#EAF2F5] transition-colors text-left"
                  >
                    ✦ {example}
                  </button>
                ))}
              </div>

              {/* Primary consumer CTAs */}
              <div className="flex flex-wrap gap-3">
                <Link href="/swipe">
                  <button
                    type="button"
                    onClick={() => trackEvent("hero_cta_click", { metadata: { cta: "start_swiping" } })}
                    className="rounded-xl bg-[#0E2231] border border-[#2DE2D2]/50 text-[#EAF2F5] px-6 py-3.5 font-bold text-sm sm:text-base inline-flex items-center gap-2 hover:bg-[#16303F] transition-colors"
                  >
                    <Layers className="w-4 h-4 text-[#2DE2D2]" /> Start Swiping Live RVs
                  </button>
                </Link>
                <a
                  href="/rvs"
                  className="rounded-xl border border-white/15 bg-[#07131D]/80 text-[#EAF2F5] px-6 py-3.5 font-bold text-sm sm:text-base inline-flex items-center gap-2 hover:border-[#2DE2D2]/50 transition-colors"
                >
                  <MapPin className="w-4 h-4 text-[#2DE2D2]" /> Browse by State
                </a>
                <Link href="/match">
                  <button
                    type="button"
                    onClick={() => trackEvent("hero_cta_click", { metadata: { cta: "get_match_report" } })}
                    className="rounded-xl border border-white/15 bg-transparent text-[#A3B5C1] px-5 py-3.5 font-semibold text-sm sm:text-base inline-flex items-center gap-2 hover:text-white hover:border-white/30 transition-colors"
                  >
                    Free Match Report <ArrowRight className="w-4 h-4" />
                  </button>
                </Link>
              </div>

              <p className="mt-4 text-xs text-[#A3B5C1]/70">
                Free for shoppers · No account required to browse · Live count comes directly from MatchRV inventory
              </p>
            </div>

            {/* Right column: Interactive animated MatchRV App sneak peek */}
            <div className="lg:col-span-5">
              <AppShowcase liveListings={featuredListings} />
            </div>
          </div>

          {/* Live network coverage bar */}
          <div className="mt-14 pt-8 border-t border-white/10">
            <InventoryCoverage />
          </div>
        </div>
      </section>

      {/* ── Section 2: Posterizing the New RV Shopping Experience ── */}
      <section className="bg-[#07131D] text-[#EAF2F5] py-20 sm:py-24 px-4 sm:px-8 border-b border-white/10" aria-labelledby="poster-title">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-3xl mb-14">
            <p className="font-app-mono text-xs uppercase tracking-[0.2em] text-[#2DE2D2] mb-3">
              Built like the MatchRV app
            </p>
            <h2 id="poster-title" className="font-app-display font-extrabold text-3xl sm:text-5xl tracking-tight text-[#EAF2F5] mb-4">
              Stop opening 40 tabs just to buy one RV.
            </h2>
            <p className="text-base sm:text-lg text-[#A3B5C1] leading-relaxed">
              Most RV websites dump raw inventory into cluttered tables and leave you to figure out tow ratings, real
              floorplans, and missing specs alone. MatchRV puts every decision tool in one place.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                num: "01",
                icon: Layers,
                title: "Swipe or Grid",
                accent: "#2DE2D2",
                desc: "Flip through real dealer stock one clean card at a time — or switch to Grid view with price, sleeps, length, and weight up front.",
                href: "/swipe",
                cta: "Try Swipe now",
              },
              {
                num: "02",
                icon: Sparkles,
                title: "Ask AI in Plain Words",
                accent: "#8FF5EA",
                desc: "Type what you actually need (“bunkhouse under 30 ft for an F-150”) and let AI curate your shortlist from dealer listings.",
                href: "/outfitter",
                cta: "Open AI Outfitter",
              },
              {
                num: "03",
                icon: Truck,
                title: "Real Tow-Fit Math",
                accent: "#FFB561",
                desc: "Verify dry weight, estimated hitch load, and payload margins against your truck before you ever drive to a lot.",
                href: "/tow-guide",
                cta: "Check your tow vehicle",
              },
              {
                num: "04",
                icon: MessageSquare,
                title: "Compare & Ask Direct",
                accent: "#2DE2D2",
                desc: "Line up your favorites side by side with unknowns clearly marked, then message the exact dealer holding the rig.",
                href: "/shop",
                cta: "Explore Shop tools",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.num}
                  className="rounded-3xl bg-[#0A1A27] border border-white/10 p-6 flex flex-col hover:border-[#2DE2D2]/40 transition-colors"
                >
                  <div className="flex items-center justify-between mb-6">
                    <div className="w-11 h-11 rounded-2xl bg-[#04211F] border border-[#086A63] flex items-center justify-center">
                      <Icon className="w-5 h-5" style={{ color: item.accent }} />
                    </div>
                    <span className="font-app-mono text-xs text-[#A3B5C1]/60">{item.num}</span>
                  </div>
                  <h3 className="font-app-display font-bold text-xl text-[#EAF2F5] mb-2.5">{item.title}</h3>
                  <p className="text-sm text-[#A3B5C1] leading-relaxed mb-6 flex-1">{item.desc}</p>
                  <Link
                    href={item.href}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2DE2D2] hover:text-[#8FF5EA] transition-colors"
                  >
                    {item.cta} <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Section 3: Nationwide Browse by Type, State & Budget (SEO + Discovery) ── */}
      <section className="bg-[#040B12] text-[#EAF2F5] py-20 sm:py-24 px-4 sm:px-8 border-b border-white/10" aria-labelledby="browse-title">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="font-app-mono text-xs uppercase tracking-[0.2em] text-[#2DE2D2] mb-2">
                Nationwide Inventory
              </p>
              <h2 id="browse-title" className="font-app-display font-extrabold text-3xl sm:text-4xl text-[#EAF2F5]">
                Browse by RV type, budget, or state
              </h2>
            </div>
            <a
              href="/rvs"
              className="inline-flex items-center gap-2 text-sm font-bold text-[#2DE2D2] hover:text-[#8FF5EA] transition-colors"
            >
              Browse all states directory <ArrowRight className="w-4 h-4" />
            </a>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
            {SHOP_TYPES.map((item) => (
              <li key={item.type}>
                <Link
                  href={item.href}
                  className="group block rounded-2xl bg-[#07131D] border border-white/10 p-5 hover:border-[#2DE2D2]/50 hover:bg-[#0A1A27] transition-all"
                >
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <h3 className="font-app-display font-bold text-lg text-[#EAF2F5] group-hover:text-[#2DE2D2] transition-colors">
                      {item.label}
                    </h3>
                    <ArrowRight className="w-4 h-4 text-[#A3B5C1] group-hover:text-[#2DE2D2] group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <p className="text-xs text-[#A3B5C1] mb-3">{item.tagline}</p>
                  <p className="font-app-mono text-xs text-[#8FF5EA]">
                    <TypeCount type={item.type} /> listed now
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          {/* Budget & Location strip */}
          <div className="rounded-3xl bg-[#07131D] border border-white/10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div>
              <h3 className="font-app-display font-bold text-xl text-[#EAF2F5] mb-1.5">
                Start from your budget or state
              </h3>
              <p className="text-sm text-[#A3B5C1]">
                Jump straight into price-filtered inventory or open our crawlable state hubs for median prices and local dealers.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {BUDGET_LINKS.map((b) => (
                <Link
                  key={b.cap}
                  href={`/swipe?price_max=${b.cap}`}
                  className="rounded-full bg-[#0A1A27] border border-white/15 px-4 py-2 text-xs font-bold text-[#EAF2F5] hover:border-[#2DE2D2] hover:text-[#2DE2D2] transition-colors"
                >
                  {b.label}
                </Link>
              ))}
              <a
                href="/rvs"
                className="rounded-full bg-[#2DE2D2] text-[#040B12] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-110 transition-all"
              >
                <MapPin className="w-3.5 h-3.5" /> Shop by State
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Section 4: Live Inventory Preview Strip ── */}
      <section className="bg-[#07131D] text-[#EAF2F5] py-20 sm:py-24 px-4 sm:px-8 border-b border-white/10" aria-labelledby="live-strip-title">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="font-app-mono text-xs uppercase tracking-[0.2em] text-[#2DE2D2] mb-2">Live Dealer Units</p>
              <h2 id="live-strip-title" className="font-app-display font-extrabold text-3xl sm:text-4xl text-[#EAF2F5]">
                RVs on MatchRV right now
              </h2>
            </div>
            <Link
              href="/rvs-for-sale"
              className="inline-flex items-center gap-2 text-sm font-bold text-[#2DE2D2] hover:text-[#8FF5EA] transition-colors"
            >
              Browse all RVs for sale <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {featuredListings.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {featuredListings.map((listing) => (
                <HomepageListingCard
                  key={listing.id}
                  listing={listing as Parameters<typeof HomepageListingCard>[0]["listing"]}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl bg-[#0A1A27] border border-white/10 p-8 sm:p-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div>
                <p className="font-app-display font-bold text-xl text-[#EAF2F5] mb-1">
                  Explore nationwide RV listings
                </p>
                <p className="text-sm text-[#A3B5C1]">
                  Open the swipe deck, browse by state, or ask MatchRV AI to pull units that match your exact budget and tow vehicle.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <Link
                  href="/swipe"
                  className="rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold text-sm px-5 py-3 inline-flex items-center gap-2"
                >
                  Open Swipe Deck <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/shop"
                  className="rounded-xl border border-white/15 bg-[#07131D] text-[#EAF2F5] font-bold text-sm px-5 py-3"
                >
                  Open Shop
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── Section 5: Shop Everywhere (Web + Mobile App + ChatGPT/Claude MCP) ── */}
      <section className="bg-[#040B12] text-[#EAF2F5] py-20 sm:py-24 px-4 sm:px-8 border-b border-white/10" aria-labelledby="everywhere-title">
        <div className="max-w-7xl mx-auto">
          <div className="rounded-[2rem] bg-gradient-to-br from-[#0A1A27] via-[#07131D] to-[#04211F] border border-[#2DE2D2]/25 p-8 sm:p-12 grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7">
              <p className="font-app-mono text-xs uppercase tracking-[0.2em] text-[#8FF5EA] mb-3">
                Web · Mobile App · ChatGPT &amp; Claude
              </p>
              <h2 id="everywhere-title" className="font-app-display font-extrabold text-3xl sm:text-4xl text-[#EAF2F5] mb-4">
                One honest RV inventory brain — wherever you shop.
              </h2>
              <p className="text-base text-[#A3B5C1] leading-relaxed mb-6">
                Every spec on MatchRV carries its source, and missing numbers stay clearly marked unknown. Shop right
                here on matchrv.com, preview the new iOS &amp; Android app above, or connect MatchRV directly to
                ChatGPT and Claude via our public MCP server.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/outfitter"
                  className="rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold text-sm px-5 py-3 inline-flex items-center gap-2 hover:brightness-110 transition-all"
                >
                  <Sparkles className="w-4 h-4" /> Start with AI Outfitter
                </Link>
                <Link
                  href="/mcp-setup"
                  className="rounded-xl border border-white/15 bg-[#040B12]/60 text-[#EAF2F5] font-bold text-sm px-5 py-3 inline-flex items-center gap-2 hover:border-[#2DE2D2]/50 transition-colors"
                >
                  Connect to ChatGPT / Claude <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {[
                { icon: ShieldCheck, title: "No guessed specs", body: "Missing weights or prices are called out as unknown." },
                { icon: GitCompare, title: "Honest comparisons", body: "Line up 2–4 rigs with real specs and dealer locations." },
                { icon: Truck, title: "Tow-weight guardrails", body: "Catch half-ton payload limits before you visit a lot." },
                { icon: MessageSquare, title: "Direct to the dealer", body: "Ask the exact lot holding that stock unit — never spam." },
              ].map(({ icon: Icon, title, body }) => (
                <div key={title} className="rounded-2xl bg-[#040B12]/75 border border-white/10 p-4">
                  <Icon className="w-4 h-4 text-[#2DE2D2] mb-2" />
                  <h3 className="font-app-display font-bold text-sm text-[#EAF2F5] mb-1">{title}</h3>
                  <p className="text-xs text-[#A3B5C1] leading-relaxed">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Section 6: Nationwide Shopper FAQ (Google / AI Citation Ready) ── */}
      <section className="bg-[#07131D] text-[#EAF2F5] py-20 sm:py-24 px-4 sm:px-8" aria-labelledby="faq-title">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-10">
            <p className="font-app-mono text-xs uppercase tracking-[0.2em] text-[#2DE2D2] mb-2">Shopper FAQ</p>
            <h2 id="faq-title" className="font-app-display font-extrabold text-3xl sm:text-4xl text-[#EAF2F5]">
              Questions about shopping on MatchRV
            </h2>
          </div>
          <div className="rounded-3xl bg-[#040B12] border border-white/10 px-6 sm:px-8 py-2">
            {FAQS.map((faq) => (
              <FAQItem key={faq.question} question={faq.question} answer={faq.answer} />
            ))}
          </div>
        </div>
      </section>
    </Layout>
  );
}
