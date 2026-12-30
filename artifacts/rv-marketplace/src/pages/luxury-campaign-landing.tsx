import { useEffect, useState } from "react";
import { publicListingId } from "@workspace/agent-core";
import { ArrowRight, ExternalLink, MapPin, ShieldCheck } from "lucide-react";
import { SEO } from "@/components/seo";
import {
  LuxuryAdvisorContactStrip,
  LuxuryFooter,
  LuxuryHeader,
  LuxuryPriceRequestModal,
  luxuryServiceLink,
} from "@/components/luxury-chrome";
import { trackLuxuryEvent } from "@/lib/luxury-analytics";
import { cardFacts, cardPlace, cardTitle, formatLuxuryPriceMeta, type SwipeCard } from "@/lib/swipe-deck";
import { ChevronDown } from "lucide-react";
import "./luxury.css";

const BASE = import.meta.env.BASE_URL || "/";

export type LuxuryCampaignPath =
  | "/prevost"
  | "/tiffin-diesel"
  | "/newmar-diesel"
  | "/foretravel"
  | "/entegra"
  | "/american-coach"
  | "/marathon"
  | "/liberty"
  | "/millennium"
  | "/featherlite"
  | "/emerald"
  | "/newell";

interface CampaignConfig {
  path: LuxuryCampaignPath;
  eyebrow: string;
  headline: string;
  description: string;
  query: Record<string, string>;
  catalogHref: string;
  guideHref: string;
  guideLabel: string;
  faqs: Array<{ question: string; answer: string }>;
}

const CAMPAIGNS: Record<LuxuryCampaignPath, CampaignConfig> = {
  "/prevost": {
    path: "/prevost",
    eyebrow: "Completed Prevost H3-45 & X3-45 Conversions",
    headline: "Verified Prevost Conversions for Sale",
    description:
      "Shop completed luxury conversions from Marathon, Liberty, Millennium, LOKI, Featherlite, and Emerald. Bare shells, passenger buses, and photoless listings are strictly excluded.",
    query: { luxury: "1", chassis: "Prevost", limit: "12" },
    catalogHref: "/?chassis=Prevost#luxury-explorer",
    guideHref: "/luxury-guides/prevost-conversion-comparison",
    guideLabel: "Read Prevost Conversion Comparison",
    faqs: [
      {
        question: "Are bare Prevost shells or commercial buses included?",
        answer: "No. MatchRV Luxury admits only completed luxury motorcoach conversions with verified exterior photography.",
      },
      {
        question: "Why do some Prevost coaches show a price range instead of a single price?",
        answer:
          "Builders like LOKI, Liberty, and Marathon often list pricing privately. Where other coaches from the same builder disclose pricing, we show that verified live range and offer a direct 1-business-day price request.",
      },
    ],
  },
  "/tiffin-diesel": {
    path: "/tiffin-diesel",
    eyebrow: "Strictly Class A Diesel Pushers",
    headline: "Tiffin Class A Diesel Pushers for Sale",
    description:
      "Browse verified Tiffin Zephyr, Allegro Bus, Phaeton, and Allegro RED diesel pushers with exterior photography. Wayfarer, GH1, Allegro Open Road, and other Class B/C or gas models are excluded.",
    query: { luxury: "1", make: "Tiffin", limit: "12" },
    catalogHref: "/?make=Tiffin#luxury-explorer",
    guideHref: "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    guideLabel: "Read Pre-Owned Buying Checklist",
    faqs: [
      {
        question: "Are Tiffin Wayfarer, GH1, or Allegro Open Road gas coaches shown here?",
        answer: "No. Only verified Tiffin Class A diesel-pusher families appear on MatchRV Luxury. All Tiffin models remain searchable on tiffin.matchrv.com.",
      },
      {
        question: "Does every Tiffin listing have an exterior photograph?",
        answer: "Yes. Listings without usable exterior imagery are quarantined automatically until verified.",
      },
    ],
  },
  "/newmar-diesel": {
    path: "/newmar-diesel",
    eyebrow: "Flagship & Luxury Diesel Pushers",
    headline: "Newmar Class A Diesel Pushers for Sale",
    description:
      "Browse verified Newmar King Aire, Essex, London Aire, Mountain Aire, New Aire, Dutch Star, and Ventana diesel pushers with exterior photography. Gas Bay Star and Super C models are excluded.",
    query: { luxury: "1", make: "Newmar", limit: "12" },
    catalogHref: "/?make=Newmar#luxury-explorer",
    guideHref: "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    guideLabel: "Read Pre-Owned Buying Checklist",
    faqs: [
      {
        question: "Are Newmar Bay Star gas coaches or Super C models listed here?",
        answer:
          "No. MatchRV Luxury includes only verified Newmar Class A diesel-pusher motorcoaches with usable exterior photography.",
      },
      {
        question: "Can I plan a custom Newmar factory build through MatchRV?",
        answer:
          "Newmar custom orders are placed through authorized dealers. Use the Factory Order Concierge to define your floorplan and preferences before requesting an independent introduction.",
      },
    ],
  },
  "/foretravel": {
    path: "/foretravel",
    eyebrow: "Nacogdoches Monocoque Diesel Motorcoaches",
    headline: "Foretravel Motorcoaches for Sale",
    description:
      "Explore verified Foretravel REALM, Presidential, IH-45, and qualifying historical diesel motorcoaches with exterior photography, transparent pricing context, and independent search help.",
    query: { luxury: "1", make: "Foretravel", limit: "12" },
    catalogHref: "/?make=Foretravel#luxury-explorer",
    guideHref: "/luxury-guides/luxury-motorcoach-ownership-costs",
    guideLabel: "Read Ownership Costs Guide",
    faqs: [
      {
        question: "Which Foretravel models appear in MatchRV Luxury?",
        answer:
          "Verified Foretravel REALM, Presidential, IH-45, Nimbus, Phenix, and qualifying historical Class A diesel motorcoaches with usable exterior photography.",
      },
      {
        question: "Is MatchRV affiliated with Foretravel Motorcoach?",
        answer:
          "No. MatchRV is an independent marketplace and personal search concierge, not affiliated with Foretravel.",
      },
    ],
  },
  "/entegra": {
    path: "/entegra",
    eyebrow: "Flagship Spartan-Chassis Diesel Pushers",
    headline: "Entegra Coach Diesel Pushers for Sale",
    description:
      "Shop verified Entegra Coach Cornerstone Reserve, Cornerstone, Anthem, Aspire, Reatta XL, and Reatta Class A diesel pushers with exterior photography. Class B, Class C, and gas models are excluded.",
    query: { luxury: "1", make: "Entegra Coach", limit: "12" },
    catalogHref: "/?make=Entegra%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/how-to-buy-pre-owned-luxury-coach",
    guideLabel: "Read Pre-Owned Buying Checklist",
    faqs: [
      {
        question: "Are Entegra Class B vans, Class C, or gas coaches included?",
        answer:
          "No. Only verified Entegra Coach Class A diesel pushers such as Cornerstone, Anthem, Aspire, and Reatta qualify for MatchRV Luxury.",
      },
      {
        question: "What should I verify on a pre-owned Entegra diesel pusher?",
        answer:
          "Confirm Spartan chassis service logs, tire DOT date codes, Aqua-Hot hydronic service history, slide seal integrity, and independent chassis and house inspections.",
      },
    ],
  },
  "/american-coach": {
    path: "/american-coach",
    eyebrow: "Luxury Class A Diesel Motorcoaches",
    headline: "American Coach Diesel Motorhomes for Sale",
    description:
      "Browse verified American Eagle, American Dream, American Heritage, and American Tradition Class A diesel pushers with exterior photography and direct inquiry verification.",
    query: { luxury: "1", make: "American Coach", limit: "12" },
    catalogHref: "/?make=American%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/luxury-motorcoach-ownership-costs",
    guideLabel: "Read Ownership Costs Guide",
    faqs: [
      {
        question: "Which American Coach series are eligible for MatchRV Luxury?",
        answer:
          "Verified Class A diesel pushers including American Eagle, American Dream, American Heritage, and American Tradition with usable exterior photography.",
      },
      {
        question: "Does MatchRV share my contact info with dealers automatically?",
        answer:
          "Never. Personal search and price-verification requests stay with MatchRV until you explicitly ask for an introduction.",
      },
    ],
  },
  "/marathon": {
    path: "/marathon",
    eyebrow: "Marathon Coach Prevost Conversions",
    headline: "Marathon Coach Conversions for Sale",
    description:
      "Explore verified Marathon Coach Prevost H3-45 and X3-45 builds with clear chassis vs. conversion distinction, honest pricing transparency, and direct search assistance.",
    query: { luxury: "1", make: "Marathon Coach", limit: "12" },
    catalogHref: "/?make=Marathon%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/marathon-vs-liberty-vs-millennium",
    guideLabel: "Compare Marathon vs. Liberty vs. Millennium",
    faqs: [
      {
        question: "How does MatchRV verify Marathon build availability?",
        answer:
          "Verified specialist feeds re-sync every 6 hours and remove sold, pending, or reserved coaches automatically. Confirm current availability before travel.",
      },
      {
        question: "Can MatchRV notify me when another Marathon hits the market?",
        answer: "Yes. Start a coach search to register consent-based alerts with 90-day expiry and instant withdrawal.",
      },
    ],
  },
  "/liberty": {
    path: "/liberty",
    eyebrow: "Elegant Lady Prevost Conversions",
    headline: "Liberty Coach Prevost Conversions for Sale",
    description:
      "Explore verified completed Liberty Coach Elegant Lady Prevost H3-45 and X3-45 motorcoaches with lithium house engineering, exterior photography, and direct price verification.",
    query: { luxury: "1", make: "Liberty Coach", limit: "12" },
    catalogHref: "/?make=Liberty%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/marathon-vs-liberty-vs-millennium",
    guideLabel: "Compare Marathon vs. Liberty vs. Millennium",
    faqs: [
      {
        question: "How does Liberty Coach differ from other Prevost converters?",
        answer:
          "Liberty Coach is known for its long-running Elegant Lady lineage, proprietary lithium electrical engineering, and factory support centers in Illinois and Florida.",
      },
      {
        question: "Why do some Liberty Coach listings require a price request?",
        answer:
          "Several Liberty Coach builds are marketed with private pricing. MatchRV verifies current asking price and availability within 1 business day without sharing your email without permission.",
      },
    ],
  },
  "/millennium": {
    path: "/millennium",
    eyebrow: "Bespoke Automated Prevost Conversions",
    headline: "Millennium Luxury Coaches for Sale",
    description:
      "Shop verified Millennium Luxury Coaches Prevost H3-45 conversions featuring custom multi-slide floorplans, residential automation, and verified exterior galleries.",
    query: { luxury: "1", make: "Millennium Luxury Coaches", limit: "12" },
    catalogHref: "/?make=Millennium%20Luxury%20Coaches#luxury-explorer",
    guideHref: "/luxury-guides/marathon-vs-liberty-vs-millennium",
    guideLabel: "Compare Marathon vs. Liberty vs. Millennium",
    faqs: [
      {
        question: "What defines a Millennium Prevost conversion?",
        answer:
          "Millennium builds custom Prevost H3-45 conversions in Sanford, Florida known for contemporary cabinetry, multi-slide layouts, and integrated Crestron or Savant-class coach automation.",
      },
      {
        question: "Are sold portfolio coaches ever shown as available?",
        answer:
          "No. MatchRV Luxury re-syncs converter feeds every 6 hours and removes sold, pending, or unverified gallery builds.",
      },
    ],
  },
  "/featherlite": {
    path: "/featherlite",
    eyebrow: "Custom Prevost H3-45 & X3-45 Motorcoaches",
    headline: "Featherlite Coaches Prevost Conversions for Sale",
    description:
      "Explore verified completed Featherlite Coaches Prevost conversions and Vogue luxury motorcoaches. Horse trailers, car haulers, and stacker trailers are strictly excluded.",
    query: { luxury: "1", make: "Featherlite Coaches", limit: "12" },
    catalogHref: "/?make=Featherlite%20Coaches#luxury-explorer",
    guideHref: "/luxury-guides/prevost-conversion-comparison",
    guideLabel: "Read Prevost Conversion Comparison",
    faqs: [
      {
        question: "Are Featherlite trailers or stackers included on this page?",
        answer:
          "No. MatchRV Luxury strictly excludes trailers, haulers, and stackers; only completed Featherlite luxury motorcoach conversions appear here.",
      },
      {
        question: "Does Featherlite convert both Prevost H3-45 and X3-45 shells?",
        answer:
          "Yes. Featherlite has converted both high-profile H3-45 and stainless-sided X3-45 Prevost platforms; always confirm both chassis year and conversion build number.",
      },
    ],
  },
  "/emerald": {
    path: "/emerald",
    eyebrow: "Boutique Prevost H3-45 Conversions",
    headline: "Emerald Luxury Coaches for Sale",
    description:
      "Discover verified completed Emerald Luxury Coaches Prevost H3-45 motorcoaches with bespoke residential finishes, verified exterior photography, and personal acquisition support.",
    query: { luxury: "1", make: "Emerald Luxury Coaches", limit: "12" },
    catalogHref: "/?make=Emerald%20Luxury%20Coaches#luxury-explorer",
    guideHref: "/luxury-guides/prevost-conversion-comparison",
    guideLabel: "Read Prevost Conversion Comparison",
    faqs: [
      {
        question: "Where are Emerald Luxury Coaches built?",
        answer:
          "Emerald Luxury Coaches builds boutique custom conversions on Prevost H3-45 platforms in Stephenville, Texas, focusing on residential craftsmanship and modern lithium/solar systems.",
      },
      {
        question: "Can I join alerts when a rare Emerald Prevost is listed?",
        answer:
          "Yes. Enroll in the Luxury Registry with your preferred slide count and budget for opt-in alerts that expire in 90 days and can be withdrawn anytime.",
      },
    ],
  },
  "/newell": {
    path: "/newell",
    eyebrow: "Bespoke Direct-Built Motorcoaches",
    headline: "Newell Coach Motorcoaches for Sale",
    description:
      "Discover verified Newell Coach P50 and custom motorcoaches across modern and classic model years — or start a personal search for your target floorplan and budget.",
    query: { luxury: "1", make: "Newell Coach", limit: "12" },
    catalogHref: "/?make=Newell%20Coach#luxury-explorer",
    guideHref: "/luxury-guides/luxury-motorcoach-ownership-costs",
    guideLabel: "Read Ownership Costs Guide",
    faqs: [
      {
        question: "Does MatchRV exclude older Newell motorcoaches?",
        answer:
          "No. MatchRV applies no arbitrary model-year cutoff — well-maintained classic Newell coaches remain eligible when verified with usable exterior photography.",
      },
      {
        question: "Is MatchRV affiliated with Newell Coach?",
        answer: "No. MatchRV is an independent marketplace and is not affiliated with Newell Coach.",
      },
    ],
  },
};

export function LuxuryCampaignLanding({ ssrPath }: { ssrPath?: LuxuryCampaignPath; params?: unknown } = {}) {
  const rawPath =
    ssrPath ??
    (typeof window === "undefined"
      ? "/prevost"
      : (window.location.pathname.replace(/\/+$/, "") as LuxuryCampaignPath));
  const config = CAMPAIGNS[rawPath] ?? CAMPAIGNS["/prevost"];

  const [items, setItems] = useState<SwipeCard[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photoIdx, setPhotoIdx] = useState<Record<string, number>>({});
  const [brokenIds, setBrokenIds] = useState<Set<string>>(new Set());
  const [priceRequestCard, setPriceRequestCard] = useState<SwipeCard | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams(config.query);
    fetch(`${BASE}api/swipe/catalog?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("catalog");
        return (await res.json()) as { items?: SwipeCard[]; total?: number };
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(Array.isArray(data.items) ? data.items : []);
        setTotal(typeof data.total === "number" ? data.total : null);
        setPhotoIdx({});
        setBrokenIds(new Set());
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError("Verified inventory is temporarily unavailable.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [config.path]);

  const visibleItems = items.filter((item) => !brokenIds.has(item.id));
  const onImgError = (card: SwipeCard, failedUrl: string) => {
    void fetch(`${BASE}api/luxury/photo-failure`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unitId: card.id, photoUrl: failedUrl }),
    }).catch(() => {});
    const candidates = card.photos.length > 0 ? card.photos : [card.photo];
    const current = photoIdx[card.id] ?? 0;
    if (current + 1 < candidates.length) {
      setPhotoIdx((prev) => ({ ...prev, [card.id]: current + 1 }));
    } else {
      setBrokenIds((prev) => new Set(prev).add(card.id));
    }
  };

  const itemListSchema =
    visibleItems.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: config.headline,
          numberOfItems: visibleItems.length,
          itemListElement: visibleItems.map((card, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Vehicle",
              name: cardTitle(card),
              brand: { "@type": "Brand", name: card.make },
              model: card.model,
              vehicleModelDate: String(card.year),
              image: card.photo,
              url: `https://luxury.matchrv.com/listing/${encodeURI(publicListingId(card.id))}`,
              ...(card.priceUsd > 0 && !card.priceOnRequest
                ? {
                    offers: {
                      "@type": "Offer",
                      priceCurrency: "USD",
                      price: Math.round(card.priceUsd),
                    },
                  }
                : {}),
            },
          })),
        }
      : undefined;

  return (
    <div className="luxury-experience min-h-screen bg-[#0D0D0C] text-[#F8F5ED]">
      <SEO
        title={`${config.headline} | MatchRV Luxury`}
        description={config.description}
        canonical={`https://luxury.matchrv.com${config.path}`}
        breadcrumbs={[
          { name: "MatchRV Luxury", href: "/" },
          { name: config.headline, href: config.path },
        ]}
        faqs={config.faqs}
        jsonLd={itemListSchema}
      />
      <LuxuryHeader basePath="/" />
      <main className="max-w-7xl mx-auto px-5 lg:px-10 py-12 sm:py-16 space-y-12">
        <section className="max-w-3xl">
          <p className="text-xs uppercase tracking-[.24em] text-[#D9BD86] font-semibold mb-3">
            {config.eyebrow}
          </p>
          <h1 className="font-serif text-4xl sm:text-6xl tracking-tight leading-[1.06]">
            {config.headline}
          </h1>
          <p className="mt-5 text-lg text-[#CFC9BC] leading-relaxed">{config.description}</p>
          <div className="mt-7 flex flex-wrap gap-4 items-center">
            <a
              href={luxuryServiceLink("/#find-my-coach")}
              onClick={() => trackLuxuryEvent("luxury_cta_click", { placement: `campaign_${config.path.slice(1)}` })}
              className="inline-flex items-center gap-2 rounded-md bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] px-6 py-3.5 text-sm font-semibold"
            >
              Start my coach search <ArrowRight size={16} />
            </a>
            <a
              href={luxuryServiceLink(config.guideHref)}
              className="text-sm font-semibold text-[#D9BD86] hover:underline"
            >
              {config.guideLabel}
            </a>
          </div>
          <p className="mt-4 text-xs text-[#9C9587] flex items-center gap-2">
            <ShieldCheck size={14} className="text-[#D9BD86] shrink-0" aria-hidden="true" />
            <span>
              {typeof total === "number" ? `${total.toLocaleString("en-US")} verified coaches live · ` : ""}
              Independent marketplace — not affiliated with these manufacturers.
            </span>
          </p>
        </section>

        {error && (
          <div role="alert" className="border border-rose-500/40 bg-rose-950/30 p-5 text-sm text-rose-100">
            {error}
          </div>
        )}

        {!loading && visibleItems.length === 0 && !error && (
          <section className="rounded-lg border border-[#D9BD86]/30 bg-[#141413] p-8 sm:p-10">
            <h2 className="font-serif text-3xl">No coaches match in the live feed right now.</h2>
            <p className="mt-3 text-[#CFC9BC] max-w-2xl">
              We never publish sold or fabricated coaches. Start a coach search above to be notified as soon as a verified build becomes available.
            </p>
          </section>
        )}

        {visibleItems.length > 0 && (
          <section aria-label="Verified inventory preview" className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="font-serif text-3xl">Verified inventory preview</h2>
              <a
                href={luxuryServiceLink(config.catalogHref)}
                className="text-sm font-semibold text-[#D9BD86] inline-flex items-center gap-1.5 hover:underline"
              >
                Filter full catalog <ArrowRight size={15} />
              </a>
            </div>
            <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {visibleItems.map((card) => {
                const candidates = card.photos.length > 0 ? card.photos : [card.photo];
                const src = candidates[photoIdx[card.id] ?? 0] ?? card.photo;
                const title = cardTitle(card);
                const place = cardPlace(card);
                const priceMeta = formatLuxuryPriceMeta(card);
                return (
                  <li
                    key={card.id}
                    data-unit-id={card.id}
                    className="bg-[#1C1B19] border border-[#D9BD86]/25 flex flex-col hover:border-[#D9BD86] transition-colors"
                  >
                    <div className="relative bg-[#141413]" style={{ aspectRatio: "4 / 3" }}>
                      <img
                        src={src}
                        alt={title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => onImgError(card, src)}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <h3 className="font-serif text-2xl leading-snug">{title}</h3>
                      <p className="font-app-mono text-lg text-[#D9BD86] mt-2">{priceMeta.primary}</p>
                      {priceMeta.caption && (
                        <p className="text-[11px] text-[#CFC9BC] mt-0.5">{priceMeta.caption}</p>
                      )}
                      <p className="mt-2 text-xs text-[#BDB6A8]">{cardFacts(card, { luxuryMode: true }).join(" · ")}</p>
                      {place && (
                        <p className="mt-2 text-xs text-[#CFC9BC] flex items-center gap-1.5">
                          <MapPin size={13} className="text-[#D9BD86] shrink-0" />
                          <span>{place}</span>
                        </p>
                      )}
                      <div className="mt-auto pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                        {card.priceOnRequest ? (
                          <button
                            type="button"
                            onClick={() => {
                              trackLuxuryEvent("luxury_price_request_open", {
                                surface: `campaign_${config.path.slice(1)}`,
                                unit_id: card.id,
                                make: card.make,
                              });
                              setPriceRequestCard(card);
                            }}
                            className="rounded bg-[#D9BD86] px-3 py-1.5 text-xs font-bold text-[#141413] hover:bg-[#E8D1A5]"
                          >
                            Request price
                          </button>
                        ) : (
                          <a
                            href={`/listing/${encodeURI(publicListingId(card.id))}`}
                            className="text-xs font-semibold text-[#D9BD86] hover:underline"
                          >
                            View details
                          </a>
                        )}
                        {card.originalListingUrl && (
                          <a
                            href={card.originalListingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-[#CFC9BC] hover:text-[#F8F5ED] inline-flex items-center gap-1"
                          >
                            Source <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section aria-labelledby="campaign-faq-heading" className="max-w-4xl space-y-2 pt-2">
          <h2 id="campaign-faq-heading" className="font-serif text-3xl mb-4">Frequently asked questions</h2>
          {config.faqs.map((faq) => (
            <details key={faq.question} className="border-b border-white/15 py-4 group">
              <summary className="list-none cursor-pointer flex justify-between gap-4 items-center font-semibold text-[#F8F5ED]">
                {faq.question}
                <ChevronDown size={18} className="shrink-0 group-open:rotate-180 text-[#D9BD86]" />
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-[#BDB6A8]">{faq.answer}</p>
            </details>
          ))}
        </section>

        <LuxuryAdvisorContactStrip surface={`campaign_${config.path.slice(1)}`} compact />
      </main>
      <LuxuryFooter basePath="/" />
      <LuxuryPriceRequestModal card={priceRequestCard} onClose={() => setPriceRequestCard(null)} />
    </div>
  );
}
