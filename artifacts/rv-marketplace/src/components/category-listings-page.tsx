import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { ListingCard } from "@/components/listing-card";
import { TypeCount } from "@/components/inventory-coverage";
import { useInventoryTotal } from "@/hooks/use-inventory-total";
import { RV_COUNT_PLACEHOLDER, formatCount } from "@/config/site";
import { useGetListings } from "@workspace/api-client-react";
import { ArrowRight, ChevronDown, ChevronUp, MapPin, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getAnalyticsSessionId } from "@/lib/analytics";
import { trackWebsiteProductEvent } from "@/lib/product-analytics";

interface FAQItem {
  question: string;
  answer: string;
}

interface StateHubItem {
  code: string;
  name: string;
  url: string;
  units: number;
  medianPrice: number | null;
  budgetHubs?: Array<{ type: string; cap: number; url: string; units: number }>;
}

interface CategoryListingsPageProps {
  rvType?: string;
  title: string;
  h1: string;
  metaDescription: string;
  canonical: string;
  introCopy: string;
  faqs: FAQItem[];
  relatedLinks?: { href: string; label: string }[];
}

type SupportedTypeCount =
  | "travel_trailer"
  | "fifth_wheel"
  | "class_a"
  | "class_b"
  | "class_c"
  | "toy_hauler"
  | "truck_camper"
  | "popup_camper";

const BUDGET_CAPS = [20000, 35000, 50000, 75000, 100000];

function FAQAccordion({ faqs }: { faqs: FAQItem[] }) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  return (
    <div className="space-y-3">
      {faqs.map((faq, idx) => (
        <div key={idx} className="border border-white/10 rounded-2xl overflow-hidden bg-[#07131D]">
          <button
            type="button"
            onClick={() => setOpenIdx(openIdx === idx ? null : idx)}
            aria-expanded={openIdx === idx}
            className="w-full text-left flex items-center justify-between px-6 py-4 font-app-display font-bold text-[#EAF2F5] hover:bg-[#0A1A27] transition-colors"
          >
            <span>{faq.question}</span>
            {openIdx === idx ? (
              <ChevronUp className="w-5 h-5 text-[#2DE2D2] shrink-0 ml-3" />
            ) : (
              <ChevronDown className="w-5 h-5 text-[#A3B5C1] shrink-0 ml-3" />
            )}
          </button>
          <div
            hidden={openIdx !== idx}
            className="px-6 pb-5 text-[#A3B5C1] text-sm leading-relaxed border-t border-white/10 pt-4"
          >
            {faq.answer}
          </div>
        </div>
      ))}
    </div>
  );
}

export function CategoryListingsPage({
  rvType,
  title,
  h1,
  metaDescription,
  canonical,
  introCopy,
  faqs,
  relatedLinks = [],
}: CategoryListingsPageProps) {
  const params: Record<string, string> = { limit: "12" };
  if (rvType) params.type = rvType;

  const { data, isLoading } = useGetListings(params);
  const liveTotal = useInventoryTotal();
  const listings = data?.listings ?? [];
  const total = data?.total ?? 0;
  const [stateHubs, setStateHubs] = useState<StateHubItem[]>([]);
  const searchReported = useRef(false);

  useEffect(() => {
    if (searchReported.current || isLoading || !data) return;
    searchReported.current = true;
    let sessionId: string | undefined;
    try {
      sessionId = getAnalyticsSessionId();
    } catch {
      sessionId = undefined;
    }
    trackWebsiteProductEvent({
      event: "website_search_results",
      surface: "category_listings",
      rvType,
      resultCount: total,
      sessionId,
    });
  }, [data, isLoading, listings.length, rvType, total]);

  useEffect(() => {
    let cancelled = false;
    const query = rvType ? `?type=${encodeURIComponent(rvType)}` : "";
    fetch(`/api/hubs/summary${query}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!cancelled && Array.isArray(payload?.states)) {
          setStateHubs(payload.states.slice(0, 18));
        }
      })
      .catch(() => {
        /* additive state hub links */
      });
    return () => {
      cancelled = true;
    };
  }, [rvType]);

  const swipeUrl = rvType ? `/swipe?type=${encodeURIComponent(rvType)}` : "/swipe";
  const canonicalAbs = canonical.startsWith("http")
    ? canonical
    : `https://matchrv.com${canonical.startsWith("/") ? canonical : `/${canonical}`}`;

  const breadcrumbs = [
    { name: "Home", href: "/" },
    { name: "RVs for Sale", href: "/rvs-for-sale" },
    ...(rvType ? [{ name: h1, href: canonical }] : []),
  ];

  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: h1,
    description: metaDescription,
    url: canonicalAbs,
    isPartOf: {
      "@type": "WebSite",
      name: "MatchRV",
      url: "https://matchrv.com",
    },
  };

  return (
    <Layout>
      <SEO
        title={title}
        description={metaDescription}
        canonical={canonicalAbs}
        breadcrumbs={breadcrumbs}
        faqs={faqs}
        jsonLd={collectionSchema}
      />

      <div className="mrv-app-glow text-[#EAF2F5] py-16 px-4 border-b border-white/10">
        <div className="max-w-4xl mx-auto text-center">
          <nav className="text-[#8FF5EA]/80 text-sm mb-4 flex items-center justify-center gap-2" aria-label="Breadcrumb">
            <Link href="/" className="hover:text-[#2DE2D2] transition-colors">
              Home
            </Link>
            <span>/</span>
            {rvType ? (
              <>
                <Link href="/rvs-for-sale" className="hover:text-[#2DE2D2] transition-colors">
                  RVs for Sale
                </Link>
                <span>/</span>
                <span className="text-[#2DE2D2]">{h1}</span>
              </>
            ) : (
              <span className="text-[#2DE2D2]">RVs for Sale</span>
            )}
          </nav>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#04211F] border border-[#086A63] text-[#8FF5EA] font-app-mono text-xs mb-4">
            {rvType ? (
              <>
                <TypeCount type={rvType as SupportedTypeCount} />
                <span>live listings</span>
              </>
            ) : (
              <>
                <strong data-rv-count="total">
                  {liveTotal.value == null ? RV_COUNT_PLACEHOLDER : formatCount(liveTotal.value)}
                </strong>
                <span>live listings</span>
              </>
            )}
          </div>

          <h1 className="font-app-display font-extrabold text-3xl md:text-5xl mb-4 leading-tight">{h1}</h1>
          <p className="text-[#A3B5C1] text-base max-w-2xl mx-auto leading-relaxed mb-7">{introCopy}</p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href={swipeUrl}
              className="rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold text-sm px-6 py-3 inline-flex items-center gap-2 hover:brightness-110 transition-all"
            >
              Swipe {h1} <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/outfitter"
              className="rounded-xl border border-white/15 bg-[#07131D] text-[#EAF2F5] font-bold text-sm px-5 py-3 inline-flex items-center gap-2 hover:border-[#2DE2D2]/50 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#2DE2D2]" /> Ask MatchRV AI
            </Link>
            <a
              href="/rvs"
              className="rounded-xl border border-white/15 bg-[#07131D] text-[#EAF2F5] font-bold text-sm px-5 py-3 inline-flex items-center gap-2 hover:border-[#2DE2D2]/50 transition-colors"
            >
              <MapPin className="w-4 h-4 text-[#2DE2D2]" /> Browse by State
            </a>
          </div>
        </div>
      </div>

      <div className="bg-[#040B12] text-[#EAF2F5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          {/* Shop by Budget */}
          <div className="mb-10 flex flex-wrap items-center gap-2.5">
            <span className="font-app-mono text-xs uppercase tracking-wider text-[#A3B5C1] mr-2">By budget:</span>
            {BUDGET_CAPS.map((cap) => (
              <Link
                key={cap}
                href={rvType ? `/swipe?type=${encodeURIComponent(rvType)}&price_max=${cap}` : `/swipe?price_max=${cap}`}
                className="rounded-full bg-[#07131D] border border-white/12 px-3.5 py-1.5 text-xs font-bold text-[#EAF2F5] hover:border-[#2DE2D2] hover:text-[#2DE2D2] transition-colors"
              >
                Under ${cap.toLocaleString("en-US")}
              </Link>
            ))}
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-[380px] rounded-2xl bg-[#07131D] border border-white/10 animate-pulse" />
              ))}
            </div>
          ) : listings.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {listings.map((listing) => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#07131D] border border-white/10 text-center py-12 px-6">
              <p className="text-[#A3B5C1] text-base mb-4">
                Browse live nationwide dealer stock in Swipe mode or filter by state below.
              </p>
              <Link
                href={swipeUrl}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold text-sm px-6 py-3"
              >
                Open Swipe Deck <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          <div className="mt-12 text-center">
            <Link href={swipeUrl}>
              <button
                type="button"
                className="inline-flex items-center gap-2 bg-[#2DE2D2] text-[#040B12] px-8 py-4 rounded-2xl font-bold text-base hover:brightness-110 transition-all"
              >
                Explore All {total > 0 ? `${total.toLocaleString("en-US")} ` : ""}
                {h1}
                <ArrowRight className="w-5 h-5" />
              </button>
            </Link>
          </div>

          {/* Active State Hubs with verified live inventory */}
          <div className="mt-16 rounded-3xl bg-[#07131D] border border-white/10 p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
              <div>
                <h2 className="font-app-display font-extrabold text-2xl text-[#EAF2F5]">
                  {h1} by State
                </h2>
                <p className="text-sm text-[#A3B5C1] mt-1">
                  Every state page below lists real in-stock dealer units, median prices, and budget filters.
                </p>
              </div>
              <a
                href="/rvs"
                className="text-xs font-bold text-[#2DE2D2] hover:text-[#8FF5EA] inline-flex items-center gap-1"
              >
                Full state directory <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
            {stateHubs.length > 0 ? (
              <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {stateHubs.map((st) => (
                  <li key={st.code}>
                    <a
                      href={st.url}
                      className="block rounded-xl bg-[#0A1A27] border border-white/10 px-3.5 py-2.5 hover:border-[#2DE2D2]/50 transition-colors"
                    >
                      <span className="block text-sm font-bold text-[#EAF2F5]">{st.name}</span>
                      <span className="block font-app-mono text-[11px] text-[#8FF5EA]">
                        {st.units.toLocaleString("en-US")} listed
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <a
                href="/rvs"
                className="inline-flex items-center gap-2 rounded-xl bg-[#0A1A27] border border-white/15 px-5 py-3 text-sm font-bold text-[#EAF2F5] hover:border-[#2DE2D2]"
              >
                <MapPin className="w-4 h-4 text-[#2DE2D2]" /> Open Nationwide State Directory
              </a>
            )}
          </div>

          {relatedLinks.length > 0 && (
            <div className="mt-16">
              <h2 className="font-app-display font-extrabold text-2xl text-[#EAF2F5] mb-6">Browse Other RV Types</h2>
              <div className="flex flex-wrap gap-3">
                {relatedLinks.map((link) => (
                  <Link key={link.href} href={link.href}>
                    <span className="inline-block px-5 py-2.5 rounded-full border border-white/15 bg-[#07131D] text-[#EAF2F5] font-bold text-sm hover:border-[#2DE2D2] hover:text-[#2DE2D2] transition-colors">
                      {link.label}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="mt-16">
            <h2 className="font-app-display font-extrabold text-2xl text-[#EAF2F5] mb-8">Frequently Asked Questions</h2>
            <FAQAccordion faqs={faqs} />
          </div>

          <div className="mt-16 bg-gradient-to-r from-[#0A1A27] to-[#04211F] border border-[#2DE2D2]/25 rounded-[2rem] p-10 text-center text-[#EAF2F5]">
            <h2 className="font-app-display font-extrabold text-2xl md:text-3xl mb-3">Ready to find your RV?</h2>
            <p className="text-[#A3B5C1] mb-6 max-w-lg mx-auto">
              Tell MatchRV AI who’s coming, your budget, and what you tow — or swipe through live dealer inventory right now.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/outfitter">
                <button
                  type="button"
                  className="bg-[#2DE2D2] text-[#040B12] px-7 py-3.5 rounded-xl font-bold text-sm hover:brightness-110 transition-all"
                >
                  Ask MatchRV AI
                </button>
              </Link>
              <Link href={swipeUrl}>
                <button
                  type="button"
                  className="border border-white/20 bg-[#040B12]/60 text-[#EAF2F5] px-7 py-3.5 rounded-xl font-bold text-sm hover:border-[#2DE2D2]/60 transition-colors"
                >
                  Start Swiping
                </button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
