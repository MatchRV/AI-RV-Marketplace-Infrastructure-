import { Fragment, useEffect, useRef, useState } from "react";
import { Building2, CheckCircle2, ChevronLeft, ChevronRight, Heart, MapPin, PlayCircle, X } from "lucide-react";
import { useAppAuth } from "@/contexts/auth-context";
import { clerkSignInConfigured } from "@/lib/clerk-config";
import { stashPendingListing } from "@/lib/pending-search";
import { creditLabel, loadPaymentPrefs, paymentEstimatePayload, type PaymentPrefs } from "@/lib/payment-calc";
import { PaymentCalculator } from "./payment-calculator";
import { fetchShopperInquiryStatus, sendDealerInquiry, SHOPPER_STATUS_POLL_MS, shopperInquiryStatusCopy } from "@/lib/dealer-inquiry";
import { getAnalyticsSessionId, trackLead } from "@/lib/analytics";
import { trackWebsiteProductEvent } from "@/lib/product-analytics";
import { trackSwipe } from "@/lib/swipe-analytics";
import { cardFacts, cardPlace, cardTitle, defaultInquiryMessage, formatPrice, inquiryFormValid, inquiryPayload, type InquiryForm, type SwipeCard } from "@/lib/swipe-deck";
import { NAVY, TEAL, TEAL_DARK, LINE } from "./tokens";
import { DealerSiteLink } from "@/components/dealer-handoff";
import { compareItemFromCard, loadCompare, toggleCompare } from "@/lib/compare-store";

const BASE = import.meta.env.BASE_URL || "/";

/** Desktop details open as a centered modal. Below this width the phone sheet stays. */
export const DETAIL_MODAL_MIN_WIDTH = 1024;

export function detailModalFitsDesktop(width: number): boolean {
  return width >= DETAIL_MODAL_MIN_WIDTH;
}

interface Detail {
  dealer: { name: string; city: string; state: string };
  hasDealerPage: boolean;
  description: string | null;
  descriptionShortened: boolean;
  features: string[];
  specs: { label: string; value: string; source: string }[];
  video: { youtubeId: string; url: string; note: string } | null;
}

/** Description, options and specs exactly as the dealer listed them. Nothing here is written by MatchRV. */
function ListingDetails({ d, unitId, priceUsd, onCheckAvailability }: { d: Detail; unitId: string; priceUsd: number | null; onCheckAvailability: () => void }) {
  const [open, setOpen] = useState(false);
  const long = (d.description?.length ?? 0) > 420;
  // Secondary, tagged link (MatchRV's /api/out redirect); the primary action stays "Check availability".
  const dealerLink = d.hasDealerPage ? (label: string) => (
    <DealerSiteLink unitId={unitId} surface="swipe_detail" priceUsd={priceUsd} dealerName={d.dealer.name} onCheckAvailability={onCheckAvailability}>{label}</DealerSiteLink>
  ) : null;
  return (
    <>
      {d.video && (
        <section className="mt-5" aria-label="Dealer video" data-testid="detail-video">
          <h3 className="flex items-center gap-2 text-base font-extrabold" style={{ color: NAVY }}><PlayCircle size={18} color={TEAL_DARK} /> Dealer's video</h3>
          <div className="mt-2 rounded-2xl overflow-hidden" style={{ aspectRatio: "16 / 9" }}>
            <iframe className="w-full h-full" src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(d.video.youtubeId)}`} title={`${d.dealer.name} video`} loading="lazy"
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
          </div>
          <p className="mt-1 text-[0.7rem] text-slate-500">{d.video.note}</p>
        </section>
      )}
      <section className="mt-5" aria-label="Description" data-testid="detail-description">
        <h3 className="text-base font-extrabold" style={{ color: NAVY }}>Dealer's description</h3>
        {d.description ? (
          <>
            <p className={`mt-1 text-sm leading-relaxed text-slate-700 whitespace-pre-line ${long && !open ? "line-clamp-6" : ""}`}>{d.description}</p>
            {long && <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-sm font-bold underline underline-offset-4" style={{ color: NAVY }}>{open ? "Show less" : "Read full description"}</button>}
            {d.descriptionShortened && dealerLink && <p className="mt-1 text-sm">{dealerLink("The rest is on the dealer's page")}</p>}
          </>
        ) : (
          <p className="mt-1 text-sm text-slate-600">The dealer didn't include a description in the listing we have. {dealerLink ? dealerLink("See the dealer's page") : null}</p>
        )}
      </section>
      {d.features.length > 0 && (
        <section className="mt-5" aria-label="Options and features" data-testid="detail-features">
          <h3 className="text-base font-extrabold" style={{ color: NAVY }}>Options &amp; features <span className="text-xs font-semibold text-slate-500">as listed by the dealer</span></h3>
          <ul className="mt-2 grid grid-cols-1 gap-1 text-sm text-slate-700">
            {d.features.map((f) => <li key={f} className="flex gap-2"><span style={{ color: TEAL_DARK }}>•</span>{f}</li>)}
          </ul>
        </section>
      )}
      {d.specs.length > 0 && (
        <section className="mt-5" aria-label="Specs" data-testid="detail-specs">
          <h3 className="text-base font-extrabold" style={{ color: NAVY }}>Specs we have</h3>
          <dl className="mt-2 grid grid-cols-2 gap-y-1 text-sm" style={{ color: NAVY }}>
            {d.specs.map((s) => <Fragment key={s.label}><dt className="text-slate-600">{s.label}</dt><dd className="text-right font-semibold">{s.value}</dd></Fragment>)}
          </dl>
          <p className="mt-1 text-[0.7rem] text-slate-500">From the dealer's listing or the manufacturer's published specs. Confirm with the dealer.</p>
        </section>
      )}
    </>
  );
}

/** Detail view: reveals the dealer and lot next to the primary "Check availability" action (MatchRV's inquiry form). */
export function DetailSheet({ card, onClose, initialForm = false }: { card: SwipeCard; onClose: () => void; initialForm?: boolean }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [showForm, setShowForm] = useState(initialForm);
  const [form, setForm] = useState<InquiryForm>({ name: "", email: "", phone: "", message: defaultInquiryMessage(card) });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ status: string; inquiryId?: string; statusToken?: string } | null>(null);
  const [payPrefs, setPayPrefs] = useState<PaymentPrefs>(() => loadPaymentPrefs());
  const [calcPrice, setCalcPrice] = useState<number | null>(card.priceUsd);
  // Off by default: the shopper's numbers are only shared if they tick the box.
  const [sharePayment, setSharePayment] = useState(false);
  const [inCompare, setInCompare] = useState(() => loadCompare().some((item) => item.id === card.id));
  const [desktop, setDesktop] = useState(() => typeof window !== "undefined" && detailModalFitsDesktop(window.innerWidth));
  const [photoIndex, setPhotoIndex] = useState(0);
  const { isAuthenticated, isSaved, toggleSave, login } = useAppAuth();
  const saved = isSaved(card.id);
  const estimate = paymentEstimatePayload(calcPrice, payPrefs);
  const formRef = useRef<HTMLFormElement | null>(null);
  const photos = card.photos.length ? card.photos : card.photo ? [card.photo] : [];
  useEffect(() => { if (!desktop && showForm && detail && !initialForm) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [desktop, showForm, detail, initialForm]);
  useEffect(() => {
    const sync = () => setDesktop(detailModalFitsDesktop(window.innerWidth));
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);
  useEffect(() => {
    if (desktop && detail) setShowForm(true);
  }, [desktop, detail]);

  useEffect(() => {
    if (!sent?.statusToken || sent.status !== "queued_for_matchrv") return;
    let stop = false;
    const tick = () => {
      void fetchShopperInquiryStatus(BASE, sent.inquiryId!, sent.statusToken!).then((next) => {
        if (!stop && next && next.status !== sent.status) setSent((cur) => (cur ? { ...cur, status: next.status } : cur));
      });
    };
    const timer = window.setInterval(tick, SHOPPER_STATUS_POLL_MS);
    return () => { stop = true; window.clearInterval(timer); };
  }, [sent]);

  useEffect(() => {
    let sessionId: string | undefined;
    try { sessionId = getAnalyticsSessionId(); } catch { sessionId = undefined; }
    trackWebsiteProductEvent({ event: "website_inventory_attention", listingId: card.id, surface: "swipe_detail", action: "detail_open", sessionId });
  }, [card.id]);

  useEffect(() => {
    let live = true;
    fetch(`${BASE}api/swipe/units/${encodeURIComponent(card.id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: Detail) => { if (live) setDetail(d); })
      .catch(() => { if (live) setLoadError(true); });
    return () => { live = false; };
  }, [card.id]);

  const dealerName = detail?.dealer.name ?? "the dealer";
  const openForm = () => { setShowForm(true); window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); };
  const lot = detail ? `${detail.dealer.city}, ${detail.dealer.state}` : null;
  const title = cardTitle(card);

  const submit = async () => {
    if (!inquiryFormValid(form) || sending) return;
    setSending(true); setError(null);
    try {
      const r = await sendDealerInquiry(inquiryPayload(card.id, form, { sharePayment, estimate }), BASE);
      if (!r.ok) { setError(r.error); return; }
      setSent({ status: r.status, inquiryId: r.inquiryId, statusToken: r.statusToken });
      trackSwipe("inquiry_submitted", { unitId: card.id, status: r.status, sharedPayment: sharePayment && Boolean(estimate) });
      if (r.status !== "dry_run") trackLead("buyer_dealer_inquiry", { formId: "swipe_see_in_person", dedupeKey: card.id, listingId: card.id, source: "swipe_deck", surface: "swipe", placement: "swipe_see_in_person", value: card.priceUsd });
    } finally { setSending(false); }
  };

  const input = "w-full rounded-xl px-3 py-2.5 text-base bg-white";
  const saveListing = () => {
    if (!isAuthenticated) {
      stashPendingListing(String(card.id));
      login();
      return;
    }
    void toggleSave(card.id);
  };
  const toggleCompareCard = () => {
    const result = toggleCompare(compareItemFromCard(card));
    setInCompare(result.items.some((item) => item.id === card.id));
  };

  if (desktop) {
    const activePhoto = photos[Math.min(photoIndex, Math.max(photos.length - 1, 0))];
    const specRows = [
      ...cardFacts(card).map((fact) => ({ label: fact, value: "" })),
      ...(detail?.specs ?? []).slice(0, 4).map((spec) => ({ label: spec.label, value: spec.value })),
    ].slice(0, 6);
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-6"
        role="dialog"
        aria-modal="true"
        aria-label={`${title} details`}
        data-testid="detail-modal-backdrop"
        style={{ background: "rgba(4,11,18,.78)" }}
        onClick={onClose}
      >
        <div
          data-testid="detail-modal"
          className="relative flex h-[min(90vh,760px)] w-[min(1160px,calc(100vw-3rem))] overflow-hidden rounded-2xl border border-white/10 bg-[#0B1117] text-[#EAF2F5] shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#040B12] text-[#EAF2F5]">
            <X size={18} />
          </button>
          <div className="flex w-[54%] min-h-0 flex-col bg-[#040B12]">
            <div className="relative min-h-0 flex-1">
              {activePhoto ? (
                <img src={activePhoto} alt={`${title} photo ${photoIndex + 1}`} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-[#A3B5C1]">No photo</div>
              )}
              {photos.length > 1 && (
                <>
                  <button type="button" aria-label="Previous photo" className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[#040B12]/85 text-[#EAF2F5]" onClick={() => setPhotoIndex((i) => (i - 1 + photos.length) % photos.length)}>
                    <ChevronLeft size={18} />
                  </button>
                  <button type="button" aria-label="Next photo" className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[#040B12]/85 text-[#EAF2F5]" onClick={() => setPhotoIndex((i) => (i + 1) % photos.length)}>
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
            </div>
            {photos.length > 1 && (
              <div className="flex gap-2 overflow-x-auto p-3" data-testid="detail-thumbs">
                {photos.slice(0, 8).map((photo, index) => (
                  <button key={photo} type="button" onClick={() => setPhotoIndex(index)} className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border ${index === photoIndex ? "border-[#2DE2D2]" : "border-white/10"}`}>
                    <img src={photo} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex w-[46%] min-h-0 flex-col overflow-hidden p-5">
            <h2 className="font-app-display pr-10 text-2xl font-extrabold leading-tight text-[#EAF2F5]">{title}</h2>
            <p className="mt-1 font-app-mono text-2xl font-extrabold text-[#2DE2D2]">{formatPrice(card.priceUsd)}</p>
            <p className="mt-2 flex items-center gap-2 text-sm font-bold text-[#EAF2F5]" data-testid="detail-dealer">
              <Building2 size={16} className="text-[#2DE2D2]" />
              {detail ? detail.dealer.name : loadError ? "Dealer details unavailable" : "Loading…"}
            </p>
            <p className="mt-0.5 flex items-center gap-2 text-sm text-[#A3B5C1]">
              <MapPin size={14} className="text-[#2DE2D2]" />
              {detail ? `${detail.dealer.city}, ${detail.dealer.state}` : cardPlace(card)}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2" data-testid="detail-spec-grid">
              {specRows.map((spec) => (
                <div key={`${spec.label}-${spec.value}`} className="rounded-xl border border-white/10 bg-[#040B12] px-3 py-1.5">
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-[#A3B5C1]">{spec.value ? spec.label : "Listing"}</dt>
                  <dd className="text-sm font-semibold text-[#EAF2F5]">{spec.value || spec.label}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex gap-2">
              <button type="button" data-testid="detail-compare" onClick={toggleCompareCard} className="flex-1 rounded-xl border border-white/15 bg-[#040B12] py-2 text-sm font-bold text-[#EAF2F5] hover:border-[#2DE2D2]">
                {inCompare ? "In compare" : "Compare"}
              </button>
              {clerkSignInConfigured() && (
                <button type="button" data-testid="detail-save" onClick={saveListing} className="flex-1 rounded-xl border border-white/15 bg-[#040B12] py-2 text-sm font-bold text-[#EAF2F5] hover:border-[#2DE2D2]">
                  <span className="inline-flex items-center justify-center gap-1.5"><Heart size={14} className={saved ? "fill-[#2DE2D2] text-[#2DE2D2]" : ""} />{saved ? "Saved" : "Save"}</span>
                </button>
              )}
            </div>
            {sent ? (
              <div className="mt-3 rounded-xl border border-[#2DE2D2]/40 bg-[#040B12] p-3 text-sm text-[#EAF2F5]" role="status">
                {shopperInquiryStatusCopy(sent.status, dealerName)}
              </div>
            ) : (
              <form ref={formRef} className="mt-3 flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-label="Check availability">
                <h3 className="text-sm font-extrabold text-[#EAF2F5]">Contact dealer</h3>
                <p className="mt-0.5 text-xs text-[#A3B5C1]" data-testid="inquiry-recipient">
                  Your name and message go to {dealerName}. Nothing is sent until you tap Send.
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <input id="inq-name-desktop" aria-label="Name" autoComplete="name" placeholder="Name" className="rounded-xl border border-white/15 bg-[#040B12] px-3 py-1.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  <input id="inq-email-desktop" aria-label="Email" type="email" autoComplete="email" placeholder="Email" className="rounded-xl border border-white/15 bg-[#040B12] px-3 py-1.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <input id="inq-phone-desktop" aria-label="Phone" type="tel" autoComplete="tel" placeholder="Phone (optional if you gave an email)" className="mt-2 rounded-xl border border-white/15 bg-[#040B12] px-3 py-1.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                <textarea id="inq-msg-desktop" aria-label="Message" rows={2} className="mt-2 resize-none rounded-xl border border-white/15 bg-[#040B12] px-3 py-1.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
                {error && <p className="mt-1 text-xs text-rose-300" role="alert">{error}</p>}
                <button type="submit" disabled={!detail || !inquiryFormValid(form) || sending} className="mt-2 w-full rounded-xl bg-[#2DE2D2] py-2 text-sm font-bold text-[#040B12] disabled:opacity-50">
                  {sending ? "Sending…" : `Send to ${dealerName}`}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col" role="dialog" aria-modal="true" aria-label={`${title} details`} style={{ background: "rgba(11,31,58,.6)" }} onClick={onClose}>
      <div className="mt-auto w-full max-w-md mx-auto bg-white rounded-t-3xl overflow-y-auto" style={{ maxHeight: "100%" }} onClick={(event) => event.stopPropagation()}>
        <div className="relative">
          <div className="flex overflow-x-auto snap-x snap-mandatory" style={{ aspectRatio: "16 / 10" }}>
            {card.photos.map((p, i) => <img key={p} src={p} alt={`${title} photo ${i + 1}`} className="w-full h-full object-cover shrink-0 snap-center" />)}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 flex items-center justify-center shadow"><X size={20} color={NAVY} /></button>
        </div>
        <div className="p-5">
          <h2 className="text-xl font-extrabold leading-tight" style={{ color: NAVY }}>{title}</h2>
          <p className="mt-1 text-2xl font-black" style={{ color: TEAL_DARK }}>{formatPrice(card.priceUsd)}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {cardFacts(card).map((f) => <li key={f} className="text-[0.8rem] font-semibold rounded-full px-3 py-1" style={{ background: "#F2F6FA", color: NAVY, border: `1px solid ${LINE}` }}>{f}</li>)}
          </ul>

          <section className="mt-4 rounded-2xl p-4" style={{ background: "#F2F6FA", border: `1px solid ${LINE}` }} aria-label="Dealer">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Sold by</p>
            <p className="mt-1 flex items-center gap-2 text-lg font-extrabold" style={{ color: NAVY }} data-testid="detail-dealer"><Building2 size={18} color={TEAL_DARK} /> {detail ? detail.dealer.name : loadError ? "Dealer details unavailable" : "Loading…"}</p>
            {lot && <p className="mt-0.5 flex items-center gap-2 text-sm text-slate-600"><MapPin size={15} color={TEAL_DARK} /> Lot: {lot}{typeof card.distanceMiles === "number" ? ` · ${card.distanceMiles} mi away` : ""}</p>}
            {!showForm && !sent && (
              <>
                <button type="button" disabled={!detail} onClick={() => setShowForm(true)} className="mt-4 w-full rounded-full py-3.5 text-base font-extrabold disabled:opacity-50" style={{ background: NAVY, color: TEAL }} data-testid="check-availability">Ask the dealer</button>
                <button
                  type="button"
                  data-testid="detail-compare"
                  onClick={() => {
                    const result = toggleCompare(compareItemFromCard(card));
                    setInCompare(result.items.some((item) => item.id === card.id));
                  }}
                  className="mt-2 w-full rounded-full py-3 text-sm font-extrabold"
                  style={{ border: `1px solid ${LINE}`, color: NAVY }}
                >
                  {inCompare ? "Remove from compare" : "Add to compare"}
                </button>
                {inCompare && (
                  <a href="/compare" data-testid="detail-open-compare" className="mt-2 block text-center text-sm font-extrabold" style={{ color: NAVY }}>
                    Open compare
                  </a>
                )}
                <p className="mt-1.5 text-center text-xs text-slate-600">Check availability. Your name and message go to this dealership. Free, and you keep a record of it.</p>
              </>
            )}
            {detail?.hasDealerPage && (
              <p className="mt-3 text-center">
                <DealerSiteLink unitId={card.id} surface="swipe_detail" priceUsd={card.priceUsd} dealerName={detail.dealer.name} onCheckAvailability={openForm}>Dealer's own page</DealerSiteLink>
              </p>
            )}
          </section>

          {detail && <ListingDetails d={detail} unitId={card.id} priceUsd={card.priceUsd} onCheckAvailability={openForm} />}
          <PaymentCalculator listedPriceUsd={card.priceUsd} prefs={payPrefs} onPrefs={setPayPrefs} onPrice={setCalcPrice} />

          {showForm && !sent && detail && (
            <form ref={formRef} className="mt-4" onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-label="Check availability">
              <h3 className="text-base font-extrabold" style={{ color: NAVY }}>Check availability</h3>
              <p className="mt-1 mb-3 text-sm text-slate-600" data-testid="inquiry-recipient">
                Your name, contact info and message go to <strong style={{ color: NAVY }}>{dealerName}</strong> ({lot}) through MatchRV, so they can reply about this RV. Nothing is sent until you tap Send.
              </p>
              <label className="block text-xs font-bold mb-1" style={{ color: NAVY }} htmlFor="inq-name">Name</label>
              <input id="inq-name" autoComplete="name" className={input} style={{ border: `1px solid ${LINE}` }} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <label className="block text-xs font-bold mt-3 mb-1" style={{ color: NAVY }} htmlFor="inq-email">Email</label>
              <input id="inq-email" type="email" autoComplete="email" className={input} style={{ border: `1px solid ${LINE}` }} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <label className="block text-xs font-bold mt-3 mb-1" style={{ color: NAVY }} htmlFor="inq-phone">Phone (optional if you gave an email)</label>
              <input id="inq-phone" type="tel" autoComplete="tel" className={input} style={{ border: `1px solid ${LINE}` }} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <label className="block text-xs font-bold mt-3 mb-1" style={{ color: NAVY }} htmlFor="inq-msg">Message</label>
              <textarea id="inq-msg" rows={3} className={`${input} resize-none`} style={{ border: `1px solid ${LINE}` }} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
              <div className="mt-3 rounded-xl p-3" style={{ background: "#F2F6FA", border: `1px solid ${LINE}` }}>
                <label className="flex items-start gap-2 text-sm font-semibold" style={{ color: NAVY }} htmlFor="inq-share">
                  <input id="inq-share" type="checkbox" className="mt-1 w-4 h-4" checked={sharePayment} disabled={!estimate} onChange={(e) => setSharePayment(e.target.checked)} />
                  <span>Share my payment numbers with the dealer</span>
                </label>
                {estimate ? (
                  <p className="mt-1 text-xs text-slate-600" data-testid="share-summary">
                    {sharePayment ? "Will include" : "Not included unless you tick the box"}: price ${estimate.priceUsd?.toLocaleString("en-US") ?? "-"}
                    {estimate.downUsd !== null ? `, down $${estimate.downUsd.toLocaleString("en-US")}` : ""}
                    {estimate.tradeUsd !== null ? `, trade-in $${estimate.tradeUsd.toLocaleString("en-US")}` : ""}
                    {estimate.aprPct !== null ? `, APR ${estimate.aprPct}%` : ""}
                    {estimate.termMonths !== null ? `, ${estimate.termMonths} months` : ""}
                    {estimate.taxPct !== null ? `, tax ${estimate.taxPct}%` : ""}
                    {estimate.estMonthlyUsd !== null ? `, est. $${estimate.estMonthlyUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}/mo` : ""}
                    {estimate.creditRange ? `, credit ${creditLabel(estimate.creditRange)} (your estimate - no credit check)` : ""}. Shared as your own estimate, not a credit application.
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">Use the payment calculator above to add numbers you can share.</p>
                )}
              </div>
              {error && <p className="mt-2 text-sm text-rose-700" role="alert">{error}</p>}
              <button type="submit" disabled={!inquiryFormValid(form) || sending} className="mt-4 w-full rounded-full py-3.5 text-base font-extrabold disabled:opacity-50" style={{ background: TEAL, color: NAVY }}>
                {sending ? "Sending…" : `Send to ${dealerName}`}
              </button>
            </form>
          )}

          {sent && (
            <div className="mt-4 rounded-2xl p-4 flex gap-3" style={{ border: `1.5px solid ${TEAL}` }} role="status">
              <CheckCircle2 color={TEAL_DARK} className="shrink-0" />
              <p className="text-sm" style={{ color: NAVY }}>
                {shopperInquiryStatusCopy(sent.status, dealerName)}
              </p>
            </div>
          )}
          <p className="mt-5 text-xs text-slate-500">Price and details come from the dealer's listing. Confirm availability with the dealer.</p>
        </div>
      </div>
    </div>
  );
}
