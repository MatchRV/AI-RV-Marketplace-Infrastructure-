import { InventorySearch, InventoryFilters, filterLabels } from "./inventory-search";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useLocation } from "wouter";
import { publicListingId } from "@workspace/agent-core";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  Layers,
  LayoutGrid,
  MapPin,
  RotateCcw,
} from "lucide-react";
import { SwipeCardView } from "@/components/swipe/swipe-card";
import { DetailSheet } from "@/components/swipe/detail-sheet";
import {
  DECK_LIMIT,
  RV_TYPE_LABELS,
  cardFacts,
  cardPlace,
  cardTitle,
  continueDeck,
  deckTargetLimit,
  formatPrice,
  isComplete,
  skipBroken,
  startDeck,
  swipe,
  type DeckState,
  type SwipeCard,
} from "@/lib/swipe-deck";
import { loadLikes, saveLikes } from "@/lib/swipe-session";
import {
  SHOP_PAGE_SIZE,
  catalogQueryString,
  clearShopScroll,
  defaultShopFilters,
  filterSignature,
  hasActiveFilters,
  loadShopScroll,
  loadSwipeCursor,
  parseShopSearch,
  saveShopScroll,
  saveSwipeCursor,
  serializeShopSearch,
  type ShopFilters,
  type ShopView,
} from "@/lib/shop-state";

const BASE = import.meta.env.BASE_URL || "/";
const SWIPE_BATCH_SIZE = 40;

interface CatalogResponse {
  items: SwipeCard[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset: number | null;
  snapshotVersion?: string;
}

export interface ShopExplorerProps {
  basePath: "/shop" | "/discover";
  defaultView: ShopView;
  heading?: string;
  sectionId?: string;
}

function buildRestoredDeck(
  pool: SwipeCard[],
  radiusMiles: number,
  liked: SwipeCard[],
  saved: ReturnType<typeof loadSwipeCursor>,
): DeckState {
  const base = startDeck(pool, radiusMiles, liked);
  if (!saved || saved.shownIds.length === 0) return base;

  const byId = new Map(base.pool.map((c) => [c.id, c]));
  const shownCards = saved.shownIds.map((id) => byId.get(id)).filter((c): c is SwipeCard => Boolean(c));
  if (shownCards.length === 0) return base;

  const shownSet = new Set(shownCards.map((c) => c.id));
  let current: SwipeCard | null = saved.currentId ? (byId.get(saved.currentId) ?? null) : null;
  const roundLimit = Math.max(DECK_LIMIT, saved.roundLimit);

  if (!current && shownCards.length < roundLimit) {
    current = base.pool.find((c) => !shownSet.has(c.id)) ?? null;
    if (current) shownCards.push(current);
  } else if (current && !shownSet.has(current.id)) {
    shownCards.push(current);
  }

  return {
    ...base,
    shown: shownCards,
    current,
    roundLimit,
  };
}

const URL_EVENTS = ["popstate", "pushState", "replaceState", "hashchange"] as const;

function subscribeToSearch(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  for (const evt of URL_EVENTS) window.addEventListener(evt, callback);
  return () => {
    for (const evt of URL_EVENTS) window.removeEventListener(evt, callback);
  };
}

function getClientSearch(): string {
  return typeof window === "undefined" ? "" : window.location.search;
}

function getServerSearch(): string {
  return "";
}

/** SSR-safe URL search string hook (wouter's useSearch touches `location` without ssrSearch). */
function useSafeSearch(): string {
  return useSyncExternalStore(subscribeToSearch, getClientSearch, getServerSearch);
}

export function ShopExplorer({
  basePath,
  defaultView,
  heading = "Browse live inventory",
  sectionId = "shop-explorer",
}: ShopExplorerProps) {
  const [, setLocation] = useLocation();
  const search = useSafeSearch();

  const filters = useMemo(() => parseShopSearch(search, defaultView), [search, defaultView]);
  const sig = useMemo(() => filterSignature(filters), [filters]);
  const explorerRef = useRef<HTMLElement | null>(null);

  // Grid catalog state
  const [gridData, setGridData] = useState<CatalogResponse | null>(null);
  const [gridLoading, setGridLoading] = useState(false);
  const [gridError, setGridError] = useState<string | null>(null);

  // Swipe deck state (backed by the exact same GET /api/swipe/catalog source)
  const [deck, setDeck] = useState<DeckState | null>(null);
  const [deckSig, setDeckSig] = useState<string | null>(null);
  const [swipeTotal, setSwipeTotal] = useState<number>(0);
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const [swipeHasMore, setSwipeHasMore] = useState<boolean>(false);
  const [swipeLoading, setSwipeLoading] = useState(false);
  const [swipeContinuing, setSwipeContinuing] = useState(false);
  const [swipeError, setSwipeError] = useState<string | null>(null);

  // Inline detail modal
  const [detail, setDetail] = useState<SwipeCard | null>(null);

  // Track pending scroll restoration after view switch or back-navigation
  const pendingScrollRef = useRef<number | null>(null);

  const commitFilters = useCallback(
    (next: ShopFilters, opts?: { resetScroll?: boolean; preserveCurrentScroll?: boolean }) => {
      if (typeof window !== "undefined") {
        if (opts?.preserveCurrentScroll) {
          saveShopScroll(basePath, sig, filters.view, filters.page, window.scrollY);
        } else if (opts?.resetScroll) {
          clearShopScroll(basePath);
        }
      }
      const qs = serializeShopSearch(next, defaultView);
      setLocation(`${basePath}${qs}`, { replace: true });
    },
    [basePath, defaultView, filters.page, filters.view, setLocation, sig],
  );

  // Continuously record personal scroll position in sessionStorage (never shared cache)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let timer: number | null = null;
    const onScroll = () => {
      if (pendingScrollRef.current != null) return;
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (pendingScrollRef.current != null) return;
        saveShopScroll(basePath, sig, filters.view, filters.page, window.scrollY);
      }, 100);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (timer != null) window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [basePath, sig, filters.view, filters.page]);

  // Queue scroll restoration when landing on or switching back to a (sig, view, page)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedY = loadShopScroll(basePath, sig, filters.view, filters.page);
    pendingScrollRef.current = savedY;
  }, [basePath, sig, filters.view, filters.page]);

  // Fetch paged grid page from GET /api/swipe/catalog
  useEffect(() => {
    if (typeof window === "undefined" || filters.view !== "grid") return;
    let cancelled = false;
    const offset = (filters.page - 1) * SHOP_PAGE_SIZE;
    const qs = catalogQueryString(filters, offset, SHOP_PAGE_SIZE);
    setGridData(null);
    setGridLoading(true);
    setGridError(null);

    fetch(`${BASE}api/swipe/catalog?${qs}`)
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as CatalogResponse & { guidance?: string };
        if (!res.ok) throw new Error(body.guidance ?? "Could not load RVs right now.");
        return body;
      })
      .then((data) => {
        if (cancelled) return;
        setGridData(data);
        setGridLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setGridError(err instanceof Error ? err.message : "Could not load RVs right now.");
        setGridLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filters, sig]);

  // Restore saved scroll position after the active view's content has committed to the DOM
  useEffect(() => {
    if (typeof window === "undefined") return;
    const targetY = pendingScrollRef.current;
    if (targetY == null || targetY <= 0) return;
    const ready =
      (filters.view === "grid" && !gridLoading && gridData != null) ||
      (filters.view === "swipe" && !swipeLoading && deck != null && deckSig === sig);
    if (!ready) return;
    pendingScrollRef.current = null;
    const raf = window.requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: "instant" as ScrollBehavior });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [deck, deckSig, filters.view, filters.page, gridData, gridLoading, sig, swipeLoading]);

  // Fetch initial swipe batch from the exact same GET /api/swipe/catalog source
  useEffect(() => {
    if (typeof window === "undefined" || filters.view !== "swipe") return;
    // Already have a live deck for this exact filter signature — keep exact place without refetching!
    if (deck && deckSig === sig) {
      return;
    }

    let cancelled = false;
    const savedCursor = loadSwipeCursor(basePath, sig);
    const initialLimit = Math.min(60, Math.max(SWIPE_BATCH_SIZE, savedCursor?.catalogOffset ?? SWIPE_BATCH_SIZE));
    const initialOffset = savedCursor && savedCursor.catalogOffset > 60 ? Math.max(0, savedCursor.catalogOffset - 60) : 0;
    const qs = catalogQueryString(filters, initialOffset, initialLimit);

    setSwipeTotal(0);
    setSwipeLoading(true);
    setSwipeError(null);

    fetch(`${BASE}api/swipe/catalog?${qs}`)
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as CatalogResponse & { guidance?: string };
        if (!res.ok) throw new Error(body.guidance ?? "Could not load RVs right now.");
        return body;
      })
      .then((data) => {
        if (cancelled) return;
        const radius = filters.radiusMiles ?? 150;
        const likes = loadLikes(typeof window !== "undefined" ? window.localStorage : null);
        const nextDeck = buildRestoredDeck(data.items, radius, likes, savedCursor);
        const nextOffset = data.nextOffset ?? initialOffset + data.items.length;
        setDeck(nextDeck);
        setDeckSig(sig);
        setSwipeTotal(data.total);
        setSwipeOffset(nextOffset);
        setSwipeHasMore(data.hasMore);
        setSwipeLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSwipeError(err instanceof Error ? err.message : "Could not load RVs right now.");
        setSwipeLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [basePath, deck, deckSig, filters, sig]);

  // Persist swipe cursor to personal sessionStorage whenever deck advances
  useEffect(() => {
    if (!deck || deckSig !== sig) return;
    saveSwipeCursor(basePath, sig, {
      shownIds: deck.shown.map((c) => c.id),
      currentId: deck.current?.id ?? null,
      roundLimit: deckTargetLimit(deck),
      catalogOffset: swipeOffset,
    });
  }, [basePath, deck, deckSig, sig, swipeOffset]);

  const handleSwipe = useCallback(
    (liked: boolean) => {
      if (!deck?.current) return;
      const next = swipe(deck, liked);
      if (liked && typeof window !== "undefined") {
        saveLikes(window.localStorage, next.liked);
      }
      setDeck(next);
    },
    [deck],
  );

  // Keyboard shortcuts for swipe view (ArrowLeft pass, ArrowRight like)
  useEffect(() => {
    if (typeof window === "undefined" || filters.view !== "swipe" || !deck?.current || detail) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleSwipe(false);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleSwipe(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deck?.current, detail, filters.view, handleSwipe]);

  const handleContinueSwiping = async () => {
    if (!deck || swipeContinuing) return;
    setSwipeContinuing(true);
    setSwipeError(null);
    try {
      const shownIds = new Set(deck.shown.map((c) => c.id));
      const unseenInPool = deck.pool.filter((c) => !shownIds.has(c.id)).length;
      let fresh: SwipeCard[] = [];
      let nextOffset = swipeOffset;
      let nextHasMore = swipeHasMore;

      if (unseenInPool < DECK_LIMIT && swipeHasMore) {
        const qs = catalogQueryString(filters, swipeOffset, SWIPE_BATCH_SIZE);
        const res = await fetch(`${BASE}api/swipe/catalog?${qs}`);
        const data = (await res.json().catch(() => ({}))) as CatalogResponse & { guidance?: string };
        if (!res.ok) throw new Error(data.guidance ?? "Could not load more RVs.");
        fresh = data.items ?? [];
        nextOffset = data.nextOffset ?? swipeOffset + fresh.length;
        nextHasMore = Boolean(data.hasMore);
        setSwipeTotal(data.total);
        setSwipeOffset(nextOffset);
        setSwipeHasMore(nextHasMore);
      }

      const next = continueDeck(deck, fresh, DECK_LIMIT);
      setDeck(next);
    } catch (err: unknown) {
      setSwipeError(err instanceof Error ? err.message : "Could not load more RVs right now.");
    } finally {
      setSwipeContinuing(false);
    }
  };

  const handleRestartDeck = () => {
    setDeck(null);
    setDeckSig(null);
    saveSwipeCursor(basePath, sig, { shownIds: [], currentId: null, roundLimit: DECK_LIMIT, catalogOffset: 0 });
  };

  const switchView = (targetView: ShopView) => {
    if (targetView === filters.view) return;
    commitFilters({ ...filters, view: targetView }, { preserveCurrentScroll: true });
  };

  const clearAllFilters = () => {
    commitFilters(defaultShopFilters(filters.view), { resetScroll: true });
  };

  const goToPage = (nextPage: number) => {
    if (nextPage < 1 || nextPage === filters.page) return;
    commitFilters({ ...filters, page: nextPage }, { resetScroll: true });
    if (typeof window !== "undefined") {
      explorerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleOpenDetailSheet = (card: SwipeCard) => {
    if (typeof window !== "undefined") {
      saveShopScroll(basePath, sig, filters.view, filters.page, window.scrollY);
    }
    setDetail(card);
  };

  const handleOpenFullListing = () => {
    if (typeof window !== "undefined") {
      saveShopScroll(basePath, sig, filters.view, filters.page, window.scrollY);
      if (deck && deckSig === sig) {
        saveSwipeCursor(basePath, sig, {
          shownIds: deck.shown.map((c) => c.id),
          currentId: deck.current?.id ?? null,
          roundLimit: deckTargetLimit(deck),
          catalogOffset: swipeOffset,
        });
      }
    }
  };

  const totalCount = filters.view === "grid" ? (gridData?.total ?? 0) : swipeTotal;
  const totalPages = Math.max(1, Math.ceil((gridData?.total ?? 0) / SHOP_PAGE_SIZE));
  const unseenRemaining =
    deck != null
      ? deck.pool.filter((c) => !deck.shown.some((s) => s.id === c.id)).length > 0 || swipeHasMore
      : false;
  const currentLimit = deck ? deckTargetLimit(deck) : DECK_LIMIT;

  return (
    <section
      id={sectionId}
      ref={explorerRef}
      data-testid="shop-explorer"
      className="bg-[#040B12] text-[#EAF2F5] min-w-0 px-3 pt-3 pb-10 sm:px-6 sm:pt-6 border-b border-white/10"
      aria-labelledby={`${sectionId}-title`}
    >
      <div className="max-w-6xl mx-auto">
        <h1 className="sr-only" id={sectionId + "-title"}>{heading}</h1>
        <InventorySearch filters={filters} />
        <div className="my-3 flex items-center justify-between gap-2">
          <InventoryFilters filters={filters} autoOpen={new URLSearchParams(search).get("refine") === "1"}
            onCommit={next => commitFilters(next, { resetScroll: true })} />
          <div
            role="tablist"
            aria-label="Browse view"
            className="inline-flex self-start md:self-auto rounded-2xl bg-[#07131D] border border-white/15 p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filters.view === "grid"}
              data-testid="view-grid"
              onClick={() => switchView("grid")}
              className={`inline-flex items-center gap-2 rounded-xl px-2.5 sm:px-4 py-2 text-sm font-bold transition-colors ${
                filters.view === "grid"
                  ? "bg-[#2DE2D2] text-[#040B12]"
                  : "text-[#A3B5C1] hover:text-[#EAF2F5]"
              }`}
            >
              <LayoutGrid className="w-4 h-4" /> Grid
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filters.view === "swipe"}
              data-testid="view-swipe"
              onClick={() => switchView("swipe")}
              className={`inline-flex items-center gap-2 rounded-xl px-2.5 sm:px-4 py-2 text-sm font-bold transition-colors ${
                filters.view === "swipe"
                  ? "bg-[#2DE2D2] text-[#040B12]"
                  : "text-[#A3B5C1] hover:text-[#EAF2F5]"
              }`}
            >
              <Layers className="w-4 h-4" /> Swipe
            </button>
          </div>
        </div>

        {!hasActiveFilters(filters) && (
          <div className="flex overflow-x-auto gap-2 pb-3" aria-label="Browse by RV type">
            {Object.entries(RV_TYPE_LABELS).map(([key, name]) => (
              <button type="button" key={key} className="whitespace-nowrap rounded-full border border-white/15 bg-[#0A1A27] px-3 py-2 text-sm hover:border-[#2DE2D2]"
                onClick={() => commitFilters({ ...filters, rvType: key as ShopFilters["rvType"], page: 1 }, { resetScroll: true })}>
                {name}
              </button>
            ))}
          </div>
        )}
        <div className="mb-3 flex items-center justify-between gap-2 text-sm">
          <div className="min-w-0 break-words">
            <span aria-live="polite" data-testid="catalog-count" className="font-bold text-[#8FF5EA]">
              {(filters.view === "grid" ? gridLoading || !gridData : swipeLoading || deckSig !== sig)
                ? (filters.view === "grid" ? gridError : swipeError) ? "" : "Loading RVs…"
                : totalCount.toLocaleString("en-US") + (totalCount === 1 ? " RV" : " RVs")}
            </span>
            <span className="ml-2 text-slate-300">{filterLabels(filters)}</span>
          </div>
          {hasActiveFilters(filters) && <button type="button" data-testid="clear-filters" className="shrink-0 p-2 text-[#8FF5EA]" onClick={clearAllFilters}>Clear filters</button>}
        </div>

        {/* GRID VIEW */}
        {filters.view === "grid" && (
          <div data-testid="shop-grid-view">
            {gridError && (
              <div className="rounded-2xl bg-rose-950/50 border border-rose-500/40 p-4 text-sm text-rose-200 mb-6" role="alert">
                {gridError}
              </div>
            )}

            {!gridError && !gridData && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="rounded-2xl bg-[#07131D] border border-white/10 overflow-hidden animate-pulse">
                    <div className="aspect-[4/3] bg-white/5" />
                    <div className="p-4 space-y-2">
                      <div className="h-5 bg-white/10 rounded w-3/4" />
                      <div className="h-6 bg-white/10 rounded w-1/3" />
                      <div className="h-4 bg-white/5 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {gridData && gridData.items.length === 0 && !gridLoading && (
              <div className="rounded-2xl bg-[#07131D] border border-white/10 p-10 text-center">
                <p className="font-app-display font-bold text-xl text-[#EAF2F5]">
                  No RVs match these filters.
                </p>
                <p className="text-sm text-[#A3B5C1] mt-2">
                  Try widening your price range, clearing the search term, or expanding the travel radius.
                </p>
                {hasActiveFilters(filters) && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="mt-5 rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold px-5 py-2.5 text-sm"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            )}

            {gridData && gridData.items.length > 0 && (
              <>
                <ul
                  data-testid="shop-grid-list"
                  className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 transition-opacity ${
                    gridLoading ? "opacity-60" : "opacity-100"
                  }`}
                >
                  {gridData.items.map((card) => {
                    const title = cardTitle(card);
                    const listingHref = `/listing/${encodeURI(publicListingId(card.id))}`;
                    return (
                      <li
                        key={card.id}
                        data-testid="shop-grid-card"
                        data-unit-id={card.id}
                        className="rounded-2xl bg-[#07131D] border border-white/10 overflow-hidden flex flex-col hover:border-[#2DE2D2]/50 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenDetailSheet(card)}
                          className="text-left flex-1 flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2DE2D2]"
                        >
                          <div className="relative w-full bg-[#0A1A27]" style={{ aspectRatio: "4 / 3" }}>
                            <img
                              src={card.photo}
                              alt={title}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                            {card.condition && (
                              <span className="absolute top-3 left-3 rounded-full bg-[#040B12]/80 border border-white/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#EAF2F5]">
                                {card.condition === "new" ? "New" : "Used"}
                              </span>
                            )}
                          </div>
                          <div className="p-4 flex-1 flex flex-col">
                            <h3 className="font-app-display font-bold text-base text-[#EAF2F5] leading-snug line-clamp-2">
                              {title}
                            </h3>
                            <p className="font-app-mono font-extrabold text-xl text-[#2DE2D2] mt-1.5">
                              {formatPrice(card.priceUsd)}
                            </p>
                            <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Known facts">
                              {cardFacts(card).map((fact) => (
                                <li
                                  key={fact}
                                  className="rounded-full bg-[#0A1A27] border border-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#CBD5E1]"
                                >
                                  {fact}
                                </li>
                              ))}
                            </ul>
                            <p className="mt-auto pt-3 flex items-center gap-1.5 text-xs text-[#A3B5C1]">
                              <MapPin className="w-3.5 h-3.5 text-[#2DE2D2] shrink-0" />
                              <span className="truncate">{cardPlace(card)}</span>
                            </p>
                          </div>
                        </button>
                        <div className="px-4 py-2.5 border-t border-white/10 flex items-center justify-between gap-2 bg-[#061019]">
                          <button
                            type="button"
                            onClick={() => handleOpenDetailSheet(card)}
                            data-testid="card-quick-details"
                            className="text-xs font-bold text-[#2DE2D2] hover:text-[#8FF5EA]"
                          >
                            Quick details &amp; dealer
                          </button>
                          <Link
                            href={listingHref}
                            onClick={handleOpenFullListing}
                            data-testid="card-full-page"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#A3B5C1] hover:text-[#EAF2F5]"
                          >
                            Full page <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* Pagination bar */}
                {totalPages > 1 && (
                  <nav
                    aria-label="Catalog pagination"
                    data-testid="grid-pagination"
                    className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#07131D] border border-white/10 px-4 py-3"
                  >
                    <button
                      type="button"
                      data-testid="page-prev"
                      disabled={filters.page <= 1}
                      onClick={() => goToPage(filters.page - 1)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-[#EAF2F5] disabled:opacity-40 hover:border-[#2DE2D2]"
                    >
                      <ChevronLeft className="w-4 h-4" /> Previous
                    </button>

                    <span className="font-app-mono text-xs text-[#A3B5C1]" data-testid="page-indicator">
                      Page <strong className="text-[#EAF2F5]">{filters.page.toLocaleString("en-US")}</strong> of{" "}
                      {totalPages.toLocaleString("en-US")}
                    </span>

                    <button
                      type="button"
                      data-testid="page-next"
                      disabled={!gridData.hasMore}
                      onClick={() => goToPage(filters.page + 1)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#2DE2D2] text-[#040B12] px-4 py-2 text-sm font-bold disabled:opacity-40 hover:brightness-110"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </nav>
                )}
              </>
            )}
          </div>
        )}

        {/* SWIPE VIEW (unified on GET /api/swipe/catalog) */}
        {filters.view === "swipe" && (
          <div data-testid="shop-swipe-view" className="max-w-md mx-auto">
            {swipeError && (
              <div className="rounded-2xl bg-rose-950/50 border border-rose-500/40 p-4 text-sm text-rose-200 mb-4" role="alert">
                {swipeError}
              </div>
            )}

            {swipeLoading && (!deck || deckSig !== sig) && (
              <div className="rounded-3xl bg-[#07131D] border border-white/10 p-10 text-center">
                <p className="text-sm text-[#A3B5C1]">Loading swipe deck from live inventory...</p>
              </div>
            )}

            {deck && deckSig === sig && deck.current && (
              <div>
                <div className="flex items-center justify-between text-xs font-app-mono text-[#8FF5EA] mb-3 px-1">
                  <span data-testid="swipe-progress">
                    Card {deck.shown.length} / {currentLimit}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-[#2DE2D2]" /> {deck.liked.length} liked
                  </span>
                </div>

                <SwipeCardView
                  key={deck.current.id}
                  card={deck.current}
                  onSwipe={handleSwipe}
                  onDetails={() => handleOpenDetailSheet(deck.current!)}
                  onPhotoError={() => setDeck(skipBroken(deck))}
                />

                <div className="mt-4 flex items-center justify-between text-xs text-[#A3B5C1] px-1">
                  <span>Use ← Pass · → Like</span>
                  <Link
                    href={`/listing/${encodeURI(publicListingId(deck.current.id))}`}
                    onClick={handleOpenFullListing}
                    data-testid="swipe-full-page"
                    className="inline-flex items-center gap-1 font-semibold text-[#8FF5EA] hover:text-[#2DE2D2]"
                  >
                    Open full listing <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            )}

            {deck && deckSig === sig && isComplete(deck) && (
              <div
                data-testid="swipe-round-complete"
                className="rounded-3xl bg-[#07131D] border border-white/15 p-6 text-left"
              >
                <h3 className="font-app-display font-extrabold text-2xl text-[#EAF2F5] flex items-center gap-2">
                  <Heart className="w-5 h-5 text-[#2DE2D2] fill-[#2DE2D2]" />
                  {deck.shown.length > 0 ? `Reviewed ${deck.shown.length} RVs` : "No RVs match these filters"}
                </h3>
                <p className="text-sm text-[#A3B5C1] mt-1.5">
                  {deck.shown.length > 0
                    ? `You liked ${deck.liked.length} RV${deck.liked.length === 1 ? "" : "s"} so far. Keep going or tap any pick for dealer details.`
                    : "Adjust your filters or switch to Grid to explore more inventory."}
                </p>

                {unseenRemaining && deck.shown.length > 0 && (
                  <button
                    type="button"
                    data-testid="continue-swiping"
                    disabled={swipeContinuing}
                    onClick={() => void handleContinueSwiping()}
                    className="mt-5 w-full rounded-2xl bg-[#2DE2D2] text-[#040B12] font-extrabold py-3.5 text-sm hover:brightness-110 transition-all disabled:opacity-50"
                  >
                    {swipeContinuing ? "Loading 20 more RVs..." : "Continue swiping (20 more)"}
                  </button>
                )}

                {deck.liked.length > 0 && (
                  <ul className="mt-5 space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {deck.liked.slice(0, 12).map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => handleOpenDetailSheet(c)}
                          className="w-full flex gap-3 text-left rounded-2xl bg-[#0A1A27] border border-white/10 p-2.5 hover:border-[#2DE2D2]/60"
                        >
                          <img src={c.photo} alt={cardTitle(c)} className="w-24 h-16 rounded-xl object-cover shrink-0" />
                          <span className="flex flex-col justify-center min-w-0">
                            <span className="font-bold text-sm text-[#EAF2F5] truncate">{cardTitle(c)}</span>
                            <span className="font-app-mono text-sm font-bold text-[#2DE2D2]">{formatPrice(c.priceUsd)}</span>
                            <span className="text-xs text-[#A3B5C1] truncate">{cardPlace(c)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => switchView("grid")}
                    className="rounded-xl border border-white/15 bg-[#040B12] py-2.5 text-xs font-bold text-[#EAF2F5] hover:border-[#2DE2D2]"
                  >
                    Switch to Grid
                  </button>
                  <button
                    type="button"
                    onClick={handleRestartDeck}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#040B12] py-2.5 text-xs font-bold text-[#A3B5C1] hover:text-[#EAF2F5]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Start over
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {detail && <DetailSheet card={detail} onClose={() => setDetail(null)} />}
    </section>
  );
}
