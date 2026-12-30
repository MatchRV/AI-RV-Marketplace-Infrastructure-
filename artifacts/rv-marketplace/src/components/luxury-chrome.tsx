import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Menu,
  MessageSquare,
  Phone,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  LUXURY_TRUST_CONTACT,
} from "@/lib/luxury-catalog-options";
import { trackLuxuryConversion, trackLuxuryEvent } from "@/lib/luxury-analytics";
import { cardTitle, formatLuxuryPriceMeta, type SwipeCard } from "@/lib/swipe-deck";

const GOLD = "bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] transition-colors";
const MODAL_INPUT =
  "mt-1.5 w-full rounded-md border border-[#3B362C] bg-[#0D0D0C] px-3 py-2.5 text-sm text-[#F8F5ED] placeholder:text-[#7D7669] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9BD86]";
const BASE = import.meta.env.BASE_URL || "/";
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function luxuryServiceLink(path: string): string {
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

interface NavItem {
  label: string;
  href: string;
  description?: string;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

function buildNavGroups(basePath: string): NavGroup[] {
  const home = basePath === "/" ? "/" : "/luxury";
  return [
    {
      id: "buy",
      label: "Buy",
      items: [
        { label: "All verified inventory", href: `${home}#luxury-explorer`, description: "Class A diesel pushers & conversions" },
        { label: "Collections", href: `${home}#collections`, description: "Browse by manufacturer" },
        { label: "Prevost Conversions", href: "/prevost", description: "Completed H3-45 & X3-45 coaches" },
        { label: "LOKI Coach", href: "/loki", description: "Double-, triple- & quad-slide builds" },
      ],
    },
    {
      id: "build",
      label: "Build",
      items: [
        { label: "Factory Order Concierge", href: "/factory-order", description: "Plan a custom coach build" },
      ],
    },
    {
      id: "sell",
      label: "Sell",
      items: [
        { label: "Sell your coach", href: "/seller-application", description: "Apply for independent review" },
        { label: "Private Collection", href: "/private-collection", description: "Reviewed private-owner coaches" },
      ],
    },
    {
      id: "tools",
      label: "Tools",
      items: [
        { label: "Compare coaches", href: "/compare", description: "Side-by-side shortlist" },
        { label: "Buyer Guides", href: "/luxury-guides", description: "Prevost, ownership & inspections" },
        { label: "Concierge Advisor", href: `${home}#concierge-agent`, description: "Ask about coaches & builds" },
      ],
    },
  ];
}

export function LuxuryHeader({
  basePath = "/",
  isNewmar = false,
}: {
  basePath?: "/" | "/luxury";
  isNewmar?: boolean;
}) {
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const groups = buildNavGroups(basePath);
  const primaryCtaHref = luxuryServiceLink(`${basePath}#find-my-coach`);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenGroup(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  if (isNewmar) {
    return (
      <header className="bg-[#0D0D0C] text-[#F8F5ED] border-b border-white/10">
        <div className="max-w-7xl mx-auto px-5 lg:px-10 py-5 flex flex-wrap gap-x-7 gap-y-4 items-center justify-between">
          <a href={luxuryServiceLink(basePath)} aria-label="MatchRV Newmar home" className="flex items-center gap-3">
            <span className="font-app-display text-xl font-bold tracking-tight">
              Match<span className="text-[#D9BD86]">RV</span>
            </span>
            <span className="w-px h-7 bg-white/25" aria-hidden="true" />
            <span className="text-sm tracking-[.22em] uppercase font-semibold text-[#D9BD86]">Newmar</span>
          </a>
          <nav aria-label="Newmar navigation" className="flex flex-wrap gap-4 sm:gap-6 text-sm items-center">
            <a href="#luxury-explorer" className="hover:text-[#D9BD86]">Inventory</a>
            <a href="https://tiffin.matchrv.com/compare/tiffin-vs-newmar" className="hover:text-[#D9BD86]">Guide</a>
            <a href="/compare" className="hover:text-[#D9BD86]">Compare</a>
            <a href="#wanted" className={`rounded-md px-4 py-2 font-semibold ${GOLD}`}>Start my coach search</a>
          </nav>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 bg-[#0D0D0C]/95 backdrop-blur-md text-[#F8F5ED] border-b border-white/10">
      <div className="max-w-7xl mx-auto px-5 lg:px-10 py-4 flex items-center justify-between gap-4">
        <a
          href={luxuryServiceLink(basePath)}
          aria-label="MatchRV Luxury home"
          className="flex items-center gap-3 shrink-0"
        >
          <span className="font-app-display text-xl font-bold tracking-tight">
            Match<span className="text-[#D9BD86]">RV</span>
          </span>
          <span className="w-px h-6 bg-white/25" aria-hidden="true" />
          <span className="text-xs sm:text-sm tracking-[.22em] uppercase font-semibold text-[#D9BD86]">
            Luxury
          </span>
        </a>

        {/* Desktop grouped nav (Buy · Build · Sell · Tools + 1 primary CTA) */}
        <nav
          ref={navRef}
          aria-label="Luxury navigation"
          className="hidden lg:flex items-center gap-2 text-sm"
        >
          {groups.map((group) => {
            const isOpen = openGroup === group.id;
            const single = group.items.length === 1;
            if (single) {
              const only = group.items[0]!;
              return (
                <a
                  key={group.id}
                  href={luxuryServiceLink(only.href)}
                  className="px-3.5 py-2 font-medium text-[#E6E1D6] hover:text-[#D9BD86] transition-colors"
                >
                  {group.label}
                </a>
              );
            }
            return (
              <div key={group.id} className="relative">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  data-testid={`luxury-nav-${group.id}`}
                  onClick={() => setOpenGroup(isOpen ? null : group.id)}
                  className={`inline-flex items-center gap-1 px-3.5 py-2 font-medium transition-colors ${
                    isOpen ? "text-[#D9BD86]" : "text-[#E6E1D6] hover:text-[#D9BD86]"
                  }`}
                >
                  {group.label}
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div
                    role="menu"
                    aria-label={`${group.label} menu`}
                    className="absolute left-0 top-full mt-2 w-72 rounded-md border border-[#D9BD86]/30 bg-[#141413] p-2 shadow-2xl"
                  >
                    {group.items.map((item) => (
                      <a
                        key={item.href}
                        role="menuitem"
                        href={item.href.startsWith("/") && item.href !== "/compare" ? luxuryServiceLink(item.href) : item.href}
                        onClick={() => setOpenGroup(null)}
                        className="block rounded px-3 py-2.5 hover:bg-white/5 transition-colors"
                      >
                        <span className="block font-semibold text-[#F8F5ED]">{item.label}</span>
                        {item.description && (
                          <span className="block text-xs text-[#BDB6A8] mt-0.5">{item.description}</span>
                        )}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <a
            href={LUXURY_TRUST_CONTACT.phoneHref}
            onClick={() => trackLuxuryEvent("luxury_call_click", { surface: "header" })}
            className="ml-2 px-2.5 py-2 text-xs font-semibold text-[#CFC9BC] hover:text-[#D9BD86] inline-flex items-center gap-1.5"
            aria-label={`Call MatchRV at ${LUXURY_TRUST_CONTACT.phone}`}
          >
            <Phone size={13} className="text-[#D9BD86]" aria-hidden="true" />
            <span>{LUXURY_TRUST_CONTACT.phone}</span>
          </a>

          <a
            href={primaryCtaHref}
            data-testid="luxury-primary-cta"
            onClick={() => trackLuxuryEvent("luxury_cta_click", { placement: "header_primary" })}
            className={`ml-2 rounded-md px-4 py-2 font-semibold whitespace-nowrap ${GOLD}`}
          >
            Start my coach search
          </a>
        </nav>

        {/* Mobile actions */}
        <div className="flex lg:hidden items-center gap-2">
          <a
            href={primaryCtaHref}
            data-testid="luxury-primary-cta-mobile"
            onClick={() => trackLuxuryEvent("luxury_cta_click", { placement: "header_mobile_primary" })}
            className={`rounded-md px-3 py-2 text-xs font-semibold whitespace-nowrap ${GOLD}`}
          >
            Start search
          </a>
          <button
            type="button"
            data-testid="luxury-mobile-menu-btn"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileOpen((v) => !v)}
            className="p-2 rounded-md border border-white/15 text-[#F8F5ED] hover:border-[#D9BD86]"
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile Luxury navigation"
          data-testid="luxury-mobile-drawer"
          className="lg:hidden border-t border-white/10 bg-[#141413] px-5 py-5 space-y-5 max-h-[80vh] overflow-y-auto"
        >
          {groups.map((group) => (
            <div key={group.id}>
              <p className="text-[11px] font-semibold uppercase tracking-[.22em] text-[#D9BD86] mb-2">
                {group.label}
              </p>
              <ul className="space-y-1.5">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href.startsWith("/") && item.href !== "/compare" ? luxuryServiceLink(item.href) : item.href}
                      onClick={() => setMobileOpen(false)}
                      className="block py-1.5 text-sm text-[#F8F5ED] hover:text-[#D9BD86]"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={LUXURY_TRUST_CONTACT.phoneHref}
                onClick={() => trackLuxuryEvent("luxury_call_click", { surface: "mobile_drawer" })}
                className="flex items-center justify-center gap-2 rounded-md border border-[#D9BD86]/40 px-3 py-2.5 text-xs font-semibold text-[#F8F5ED]"
              >
                <Phone size={14} className="text-[#D9BD86]" /> Call us
              </a>
              <a
                href={LUXURY_TRUST_CONTACT.smsHref}
                onClick={() => trackLuxuryEvent("luxury_text_click", { surface: "mobile_drawer" })}
                className="flex items-center justify-center gap-2 rounded-md border border-[#D9BD86]/40 px-3 py-2.5 text-xs font-semibold text-[#F8F5ED]"
              >
                <MessageSquare size={14} className="text-[#D9BD86]" /> Text us
              </a>
            </div>
            <a
              href={primaryCtaHref}
              onClick={() => {
                trackLuxuryEvent("luxury_cta_click", { placement: "mobile_drawer_primary" });
                setMobileOpen(false);
              }}
              className={`rounded-md px-4 py-3 text-center text-sm font-semibold ${GOLD}`}
            >
              Start my coach search
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}

export function LuxuryFooter({
  basePath = "/",
  isNewmar = false,
}: {
  basePath?: "/" | "/luxury";
  isNewmar?: boolean;
}) {
  return (
    <footer className="bg-[#090908] text-[#BDB6A8] border-t border-white/10 px-5 lg:px-10 py-10">
      <div className="max-w-7xl mx-auto grid gap-8 md:grid-cols-[1.2fr_1fr_1fr] text-sm">
        <div>
          <p className="font-semibold text-[#D9BD86] mb-2">
            {isNewmar ? "MatchRV Newmar" : "MatchRV Luxury"}
          </p>
          <p className="leading-relaxed max-w-sm">
            {LUXURY_TRUST_CONTACT.independentDisclosure}
          </p>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#E6E1D6]">
            <a
              href={LUXURY_TRUST_CONTACT.phoneHref}
              onClick={() => trackLuxuryEvent("luxury_call_click", { surface: "footer" })}
              className="inline-flex items-center gap-1.5 hover:text-[#D9BD86]"
            >
              <Phone size={13} className="text-[#D9BD86]" /> Call {LUXURY_TRUST_CONTACT.phone}
            </a>
            <a
              href={LUXURY_TRUST_CONTACT.smsHref}
              onClick={() => trackLuxuryEvent("luxury_text_click", { surface: "footer" })}
              className="inline-flex items-center gap-1.5 hover:text-[#D9BD86]"
            >
              <MessageSquare size={13} className="text-[#D9BD86]" /> Text {LUXURY_TRUST_CONTACT.phone}
            </a>
          </div>
          <p className="mt-2 text-xs text-[#9C9587]">
            {LUXURY_TRUST_CONTACT.advisorName} · {LUXURY_TRUST_CONTACT.responsePromise}
          </p>
        </div>

        {!isNewmar && (
          <div>
            <p className="font-semibold text-[#F8F5ED] mb-2">Collections &amp; Guides</p>
            <nav aria-label="Luxury collections and guides" className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              <a href={luxuryServiceLink("/prevost")} className="hover:text-[#D9BD86]">Prevost Conversions</a>
              <a href={luxuryServiceLink("/tiffin-diesel")} className="hover:text-[#D9BD86]">Tiffin Diesel Pushers</a>
              <a href={luxuryServiceLink("/newmar-diesel")} className="hover:text-[#D9BD86]">Newmar Diesel Pushers</a>
              <a href={luxuryServiceLink("/foretravel")} className="hover:text-[#D9BD86]">Foretravel Motorcoaches</a>
              <a href={luxuryServiceLink("/entegra")} className="hover:text-[#D9BD86]">Entegra Coach</a>
              <a href={luxuryServiceLink("/american-coach")} className="hover:text-[#D9BD86]">American Coach</a>
              <a href={luxuryServiceLink("/marathon")} className="hover:text-[#D9BD86]">Marathon Coach</a>
              <a href={luxuryServiceLink("/liberty")} className="hover:text-[#D9BD86]">Liberty Coach</a>
              <a href={luxuryServiceLink("/millennium")} className="hover:text-[#D9BD86]">Millennium Luxury</a>
              <a href={luxuryServiceLink("/loki")} className="hover:text-[#D9BD86]">LOKI Coach</a>
              <a href={luxuryServiceLink("/featherlite")} className="hover:text-[#D9BD86]">Featherlite Coaches</a>
              <a href={luxuryServiceLink("/emerald")} className="hover:text-[#D9BD86]">Emerald Luxury</a>
              <a href={luxuryServiceLink("/newell")} className="hover:text-[#D9BD86]">Newell Coach</a>
              <a href={luxuryServiceLink("/luxury-guides")} className="hover:text-[#D9BD86]">Buyer Guides</a>
            </nav>
          </div>
        )}

        <div>
          <p className="font-semibold text-[#F8F5ED] mb-2">MatchRV</p>
          <nav aria-label="Company" className="grid grid-cols-1 gap-1.5">
            {!isNewmar && (
              <>
                <a href={luxuryServiceLink(`${basePath}#find-my-coach`)} className="hover:text-[#D9BD86]">Start my coach search</a>
                <a href={luxuryServiceLink("/factory-order")} className="hover:text-[#D9BD86]">Factory Order Concierge</a>
                <a href={luxuryServiceLink("/seller-application")} className="hover:text-[#D9BD86]">Sell your coach</a>
                <a href={luxuryServiceLink("/luxury-registry")} className="hover:text-[#D9BD86]">Manage Registry alerts</a>
              </>
            )}
            <a href="https://matchrv.com/" className="hover:text-[#D9BD86]">All RVs on MatchRV</a>
            <a href="https://matchrv.com/privacy" className="hover:text-[#D9BD86]">Privacy</a>
            <a href="https://matchrv.com/terms" className="hover:text-[#D9BD86]">Terms</a>
            <a href="https://matchrv.com/contact" className="hover:text-[#D9BD86]">Contact</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}

/** Visible founder-led contact & trust strip reusable across Luxury pages. */
export function LuxuryAdvisorContactStrip({
  surface,
  compact = false,
  tone = "dark",
}: {
  surface: string;
  compact?: boolean;
  tone?: "dark" | "light";
}) {
  const light = tone === "light";
  return (
    <div
      data-testid="luxury-advisor-strip"
      className={`rounded-lg border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 ${
        light
          ? "bg-white border-[#d5cdbc] text-[#24231f]"
          : "bg-[#141413] border-[#D9BD86]/30 text-[#F8F5ED]"
      }`}
    >
      <div className="flex items-center gap-4 min-w-0">
        <img
          src={LUXURY_TRUST_CONTACT.advisorPhoto}
          alt={`${LUXURY_TRUST_CONTACT.advisorName}, ${LUXURY_TRUST_CONTACT.advisorTitle}`}
          width={56}
          height={56}
          loading="lazy"
          decoding="async"
          className="w-14 h-14 rounded-full object-cover object-top border border-[#D9BD86]/50 shrink-0"
        />
        <div className="min-w-0">
          <p className={`text-xs uppercase tracking-[.2em] font-semibold ${light ? "text-[#7a6030]" : "text-[#D9BD86]"}`}>
            Talk with a real coach specialist
          </p>
          <p className={`font-serif ${compact ? "text-lg" : "text-xl"} leading-tight mt-0.5`}>
            {LUXURY_TRUST_CONTACT.advisorName} ·{" "}
            <span className={light ? "text-[#5a5347] text-sm font-sans" : "text-[#BDB6A8] text-sm font-sans"}>
              {LUXURY_TRUST_CONTACT.advisorTitle}
            </span>
          </p>
          <p className={`text-xs mt-1 flex items-center gap-1.5 ${light ? "text-[#5a5347]" : "text-[#BDB6A8]"}`}>
            <ShieldCheck size={13} className="text-[#b59861] shrink-0" aria-hidden="true" />
            <span>{LUXURY_TRUST_CONTACT.responsePromise} · Independent, never manufacturer-affiliated</span>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5 shrink-0">
        <a
          href={LUXURY_TRUST_CONTACT.phoneHref}
          data-testid="luxury-call-link"
          onClick={() => trackLuxuryEvent("luxury_call_click", { surface })}
          className={`inline-flex items-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold ${GOLD}`}
        >
          <Phone size={15} aria-hidden="true" />
          Call {LUXURY_TRUST_CONTACT.phone}
        </a>
        <a
          href={LUXURY_TRUST_CONTACT.smsHref}
          data-testid="luxury-text-link"
          onClick={() => trackLuxuryEvent("luxury_text_click", { surface })}
          className={`inline-flex items-center gap-2 rounded-md border px-4 py-2.5 text-sm font-semibold transition-colors ${
            light
              ? "border-[#b59861] text-[#24231f] hover:bg-[#f5f1e8]"
              : "border-[#D9BD86]/50 text-[#F8F5ED] hover:bg-white/10"
          }`}
        >
          <MessageSquare size={15} className="text-[#D9BD86]" aria-hidden="true" />
          Text us
        </a>
      </div>
    </div>
  );
}

/** Pre-filled inline/modal price request flow for undisclosed / price-on-request coaches. */
export function LuxuryPriceRequestModal({
  card,
  onClose,
}: {
  card: SwipeCard | null;
  onClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    setEmail("");
    setName("");
    setPhone("");
    setNotes("");
    setConsent(false);
    setTouched({});
    setSubmitted(false);
    setBusy(false);
    setError(null);
    setDone(false);
  }, [card?.id]);

  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, onClose]);

  if (!card) return null;

  const title = cardTitle(card);
  const priceMeta = formatLuxuryPriceMeta(card);
  const emailErr = !email.trim()
    ? "Enter your email so MatchRV can send verified pricing."
    : !EMAIL_RX.test(email.trim())
      ? "Enter a valid email address."
      : "";
  const consentErr = !consent ? "Confirm MatchRV may reply to you about this coach." : "";
  const showEmailErr = (touched.email || submitted) && Boolean(emailErr);
  const showConsentErr = (touched.consent || submitted) && Boolean(consentErr);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (emailErr || consentErr || busy) return;
    setBusy(true);
    try {
      const utm = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const utmNote = utm
        ? ["utm_source", "utm_medium", "utm_campaign"]
            .map((k) => {
              const v = utm.get(k);
              return v ? `${k}=${v.slice(0, 80)}` : "";
            })
            .filter(Boolean)
            .join(" ")
        : "";
      const res = await fetch(`${BASE}api/contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "MatchRV Luxury Shopper",
          email: email.trim(),
          phone: phone.trim() || undefined,
          subject: `Luxury price request — ${title}`,
          message: [
            "Buyer requested verified asking price for an undisclosed Luxury coach.",
            `Coach: ${title}`,
            `Listing ID: ${card.id}`,
            card.originalListingUrl ? `Source URL: ${card.originalListingUrl}` : "",
            card.priceRangeHint?.label ? `Catalog brand range shown: ${card.priceRangeHint.label}` : "",
            utmNote ? `Attribution: ${utmNote}` : "",
            notes.trim() ? `Buyer note: ${notes.trim().slice(0, 1000)}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        throw new Error(body.error || "Could not send your price request. Please try again.");
      }
      setDone(true);
      trackLuxuryConversion("price_request", {
        make: card.make,
        unitId: card.id,
        dedupeKey: `price_req:${card.id}`,
        surface: "price_request_modal",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your price request.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="price-request-heading"
      data-testid="price-request-modal"
      data-ph-no-capture
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-lg border border-[#D9BD86]/40 bg-[#141413] text-[#F8F5ED] p-6 sm:p-8 max-h-[92vh] overflow-y-auto relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close price request dialog"
          className="absolute top-4 right-4 p-2 rounded-full border border-white/15 text-[#CFC9BC] hover:text-[#F8F5ED]"
        >
          <X size={16} />
        </button>

        <p className="text-[11px] uppercase tracking-[.22em] text-[#D9BD86] font-semibold">
          Private pricing verification
        </p>
        <h2 id="price-request-heading" className="font-serif text-2xl sm:text-3xl mt-1.5 pr-8">
          Request price for {title}
        </h2>
        <p className="mt-2 text-sm text-[#BDB6A8] leading-relaxed">
          This builder lists pricing privately. MatchRV verifies current asking price and availability directly —{" "}
          <strong className="text-[#F8F5ED]">response within 1 business day.</strong>
        </p>
        {card.priceRangeHint?.label && (
          <p className="mt-2 text-xs text-[#E7D6B5]">
            {priceMeta.primary} ({priceMeta.caption})
          </p>
        )}

        {done ? (
          <div role="status" className="mt-6 rounded-md border border-[#D9BD86]/50 bg-[#0D0D0C] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#D9BD86] font-semibold">
              <CheckCircle2 size={18} /> Price request received
            </div>
            <p className="text-sm text-[#E6E1D6]">Here is what happens next:</p>
            <ol className="text-xs text-[#BDB6A8] space-y-1.5 list-decimal list-inside">
              <li>MatchRV checks current asking price and status for this specific coach.</li>
              <li>{LUXURY_TRUST_CONTACT.advisorName} emails you directly within 1 business day.</li>
              <li>No dealer receives your contact details without your permission.</li>
            </ol>
            <button
              type="button"
              onClick={onClose}
              className={`mt-2 w-full rounded-md py-2.5 text-sm font-semibold ${GOLD}`}
            >
              Return to catalog
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-6 space-y-4" data-ph-no-capture>
            <div>
              <label htmlFor="pr-email" className="block text-sm font-semibold text-[#E6E1D6]">
                Email <span className="text-[#D9BD86]">*</span>
              </label>
              <input
                id="pr-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                aria-invalid={showEmailErr ? "true" : undefined}
                aria-describedby={showEmailErr ? "pr-email-err" : undefined}
                placeholder="you@domain.com"
                className={MODAL_INPUT}
              />
              {showEmailErr && (
                <p id="pr-email-err" role="alert" className="mt-1 text-xs text-[#F7D1C6]">
                  {emailErr}
                </p>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pr-name" className="block text-sm font-semibold text-[#E6E1D6]">
                  Name <span className="text-xs font-normal text-[#9C9587]">(optional)</span>
                </label>
                <input
                  id="pr-name"
                  autoComplete="name"
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={MODAL_INPUT}
                />
              </div>
              <div>
                <label htmlFor="pr-phone" className="block text-sm font-semibold text-[#E6E1D6]">
                  Phone <span className="text-xs font-normal text-[#9C9587]">(optional)</span>
                </label>
                <input
                  id="pr-phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="For text or call follow-up"
                  className={MODAL_INPUT}
                />
              </div>
            </div>

            <div>
              <label htmlFor="pr-notes" className="block text-sm font-semibold text-[#E6E1D6]">
                Questions <span className="text-xs font-normal text-[#9C9587]">(optional)</span>
              </label>
              <textarea
                id="pr-notes"
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Trade-in, timeline, build specs, or delivery questions"
                className={MODAL_INPUT}
              />
            </div>

            <div>
              <label className="flex items-start gap-2.5 text-xs text-[#CFC9BC]">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    setTouched((t) => ({ ...t, consent: true }));
                  }}
                  aria-invalid={showConsentErr ? "true" : undefined}
                  aria-describedby={showConsentErr ? "pr-consent-err" : undefined}
                  className="mt-0.5"
                />
                <span>
                  MatchRV may reply to me with verified pricing for this coach. No automated marketing alerts; nothing is sent to a dealer without my approval.{" "}
                  <a href="https://matchrv.com/privacy" className="underline text-[#E7D6B5]">
                    Privacy
                  </a>
                </span>
              </label>
              {showConsentErr && (
                <p id="pr-consent-err" role="alert" className="mt-1 text-xs text-[#F7D1C6]">
                  {consentErr}
                </p>
              )}
            </div>

            {error && (
              <p role="alert" className="text-xs text-[#F7D1C6]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-md py-3 text-sm font-semibold disabled:opacity-50 ${GOLD}`}
            >
              {busy ? "Sending…" : "Request verified price"}
              {!busy && <ArrowRight size={15} />}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
