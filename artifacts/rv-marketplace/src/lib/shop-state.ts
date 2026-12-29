import { NATIONWIDE_RADIUS_MILES, RV_TYPE_LABELS, type RvType } from "./swipe-deck";

export type ShopView = "grid" | "swipe";
export type ShopCondition = "" | "new" | "used";
export type ShopSort =
  | "best_match"
  | "priced_first"
  | "price_asc"
  | "price_desc"
  | "newest"
  | "length_asc"
  | "length_desc";

export const SHOP_PAGE_SIZE = 24;

export const SHOP_SORT_OPTIONS: ReadonlyArray<{ value: ShopSort; label: string }> = [
  { value: "best_match", label: "Best match" },
  { value: "priced_first", label: "Price disclosed first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "newest", label: "Newest year" },
  { value: "length_asc", label: "Length: shortest" },
  { value: "length_desc", label: "Length: longest" },
];

const VALID_TYPES = new Set<string>(Object.keys(RV_TYPE_LABELS));
const VALID_SORTS = new Set<string>(SHOP_SORT_OPTIONS.map((o) => o.value));

export interface ShopFilters {
  view: ShopView;
  rvType: RvType | "motorhome" | "";
  fuel?: "gas" | "diesel" | "";
  condition: ShopCondition;
  priceMinUsd: number | null;
  priceMaxUsd: number | null;
  priceDisclosed: boolean;
  lengthMinFt: number | null;
  lengthMaxFt: number | null;
  sleepsMin: number | null;
  place: string;
  zip: string;
  radiusMiles: number | null;
  sort: ShopSort;
  q: string;
  page: number;
  make: string;
  series: string;
  yearMin: number | null;
  yearMax: number | null;
  slides?: number | null;
  chassis?: string;
}

export function defaultShopFilters(defaultView: ShopView = "grid"): ShopFilters {
  return {
    view: defaultView,
    rvType: "",
    fuel: "",
    condition: "",
    priceMinUsd: null,
    priceMaxUsd: null,
    priceDisclosed: false,
    lengthMinFt: null,
    lengthMaxFt: null,
    sleepsMin: null,
    place: "",
    zip: "",
    radiusMiles: null,
    sort: "best_match",
    q: "",
    page: 1,
    make: "",
    series: "",
    yearMin: null,
    yearMax: null,
    slides: null,
    chassis: "",
  };
}

function parseYear(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1980 && n <= 2035 ? n : null;
}

function parseMoney(raw: string | null, maxPrice = 2_000_000): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1000 && n <= maxPrice ? n : null;
}

function parseFeet(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 8 && n <= 60 ? n : null;
}

function parseSleeps(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
}

function parseSlides(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 6 ? n : null;
}

function parseMiles(raw: string | null): number | null {
  if (!raw) return null;
  if (/^(?:any|nationwide)$/i.test(raw)) return NATIONWIDE_RADIUS_MILES;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 5 ? Math.min(n, NATIONWIDE_RADIUS_MILES) : null;
}

function parsePage(raw: string | null): number {
  if (!raw) return 1;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
}

/** Parse URL search params into a clean ShopFilters state. Unknown or invalid values are ignored safely. */
export function parseShopSearch(
  search: string,
  defaultView: ShopView = "grid",
  opts: { luxuryMode?: boolean } = {},
): ShopFilters {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const out = defaultShopFilters(defaultView);
  const maxPrice = opts.luxuryMode ? 10_000_000 : 2_000_000;

  const view = params.get("view");
  if (view === "grid" || view === "swipe") out.view = view;

  const rvType = (params.get("type") ?? params.get("rvType") ?? "").trim();
  if (VALID_TYPES.has(rvType)) out.rvType = rvType as RvType;

  if (rvType === "motorhome") out.rvType = "motorhome";
  const fuel = params.get("fuel");
  if (fuel === "gas" || fuel === "diesel") out.fuel = fuel;

  const cond = (params.get("condition") ?? "").trim().toLowerCase();
  if (cond === "new" || cond === "used") out.condition = cond;

  out.priceMinUsd = parseMoney(params.get("price_min") ?? params.get("minPrice"), maxPrice);
  out.priceMaxUsd = parseMoney(params.get("price_max") ?? params.get("maxPrice"), maxPrice);
  if (out.priceMinUsd != null && out.priceMaxUsd != null && out.priceMinUsd > out.priceMaxUsd) {
    out.priceMinUsd = null;
    out.priceMaxUsd = null;
  }

  const pd = (params.get("price_disclosed") ?? params.get("priceDisclosed") ?? "").trim().toLowerCase();
  out.priceDisclosed = pd === "1" || pd === "true";

  out.lengthMinFt = parseFeet(params.get("length_min") ?? params.get("minLength"));
  out.lengthMaxFt = parseFeet(params.get("length_max") ?? params.get("maxLength"));
  if (out.lengthMinFt != null && out.lengthMaxFt != null && out.lengthMinFt > out.lengthMaxFt) {
    out.lengthMinFt = null;
    out.lengthMaxFt = null;
  }

  out.sleepsMin = parseSleeps(params.get("sleeps_min") ?? params.get("minSleeps"));
  out.slides = parseSlides(params.get("slides"));
  const chassis = (params.get("chassis") ?? "").trim().slice(0, 40);
  if (chassis) out.chassis = chassis;

  const zip = (params.get("zip") ?? "").trim();
  if (/^\d{5}$/.test(zip)) out.zip = zip;

  const place = (params.get("place") ?? "").trim();
  if (!out.zip && place.length >= 2 && place.length <= 80 && /^[A-Za-z0-9 .,'-]+$/.test(place)) {
    out.place = place;
  }

  out.radiusMiles = parseMiles(params.get("radius_miles") ?? params.get("radiusMiles"));

  const sort = (params.get("sort") ?? "").trim();
  if (VALID_SORTS.has(sort)) out.sort = sort as ShopSort;

  const q = (params.get("q") ?? params.get("search") ?? "").trim().slice(0, 120);
  if (q && !(out.rvType === "motorhome" && /^im$/i.test(q))) out.q = q;

  const make = (params.get("make") ?? "").trim().slice(0, 160);
  if (make) out.make = make;

  const series = (params.get("series") ?? params.get("model") ?? "").trim().slice(0, 60);
  if (series) out.series = series;

  out.yearMin = parseYear(params.get("year_min") ?? params.get("minYear"));
  out.yearMax = parseYear(params.get("year_max") ?? params.get("maxYear"));
  if (out.yearMin != null && out.yearMax != null && out.yearMin > out.yearMax) {
    out.yearMin = null;
    out.yearMax = null;
  }

  out.page = parsePage(params.get("page"));
  return out;
}

/** Serialize ShopFilters back to a canonical URL query string (leading "?" or empty string). */
export function serializeShopSearch(state: ShopFilters, defaultView: ShopView = "grid"): string {
  const p = new URLSearchParams();
  if (state.view !== defaultView) p.set("view", state.view);
  if (state.rvType) p.set("type", state.rvType);
  if (state.fuel) p.set("fuel", state.fuel);
  if (state.condition) p.set("condition", state.condition);
  if (state.priceMinUsd != null) p.set("price_min", String(state.priceMinUsd));
  if (state.priceMaxUsd != null) p.set("price_max", String(state.priceMaxUsd));
  if (state.priceDisclosed) p.set("price_disclosed", "1");
  if (state.lengthMinFt != null) p.set("length_min", String(state.lengthMinFt));
  if (state.lengthMaxFt != null) p.set("length_max", String(state.lengthMaxFt));
  if (state.sleepsMin != null) p.set("sleeps_min", String(state.sleepsMin));
  if (state.slides != null) p.set("slides", String(state.slides));
  if (state.chassis?.trim()) p.set("chassis", state.chassis.trim().slice(0, 40));
  if (state.zip) p.set("zip", state.zip);
  else if (state.place) p.set("place", state.place);
  if ((state.zip || state.place) && state.radiusMiles != null) {
    p.set("radius_miles", state.radiusMiles >= NATIONWIDE_RADIUS_MILES ? "nationwide" : String(state.radiusMiles));
  }
  if (state.sort !== "best_match") p.set("sort", state.sort);
  if (state.q.trim()) p.set("q", state.q.trim().slice(0, 120));
  if (state.make.trim()) p.set("make", state.make.trim().slice(0, 160));
  if (state.series.trim()) p.set("series", state.series.trim().slice(0, 60));
  if (state.yearMin != null) p.set("year_min", String(state.yearMin));
  if (state.yearMax != null) p.set("year_max", String(state.yearMax));
  if (state.page > 1) p.set("page", String(state.page));
  const str = p.toString();
  return str ? `?${str}` : "";
}

const ATTRIBUTION_PARAM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

/** Preserve campaign UTM parameters from currentSearch into nextSearch when not already set. */
export function preserveAttributionParams(nextSearch: string, currentSearch: string): string {
  const next = new URLSearchParams(nextSearch.startsWith("?") ? nextSearch.slice(1) : nextSearch);
  const current = new URLSearchParams(currentSearch.startsWith("?") ? currentSearch.slice(1) : currentSearch);
  for (const key of ATTRIBUTION_PARAM_KEYS) {
    if (next.has(key)) continue;
    const raw = current.get(key)?.trim();
    if (raw) next.set(key, raw.slice(0, 80));
  }
  const str = next.toString();
  return str ? `?${str}` : "";
}

/** Build the public, anonymous query string for GET /api/swipe/catalog. Never includes personal state. */
export function catalogQueryString(
  state: ShopFilters,
  offset: number,
  limit: number,
  opts: { luxuryMode?: boolean } = {},
): string {
  const p = new URLSearchParams();
  if (opts.luxuryMode) p.set("luxury", "1");
  if (state.rvType === "motorhome") p.set("motorhomes", "1");
  if (state.rvType) p.set("type", state.rvType === "motorhome" ? "class_a,class_b,class_c" : state.rvType);
  if (state.fuel) p.set("fuel", state.fuel);
  if (state.condition) p.set("condition", state.condition);
  if (state.priceMinUsd != null) p.set("price_min", String(state.priceMinUsd));
  if (state.priceMaxUsd != null) p.set("price_max", String(state.priceMaxUsd));
  if (opts.luxuryMode && state.priceDisclosed) p.set("price_disclosed", "1");
  if (state.lengthMinFt != null) p.set("length_min", String(state.lengthMinFt));
  if (state.lengthMaxFt != null) p.set("length_max", String(state.lengthMaxFt));
  if (state.sleepsMin != null) p.set("sleeps_min", String(state.sleepsMin));
  if (state.slides != null) p.set("slides", String(state.slides));
  if (state.chassis?.trim()) p.set("chassis", state.chassis.trim().slice(0, 40));
  if (state.zip) p.set("zip", state.zip);
  else if (state.place) p.set("place", state.place);
  if ((state.zip || state.place) && state.radiusMiles != null) {
    p.set("radius_miles", String(state.radiusMiles));
  }
  if (state.sort !== "best_match") p.set("sort", state.sort);
  if (state.q.trim()) p.set("q", state.q.trim().slice(0, 120));
  if (state.make.trim()) p.set("make", state.make.trim().slice(0, 160));
  if (state.series.trim()) p.set("model", state.series.trim().slice(0, 60));
  if (state.yearMin != null) p.set("year_min", String(state.yearMin));
  if (state.yearMax != null) p.set("year_max", String(state.yearMax));
  p.set("offset", String(Math.max(0, Math.floor(offset))));
  p.set("limit", String(Math.max(1, Math.floor(limit))));
  return p.toString();
}

/** Canonical filter key (ignoring view and page) used to namespace personal scroll & swipe progress. */
export function filterSignature(state: ShopFilters): string {
  return JSON.stringify([
    state.rvType,
    state.fuel || "",
    state.condition,
    state.priceMinUsd,
    state.priceMaxUsd,
    state.priceDisclosed ? 1 : 0,
    state.lengthMinFt,
    state.lengthMaxFt,
    state.sleepsMin,
    state.slides ?? null,
    (state.chassis ?? "").trim().toLowerCase(),
    state.zip || state.place.toLowerCase(),
    state.zip || state.place ? state.radiusMiles : null,
    state.sort,
    state.q.trim().toLowerCase(),
    state.make.trim().toLowerCase(),
    state.series.trim().toLowerCase(),
    state.yearMin,
    state.yearMax,
  ]);
}

export function hasActiveFilters(state: ShopFilters): boolean {
  return Boolean(
    state.rvType ||
      state.fuel ||
      state.condition ||
      state.priceMinUsd != null ||
      state.priceMaxUsd != null ||
      state.priceDisclosed ||
      state.lengthMinFt != null ||
      state.lengthMaxFt != null ||
      state.sleepsMin != null ||
      state.slides != null ||
      state.chassis?.trim() ||
      state.zip ||
      state.place ||
      state.q.trim() ||
      state.series.trim() ||
      state.yearMin != null ||
      state.yearMax != null ||
      state.sort !== "best_match",
  );
}

// ── Client-only personal place persistence (sessionStorage; never sent to shared caches) ──

type SimpleStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultSessionStorage(): SimpleStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

const SCROLL_PREFIX = "matchrv_shop_scroll_v1:";
const SWIPE_POS_PREFIX = "matchrv_shop_swipe_pos_v1:";

export interface SwipeCursorState {
  shownIds: string[];
  currentId: string | null;
  roundLimit: number;
  catalogOffset: number;
}

export function saveShopScroll(
  basePath: string,
  sig: string,
  view: ShopView,
  page: number,
  y: number,
  storage: SimpleStorage | null = defaultSessionStorage(),
): void {
  if (!storage || !Number.isFinite(y) || y < 0) return;
  try {
    storage.setItem(
      `${SCROLL_PREFIX}${basePath}:${view}`,
      JSON.stringify({ sig, view, page, y: Math.round(y) }),
    );
  } catch {
    /* private mode or quota exceeded */
  }
}

export function loadShopScroll(
  basePath: string,
  sig: string,
  view: ShopView,
  page: number,
  storage: SimpleStorage | null = defaultSessionStorage(),
): number | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${SCROLL_PREFIX}${basePath}:${view}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { sig?: string; view?: string; page?: number; y?: number };
    if (
      parsed &&
      parsed.sig === sig &&
      parsed.view === view &&
      parsed.page === page &&
      typeof parsed.y === "number" &&
      Number.isFinite(parsed.y) &&
      parsed.y >= 0
    ) {
      return parsed.y;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearShopScroll(
  basePath: string,
  storage: SimpleStorage | null = defaultSessionStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(`${SCROLL_PREFIX}${basePath}:grid`);
    storage.removeItem(`${SCROLL_PREFIX}${basePath}:swipe`);
  } catch {
    /* ignore */
  }
}

export function saveSwipeCursor(
  basePath: string,
  sig: string,
  cursor: SwipeCursorState,
  storage: SimpleStorage | null = defaultSessionStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      `${SWIPE_POS_PREFIX}${basePath}`,
      JSON.stringify({
        sig,
        shownIds: cursor.shownIds.slice(-1000),
        currentId: cursor.currentId,
        roundLimit: cursor.roundLimit,
        catalogOffset: cursor.catalogOffset,
      }),
    );
  } catch {
    /* ignore */
  }
}

export function loadSwipeCursor(
  basePath: string,
  sig: string,
  storage: SimpleStorage | null = defaultSessionStorage(),
): SwipeCursorState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${SWIPE_POS_PREFIX}${basePath}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      sig?: string;
      shownIds?: unknown;
      currentId?: unknown;
      roundLimit?: unknown;
      catalogOffset?: unknown;
    };
    if (
      parsed &&
      parsed.sig === sig &&
      Array.isArray(parsed.shownIds) &&
      typeof parsed.roundLimit === "number" &&
      typeof parsed.catalogOffset === "number"
    ) {
      return {
        shownIds: parsed.shownIds.filter((id): id is string => typeof id === "string"),
        currentId: typeof parsed.currentId === "string" ? parsed.currentId : null,
        roundLimit: parsed.roundLimit,
        catalogOffset: Math.max(0, parsed.catalogOffset),
      };
    }
    return null;
  } catch {
    return null;
  }
}
