import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { SEO } from "@/components/seo";
import { HoneypotField } from "@/components/honeypot-field";
import {
  LuxuryAdvisorContactStrip,
  LuxuryFooter,
  LuxuryHeader,
  luxuryServiceLink,
} from "@/components/luxury-chrome";
import {
  ALLEGRO_HD_CANONICAL,
  ALLEGRO_HD_DESCRIPTION,
  ALLEGRO_HD_MAKE,
  ALLEGRO_HD_MODEL,
  ALLEGRO_HD_PATH,
  ALLEGRO_HD_SPECS,
  ALLEGRO_HD_TIMELINES,
  ALLEGRO_HD_TITLE,
  ALLEGRO_HD_YEAR,
  PRIVACY_HREF,
  TERMS_HREF,
  validateAllegroHdInterest,
  validateAllegroHdPriceAlert,
} from "@/lib/allegro-hd";
import { captureLandingAttribution, websiteLeadAttribution } from "@/lib/lead-attribution";
import { trackLuxuryConversion, trackLuxuryEvent } from "@/lib/luxury-analytics";
import "./luxury.css";

const GOLD = "bg-[#D9BD86] text-[#0D0D0C] hover:bg-[#E8D1A5] transition-colors";
const FIELD =
  "mt-1.5 w-full rounded-md border border-[#3B362C] bg-[#0D0D0C] px-3 py-2.5 text-sm text-[#F8F5ED] placeholder:text-[#7D7669] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9BD86]";

type PublicUnit = {
  id: string;
  year: number | null;
  make: string;
  model: string;
  title: string;
  photo: string;
  listingPath: string;
};

type FormKind = "price-alert" | "purchase-interest";

function attributionPayload() {
  const landing = websiteLeadAttribution("other");
  return {
    client: landing.client,
    platform: landing.platform,
    surface: "other",
    session_id: landing.session_id,
    utm_source: landing.utm_source,
    utm_medium: landing.utm_medium,
    utm_campaign: landing.utm_campaign,
    utm_term: landing.utm_term,
    utm_content: landing.utm_content,
    referrer: landing.referrer,
    landing_page: landing.landing_page,
    source_host: typeof window !== "undefined" ? window.location.hostname : undefined,
  };
}

export function LuxuryAllegroHd() {
  const [units, setUnits] = useState<PublicUnit[]>([]);
  const [unitsState, setUnitsState] = useState<"loading" | "ready" | "error">("loading");
  const [hp, setHp] = useState("");

  const [alertEmail, setAlertEmail] = useState("");
  const [alertConsent, setAlertConsent] = useState(false);
  const [alertTouched, setAlertTouched] = useState<Record<string, boolean>>({});
  const [alertSubmitted, setAlertSubmitted] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [alertDone, setAlertDone] = useState<string | null>(null);
  const [alertStarted, setAlertStarted] = useState(false);

  const [email, setEmail] = useState("");
  const [zip, setZip] = useState("");
  const [timeline, setTimeline] = useState("");
  const [tradeIn, setTradeIn] = useState<"" | "yes" | "no">("");
  const [tradeDetails, setTradeDetails] = useState("");
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    captureLandingAttribution();
    trackLuxuryEvent("luxury_hd_page_view", { surface: "allegro_hd_32_ud", make: ALLEGRO_HD_MAKE });
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/luxury/allegro-hd/units")
      .then(async (res) => {
        if (!res.ok) throw new Error("units");
        return (await res.json()) as { items?: PublicUnit[] };
      })
      .then((data) => {
        if (cancelled) return;
        const items = Array.isArray(data.items) ? data.items.filter((item) => item?.id && item.photo) : [];
        setUnits(items);
        setUnitsState("ready");
      })
      .catch(() => {
        if (!cancelled) setUnitsState("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const jsonLd = useMemo(
    () => ({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": ["Product", "Vehicle"],
          name: ALLEGRO_HD_TITLE,
          brand: { "@type": "Brand", name: ALLEGRO_HD_MAKE },
          manufacturer: { "@type": "Organization", name: "Tiffin Motorhomes" },
          model: ALLEGRO_HD_MODEL,
          vehicleModelDate: String(ALLEGRO_HD_YEAR),
          additionalProperty: ALLEGRO_HD_SPECS.map((spec) => ({
            "@type": "PropertyValue",
            name: spec.label,
            value: spec.value,
          })),
          url: ALLEGRO_HD_CANONICAL,
        },
      ],
    }),
    [],
  );

  const alertErrors = validateAllegroHdPriceAlert({ email: alertEmail, consent: alertConsent });
  const interestErrors = validateAllegroHdInterest({ email, zip, timeline, tradeIn, consent });
  const alertEmailErr = alertErrors.email ?? "";
  const alertConsentErr = alertErrors.consent ?? "";
  const emailErr = interestErrors.email ?? "";
  const zipErr = interestErrors.zip ?? "";
  const timelineErr = interestErrors.timeline ?? "";
  const tradeErr = interestErrors.tradeIn ?? "";
  const consentErr = interestErrors.consent ?? "";

  function markStart(kind: FormKind) {
    if (kind === "price-alert") {
      if (alertStarted) return;
      setAlertStarted(true);
    } else {
      if (started) return;
      setStarted(true);
    }
    trackLuxuryEvent("luxury_hd_form_start", { surface: "allegro_hd_32_ud", lead_path: kind === "price-alert" ? "allegro_hd_price_alert" : "allegro_hd_interest" });
  }

  async function submit(kind: FormKind, body: Record<string, unknown>) {
    const res = await fetch("/api/luxury/requests/allegro-hd", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...body,
        form: kind,
        make: ALLEGRO_HD_MAKE,
        model: ALLEGRO_HD_MODEL,
        year: ALLEGRO_HD_YEAR,
        mrv_hp: hp,
        attribution: attributionPayload(),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; leadId?: string; duplicate?: boolean; error?: string };
    if (!res.ok || !data.id) throw new Error(data.error || "Unable to save. Please try again.");
    return data;
  }

  async function onAlertSubmit(e: FormEvent) {
    e.preventDefault();
    setAlertSubmitted(true);
    setAlertError(null);
    if (alertEmailErr || alertConsentErr) {
      trackLuxuryEvent("luxury_hd_form_invalid", { surface: "allegro_hd_32_ud", lead_path: "allegro_hd_price_alert" });
      return;
    }
    setAlertBusy(true);
    try {
      const receipt = await submit("price-alert", { email: alertEmail.trim(), consent: true });
      setAlertDone(receipt.id ?? "saved");
      trackLuxuryConversion("allegro_hd_price_alert", {
        make: ALLEGRO_HD_MAKE,
        dedupeKey: receipt.leadId ?? receipt.id,
        surface: "allegro_hd_32_ud",
      });
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : "Unable to save.");
    } finally {
      setAlertBusy(false);
    }
  }

  async function onInterestSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (emailErr || zipErr || timelineErr || tradeErr || consentErr) {
      trackLuxuryEvent("luxury_hd_form_invalid", { surface: "allegro_hd_32_ud", lead_path: "allegro_hd_interest" });
      return;
    }
    setBusy(true);
    try {
      const receipt = await submit("purchase-interest", {
        email: email.trim(),
        zip: zip.trim(),
        timeline,
        tradeIn,
        tradeDetails: tradeIn === "yes" ? tradeDetails.trim() : "",
        consent: true,
      });
      setDone(receipt.id ?? "saved");
      trackLuxuryConversion("allegro_hd_interest", {
        make: ALLEGRO_HD_MAKE,
        dedupeKey: receipt.leadId ?? receipt.id,
        surface: "allegro_hd_32_ud",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }

  const showAlertEmailErr = (alertTouched.email || alertSubmitted) && Boolean(alertEmailErr);
  const showAlertConsentErr = (alertTouched.consent || alertSubmitted) && Boolean(alertConsentErr);
  const showEmailErr = (touched.email || submitted) && Boolean(emailErr);
  const showZipErr = (touched.zip || submitted) && Boolean(zipErr);
  const showTimelineErr = (touched.timeline || submitted) && Boolean(timelineErr);
  const showTradeErr = (touched.tradeIn || submitted) && Boolean(tradeErr);
  const showConsentErr = (touched.consent || submitted) && Boolean(consentErr);

  return (
    <div className="luxury-experience min-h-screen bg-[#0D0D0C] text-[#F8F5ED]">
      <SEO
        title={`${ALLEGRO_HD_TITLE} | MatchRV Luxury`}
        description={ALLEGRO_HD_DESCRIPTION}
        canonical={ALLEGRO_HD_CANONICAL}
        breadcrumbs={[
          { name: "MatchRV Luxury", href: "/" },
          { name: "Tiffin diesel coaches", href: "/tiffin-diesel" },
          { name: ALLEGRO_HD_TITLE, href: ALLEGRO_HD_PATH },
        ]}
        jsonLd={jsonLd}
      />
      <LuxuryHeader basePath="/" />
      <main className="max-w-7xl mx-auto px-5 lg:px-10 py-12 sm:py-16 space-y-12">
        <section className="max-w-3xl">
          <p className="text-xs uppercase tracking-[.24em] text-[#D9BD86] font-semibold mb-3">
            MatchRV Luxury · Tampa RV show
          </p>
          <h1 className="font-serif text-4xl sm:text-6xl tracking-tight leading-[1.06]">{ALLEGRO_HD_TITLE}</h1>
          <p className="mt-5 text-lg text-[#CFC9BC] leading-relaxed">
            Independent MatchRV notes for shoppers reviewing this coach. Only verified manufacturer facts are listed below.
          </p>
          <div className="mt-7 flex flex-wrap gap-4 items-center">
            <a
              href="#price-alert"
              onClick={() => trackLuxuryEvent("luxury_cta_click", { placement: "allegro_hd_price_alert", make: ALLEGRO_HD_MAKE })}
              className={`inline-flex items-center gap-2 rounded-md px-6 py-3.5 text-sm font-semibold ${GOLD}`}
            >
              Get a price alert <ArrowRight size={16} />
            </a>
            <a
              href="#local-search"
              onClick={() => trackLuxuryEvent("luxury_cta_click", { placement: "allegro_hd_local_search", make: ALLEGRO_HD_MAKE })}
              className="text-sm font-semibold text-[#D9BD86] hover:underline"
            >
              Request a local search
            </a>
          </div>
        </section>

        <section aria-labelledby="allegro-hd-specs" className="rounded-lg border border-[#D9BD86]/30 bg-[#141413] p-6 sm:p-8">
          <h2 id="allegro-hd-specs" className="font-serif text-3xl">Verified specifications</h2>
          <dl className="mt-6 grid sm:grid-cols-2 gap-4">
            {ALLEGRO_HD_SPECS.map((spec) => (
              <div key={spec.label} className="border-t border-[#D9BD86]/20 pt-3">
                <dt className="text-xs uppercase tracking-[.18em] text-[#D9BD86] font-semibold">{spec.label}</dt>
                <dd className="mt-1 text-lg text-[#F8F5ED]">{spec.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 text-sm text-[#BDB6A8]">
            MatchRV does not publish a price for this coach. Use the price alert if you want verified pricing when it is available.
          </p>
        </section>

        {unitsState === "ready" && units.length > 0 && (
          <section aria-labelledby="allegro-hd-units" className="space-y-5">
            <h2 id="allegro-hd-units" className="font-serif text-3xl">Matching Allegro HD 32 UD listings</h2>
            <p className="text-sm text-[#BDB6A8]">Shown only when MatchRV has a verified exterior photo of that same unit.</p>
            <div className="grid md:grid-cols-2 gap-6">
              {units.map((unit) => (
                <article key={unit.id} className="border border-[#2C2822] bg-[#141413] overflow-hidden rounded-lg">
                  <img src={unit.photo} alt={`${unit.title} exterior`} className="w-full aspect-[4/3] object-cover" />
                  <div className="p-5">
                    <h3 className="font-serif text-2xl">{unit.title}</h3>
                    <a href={luxuryServiceLink(unit.listingPath)} className="mt-3 inline-flex text-sm font-semibold text-[#D9BD86] hover:underline">
                      View this listing
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <LuxuryAdvisorContactStrip surface="allegro_hd_32_ud" />

        <section id="price-alert" className="scroll-mt-24 max-w-2xl rounded-lg border border-[#D9BD86]/30 bg-[#141413] p-6 sm:p-8" data-ph-no-capture>
          <h2 className="font-serif text-3xl">Price alert</h2>
          <p className="mt-2 text-sm text-[#BDB6A8]">Leave an email for a consented price alert. MatchRV will not send automated marketing.</p>
          {alertDone ? (
            <div role="status" className="mt-6 rounded-md border border-[#D9BD86]/50 bg-[#0D0D0C] p-5">
              <div className="flex items-center gap-2 text-[#D9BD86] font-semibold">
                <CheckCircle2 size={18} /> Price alert saved
              </div>
              <p className="mt-2 text-sm text-[#E6E1D6]">Reference: {alertDone}</p>
            </div>
          ) : (
            <form onSubmit={(e) => void onAlertSubmit(e)} noValidate className="mt-6 space-y-4" onFocus={() => markStart("price-alert")}>
              <HoneypotField value={hp} onChange={setHp} />
              <div>
                <label htmlFor="hd-alert-email" className="block text-sm font-semibold text-[#E6E1D6]">Email</label>
                <input
                  id="hd-alert-email"
                  type="email"
                  autoComplete="email"
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  onBlur={() => setAlertTouched((t) => ({ ...t, email: true }))}
                  aria-invalid={showAlertEmailErr ? "true" : undefined}
                  className={FIELD}
                />
                {showAlertEmailErr && <p role="alert" className="mt-1 text-xs text-[#F7D1C6]">{alertEmailErr}</p>}
              </div>
              <label className="flex items-start gap-2.5 text-xs text-[#CFC9BC]">
                <input
                  type="checkbox"
                  checked={alertConsent}
                  onChange={(e) => {
                    setAlertConsent(e.target.checked);
                    setAlertTouched((t) => ({ ...t, consent: true }));
                  }}
                  aria-invalid={showAlertConsentErr ? "true" : undefined}
                  className="mt-0.5"
                />
                <span>
                  I agree that MatchRV may email me a price alert for the 2027 Tiffin Allegro HD 32 UD. I can opt out at any time. See{" "}
                  <a href={PRIVACY_HREF} className="underline text-[#E7D6B5]">Privacy</a> and{" "}
                  <a href={TERMS_HREF} className="underline text-[#E7D6B5]">Terms</a>.
                </span>
              </label>
              {showAlertConsentErr && <p role="alert" className="text-xs text-[#F7D1C6]">{alertConsentErr}</p>}
              {alertError && <p role="alert" className="text-xs text-[#F7D1C6]">{alertError}</p>}
              <button type="submit" disabled={alertBusy} className={`w-full rounded-md py-3 text-sm font-semibold disabled:opacity-50 ${GOLD}`}>
                {alertBusy ? "Saving…" : "Request price alert"}
              </button>
            </form>
          )}
        </section>

        <section id="local-search" className="scroll-mt-24 max-w-2xl rounded-lg border border-[#D9BD86]/30 bg-[#141413] p-6 sm:p-8" data-ph-no-capture>
          <h2 className="font-serif text-3xl">Purchase interest and local search</h2>
          <p className="mt-2 text-sm text-[#BDB6A8]">Share a ZIP, timeline, and trade-in answer so MatchRV can look for this coach near you.</p>
          {done ? (
            <div role="status" className="mt-6 rounded-md border border-[#D9BD86]/50 bg-[#0D0D0C] p-5">
              <div className="flex items-center gap-2 text-[#D9BD86] font-semibold">
                <CheckCircle2 size={18} /> Request saved
              </div>
              <p className="mt-2 text-sm text-[#E6E1D6]">Reference: {done}</p>
            </div>
          ) : (
            <form onSubmit={(e) => void onInterestSubmit(e)} noValidate className="mt-6 space-y-4" onFocus={() => markStart("purchase-interest")}>
              <HoneypotField value={hp} onChange={setHp} />
              <div>
                <label htmlFor="hd-email" className="block text-sm font-semibold text-[#E6E1D6]">Email</label>
                <input id="hd-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, email: true }))} aria-invalid={showEmailErr ? "true" : undefined} className={FIELD} />
                {showEmailErr && <p role="alert" className="mt-1 text-xs text-[#F7D1C6]">{emailErr}</p>}
              </div>
              <div>
                <label htmlFor="hd-zip" className="block text-sm font-semibold text-[#E6E1D6]">ZIP</label>
                <input id="hd-zip" inputMode="numeric" autoComplete="postal-code" maxLength={5} value={zip} onChange={(e) => setZip(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, zip: true }))} aria-invalid={showZipErr ? "true" : undefined} className={FIELD} />
                {showZipErr && <p role="alert" className="mt-1 text-xs text-[#F7D1C6]">{zipErr}</p>}
              </div>
              <div>
                <label htmlFor="hd-timeline" className="block text-sm font-semibold text-[#E6E1D6]">Purchase timeline</label>
                <select id="hd-timeline" value={timeline} onChange={(e) => setTimeline(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, timeline: true }))} aria-invalid={showTimelineErr ? "true" : undefined} className={FIELD}>
                  <option value="">Select a timeline</option>
                  {ALLEGRO_HD_TIMELINES.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
                {showTimelineErr && <p role="alert" className="mt-1 text-xs text-[#F7D1C6]">{timelineErr}</p>}
              </div>
              <fieldset>
                <legend className="text-sm font-semibold text-[#E6E1D6]">Trade-in</legend>
                <div className="mt-2 flex gap-4 text-sm">
                  <label className="inline-flex items-center gap-2">
                    <input type="radio" name="trade-in" checked={tradeIn === "yes"} onChange={() => { setTradeIn("yes"); setTouched((t) => ({ ...t, tradeIn: true })); }} />
                    Yes
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="radio" name="trade-in" checked={tradeIn === "no"} onChange={() => { setTradeIn("no"); setTouched((t) => ({ ...t, tradeIn: true })); }} />
                    No
                  </label>
                </div>
                {showTradeErr && <p role="alert" className="mt-1 text-xs text-[#F7D1C6]">{tradeErr}</p>}
              </fieldset>
              {tradeIn === "yes" && (
                <div>
                  <label htmlFor="hd-trade-details" className="block text-sm font-semibold text-[#E6E1D6]">Trade-in details <span className="font-normal text-[#9C9587]">(optional)</span></label>
                  <textarea id="hd-trade-details" rows={3} maxLength={500} value={tradeDetails} onChange={(e) => setTradeDetails(e.target.value)} className={FIELD} />
                </div>
              )}
              <label className="flex items-start gap-2.5 text-xs text-[#CFC9BC]">
                <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setTouched((t) => ({ ...t, consent: true })); }} aria-invalid={showConsentErr ? "true" : undefined} className="mt-0.5" />
                <span>
                  I agree that MatchRV may contact me about this Allegro HD 32 UD request. Nothing is sent to a dealer without my approval. See{" "}
                  <a href={PRIVACY_HREF} className="underline text-[#E7D6B5]">Privacy</a> and{" "}
                  <a href={TERMS_HREF} className="underline text-[#E7D6B5]">Terms</a>.
                </span>
              </label>
              {showConsentErr && <p role="alert" className="text-xs text-[#F7D1C6]">{consentErr}</p>}
              {error && <p role="alert" className="text-xs text-[#F7D1C6]">{error}</p>}
              <button type="submit" disabled={busy} className={`w-full rounded-md py-3 text-sm font-semibold disabled:opacity-50 ${GOLD}`}>
                {busy ? "Saving…" : "Send local search request"}
              </button>
            </form>
          )}
        </section>
      </main>
      <LuxuryFooter basePath="/" />
    </div>
  );
}
