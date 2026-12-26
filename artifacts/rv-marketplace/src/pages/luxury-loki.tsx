import { useEffect, useState } from "react";
import { publicListingId } from "@workspace/agent-core";
import { ArrowRight, ChevronDown, ExternalLink, MapPin, Scale, ShieldCheck } from "lucide-react";
import { SEO } from "@/components/seo";
import {
  LuxuryAdvisorContactStrip,
  LuxuryFooter,
  LuxuryHeader,
  LuxuryPriceRequestModal,
  luxuryServiceLink,
} from "@/components/luxury-chrome";
import { trackLuxuryEvent } from "@/lib/luxury-analytics";
import { cardPlace, cardTitle, formatLuxuryPriceMeta, type SwipeCard } from "@/lib/swipe-deck";
import { compareItemFromCard, loadCompare, toggleCompare } from "@/lib/compare-store";
import "./luxury.css";

const BASE = import.meta.env.BASE_URL || "/";

const SLIDE_FILTERS: ReadonlyArray<{ value: number | null; label: string }> = [
  { value: null, label: "All slides" },
  { value: 2, label: "Double slide" },
  { value: 3, label: "Triple slide" },
  { value: 4, label: "Quad slide" },
];

const LOKI_FAQS = [
  {
    question: "Are LOKI Expedition trucks or Basecamp units listed here?",
    answer:
      "No. Only verified Prevost H3-45 VIP motorcoach conversions explicitly offered for sale appear on MatchRV Luxury. Expedition and Basecamp products are excluded.",
  },
  {
    question: "Why do LOKI Coach builds show 'Request price'?",
    answer:
      "LOKI Coach publishes pricing privately for bespoke builds. Click Request price on any coach to ask MatchRV for current pricing — Jonathan Kitchel replies within 1 business day.",
  },
];

export function LuxuryLoki() {
  const [slides, setSlides] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const raw = Number(new URLSearchParams(window.location.search).get("slides"));
    return raw === 2 || raw === 3 || raw === 4 ? raw : null;
  });
  const [items, setItems] = useState<SwipeCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photoIdx, setPhotoIdx] = useState<Record<string, number>>({});
  const [brokenIds, setBrokenIds] = useState<Set<string>>(new Set());
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [priceRequestCard, setPriceRequestCard] = useState<SwipeCard | null>(null);

  useEffect(() => {
    setCompareIds(loadCompare().map((i) => i.id));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      luxury: "1",
      make: "LOKI Coach",
      limit: "24",
    });
    if (slides != null) params.set("slides", String(slides));

    fetch(`${BASE}api/swipe/catalog?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("catalog");
        return (await res.json()) as { items?: SwipeCard[] };
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(Array.isArray(data.items) ? data.items : []);
        setPhotoIdx({});
        setBrokenIds(new Set());
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError("Verified LOKI Coach inventory is temporarily unavailable.");
        setLoading(false);
      });

    return () => controller.abort();
  }, [slides]);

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
      setBrokenIds((prev) => {
        const next = new Set(prev);
        next.add(card.id);
        return next;
      });
    }
  };

  const onCompare = (card: SwipeCard) => {
    const res = toggleCompare(compareItemFromCard(card));
    const added = res.items.some((i) => i.id === card.id);
    setCompareIds(res.items.map((i) => i.id));
    trackLuxuryEvent("luxury_compare_toggle", {
      surface: "loki_collection",
      action: added ? "add" : "remove",
      unit_id: card.id,
      make: card.make,
    });
  };

  const itemListSchema =
    visibleItems.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "LOKI Coach Prevost H3-45 VIP Collection",
          numberOfItems: visibleItems.length,
          itemListElement: visibleItems.map((card, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Vehicle",
              name: cardTitle(card),
              brand: { "@type": "Brand", name: "LOKI Coach" },
              model: card.model,
              vehicleModelDate: String(card.year),
              image: card.photo,
              url: `https://luxury.matchrv.com/listing/${encodeURI(publicListingId(card.id))}`,
            },
          })),
        }
      : undefined;

  return (
    <div className="luxury-experience min-h-screen bg-[#0D0D0C] text-[#F8F5ED]">
      <SEO
        title="LOKI Coach Prevost Collection | MatchRV Luxury"
        description="Explore verified available LOKI Coach Prevost H3-45 VIP motorcoach conversions by double-, triple-, or quad-slide configuration, request a factory build brief, or join the Luxury Registry."
        canonical="https://luxury.matchrv.com/loki"
        breadcrumbs={[
          { name: "MatchRV Luxury", href: "/" },
          { name: "LOKI Coach", href: "/loki" },
        ]}
        faqs={LOKI_FAQS}
        jsonLd={itemListSchema}
      />
      <LuxuryHeader basePath="/" />

      <main className="max-w-7xl mx-auto px-5 lg:px-10 py-12 sm:py-16 space-y-10">
        <section className="max-w-3xl pb-10 border-b border-white/10">
          <p className="text-xs uppercase tracking-[.26em] text-[#D9BD86] font-semibold mb-4">
            Prevost H3-45 VIP Conversions
          </p>
          <h1 className="font-serif text-4xl sm:text-6xl tracking-tight leading-[1.08]">
            LOKI Coach Collection
          </h1>
          <p className="mt-5 text-lg text-[#CFC9BC] leading-relaxed">
            Bespoke Prevost H3-45 VIP motorcoaches engineered with lithium energy systems, solar arrays, and custom residential interiors. Only builds explicitly verified as available for purchase appear below.
          </p>
          <div className="mt-7 flex flex-wrap gap-4 items-center">
            <a
              href={luxuryServiceLink("/#find-my-coach")}
              onClick={() => trackLuxuryEvent("luxury_cta_click", { placement: "campaign_loki" })}
              className="inline-flex items-center gap-2 rounded-md bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] px-6 py-3.5 text-sm font-semibold"
            >
              Start my coach search <ArrowRight size={16} />
            </a>
            <a
              href={luxuryServiceLink("/luxury-guides/prevost-conversion-comparison")}
              className="text-sm font-semibold text-[#D9BD86] hover:underline"
            >
              Read Prevost Conversion Comparison
            </a>
          </div>
          <p className="mt-4 text-xs text-[#CFC9BC]/80 flex items-center gap-2">
            <ShieldCheck size={15} className="text-[#D9BD86] shrink-0" />
            <span>
              Independent marketplace — not affiliated with LOKI Coach or Prevost. LOKI Expedition trucks and Basecamp products are excluded from this motorcoach collection.
            </span>
          </p>
        </section>

        <section aria-label="Slide configuration filter" className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by slide count">
            {SLIDE_FILTERS.map((opt) => {
              const active = slides === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  data-testid={`loki-slide-${opt.value ?? "all"}`}
                  onClick={() => setSlides(opt.value)}
                  className={`px-4 py-2.5 text-sm font-semibold border transition-colors ${
                    active
                      ? "bg-[#D9BD86] text-[#141413] border-[#D9BD86]"
                      : "bg-[#1C1B19] text-[#F8F5ED] border-white/15 hover:border-[#D9BD86]/60"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-4">
            {compareIds.length > 0 && (
              <a href="/compare" className="text-[#D9BD86] font-semibold inline-flex items-center gap-1.5 text-xs">
                <Scale size={14} /> Compare ({compareIds.length})
              </a>
            )}
            <p className="font-app-mono text-xs text-[#F0DBAF]" data-testid="loki-count">
              {loading ? "Checking verified availability…" : `${visibleItems.length} verified available coach${visibleItems.length === 1 ? "" : "es"}`}
            </p>
          </div>
        </section>

        {error && (
          <div role="alert" className="border border-rose-500/40 bg-rose-950/30 p-5 text-sm text-rose-100">
            {error}
          </div>
        )}

        {!loading && visibleItems.length === 0 && !error && (
          <section
            data-testid="loki-empty-state"
            className="border border-[#D9BD86]/30 bg-[#141413] p-8 sm:p-12 grid md:grid-cols-[1.2fr_.8fr] gap-10 items-center"
          >
            <div>
              <p className="text-xs uppercase tracking-[.22em] text-[#D9BD86] font-semibold mb-3">
                Private Acquisition &amp; Build Alerts
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl">
                {slides != null
                  ? `No verified ${slides === 4 ? "quad" : slides === 3 ? "triple" : "double"}-slide LOKI coaches listed right now.`
                  : "No verified LOKI coaches are currently published in the live feed."}
              </h2>
              <p className="mt-4 text-[#CFC9BC] leading-relaxed">
                LOKI Coach production builds turn over rapidly and are never fabricated or padded with sold portfolio coaches. Request a personal search for an upcoming H3-45 VIP build or register your preferred slide count for consent-based alerts.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href={luxuryServiceLink("/#find-my-coach")}
                  className="bg-[#D9BD86] text-[#141413] hover:bg-[#F0DBAF] font-semibold px-5 py-3 inline-flex items-center gap-2 text-sm"
                >
                  Start my coach search <ArrowRight size={16} />
                </a>
                <a
                  href={luxuryServiceLink("/factory-order")}
                  className="border border-[#D9BD86]/50 text-[#F8F5ED] hover:bg-white/5 font-semibold px-5 py-3 inline-flex items-center gap-2 text-sm"
                >
                  Factory Order Concierge
                </a>
              </div>
            </div>
            <div className="border-t md:border-t-0 md:border-l border-white/10 pt-6 md:pt-0 md:pl-8 space-y-4 text-sm text-[#CFC9BC]">
              <h3 className="font-serif text-2xl text-[#F8F5ED]">Compare Prevost configurations</h3>
              <p>Double-slide coaches maximize open interior sightlines and baggage bay capacity. Triple- and quad-slide builds expand salon and primary suite floor space.</p>
              <a href="https://www.lokicoach.com/featured-builds" target="_blank" rel="noopener noreferrer" className="text-[#D9BD86] underline underline-offset-4 inline-flex items-center gap-1.5">
                Official LOKI Coach builds <ExternalLink size={14} />
              </a>
            </div>
          </section>
        )}

        {visibleItems.length > 0 && (
          <ul data-testid="loki-grid" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {visibleItems.map((card) => {
              const candidates = card.photos.length > 0 ? card.photos : [card.photo];
              const src = candidates[photoIdx[card.id] ?? 0] ?? card.photo;
              const title = cardTitle(card);
              const place = cardPlace(card);
              const priceMeta = formatLuxuryPriceMeta(card);
              return (
                <li
                  key={card.id}
                  data-testid="loki-card"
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
                    {card.condition && (
                      <span className="absolute top-3 left-3 bg-[#0D0D0C]/85 border border-[#D9BD86]/40 px-2.5 py-1 text-[11px] uppercase tracking-wider font-semibold text-[#F0DBAF]">
                        {card.condition === "new" ? "New build" : "Pre-owned"}
                      </span>
                    )}
                  </div>
                  <div className="p-6 flex-1 flex flex-col">
                    <h2 className="font-serif text-2xl leading-snug">{title}</h2>
                    <p className="font-app-mono text-lg text-[#D9BD86] mt-2">{priceMeta.primary}</p>
                    {priceMeta.caption && (
                      <p className="text-[11px] text-[#CFC9BC] mt-0.5">{priceMeta.caption}</p>
                    )}
                    <p className="mt-2 text-xs text-[#CFC9BC]">
                      {card.chassisPlatform ?? "Prevost H3-45 VIP"}
                      {card.slideouts ? ` · ${card.slideouts === 4 ? "Quad slide" : card.slideouts === 3 ? "Triple slide" : card.slideouts === 2 ? "Double slide" : `${card.slideouts} slide`}` : ""}
                      {typeof card.lengthFt === "number" && card.lengthFt > 0 ? ` · ${Math.round(card.lengthFt)} ft` : ""}
                    </p>
                    {place && (
                      <p className="mt-3 text-xs text-[#CFC9BC] flex items-center gap-1.5">
                        <MapPin size={14} className="text-[#D9BD86] shrink-0" />
                        <span>{place}</span>
                      </p>
                    )}
                    {card.sourceAttribution && (
                      <p className="mt-2 text-[11px] text-[#CFC9BC]/70">
                        Source: {card.sourceAttribution}
                      </p>
                    )}
                    <div className="mt-auto pt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10">
                      <div className="flex items-center gap-3">
                        {card.priceOnRequest && (
                          <button
                            type="button"
                            onClick={() => {
                              trackLuxuryEvent("luxury_price_request_open", {
                                surface: "loki_collection",
                                unit_id: card.id,
                                make: card.make,
                              });
                              setPriceRequestCard(card);
                            }}
                            className="rounded bg-[#D9BD86] px-3 py-1.5 text-xs font-bold text-[#141413] hover:bg-[#E8D1A5]"
                          >
                            Request price
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCompare(card)}
                          className="text-xs font-semibold text-[#F8F5ED] hover:text-[#D9BD86]"
                        >
                          {compareIds.includes(card.id) ? "In compare" : "Compare"}
                        </button>
                      </div>
                      {card.originalListingUrl && (
                        <a
                          href={card.originalListingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[#D9BD86] hover:text-[#F0DBAF] inline-flex items-center gap-1"
                        >
                          Original listing <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <section aria-labelledby="loki-faq-heading" className="max-w-4xl space-y-2 pt-4">
          <h2 id="loki-faq-heading" className="font-serif text-3xl mb-4">Frequently asked questions</h2>
          {LOKI_FAQS.map((faq) => (
            <details key={faq.question} className="border-b border-white/15 py-4 group">
              <summary className="list-none cursor-pointer flex justify-between gap-4 items-center font-semibold text-[#F8F5ED]">
                {faq.question}
                <ChevronDown size={18} className="shrink-0 group-open:rotate-180 text-[#D9BD86]" />
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-[#BDB6A8]">{faq.answer}</p>
            </details>
          ))}
        </section>

        <LuxuryAdvisorContactStrip surface="loki_collection" compact />
      </main>
      <LuxuryFooter basePath="/" />
      <LuxuryPriceRequestModal card={priceRequestCard} onClose={() => setPriceRequestCard(null)} />
    </div>
  );
}
