import { DiscoveryHeader } from "@/components/layout";
import { Discover } from "./discover";
import { useEffect, useRef, useState } from "react";
import { useSearch } from "wouter";
import { SEO } from "@/components/seo";
import { SwipeCardView } from "@/components/swipe/swipe-card";
import { OnboardingHint, hintAlreadySeen, markHintSeen } from "@/components/swipe/onboarding-hint";
import { CompareLikes } from "@/components/swipe/compare-likes";
import { PreFilter, defaultFilter, type DeckFilter } from "@/components/swipe/pre-filter";
import { DetailSheet } from "@/components/swipe/detail-sheet";
import { Shortlist } from "@/components/swipe/shortlist";
import { NAVY, TEAL } from "@/components/swipe/tokens";
import { trackSwipe } from "@/lib/swipe-analytics";
import { getAnalyticsSessionId } from "@/lib/analytics";
import { trackWebsiteProductEvent } from "@/lib/product-analytics";
import { loadLikes, parseSwipeSearch, saveLikes } from "@/lib/swipe-session";
import { RADIUS_STOPS, initialTravelRadius, RV_TYPE_LABELS, radiusLabel, continueDeck, isComplete, skipBroken, startDeck, swipe, type DeckState, type SwipeCard } from "@/lib/swipe-deck";
import { defaultShopFilters, serializeShopSearch } from "@/lib/shop-state";

const BASE = import.meta.env.BASE_URL || "/";

type Phase = "filter" | "loading" | "deck" | "done" | "empty" | "compare";

function filterFromQuery(search: string): DeckFilter {
  const q = parseSwipeSearch(search);
  return {
    ...defaultFilter(),
    rvType: q.rvType,
    makes: q.makes, fuelType: q.fuelType, sleepsMin: q.sleepsMin,
    priceMinUsd: q.priceMinUsd,
    priceMaxUsd: q.priceMaxUsd,
    priceTargetUsd: q.priceTargetUsd,
    lengthMinFt: q.lengthMinFt,
    lengthMaxFt: q.lengthMaxFt,
    place: q.zip ? "" : q.place,
    zip: q.zip,
    radiusMiles: q.radiusMiles,
  };
}

export function Swipe() {
  const search = useSearch();
  // Retain GPS, multi-make and price-target handoffs from the existing AI interview.
  const query = new URLSearchParams(search);
  if (!["start", "price_target", "sleepsMin"].some(key => query.has(key)) && query.getAll("make").length <= 1) {
    return <Discover />;
  }
  return <GuidedSwipe search={search} />;
}

function GuidedSwipe({ search }: { search: string }) {
  const [phase, setPhase] = useState<Phase>("filter");
  const [filter, setFilter] = useState<DeckFilter>(() => filterFromQuery(search));
  const [hintOpen, setHintOpen] = useState(false);
  const [deck, setDeck] = useState<DeckState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SwipeCard | null>(null);
  const [zipUsed, setZipUsed] = useState<string | null>(null);
  const completed = useRef(false);
  const [matchCount, setMatchCount] = useState(0);
  const [hasMoreCards, setHasMore] = useState(false);
  const excluded = useRef(new Set<string>());
  const [continuing, setContinuing] = useState(false);

  const deckBody = (f: DeckFilter, extra: Record<string, unknown> = {}) => {
    const body: Record<string, unknown> = { ...extra };
    if (f.makes?.length) body.makes = f.makes;
    if (f.sleepsMin) body.sleepsMin = f.sleepsMin;
    if (f.fuelType) body.fuelType = f.fuelType;
    if (f.rvType) body.rvType = f.rvType;
    if (f.priceMinUsd) body.priceMinUsd = f.priceMinUsd;
    if (f.priceMaxUsd) body.priceMaxUsd = f.priceMaxUsd;
    if (f.lengthMinFt) body.lengthMinFt = f.lengthMinFt;
    if (f.lengthMaxFt) body.lengthMaxFt = f.lengthMaxFt;
    if (f.radiusMiles && body.radiusMiles == null) body.radiusMiles = f.radiusMiles;
    if (f.coords) { body.lat = f.coords.lat; body.lng = f.coords.lng; }
    else if (/^\d{5}$/.test(f.zip)) body.zip = f.zip;
    else if (f.place.trim().length >= 2) body.place = f.place.trim();
    return body;
  };

  const gridLink = "/shop" + serializeShopSearch({
    ...defaultShopFilters(), rvType: filter.rvType, make: filter.makes?.join(",") ?? "",
    priceMinUsd: filter.priceMinUsd, priceMaxUsd: filter.priceMaxUsd,
    sleepsMin: filter.sleepsMin ?? null, fuel: filter.fuelType ?? "",
    lengthMinFt: filter.lengthMinFt, lengthMaxFt: filter.lengthMaxFt,
    zip: filter.zip || (filter.coords ? zipUsed ?? "" : ""), place: filter.place, radiusMiles: filter.radiusMiles,
  });
  const radius = initialTravelRadius(filter.radiusMiles);
  const farther = RADIUS_STOPS.find(m => m > radius);
  const alternatives: [string, Partial<DeckFilter>][] = [];
  if (farther) alternatives.push(["Search " + radiusLabel(farther), { radiusMiles: farther }]);
  if (filter.lengthMinFt || filter.lengthMaxFt) alternatives.push(["Remove length limits", { lengthMinFt: null, lengthMaxFt: null }]);
  if (filter.sleepsMin) alternatives.push(["Remove sleeping capacity minimum", { sleepsMin: undefined }]);
  if (filter.priceMinUsd) alternatives.push(["Remove minimum price", { priceMinUsd: null }]);
  if (filter.makes?.length) alternatives.push(["Include all brands", { makes: [] }]);
  if (filter.fuelType) alternatives.push(["Include all fuel types", { fuelType: undefined }]);

  const load = async (f: DeckFilter) => {
    setFilter(f); setDeck(null); setError(null); setPhase("loading"); completed.current = false; setHasMore(false);
    const saved = loadLikes(localStorage);
    excluded.current = new Set(saved.map(c => c.id));
    try {
      const body = deckBody(f, { excludeIds: [...excluded.current] });
      const r = await fetch(`${BASE}api/swipe/deck`, { signal: AbortSignal.timeout(15000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await r.json().catch(() => ({}))) as { cards?: SwipeCard[]; radiusMiles?: number; zip?: string; matched?: number; guidance?: string };
      if (!r.ok) { setError(data.guidance ?? "We couldn't load RVs right now. Please try again."); setPhase("filter"); return; }
      const cards = (data.cards ?? []).filter(c => !f.rvType || c.rvType === f.rvType);
      const s = startDeck(cards, data.radiusMiles ?? 150, saved);
      s.roundLimit = s.pool.length;
      for (const c of cards) excluded.current.add(c.id);
      setHintOpen(!isComplete(s) && !hintAlreadySeen());
      setZipUsed(data.zip ?? null);
      setMatchCount(data.matched ?? cards.length);
      setHasMore((data.matched ?? 0) > cards.length);
      setDeck(s);
      setPhase(isComplete(s) ? "empty" : "deck");
      window.scrollTo(0, 0);
    } catch {
      setError("We couldn't load RVs right now. Please try again."); setPhase("filter");
    }
  };

  const startedFromChat = useRef(false);
  useEffect(() => {
    if (startedFromChat.current || new URLSearchParams(search).get("start") !== "1") return;
    startedFromChat.current = true;
    if ((filter.zip || filter.place) && (filter.rvType || filter.makes?.length)) void load(filter);
  }, [search]);

  useEffect(() => {
    if (phase !== "deck" || !deck?.current) return;
    let sessionId: string | undefined;
    try { sessionId = getAnalyticsSessionId(); } catch { sessionId = undefined; }
    trackWebsiteProductEvent({ event: "website_card_viewed", listingId: deck.current.id, surface: "swipe", sessionId });
  }, [phase, deck?.current?.id]);

  useEffect(() => {
    if (phase === "deck" && deck && isComplete(deck) && !completed.current) {
      completed.current = true;
      if (hasMoreCards) { void continueSwiping(); return; }
      trackSwipe("deck_complete", { shown: deck.shown.length, liked: deck.liked.length });
      setPhase("done");
    }
  }, [deck, phase]);

  const onSwipe = (liked: boolean) => {
    if (!deck?.current) return;
    const c = deck.current;
    trackSwipe(liked ? "swipe_like" : "swipe_pass", { unitId: c.id, position: deck.shown.length, rvType: c.rvType, priceUsd: c.priceUsd });
    if (liked) {
      let sessionId: string | undefined;
      try { sessionId = getAnalyticsSessionId(); } catch { sessionId = undefined; }
      trackWebsiteProductEvent({ event: "website_inventory_attention", listingId: c.id, surface: "swipe", action: "like", sessionId });
    }
    const next = swipe(deck, liked);
    if (liked) saveLikes(localStorage, next.liked);
    setDeck(next);
  };

  const continueSwiping = async () => {
    if (!deck || continuing) return;
    setContinuing(true);
    setError(null);
    try {
      const r = await fetch(`${BASE}api/swipe/deck`, {
        signal: AbortSignal.timeout(15000), method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(deckBody(filter, { excludeIds: [...excluded.current] })),
      });
      if (!r.ok) throw new Error("deck");
      const data = await r.json() as { cards: SwipeCard[]; matched: number };
      const fresh = data.cards.filter(c => !excluded.current.has(c.id) && (!filter.rvType || c.rvType === filter.rvType));
      for (const c of fresh) excluded.current.add(c.id);
      const next = continueDeck(deck, fresh, fresh.length);
      setHasMore(!isComplete(next) && data.matched > data.cards.length);
      completed.current = false;
      setDeck(next);
      setPhase(isComplete(next) ? "done" : "deck");
    } catch {
      setError("We couldn’t load the next RVs. Your likes and filters are saved for this search. Try again below.");
      setPhase("done");
    } finally { setContinuing(false); }
  };

  return (
    <div className="min-h-screen" style={{ background: "#F5F8FB", fontFamily: "'DM Sans', sans-serif" }}>
      <SEO title="Swipe RVs near you" description="Swipe through RVs for sale near you and build a shortlist." canonical="/swipe" noIndex />
      <DiscoveryHeader />
      <div className="bg-white text-slate-900">
        <div className="max-w-md mx-auto grid grid-cols-2 gap-2 px-4 pt-1 sm:py-2">
          <button type="button" disabled={continuing || phase === "loading"} className="min-h-11 rounded-full py-2.5 text-sm font-extrabold" style={{ background: NAVY, color: TEAL }} onClick={() => setPhase(phase === "compare" && deck?.current ? "deck" : "compare")}>{phase === "compare" && deck?.current ? "Resume swiping" : "Compare your likes"}</button>
          <button type="button" disabled={continuing || phase === "loading"} className="min-h-11 rounded-full py-2.5 text-sm font-extrabold" style={{ border: `1.5px solid ${NAVY}`, color: NAVY }} onClick={() => { setHintOpen(false); setPhase("filter"); }}>Change filters</button>
        </div>
        <div className="max-w-md mx-auto px-4 sm:pb-2 flex items-center justify-between gap-2">
          {phase === "deck" && <a href={gridLink} className="font-bold underline">Grid</a>}
          {phase === "deck" && deck && <span className="text-sm font-semibold">{filter.rvType ? RV_TYPE_LABELS[filter.rvType] : "All RVs"} · {radiusLabel(deck.radiusMiles)}</span>}
          <button type="button" className="min-h-11 text-sm font-bold underline" style={{ color: NAVY }} onClick={() => setHintOpen(true)}>Replay swipe tips</button>
        </div>
      </div>

      <main className={`${phase === "compare" ? "max-w-4xl" : "max-w-md"} mx-auto px-4 pt-2 sm:pt-4 pb-10`}>
        {hintOpen && phase !== "deck" && (
          <OnboardingHint open onClose={() => { markHintSeen(); setHintOpen(false); }} />
        )}
        {(phase === "filter" || phase === "loading") && (
          <>
            <h1 className="text-[1.7rem] font-extrabold leading-tight mb-3" style={{ color: NAVY, fontFamily: "'Plus Jakarta Sans', sans-serif" }}>Swipe to find your RV</h1>
            {error && <p className="mb-3 text-sm text-rose-700" role="alert">{error}</p>}
            <PreFilter initial={filter} onStart={load} busy={phase === "loading"} />
          </>
        )}

        {phase === "empty" && (
          <div className="rounded-3xl bg-white p-6 text-center" style={{ border: "1px solid #DDE4EE" }}>
            <p role="status" className="font-bold" style={{ color: NAVY }}>
              No new {filter.rvType ? RV_TYPE_LABELS[filter.rvType] : "RV"} listings with a price and photo match these filters.
            </p>
            <p className="mt-2 text-sm text-slate-600">
              {[filter.place || filter.zip || zipUsed || "Your location", radiusLabel(radius),
                filter.priceMaxUsd && "Up to $" + filter.priceMaxUsd.toLocaleString("en-US")].filter(Boolean).join(" · ")}
            </p>
            {!!deck?.liked.length && <p className="mt-2 text-sm">Your liked RVs are saved separately.</p>}
            {alternatives.length > 0 && <div className="mt-4 grid gap-2">
              <p className="text-sm">Try one change and keep your other filters.</p>
              {alternatives.map(([label, patch]) => <button key={label} type="button" className="min-h-11 rounded-full border font-bold" onClick={() => load({ ...filter, ...patch })}>{label}</button>)}
            </div>}
            <button type="button" onClick={() => setPhase("filter")} className="mt-4 rounded-full px-5 py-3 font-bold" style={{ background: NAVY, color: TEAL }}>Change filters</button>
          </div>
        )}

        {continuing && <p role="status">Loading more RVs with your filters…</p>}
        {phase === "done" && error && <p role="alert">{error}</p>}
        {phase === "deck" && deck?.current && (
          <div
            className="relative"
            onPointerDown={() => {
              if (!hintOpen) return;
              markHintSeen();
              setHintOpen(false);
            }}
          >
            {hintOpen && <div className="absolute inset-x-2 top-2 z-10">
              <OnboardingHint open onClose={() => { markHintSeen(); setHintOpen(false); }} />
            </div>}
            <SwipeCardView key={deck.current.id} card={deck.current} onSwipe={onSwipe} onDetails={() => setDetail(deck.current)} onPhotoError={() => setDeck(skipBroken(deck))} />
          </div>
        )}

        {phase === "compare" && <CompareLikes likes={loadLikes(localStorage)} activeIds={deck ? new Set(deck.pool.map((c) => c.id)) : null} onOpen={setDetail} />}
        {phase === "done" && deck && (
          <Shortlist
            liked={deck.liked}
            shown={deck.shown.length}
            onOpen={setDetail}
            onRestart={() => setPhase("filter")}
            onContinue={() => void continueSwiping()}
            continuing={continuing}
            hasMore={hasMoreCards}
          />
        )}
      </main>

      {detail && <DetailSheet card={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}
