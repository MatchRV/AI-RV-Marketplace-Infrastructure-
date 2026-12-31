import { trackSwipe } from "@/lib/swipe-analytics";
import { getAnalyticsSessionId } from "@/lib/analytics";
import { trackWebsiteProductEvent } from "@/lib/product-analytics";
import { interpretShopInput, dollars } from "@/lib/shop-intent";
import { photoLedLead } from "@workspace/agent-core";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { SwipeCardView } from "@/components/swipe/swipe-card";
import { DetailSheet } from "@/components/swipe/detail-sheet";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { LuxuryPriceRequestModal } from "@/components/luxury-chrome";
import {
  LuxuryBudgetSelect,
  LuxuryFilterFields,
  LuxuryPriceDisclosedToggle,
  useShopUrlSearch,
} from "@/components/luxury-filter-fields";
import { trackLuxuryEvent } from "@/lib/luxury-analytics";
import {
  LUXURY_SLIDE_OPTIONS,
  LUXURY_SORT_OPTIONS,
} from "@/lib/luxury-catalog-options";
import { compareItemFromCard, loadCompare, toggleCompare } from "@/lib/compare-store";
import { saveSearchNow, stashPendingSearch } from "@/lib/pending-search";
import { clerkSignInConfigured } from "@/lib/clerk-config";
import { useAppAuth } from "@/contexts/auth-context";
import {
  DECK_LIMIT,
  NATIONWIDE_RADIUS_MILES,
  RV_TYPE_LABELS,
  cardFacts,
  cardPlace,
  cardTitle,
  continueDeck,
  deckTargetLimit,
  formatLuxuryPriceMeta,
  formatPrice,
  isComplete,
  skipBroken,
  startDeck,
  swipe,
  type DeckState,
  type RvType,
  type SwipeCard,
} from "@/lib/swipe-deck";
import { loadLikes, saveLikes } from "@/lib/swipe-session";
import {
  SHOP_PAGE_SIZE,
  SHOP_SORT_OPTIONS,
  catalogQueryString,
  clearShopScroll,
  defaultShopFilters,
  filterSignature,
  hasActiveFilters,
  loadShopScroll,
  loadSwipeCursor,
  parseShopSearch,
  preserveAttributionParams,
  saveShopScroll,
  saveSwipeCursor,
  serializeShopSearch,
  type ShopCondition,
  type ShopFilters,
  type ShopSort,
  type ShopView,
} from "@/lib/shop-state";

const BASE = import.meta.env.BASE_URL || "/";
const SWIPE_BATCH_SIZE = 40;

async function loadCatalog(url: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(15000);
  try {
    const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    const body = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(body?.items) || !Number.isFinite(body.total)) {
      throw new Error(body?.guidance || "Could not load RVs. Please try again.");
    }
    return body as CatalogResponse;
  } catch (error) {
    if (timeout.aborted) throw new Error("This search is taking too long. Your filters are saved.");
    throw error;
  }
}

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
  basePath: "/shop" | "/discover" | "/tiffin" | "/luxury" | "/";
  defaultView: ShopView;
  heading?: string;
  subheading?: string;
  sectionId?: string;
  lockedMake?: string;
  /** When supplied, allow this list of brands as well as the locked default. */
  brandChoices?: readonly string[];
  brandScopeLabel?: string;
  seriesOptions?: readonly string[];
  hideTypeFilter?: boolean;
  /** Share exact LuxuryHeroFinder labels & option sets (without altering tiffin/matchrv labels). */
  useLuxuryLabels?: boolean;
  /** Enforce strict Luxury eligibility mode, $10M ceiling, POR display, and broken-photo reporting. */
  luxuryMode?: boolean;
  /** Show slide-count selector (double, triple, quad). */
  slideFilter?: boolean;
}

const RV_TYPE_OPTIONS = Object.entries(RV_TYPE_LABELS) as Array<[RvType, string]>;
const RADIUS_OPTIONS = [
  { value: 40, label: "40 miles" },
  { value: 50, label: "50 miles" },
  { value: 100, label: "100 miles" },
  { value: 150, label: "150 miles" },
  { value: 250, label: "250 miles" },
  { value: 500, label: "500 miles" },
  { value: NATIONWIDE_RADIUS_MILES, label: "Nationwide" },
];

function parseOptionalInt(raw: string, min: number, max: number): number | null {
  if (min === 1000 && /^\$?\d+(?:\.\d+)?k$/i.test(raw.trim())) {
    const price = dollars(raw);
    return price >= min && price <= max ? price : null;
  }
  const cleaned = raw.replace(/[^0-9]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

// Interleave dealers on each campaign results page without dropping listings,
// changing pagination, or reordering units within any one dealer's inventory.
function spreadCampaignDealers(items: SwipeCard[]) {
  const counts = new Map<string, number>();
  const rows: SwipeCard[][] = [];
  for (const item of items) {
    const dealer = item.dealerKey?.trim().toLowerCase() || "";
    const round = counts.get(dealer) ?? 0;
    (rows[round] ??= []).push(item);
    counts.set(dealer, round + 1);
  }
  return rows.flat();
}

// Keep edits local until the shopper chooses Show RVs. Unmounting discards the draft.
function DiscoveryFilters({ filters, onApply }: { filters: ShopFilters; onApply: (next: ShopFilters) => void }) {
  const [draft, setDraft] = useState(filters);
  const [place, setPlace] = useState(filters.zip || filters.place);
  const [max, setMax] = useState(String(filters.priceMaxUsd ?? ""));
  const [min, setMin] = useState(String(filters.priceMinUsd ?? ""));
  const [error, setError] = useState("");
  const patch = (changes: Partial<ShopFilters>) => setDraft(prev => ({ ...prev, ...changes }));
  const radius = draft.radiusMiles ?? 150;
  function clear() {
    setDraft(defaultShopFilters(filters.view));
    setPlace("");
    setMin("");
    setMax("");
    setError("");
  }
  function apply(e: FormEvent) {
    e.preventDefault();
    const readPrice = (input: string) => {
      const value = input.trim();
      if (!value) return null;
      if (!/^\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?\s*k)$/i.test(value)) return NaN;
      const price = dollars(value);
      return Number.isInteger(price) && price >= 1000 && price <= 2000000 ? price : NaN;
    };
    const priceMinUsd = readPrice(min);
    const priceMaxUsd = readPrice(max);
    if (Number.isNaN(priceMinUsd) || Number.isNaN(priceMaxUsd)) return setError("Enter a price from $1,000 to $2,000,000, or leave it blank.");
    if (priceMinUsd != null && priceMaxUsd != null && priceMinUsd > priceMaxUsd) return setError("Minimum price exceeds your budget. Check More filters.");
    if (draft.lengthMinFt && draft.lengthMaxFt && draft.lengthMinFt > draft.lengthMaxFt) return setError("Minimum length exceeds maximum length. Check More filters.");
    const location = place.trim();
    const zip = /^\d{5}$/.test(location) ? location : "";
    if (location && !zip && (!/^[A-Za-z0-9 .,'-]{2,80}$/.test(location) || !/[a-z]/i.test(location))) return setError("Enter a city, state or five-digit ZIP code.");
    onApply({ ...draft, q: draft.q.trim(), priceMinUsd, priceMaxUsd, zip, place: zip ? "" : location,
      radiusMiles: location ? radius : null, page: 1 });
  }
  return (
    <form aria-label="Filter inventory" onSubmit={apply} onChange={() => setError("")}>
      <div>
        <label>RV type
          <select data-testid="filter-type" value={draft.rvType} onChange={e => patch({ rvType: e.target.value as ShopFilters["rvType"] })}>
            <option value="">All RV types</option>
            <option value="motorhome">All motorhomes</option>
            {RV_TYPE_OPTIONS.map(([type,label]) => <option key={type} value={type}>{label}</option>)}
          </select>
        </label>
        <label>Max budget ($)
          <input data-testid="filter-price-max" inputMode="numeric" placeholder="Any budget" value={max} onChange={e => setMax(e.target.value)} />
        </label>
        <label>Condition
          <select data-testid="filter-condition" value={draft.condition} onChange={e => patch({ condition: e.target.value as ShopCondition })}>
            <option value="">New or used</option><option value="new">New only</option><option value="used">Used only</option>
          </select>
        </label>
        <label>Sleeps at least
          <select data-testid="filter-sleeps" value={draft.sleepsMin ?? ""} onChange={e => patch({ sleepsMin: Number(e.target.value) || null })}>
            <option value="">Any</option>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i+1}>{i+1}+</option>)}
          </select>
        </label>
        <label>City, state or ZIP
          <input data-testid="filter-place" maxLength={80} placeholder="Nationwide" value={place} onChange={e => setPlace(e.target.value)} />
        </label>
        <label>Distance
          <select data-testid="filter-radius" disabled={!place.trim()} value={radius} onChange={e => patch({ radiusMiles: Number(e.target.value) })}>
            {!RADIUS_OPTIONS.some(o => o.value === radius) && <option value={radius}>{radius} miles</option>}
            {RADIUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>
      <details>
        <summary data-testid="toggle-more-filters">More filters</summary>
        <div>
          <label>Make or model
            <input data-testid="filter-q" maxLength={120} value={draft.q} onChange={e => patch({ q:e.target.value })} placeholder="Any" />
          </label>
          <label>Min price ($)
            <input data-testid="filter-price-min" inputMode="numeric" value={min} onChange={e => setMin(e.target.value)} placeholder="Any" />
          </label>
          <label>Sort
            <select data-testid="filter-sort" value={draft.sort} onChange={e => patch({ sort:e.target.value as ShopSort })}>
              {SHOP_SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label>Min length (ft)
            <input data-testid="filter-length-min" type="number" min={8} max={60} step="any" value={draft.lengthMinFt ?? ""} onChange={e => patch({ lengthMinFt: e.target.value ? Number(e.target.value) : null })} placeholder="Any" />
          </label>
          <label>Max length (ft)
            <input data-testid="filter-length-max" type="number" min={8} max={60} step="any" value={draft.lengthMaxFt ?? ""} onChange={e => patch({ lengthMaxFt: e.target.value ? Number(e.target.value) : null })} placeholder="Any" />
          </label>
          <label>Fuel
            <select data-testid="filter-fuel" value={draft.fuel ?? ""} onChange={e => patch({ fuel:e.target.value as ShopFilters["fuel"] })}>
              <option value="">Any fuel</option><option value="diesel">Diesel</option><option value="gas">Gas</option>
            </select>
          </label>
        </div>
      </details>
      {error && <p role="alert" className="rounded-lg p-2 text-sm">{error}</p>}
      <div className="mrv-filter-actions">
        <button type="button" data-testid="clear-filters" onClick={clear}>Clear filters</button>
        <button type="submit" data-testid="filter-apply">Show RVs</button>
      </div>
    </form>
  );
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

export function ShopExplorer({
  basePath,
  defaultView,
  heading = "Browse RVs",
  subheading = "Switch between paged grid and card swipe without losing your filters or your place.",
  sectionId = "shop-explorer",
  lockedMake,
  brandChoices,
  brandScopeLabel = "Both brands",
  seriesOptions,
  hideTypeFilter = false,
  useLuxuryLabels = false,
  luxuryMode = false,
  slideFilter = false,
}: ShopExplorerProps) {
  const [, setLocation] = useLocation();
  const search = useShopUrlSearch();
  const sharedLuxuryLabels = luxuryMode || useLuxuryLabels;
  const { isAuthenticated, login } = useAppAuth();
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [priceRequestCard, setPriceRequestCard] = useState<SwipeCard | null>(null);

  useEffect(() => {
    setCompareIds(loadCompare().map((item) => item.id));
  }, []);

  useEffect(() => {
    const onSaved = () => setSaveNote("Search saved.");
    window.addEventListener("mrv-search-saved", onSaved);
    return () => window.removeEventListener("mrv-search-saved", onSaved);
  }, []);

  const onCompare = (card: SwipeCard) => {
    const result = toggleCompare(compareItemFromCard(card));
    const added = result.items.some((item) => item.id === card.id);
    setCompareIds(result.items.map((item) => item.id));
    if (luxuryMode) {
      trackLuxuryEvent("luxury_compare_toggle", {
        surface: "shop_explorer",
        action: added ? "add" : "remove",
        unit_id: card.id,
        make: card.make,
      });
    }
    if (result.full) setSaveNote("Compare holds 4 RVs. Remove one to add another.");
  };

  const onSaveSearch = () => {
    const pending = { name: lockedMake ? `${filters.make.replace(",", " & ")} search` : "Saved search", filters: { ...filters } };
    if (luxuryMode) {
      trackLuxuryEvent("luxury_save_search", {
        surface: "shop_explorer",
        make: filters.make || "all",
        condition: filters.condition || "all",
        price_disclosed: filters.priceDisclosed,
      });
    }
    if (!isAuthenticated) {
      stashPendingSearch(pending);
      login();
      setSaveNote("Sign in to save this search. It will be saved after you sign in.");
      return;
    }
    void saveSearchNow(pending).then((result) => {
      setSaveNote(result.ok ? "Search saved." : result.status === 401 ? "Sign in to save this search." : "Could not save that search.");
    });
  };

  const discovery = basePath === "/shop" || basePath === "/discover";
  const [attempt, retry] = useState(0);
  const [showFilters, setShowFilters] = useState(() => !discovery || new URLSearchParams(search).has("refine"));
  const filters = useMemo(() => {
    const parsed = parseShopSearch(search, defaultView, { luxuryMode });
    if (lockedMake) {
      return { ...parsed, make: brandChoices?.includes(parsed.make) ? parsed.make : lockedMake };
    }
    if (discovery && parsed.q && new URLSearchParams(search).has("describe")) {
      return interpretShopInput(parsed.q, parsed) ?? parsed;
    }
    return parsed;
  }, [search, defaultView, lockedMake, brandChoices, luxuryMode, discovery]);
  const sig = useMemo(() => filterSignature(filters), [filters]);
  const explorerRef = useRef<HTMLElement | null>(null);

  // Local draft inputs so typing doesn't jump mid-number before applying.
  const [searchDraft, setSearchDraft] = useState(filters.q);
  const [placeDraft, setPlaceDraft] = useState(filters.zip || filters.place);
  const [priceMinDraft, setPriceMinDraft] = useState(filters.priceMinUsd != null ? String(filters.priceMinUsd) : "");
  const [priceMaxDraft, setPriceMaxDraft] = useState(filters.priceMaxUsd != null ? String(filters.priceMaxUsd) : "");
  const [lengthMinDraft, setLengthMinDraft] = useState(filters.lengthMinFt != null ? String(filters.lengthMinFt) : "");
  const [lengthMaxDraft, setLengthMaxDraft] = useState(filters.lengthMaxFt != null ? String(filters.lengthMaxFt) : "");
  const [yearMinDraft, setYearMinDraft] = useState(filters.yearMin != null ? String(filters.yearMin) : "");
  const [yearMaxDraft, setYearMaxDraft] = useState(filters.yearMax != null ? String(filters.yearMax) : "");
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  useEffect(() => {
    setSearchDraft(filters.q);
    setPlaceDraft(filters.zip || filters.place);
    setPriceMinDraft(filters.priceMinUsd != null ? String(filters.priceMinUsd) : "");
    setPriceMaxDraft(filters.priceMaxUsd != null ? String(filters.priceMaxUsd) : "");
    setLengthMinDraft(filters.lengthMinFt != null ? String(filters.lengthMinFt) : "");
    setLengthMaxDraft(filters.lengthMaxFt != null ? String(filters.lengthMaxFt) : "");
    setYearMinDraft(filters.yearMin != null ? String(filters.yearMin) : "");
    setYearMaxDraft(filters.yearMax != null ? String(filters.yearMax) : "");
  }, [filters]);

  // Grid catalog state
  const [gridResult, setGridResult] = useState<{ key: string; data: CatalogResponse } | null>(null);
  const gridKey = JSON.stringify([sig, filters.page]);
  const gridData = gridResult?.key === gridKey ? gridResult.data : null;
  const [gridLoading, setGridLoading] = useState(false);
  const [gridError, setGridError] = useState<string | null>(null);
  const [photoIdxById, setPhotoIdxById] = useState<Record<string, number>>({});
  const [brokenCardIds, setBrokenCardIds] = useState<Record<string, true>>({});

  useEffect(() => {
    setPhotoIdxById({});
    setBrokenCardIds({});
  }, [gridData]);

  const reportLuxuryPhotoFailure = useCallback(
    (unitId: string, photoUrl: string) => {
      if (!luxuryMode || !unitId || !photoUrl) return;
      void fetch(`${BASE}api/luxury/photo-failure`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId, photoUrl }),
      }).catch(() => {});
    },
    [luxuryMode],
  );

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
      const qs = preserveAttributionParams(serializeShopSearch(next, defaultView), search);
      setLocation(`${basePath}${qs}`, { replace: true });
    },
    [basePath, defaultView, filters.page, filters.view, search, setLocation, sig],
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
    const qs = catalogQueryString(filters, offset, SHOP_PAGE_SIZE, { luxuryMode });
    setGridLoading(true);
    setGridError(null);

    const request = new AbortController();
    loadCatalog(`${BASE}api/swipe/catalog?${qs}`, request.signal)
      .then((data) => {
        if (cancelled) return;
        setGridResult({ key: gridKey, data });
        setGridLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setGridError(err instanceof Error ? err.message : "Could not load RVs right now.");
        setGridLoading(false);
      });

    return () => {
      cancelled = true;
      request.abort();
    };
  }, [filters, sig, luxuryMode, attempt, gridKey]);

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
    const batch = discovery ? DECK_LIMIT : SWIPE_BATCH_SIZE;
    const initialLimit = Math.min(60, Math.max(batch, savedCursor?.catalogOffset ?? batch));
    const initialOffset = savedCursor && savedCursor.catalogOffset > 60 ? Math.max(0, savedCursor.catalogOffset - 60) : 0;
    const qs = catalogQueryString(filters, initialOffset, initialLimit, { luxuryMode });

    setSwipeLoading(true);
    setSwipeTotal(0);
    setSwipeError(null);

    const request = new AbortController();
    loadCatalog(`${BASE}api/swipe/catalog?${qs}`, request.signal)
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
      request.abort();
    };
  }, [basePath, deck, deckSig, filters, sig, luxuryMode, attempt, discovery]);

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

  const visibleSwipeId = discovery && filters.view === "swipe" && deckSig === sig ? deck?.current?.id : undefined;
  useEffect(() => {
    if (!visibleSwipeId) return;
    let sessionId: string | undefined;
    try { sessionId = getAnalyticsSessionId(); } catch { /* storage disabled */ }
    trackWebsiteProductEvent({ event: "website_card_viewed", listingId: visibleSwipeId, surface: "swipe", sessionId });
  }, [visibleSwipeId]);

  const handleSwipe = useCallback(
    (liked: boolean) => {
      if (!deck?.current) return;
      if (discovery) {
        const c = deck.current;
        trackSwipe(liked ? "swipe_like" : "swipe_pass", { unitId: c.id, position: deck.shown.length, rvType: c.rvType, priceUsd: c.priceUsd });
        if (liked) {
          let sessionId: string | undefined;
          try { sessionId = getAnalyticsSessionId(); } catch { /* storage disabled */ }
          trackWebsiteProductEvent({ event: "website_inventory_attention", listingId: c.id, surface: "swipe", action: "like", sessionId });
        }
      }
      const next = swipe(deck, liked);
      if (liked && typeof window !== "undefined") {
        saveLikes(window.localStorage, next.liked);
      }
      setDeck(next);
    },
    [deck, discovery],
  );

  // Keyboard shortcuts for swipe view (ArrowLeft pass, ArrowRight like)
  useEffect(() => {
    if (typeof window === "undefined" || filters.view !== "swipe" || !deck?.current || deckSig !== sig || detail) return;
    if (discovery && showFilters) return;
    const onKeyDown = (e: KeyboardEvent) => {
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
  }, [deck?.current, deckSig, sig, detail, filters.view, handleSwipe, discovery, showFilters]);

  const activeSearch = useRef(sig);
  useEffect(() => { activeSearch.current = sig; }, [sig]);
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
        const qs = catalogQueryString(filters, swipeOffset, SWIPE_BATCH_SIZE, { luxuryMode });
        const data = await loadCatalog(`${BASE}api/swipe/catalog?${qs}`);
        if (activeSearch.current !== sig) return;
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
      if (activeSearch.current === sig) setSwipeError(err instanceof Error ? err.message : "Could not load more RVs right now.");
    } finally {
      setSwipeContinuing(false);
    }
  };

  const handleRestartDeck = () => {
    setDeck(null);
    setDeckSig(null);
    saveSwipeCursor(basePath, sig, { shownIds: [], currentId: null, roundLimit: DECK_LIMIT, catalogOffset: 0 });
  };

  const trackShopCta = (cta: "filter_open" | "filters_applied" | "filter_dismiss" | "try_swiping" | "ask_ai", rvType = filters.rvType) => {
    if (discovery) trackWebsiteProductEvent({ event: "website_cta_click", cta, path: basePath, surface: "discover", rvType });
  };

  function closeDiscoveryFilters() {
    trackShopCta("filter_dismiss");
    setShowFilters(false);
    // Dismissing or applying consumes the one-time category entry marker.
    if (new URLSearchParams(search).has("refine")) commitFilters(filters, { preserveCurrentScroll: true });
  }
  function openDiscoveryFilters() {
    trackShopCta("filter_open");
    setShowFilters(true);
  }

  const switchView = (targetView: ShopView) => {
    if (targetView === filters.view) return;
    if (targetView === "swipe") trackShopCta("try_swiping");
    commitFilters({ ...filters, view: targetView }, { preserveCurrentScroll: true });
  };

  const updateFilterPatch = (patch: Partial<ShopFilters>) => {
    const next = { ...filters, ...patch, page: 1 };
    if (luxuryMode) {
      trackLuxuryEvent("luxury_filter_change", {
        surface: "shop_explorer",
        make: next.make || "all",
        condition: next.condition || "all",
        sort: next.sort,
        price_disclosed: next.priceDisclosed,
        slides: next.slides ?? undefined,
      });
    }
    commitFilters(next, { resetScroll: true });
  };

  function draftFilters() {
    const rawPlace = placeDraft.trim();
    const isZip = /^\d{5}$/.test(rawPlace);
    const maxPrice = luxuryMode ? 10_000_000 : 2_000_000;
    const minYearBound = luxuryMode ? 1980 : 1981;
    const minP = parseOptionalInt(priceMinDraft, 1000, maxPrice);
    const maxP = parseOptionalInt(priceMaxDraft, 1000, maxPrice);
    const minL = parseOptionalInt(lengthMinDraft, 8, 60);
    const maxL = parseOptionalInt(lengthMaxDraft, 8, 60);
    const minY = parseOptionalInt(yearMinDraft, minYearBound, 2035);
    const maxY = parseOptionalInt(yearMaxDraft, minYearBound, 2035);

    const next: ShopFilters = {
      ...filters,
      q: searchDraft.trim().slice(0, 120),
      zip: isZip ? rawPlace : "",
      place: !isZip && rawPlace.length >= 2 ? rawPlace.slice(0, 80) : "",
      radiusMiles: rawPlace ? (filters.radiusMiles ?? 150) : null,
      priceMinUsd: minP != null && maxP != null && minP > maxP ? maxP : minP,
      priceMaxUsd: minP != null && maxP != null && minP > maxP ? minP : maxP,
      lengthMinFt: minL != null && maxL != null && minL > maxL ? maxL : minL,
      lengthMaxFt: minL != null && maxL != null && minL > maxL ? minL : maxL,
      yearMin: minY != null && maxY != null && minY > maxY ? maxY : minY,
      yearMax: minY != null && maxY != null && minY > maxY ? minY : maxY,
      page: 1,
    };
    return next;
  }

  function applyDraftFilters(event: FormEvent) {
    event.preventDefault();
    const next = draftFilters();
    commitFilters(next, { resetScroll: true });
  }

  const clearAllFilters = () => {
    commitFilters({ ...defaultShopFilters(filters.view), make: lockedMake ?? "" }, { resetScroll: true });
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

  const campaign = new URLSearchParams(search).get("utm_campaign");
  const mixDealers = discovery && filters.sort === "best_match" &&
    (campaign === "tacoma_rv_show_2027" || campaign === "tacoma_rv_show_used_2027");
  const visibleGridItems = useMemo(() => {
    const items = (gridData?.items ?? []).filter(c => !brokenCardIds[c.id]);
    return mixDealers ? spreadCampaignDealers(items) : items;
  }, [gridData, brokenCardIds, mixDealers]);
  const hiddenCount = (gridData?.items.length ?? 0) - visibleGridItems.length;
  const adjustedTotal = Math.max(0, (gridData?.total ?? 0) - hiddenCount);
  const totalCount = filters.view === "grid" ? adjustedTotal : swipeTotal;
  const totalPages = Math.max(1, Math.ceil(adjustedTotal / SHOP_PAGE_SIZE));
  const startRow = gridData && visibleGridItems.length > 0 ? gridData.offset + 1 : 0;
  const endRow = gridData && visibleGridItems.length > 0 ? gridData.offset + visibleGridItems.length : 0;
  const unseenRemaining =
    deck != null
      ? deck.pool.filter((c) => !deck.shown.some((s) => s.id === c.id)).length > 0 || swipeHasMore
      : false;
  const currentLimit = deck ? deckTargetLimit(deck) : DECK_LIMIT;
  const matchCountLabel = (count: number) => count.toLocaleString("en-US") + (count === 1 ? " match" : " matches");
  const summary = [
    filters.rvType === "motorhome" ? "Motorhomes" : filters.rvType && RV_TYPE_LABELS[filters.rvType],
    filters.make, filters.q, filters.condition, filters.fuel,
    filters.priceMinUsd && "From " + formatPrice(filters.priceMinUsd),
    filters.priceMaxUsd && "Up to " + formatPrice(filters.priceMaxUsd),
    filters.sleepsMin && "Sleeps " + filters.sleepsMin + "+",
    (filters.zip || filters.place) && [filters.zip || filters.place, filters.radiusMiles && filters.radiusMiles + " mi"].filter(Boolean).join(" · "),
  ].filter(Boolean).join(" · ");

  const filterForm = discovery ? null : (
    <form
          onSubmit={applyDraftFilters}
          className="rounded-2xl bg-[#07131D] border border-white/10 p-4 mb-6 space-y-3"
          aria-label="Filter inventory"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {sharedLuxuryLabels ? (
              <LuxuryFilterFields
                variant="catalog"
                idPrefix={sectionId}
                testIdPrefix="filter"
                showBrand={Boolean(brandChoices)}
                make={filters.make}
                onMakeChange={(value) => updateFilterPatch({ make: value, series: "" })}
                brandChoices={brandChoices}
                brandDefaultValue={lockedMake ?? ""}
                brandDefaultLabel={brandScopeLabel}
                slidesSlot={
                  slideFilter ? (
                    <div>
                      <label htmlFor={`${sectionId}-slides`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">Slides</label>
                      <select id={`${sectionId}-slides`} data-testid="filter-slides" value={filters.slides ?? ""} onChange={e => updateFilterPatch({ slides: e.target.value ? Number(e.target.value) : null })} className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5]">
                        {LUXURY_SLIDE_OPTIONS.map((opt) => (
                          <option key={opt.value || "any"} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                  ) : undefined
                }
                showSeries={hideTypeFilter}
                series={filters.series}
                onSeriesChange={(value) => updateFilterPatch({ series: value })}
                seriesOptions={seriesOptions ?? []}
                condition={filters.condition}
                onConditionChange={(value) => updateFilterPatch({ condition: value })}
              />
            ) : (
              <>
                {brandChoices && (
                  <div>
                    <label htmlFor={`${sectionId}-brand`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">Brand</label>
                    <select id={`${sectionId}-brand`} data-testid="filter-brand" value={filters.make} onChange={e => updateFilterPatch({ make: e.target.value, series: "" })} className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5]">
                      <option value={lockedMake ?? ""}>{brandScopeLabel}</option>
                      {brandChoices.map(name => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </div>
                )}
                {slideFilter && (
                  <div>
                    <label htmlFor={`${sectionId}-slides`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">Slides</label>
                    <select id={`${sectionId}-slides`} data-testid="filter-slides" value={filters.slides ?? ""} onChange={e => updateFilterPatch({ slides: e.target.value ? Number(e.target.value) : null })} className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5]">
                      {LUXURY_SLIDE_OPTIONS.map((opt) => (
                        <option key={opt.value || "any"} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                )}
                {hideTypeFilter ? (
                  <div>
                    <label htmlFor={`${sectionId}-series`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                      Series
                    </label>
                    <select
                      id={`${sectionId}-series`}
                      data-testid="filter-series"
                      value={filters.series}
                      onChange={(e) => updateFilterPatch({ series: e.target.value })}
                      className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                    >
                      <option value="">All series</option>
                      {(seriesOptions ?? []).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                <div>
                  <label htmlFor={`${sectionId}-type`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                    RV type
                  </label>
                  <select
                    id={`${sectionId}-type`}
                    data-testid="filter-type"
                    value={filters.rvType}
                    onChange={(e) => updateFilterPatch({ rvType: e.target.value as ShopFilters["rvType"] })}
                    className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                  >
                    <option value="">All RV types</option>
                    <option value="motorhome">All motorhomes</option>
                    {RV_TYPE_OPTIONS.map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                )}

                <div>
                  <label htmlFor={`${sectionId}-fuel`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                    Fuel
                  </label>
                  <select
                    id={`${sectionId}-fuel`}
                    data-testid="filter-fuel"
                    value={filters.fuel ?? ""}
                    onChange={(e) => updateFilterPatch({ fuel: e.target.value as ShopFilters["fuel"] })}
                    className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                  >
                    <option value="">Any fuel</option>
                    <option value="diesel">Diesel</option>
                    <option value="gas">Gas</option>
                  </select>
                </div>

                <div>
                  <label htmlFor={`${sectionId}-condition`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                    Condition
                  </label>
                  <select
                    id={`${sectionId}-condition`}
                    data-testid="filter-condition"
                    value={filters.condition}
                    onChange={(e) => updateFilterPatch({ condition: e.target.value as ShopCondition })}
                    className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                  >
                    <option value="">New &amp; Used</option>
                    <option value="new">New only</option>
                    <option value="used">Used only</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label htmlFor={`${sectionId}-sort`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                Sort
              </label>
              <select
                id={`${sectionId}-sort`}
                data-testid="filter-sort"
                value={filters.sort}
                onChange={(e) => updateFilterPatch({ sort: e.target.value as ShopSort })}
                className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
              >
                {(luxuryMode ? LUXURY_SORT_OPTIONS : SHOP_SORT_OPTIONS.filter((o) => o.value !== "priced_first")).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${sectionId}-place`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                City, state, or ZIP
              </label>
              <input
                id={`${sectionId}-place`}
                data-testid="filter-place"
                value={placeDraft}
                onChange={(e) => setPlaceDraft(e.target.value)}
                placeholder="Austin, TX or 78701"
                className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5] placeholder:text-[#A3B5C1]/50 outline-none focus:border-[#2DE2D2]"
              />
            </div>

            <div>
              <label htmlFor={`${sectionId}-q`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                {hideTypeFilter ? "Floorplan or keyword" : "Make or model"}
              </label>
              <div className="flex gap-2">
                <input
                  id={`${sectionId}-q`}
                  data-testid="filter-q"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder={hideTypeFilter ? "36LA, rear bath" : "Jayco or model"}
                  className="w-full min-h-11 rounded-xl bg-[#040B12] border border-white/15 px-3 py-2.5 text-sm text-[#EAF2F5] placeholder:text-[#A3B5C1]/50 outline-none focus:border-[#2DE2D2]"
                />
                <button
                  type="submit"
                  data-testid="filter-apply"
                  className="shrink-0 min-h-11 min-w-11 rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold px-3.5 py-2.5 text-sm inline-flex items-center justify-center gap-1 hover:brightness-110 transition-all"
                  aria-label="Apply filters"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="toggle-more-filters"
                onClick={() => setFiltersExpanded((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-[#040B12] px-3 py-1.5 text-xs font-bold text-[#EAF2F5] hover:border-[#2DE2D2]/60"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2DE2D2]" />
                {hideTypeFilter
                  ? filtersExpanded
                    ? "Hide price, year & size"
                    : "Price, year, length & sleeps"
                  : filtersExpanded
                    ? "Hide price & size"
                    : "Price, length & sleeps"}
              </button>

              {luxuryMode && (
                <LuxuryPriceDisclosedToggle
                  variant="pill"
                  testId="filter-price-disclosed"
                  checked={filters.priceDisclosed}
                  onToggle={(next) => updateFilterPatch({ priceDisclosed: next })}
                />
              )}

              {filters.chassis && (
                <button
                  type="button"
                  data-testid="clear-chassis-filter"
                  onClick={() => updateFilterPatch({ chassis: "" })}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#2DE2D2]/40 bg-[#2DE2D2]/10 px-3 py-1.5 text-xs font-bold text-[#8FF5EA] hover:bg-[#2DE2D2]/20"
                >
                  Platform: {filters.chassis} <X className="w-3.5 h-3.5" />
                </button>
              )}

              {hasActiveFilters(filters) && (
                <button
                  type="button"
                  data-testid="clear-filters"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-bold text-[#A3B5C1] hover:text-[#EAF2F5]"
                >
                  <X className="w-3.5 h-3.5" /> Clear filters
                </button>
              )}
            </div>

            <p className="font-app-mono text-xs text-[#8FF5EA]" data-testid="catalog-count">
              {filters.view === "grid"
                ? gridData
                  ? totalCount > 0
                    ? `Showing ${startRow.toLocaleString("en-US")}–${endRow.toLocaleString("en-US")} of ${totalCount.toLocaleString("en-US")} eligible RVs`
                    : "0 matching RVs"
                  : gridLoading
                    ? "Loading inventory..."
                    : ""
                : swipeTotal > 0
                  ? `${swipeTotal.toLocaleString("en-US")} eligible RVs in this search`
                  : swipeLoading
                    ? "Loading inventory..."
                    : ""}
            </p>
          </div>

          {filtersExpanded && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-white/10">
              {luxuryMode && (
                <LuxuryBudgetSelect
                  id={`${sectionId}-budget`}
                  testId="filter-budget"
                  variant="catalog"
                  compact
                  value={filters.priceMaxUsd != null ? String(filters.priceMaxUsd) : ""}
                  onChange={(val) => updateFilterPatch({ priceMaxUsd: val ? Number(val) : null })}
                />
              )}
              <div>
                <label htmlFor={`${sectionId}-price-min`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                  Min price ($)
                </label>
                <input
                  id={`${sectionId}-price-min`}
                  data-testid="filter-price-min"
                  inputMode="numeric"
                  value={priceMinDraft}
                  onChange={(e) => setPriceMinDraft(e.target.value)}
                  placeholder={luxuryMode ? "250000" : "15000"}
                  className="w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                />
              </div>
              <div>
                <label htmlFor={`${sectionId}-price-max`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                  Max price ($)
                </label>
                <input
                  id={`${sectionId}-price-max`}
                  data-testid="filter-price-max"
                  inputMode="numeric"
                  value={priceMaxDraft}
                  onChange={(e) => setPriceMaxDraft(e.target.value)}
                  placeholder={luxuryMode ? "1500000" : "60000"}
                  className="w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                />
              </div>
              {hideTypeFilter && (
                <>
                  <div>
                    <label htmlFor={`${sectionId}-year-min`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                      Min year
                    </label>
                    <input
                      id={`${sectionId}-year-min`}
                      data-testid="filter-year-min"
                      inputMode="numeric"
                      value={yearMinDraft}
                      onChange={(e) => setYearMinDraft(e.target.value)}
                      placeholder="2016"
                      className="w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${sectionId}-year-max`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                      Max year
                    </label>
                    <input
                      id={`${sectionId}-year-max`}
                      data-testid="filter-year-max"
                      inputMode="numeric"
                      value={yearMaxDraft}
                      onChange={(e) => setYearMaxDraft(e.target.value)}
                      placeholder="2026"
                      className="w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                    />
                  </div>
                </>
              )}
              <div>
                <label htmlFor={`${sectionId}-len-min`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                  Min length (ft)
                </label>
                <input
                  id={`${sectionId}-len-min`}
                  data-testid="filter-length-min"
                  inputMode="numeric"
                  value={lengthMinDraft}
                  onChange={(e) => setLengthMinDraft(e.target.value)}
                  placeholder="18"
                  className="w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                />
              </div>
              <div>
                <label htmlFor={`${sectionId}-len-max`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                  Max length (ft)
                </label>
                <input
                  id={`${sectionId}-len-max`}
                  data-testid="filter-length-max"
                  inputMode="numeric"
                  value={lengthMaxDraft}
                  onChange={(e) => setLengthMaxDraft(e.target.value)}
                  placeholder="35"
                  className="w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                />
              </div>
              <div>
                <label htmlFor={`${sectionId}-sleeps`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                  Sleeps min
                </label>
                <select
                  id={`${sectionId}-sleeps`}
                  data-testid="filter-sleeps"
                  value={filters.sleepsMin ?? ""}
                  onChange={(e) => updateFilterPatch({ sleepsMin: e.target.value ? Number(e.target.value) : null })}
                  className="w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2 text-sm text-[#EAF2F5] outline-none focus:border-[#2DE2D2]"
                >
                  <option value="">Any</option>
                  {[2, 4, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n}+ people
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${sectionId}-radius`} className="block text-[11px] font-bold uppercase tracking-wider text-[#A3B5C1] mb-1">
                  Distance
                </label>
                <select
                  id={`${sectionId}-radius`}
                  data-testid="filter-radius"
                  value={filters.radiusMiles ?? 150}
                  disabled={!filters.zip && !filters.place && !placeDraft.trim()}
                  onChange={(e) => updateFilterPatch({ radiusMiles: Number(e.target.value) })}
                  className="w-full rounded-xl bg-[#040B12] border border-white/15 px-3 py-2 text-sm text-[#EAF2F5] disabled:opacity-40 outline-none focus:border-[#2DE2D2]"
                >
                  {RADIUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 sm:col-span-3 lg:col-span-6 flex justify-end">
                <button
                  type="submit"
                  className="rounded-xl bg-[#2DE2D2] text-[#040B12] font-bold px-5 py-2 text-sm hover:brightness-110 transition-all"
                >
                  Apply range filters
                </button>
              </div>
            </div>
          )}
        </form>
  );

  return (
    <section
      id={sectionId}
      ref={explorerRef}
      data-testid="shop-explorer"
      className="bg-[#040B12] text-[#EAF2F5] px-4 py-12 border-b border-white/10"
      aria-labelledby={`${sectionId}-title`}
    >
      <div className="max-w-6xl mx-auto">
        {/* Header + Grid / Swipe switch */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            {!discovery && <p className="font-app-mono text-[#2DE2D2] text-xs font-bold uppercase tracking-widest mb-2">Dealer catalog</p>}
            <h2 id={`${sectionId}-title`} className="font-app-display font-extrabold text-3xl text-[#EAF2F5]">
              {heading}
            </h2>
            <p className="text-sm text-[#A3B5C1] mt-1">{subheading}</p>
          </div>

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
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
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
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-colors ${
                filters.view === "swipe"
                  ? "bg-[#2DE2D2] text-[#040B12]"
                  : "text-[#A3B5C1] hover:text-[#EAF2F5]"
              }`}
            >
              <Layers className="w-4 h-4" /> {discovery && filters.view === "grid" ? "Try swiping!" : "Swipe"}
            </button>
          </div>
        </div>

        {discovery && <div className="flex gap-3 flex-wrap items-center mb-3">
          <button aria-expanded={showFilters} type="button" className="min-h-11 px-4 border rounded-xl font-bold" onClick={openDiscoveryFilters}>
            Filters
          </button>
          <p className="flex-1 text-sm font-semibold break-words min-w-32" role="status" aria-live="polite"
            aria-atomic="true" data-testid="discovery-summary">
            <span key={filters.view + gridKey} className="block">
              <span className="block">{summary || "All RVs"}</span>
              <span className="block text-xs text-[#006f69]">
                {filters.view === "grid"
                  ? gridError ? "Search failed" : !gridData ? "Searching…" : matchCountLabel(totalCount)
                  : swipeError ? "Search failed" : deckSig !== sig ? "Searching…" : matchCountLabel(swipeTotal)}
              </span>
            </span>
          </p>
          <a href="/outfitter" className="font-bold text-sm text-[#006f69] underline" onClick={() => trackShopCta("ask_ai")}>Ask AI</a>
          {compareIds.length > 0 && <a href="/compare" className="font-bold text-sm underline">Compare ({compareIds.length})</a>}
        </div>}
        {/* On a category entry the results load behind a real, dismissible keyboard-accessible dialog. */}
        {discovery ? (
          <Dialog open={showFilters} onOpenChange={(open) => open ? openDiscoveryFilters() : closeDiscoveryFilters()}>
            <DialogContent className="mrv-discovery mrv-filter-modal" onOpenAutoFocus={e => { e.preventDefault(); (e.target as HTMLElement).querySelector<HTMLElement>("h2")?.focus(); }}>
              <DialogTitle tabIndex={-1} className="text-xl font-bold outline-none">Refine your search</DialogTitle>
              <DialogDescription className="text-sm text-slate-600">Set a budget or close to keep browsing.</DialogDescription>
              <DiscoveryFilters filters={filters} onApply={next => {
                trackShopCta("filters_applied", next.rvType);
                commitFilters(next, { resetScroll: true });
                setShowFilters(false);
              }} />
            </DialogContent>
          </Dialog>
        ) : filterForm}

        {/* GRID VIEW */}
        {filters.view === "grid" && (
          <div data-testid="shop-grid-view">
            {gridError && (
              <div className="rounded-2xl bg-rose-950/50 border border-rose-500/40 p-4 text-sm text-rose-200 mb-6" role="alert">
                {gridError} <button type="button" className="underline" onClick={() => retry(n => n+1)}>Try again</button>
              </div>
            )}

            {gridLoading && !gridData && (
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

            {gridData && visibleGridItems.length === 0 && !gridLoading && (
              <div className="rounded-2xl bg-[#07131D] border border-white/10 p-10 text-center">
                <p className="font-app-display font-bold text-xl text-[#EAF2F5]">
                  No eligible RVs match these filters. {(lockedMake==="Tiffin" || lockedMake==="Newmar" || brandChoices) && <a className="underline text-[#8FF5EA]" href="#wanted">Ask MatchRV to find one</a>}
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

            {gridData && visibleGridItems.length > 0 && (
              <>
                <ul
                  data-testid="shop-grid-list"
                  className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 transition-opacity ${
                    gridLoading ? "opacity-60" : "opacity-100"
                  }`}
                >
                  {visibleGridItems.map((card) => {
                    const title = cardTitle(card);
                    const place = cardPlace(card);
                    const luxuryPrice = luxuryMode ? formatLuxuryPriceMeta(card) : null;
                    const listingHref = `/listing/${encodeURI(publicListingId(card.id))}`;
                    const candidates = (card.photos?.length ? card.photos : [card.photo]).filter(url => luxuryMode || photoLedLead([url]));
                    const photoIdx = photoIdxById[card.id] ?? 0;
                    const activeSrc = candidates[photoIdx] ?? card.photo;
                    const handlePhotoFail = () => {
                      reportLuxuryPhotoFailure(card.id, activeSrc);
                      if (photoIdx + 1 < candidates.length) {
                        setPhotoIdxById((prev) => ({ ...prev, [card.id]: photoIdx + 1 }));
                      } else {
                        setBrokenCardIds((prev) => ({ ...prev, [card.id]: true }));
                      }
                    };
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
                          className="text-left flex-1 flex flex-col touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2DE2D2]"
                        >
                          <div className="relative w-full bg-[#0A1A27]" style={{ aspectRatio: "4 / 3" }}>
                            <img
                              src={activeSrc}
                              alt={title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={handlePhotoFail}
                              onLoad={(e) => {
                                if (e.currentTarget.naturalWidth < 2 || e.currentTarget.naturalHeight < 2) handlePhotoFail();
                              }}
                              className="w-full h-full object-cover pointer-events-none"
                            />
                            {card.condition && (
                              <span className="absolute top-3 left-3 rounded-full bg-[#040B12]/80 border border-white/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#EAF2F5]">
                                {card.condition === "new" ? "New" : luxuryMode || basePath === "/" ? "Pre-owned" : "Used"}
                              </span>
                            )}
                            {(card.conversionBuilder || card.chassisPlatform) && (
                              <span className="absolute bottom-3 left-3 rounded-full bg-[#040B12]/85 border border-[#D9BD86]/40 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#E7D6B5]">
                                {[card.conversionBuilder, card.chassisPlatform].filter(Boolean).join(" · ")}
                              </span>
                            )}
                          </div>
                          <div className="p-4 flex-1 flex flex-col">
                            <h3 className="font-app-display font-bold text-base text-[#EAF2F5] leading-snug line-clamp-2">
                              {title}
                            </h3>
                            <p className="font-app-mono font-extrabold text-xl text-[#2DE2D2] mt-1.5">
                              {luxuryPrice ? luxuryPrice.primary : formatPrice(card.priceUsd, card.priceOnRequest)}
                            </p>
                            {luxuryPrice?.caption && (
                              <p className="text-[11px] text-[#A3B5C1] mt-0.5 leading-snug">
                                {luxuryPrice.caption}
                              </p>
                            )}
                            <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Known facts">
                              {cardFacts(card, { luxuryMode }).map((fact) => (
                                <li
                                  key={fact}
                                  className="rounded-full bg-[#0A1A27] border border-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#CBD5E1]"
                                >
                                  {fact}
                                </li>
                              ))}
                            </ul>
                            {place && (
                              <p className="mt-auto pt-3 flex items-center gap-1.5 text-xs text-[#A3B5C1]">
                                <MapPin className="w-3.5 h-3.5 text-[#2DE2D2] shrink-0" />
                                <span className="break-words">{place}</span>
                              </p>
                            )}
                          </div>
                        </button>
                        {luxuryMode && card.priceOnRequest && (
                          <div className="px-4 py-2.5 border-t border-[#D9BD86]/20 bg-[#141413] flex items-center justify-between gap-2">
                            <span className="text-[11px] text-[#CFC9BC] leading-tight">
                              Private pricing · reply in 1 business day
                            </span>
                            <button
                              type="button"
                              data-testid="card-request-price"
                              onClick={(e) => {
                                e.stopPropagation();
                                trackLuxuryEvent("luxury_price_request_open", {
                                  surface: "shop_explorer",
                                  unit_id: card.id,
                                  make: card.make,
                                });
                                setPriceRequestCard(card);
                              }}
                              className="shrink-0 rounded-md bg-[#D9BD86] px-3 py-1.5 text-xs font-bold text-[#141413] hover:bg-[#E8D1A5] transition-colors"
                            >
                              Request price
                            </button>
                          </div>
                        )}
                        <div className="px-4 py-2.5 border-t border-white/10 flex items-center justify-between gap-2 bg-[#061019]">
                          <button
                            type="button"
                            onClick={() => handleOpenDetailSheet(card)}
                            data-testid="card-quick-details"
                            className="min-h-11 touch-manipulation text-xs font-bold text-[#2DE2D2] hover:text-[#8FF5EA]"
                          >
                            Quick details &amp; dealer
                          </button>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              data-testid="card-compare"
                              onClick={() => onCompare(card)}
                              className="min-h-11 text-xs font-bold text-[#EAF2F5] hover:text-[#2DE2D2]"
                            >
                              {compareIds.includes(card.id) ? "In compare" : "Compare"}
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

                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {(() => {
                        const pages: Array<number | "ellipsis"> = [];
                        const add = (p: number) => {
                          if (p >= 1 && p <= totalPages && !pages.includes(p)) pages.push(p);
                        };
                        add(1);
                        if (filters.page > 3) pages.push("ellipsis");
                        for (let p = filters.page - 1; p <= filters.page + 1; p++) add(p);
                        if (filters.page < totalPages - 2) {
                          if (pages[pages.length - 1] !== "ellipsis") pages.push("ellipsis");
                        }
                        add(totalPages);
                        return pages.map((entry, idx) =>
                          entry === "ellipsis" ? (
                            <span key={`e-${idx}`} className="px-1.5 text-xs text-[#A3B5C1]" aria-hidden="true">…</span>
                          ) : (
                            <button
                              key={entry}
                              type="button"
                              aria-current={entry === filters.page ? "page" : undefined}
                              onClick={() => goToPage(entry)}
                              className={`min-w-[2.25rem] h-9 rounded-lg px-2 text-xs font-bold transition-colors ${
                                entry === filters.page
                                  ? "bg-[#2DE2D2] text-[#040B12]"
                                  : "border border-white/10 text-[#CBD5E1] hover:border-[#2DE2D2]/60"
                              }`}
                            >
                              {entry}
                            </button>
                          ),
                        );
                      })()}
                      <span className="ml-2 font-app-mono text-xs text-[#A3B5C1] sr-only sm:not-sr-only" data-testid="page-indicator">
                        Page <strong className="text-[#EAF2F5]">{filters.page.toLocaleString("en-US")}</strong> of{" "}
                        {totalPages.toLocaleString("en-US")}
                      </span>
                    </div>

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
                {swipeError} <button type="button" className="underline" onClick={() => deck?.current || deckSig !== sig ? retry(n => n+1) : void handleContinueSwiping()}>Try again</button>
              </div>
            )}

            {swipeLoading && (!deck || deckSig !== sig) && (
              <div className="rounded-3xl bg-[#07131D] border border-white/10 p-10 text-center">
                <p className="text-sm text-[#A3B5C1]">Loading swipe deck...</p>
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
                  luxuryMode={luxuryMode}
                  onSwipe={handleSwipe}
                  onDetails={() => handleOpenDetailSheet(deck.current!)}
                  onPhotoCandidateError={
                    luxuryMode
                      ? (unitId, url) => reportLuxuryPhotoFailure(unitId, url)
                      : undefined
                  }
                  onPhotoError={() => {
                    setDeck(skipBroken(deck));
                    setSwipeTotal((n) => Math.max(0, n - 1));
                  }}
                />

                <div className="mt-4 flex items-center justify-between text-xs text-[#A3B5C1] px-1">
                  <span>Use ← Pass · → Like</span>
                  <div className="flex items-center gap-3">
                    <button type="button" data-testid="swipe-compare" onClick={() => onCompare(deck.current!)} className="font-semibold text-[#EAF2F5] hover:text-[#2DE2D2]">
                      {compareIds.includes(deck.current.id) ? "In compare" : "Compare"}
                    </button>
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
                    {deck.liked.slice(0, 12).map((c) => {
                      const lp = luxuryMode ? formatLuxuryPriceMeta(c) : null;
                      return (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => handleOpenDetailSheet(c)}
                            className="w-full flex gap-3 text-left rounded-2xl bg-[#0A1A27] border border-white/10 p-2.5 hover:border-[#2DE2D2]/60"
                          >
                            <img src={c.photo} alt={cardTitle(c)} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-24 h-16 rounded-xl object-cover shrink-0" />
                            <span className="flex flex-col justify-center min-w-0">
                              <span className="font-bold text-sm text-[#EAF2F5] truncate">{cardTitle(c)}</span>
                              <span className="font-app-mono text-sm font-bold text-[#2DE2D2]">{lp ? lp.primary : formatPrice(c.priceUsd, c.priceOnRequest)}</span>
                              {cardPlace(c) && <span className="text-xs text-[#A3B5C1] truncate">{cardPlace(c)}</span>}
                            </span>
                          </button>
                        </li>
                      );
                    })}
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

      {saveNote && <p className="mt-4 text-sm text-[#8FF5EA]" data-testid="save-search-note">{saveNote}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        {clerkSignInConfigured() && (
          <button type="button" data-testid="save-search" onClick={onSaveSearch} className="rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-[#EAF2F5] hover:border-[#2DE2D2]">
            Save this search
          </button>
        )}
        {compareIds.length > 0 && (
          <Link href="/compare" data-testid="open-compare" className="rounded-xl bg-[#2DE2D2] px-4 py-2 text-sm font-bold text-[#040B12]">
            Compare {compareIds.length}
          </Link>
        )}
      </div>

      {detail && <DetailSheet card={detail} onClose={() => setDetail(null)} luxuryMode={luxuryMode} />}
      {luxuryMode && <LuxuryPriceRequestModal card={priceRequestCard} onClose={() => setPriceRequestCard(null)} />}
    </section>
  );
}



