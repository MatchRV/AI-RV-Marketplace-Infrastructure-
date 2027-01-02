import { rotateDealers } from "./dealer-mix";
import { isCargoListing } from "../services/mcp-inventory-quality";
/**
 * Shopping hub pages: /rvs/{state}, /rvs/{state}/{type},
 * /rvs/{state}/{type}/under-{price}, brand hubs /rvs/{state}/brand/{brand}
 * and /rvs/{state}/{type}/brand/{brand}, and dealer-city hubs
 * /rvs/{state}/city/{city}.
 *
 * These answer the searches buyers actually type ("travel trailers for sale
 * in Washington under $40,000"), which no single unit page can rank for.
 * They also give every indexable unit an internal link from a crawlable page,
 * instead of only a sitemap entry.
 *
 * Server-rendered, standalone HTML (no SPA shell), built only from the
 * inventory snapshot. A hub exists when it lists at least MIN_HUB_UNITS
 * indexable units. Hubs below MIN_INDEXABLE_HUB_UNITS stay reachable but
 * carry noindex,follow and stay out of the sitemap.
 */
import { discoveryHeader, brandFromTitle, canonicalBrand, type CanonicalUnit } from "@workspace/agent-core";
import { presentPhotoLedLead } from "../services/listing-photo-present";
import { perSnapshot } from "../services/agent-inventory";
import {
  RV_TYPE_LABEL,
  advertisablePrice,
  dealerDisplayName,
  isIndexableUnit,
  unitLocation,
  unitUrl,
} from "./unit-insights";

const SITE = "https://matchrv.com";
export const MIN_HUB_UNITS = 1;
/** Hubs with fewer live units than this are noindex,follow and omitted from the sitemap. */
export const MIN_INDEXABLE_HUB_UNITS = 12;
/** Units listed on one hub page. */
export const HUB_PAGE_UNITS = 60;
export const PRICE_CAPS = [15_000, 20_000, 25_000, 30_000, 40_000, 50_000, 75_000, 100_000] as const;

export const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee",
  TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

export const TYPE_SLUG: Record<string, string> = {
  travel_trailer: "travel-trailers",
  fifth_wheel: "fifth-wheels",
  toy_hauler: "toy-haulers",
  class_a: "class-a-motorhomes",
  class_b: "class-b-camper-vans",
  class_c: "class-c-motorhomes",
  truck_camper: "truck-campers",
  popup_camper: "pop-up-campers",
};
const TYPE_PLURAL: Record<string, string> = {
  travel_trailer: "Travel Trailers",
  fifth_wheel: "Fifth Wheels",
  toy_hauler: "Toy Haulers",
  class_a: "Class A Motorhomes",
  class_b: "Class B Camper Vans",
  class_c: "Class C Motorhomes",
  truck_camper: "Truck Campers",
  popup_camper: "Pop-Up Campers",
};

/** "class c motorhomes" reads wrong; keep the class letter capitalised in running text. */
const typeLower = (t: string) => TYPE_PLURAL[t].toLowerCase().replace(/^class ([abc])/, (_, c: string) => `Class ${c.toUpperCase()}`);
/** "Alliance RV" + "RVs" → "Alliance RVs", not "Alliance RV RVs". */
const brandRvs = (brand: string) => (/RV$/i.test(brand) ? `${brand}s` : `${brand} RVs`);

const stateSlug = (code: string) => US_STATES[code]!.toLowerCase().replace(/\s+/g, "-");
const SLUG_TO_STATE = new Map(Object.keys(US_STATES).map((c) => [stateSlug(c), c]));
const SLUG_TO_TYPE = new Map(Object.entries(TYPE_SLUG).map(([t, s]) => [s, t]));

export interface HubRef { url: string; label: string }

/**
 * One hub. `brand` and `city` are slugs; their display names come from the
 * snapshot (see names()). A key has at most one of cap / brand / city.
 */
interface HubKey { state: string; type: string | null; cap: number | null; brand?: string | null; city?: string | null }

export const slugify = (s: string) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export function hubPath(k: HubKey): string {
  let p = `/rvs/${stateSlug(k.state)}`;
  if (k.city) return `${p}/city/${k.city}`;
  if (k.type) p += `/${TYPE_SLUG[k.type]}`;
  if (k.brand) return `${p}/brand/${k.brand}`;
  if (k.type && k.cap) p += `/under-${k.cap}`;
  return p;
}

export function hubLabel(k: HubKey): string {
  const n = names();
  if (k.city) return `RVs for Sale in ${n.city.get(`${k.state}|${k.city}`) ?? k.city}, ${k.state}`;
  const brand = k.brand ? n.brand.get(k.brand) ?? k.brand : null;
  const what = k.type ? `${brand ? `${brand} ` : ""}${TYPE_PLURAL[k.type]}` : brand ? brandRvs(brand) : "RVs";
  return `${what} for Sale in ${US_STATES[k.state]}${k.cap ? ` Under $${k.cap.toLocaleString("en-US")}` : ""}`;
}

const keyStr = (k: HubKey) => `${k.state}|${k.type ?? ""}|${k.cap ?? ""}|${k.brand ?? ""}|${k.city ?? ""}`;
const parseKeyStr = (s: string): HubKey => {
  const [state, type, cap, brand, city] = s.split("|");
  return { state, type: type || null, cap: cap ? Number(cap) : null, brand: brand || null, city: city || null };
};

/** Canonical brand of a unit (title first, then the make field); null when it is not a known brand. */
export function unitBrand(u: CanonicalUnit): string | null {
  return brandFromTitle(u.title ?? "") ?? canonicalBrand(u.make);
}

interface HubIndex {
  hubs: Map<string, CanonicalUnit[]>;
  /** brand slug → brand name; "STATE|city slug" → city as dealers write it. */
  names: { brand: Map<string, string>; city: Map<string, string> };
}

/** Hub membership and the rendered-page cache, built once per loaded snapshot. */
const hubState = perSnapshot((inv) => ({ ...buildHubs(inv.units), html: new Map<string, string>() }));

function names(): HubIndex["names"] {
  return hubState().names;
}

function hubs(): Map<string, CanonicalUnit[]> {
  return hubState().hubs;
}

/** Build the hub index for the current snapshot now (startup and snapshot reload warm it off the request path). */
export function warmHubs(): number {
  return hubState().hubs.size;
}

function buildHubs(units: CanonicalUnit[]): HubIndex {
  const map = new Map<string, CanonicalUnit[]>();
  const brandNames = new Map<string, string>();
  // City spellings per slug, so the label uses the spelling most dealers use.
  const citySpellings = new Map<string, Map<string, number>>();
  const add = (k: HubKey, u: CanonicalUnit) => {
    const s = keyStr(k);
    let a = map.get(s);
    if (!a) map.set(s, (a = []));
    a.push(u);
  };
  for (const u of units) {
    const state = (u.dealer.state ?? "").toUpperCase();
    if (!US_STATES[state] || !TYPE_SLUG[u.rvType]) continue;
    if (isCargoListing(u) || !isIndexableUnit(u)) continue;
    add({ state, type: null, cap: null }, u);
    add({ state, type: u.rvType, cap: null }, u);
    const price = advertisablePrice(u);
    if (price != null) for (const cap of PRICE_CAPS) if (price <= cap) add({ state, type: u.rvType, cap }, u);
    const brandName = unitBrand(u);
    const brand = brandName ? slugify(brandName) : "";
    if (brand) {
      brandNames.set(brand, brandName!);
      add({ state, type: null, cap: null, brand }, u);
      add({ state, type: u.rvType, cap: null, brand }, u);
    }
    const cityRaw = (u.dealer.city ?? "").trim().replace(/\s+/g, " ");
    const city = cityRaw ? slugify(cityRaw) : "";
    if (city) {
      const ck = `${state}|${city}`;
      let sp = citySpellings.get(ck);
      if (!sp) citySpellings.set(ck, (sp = new Map()));
      sp.set(cityRaw, (sp.get(cityRaw) ?? 0) + 1);
      add({ state, type: null, cap: null, city }, u);
    }
  }
  for (const [k, list] of map) {
    if (list.length < MIN_HUB_UNITS) map.delete(k);
    else {
      list.sort((a, b) => (b.provenance.lastSeenAt ?? "").localeCompare(a.provenance.lastSeenAt ?? "") || (advertisablePrice(a) ?? 9e9) - (advertisablePrice(b) ?? 9e9));
      if (k === keyStr({ state: "WA", type: null, cap: null })) map.set(k, rotateDealers(list));
    }
  }
  const cityNames = new Map<string, string>();
  for (const [ck, sp] of citySpellings) {
    // Prefer the most common spelling; among ties, one that is not all caps.
    const best = [...sp.entries()].sort((a, b) => b[1] - a[1] || Number(a[0] === a[0].toUpperCase()) - Number(b[0] === b[0].toUpperCase()))[0][0];
    cityNames.set(ck, best === best.toUpperCase() ? best.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : best);
  }
  return { hubs: map, names: { brand: brandNames, city: cityNames } };
}

export function resetHubCache(): void {
  hubState.reset();
}

/** True when a state/type/price/brand/city hub currently exists for this path. */
export function hubExists(path: string): boolean {
  const k = parseHubPath(path);
  return !!(k && hubs().has(keyStr(k)));
}

export function hubForUnit(unit: CanonicalUnit): HubRef | null {
  const state = (unit.dealer.state ?? "").toUpperCase();
  if (!US_STATES[state] || !TYPE_SLUG[unit.rvType]) return null;
  const k: HubKey = { state, type: unit.rvType, cap: null };
  if (!hubs().has(keyStr(k))) return null;
  return { url: `${SITE}${hubPath(k)}`, label: hubLabel(k) };
}

/** Every state/type/price/brand/city hub URL that currently exists. */
export function listHubUrls(): string[] {
  const out: string[] = [];
  for (const s of hubs().keys()) out.push(`${SITE}${hubPath(parseKeyStr(s))}`);
  return out.sort();
}

export function isIndexableHubCount(unitCount: number): boolean {
  return unitCount >= MIN_INDEXABLE_HUB_UNITS;
}

/** Hub URLs with enough live units to index. Thin hubs stay out of the sitemap. */
export function listIndexableHubUrls(): string[] {
  const out: string[] = [];
  for (const [s, units] of hubs()) {
    if (isIndexableHubCount(units.length)) out.push(`${SITE}${hubPath(parseKeyStr(s))}`);
  }
  return out.sort();
}

export function hubIndexStats(): { total: number; indexed: number; noindexed: number } {
  let indexed = 0;
  let noindexed = 0;
  for (const units of hubs().values()) {
    if (isIndexableHubCount(units.length)) indexed += 1;
    else noindexed += 1;
  }
  return { total: indexed + noindexed, indexed, noindexed };
}

export interface StateHubSummary {
  code: string;
  name: string;
  slug: string;
  url: string;
  units: number;
  dealers: number;
  medianPrice: number | null;
  typeHubs: Array<{ type: string; label: string; url: string; units: number }>;
  budgetHubs: Array<{ type: string; cap: number; url: string; units: number }>;
}

/** Active state hubs from the loaded snapshot, sorted by listing count descending. */
export function listStateHubs(rvType?: string): StateHubSummary[] {
  const all = hubs();
  const states: StateHubSummary[] = [];
  for (const [code, name] of Object.entries(US_STATES)) {
    const baseUnits = all.get(keyStr({ state: code, type: null, cap: null }));
    if (!baseUnits || baseUnits.length === 0) continue;

    if (rvType) {
      const typed = all.get(keyStr({ state: code, type: rvType, cap: null }));
      if (!typed || typed.length === 0) continue;
      const prices = typed.map(advertisablePrice).filter((p): p is number => p != null).sort((a, b) => a - b);
      const budgetHubs: StateHubSummary["budgetHubs"] = [];
      for (const cap of PRICE_CAPS) {
        const capped = all.get(keyStr({ state: code, type: rvType, cap }));
        if (capped && capped.length > 0) {
          budgetHubs.push({ type: rvType, cap, url: hubPath({ state: code, type: rvType, cap }), units: capped.length });
        }
      }
      states.push({
        code,
        name,
        slug: stateSlug(code),
        url: hubPath({ state: code, type: rvType, cap: null }),
        units: typed.length,
        dealers: new Set(typed.map((u) => u.dealer.id)).size,
        medianPrice: prices.length >= 5 ? pct(prices, 0.5) : null,
        typeHubs: [],
        budgetHubs,
      });
      continue;
    }

    const prices = baseUnits.map(advertisablePrice).filter((p): p is number => p != null).sort((a, b) => a - b);
    const typeHubs: StateHubSummary["typeHubs"] = [];
    for (const t of Object.keys(TYPE_SLUG)) {
      const list = all.get(keyStr({ state: code, type: t, cap: null }));
      if (list && list.length > 0) {
        typeHubs.push({ type: t, label: TYPE_PLURAL[t], url: hubPath({ state: code, type: t, cap: null }), units: list.length });
      }
    }
    typeHubs.sort((a, b) => b.units - a.units);
    states.push({
      code,
      name,
      slug: stateSlug(code),
      url: hubPath({ state: code, type: null, cap: null }),
      units: baseUnits.length,
      dealers: new Set(baseUnits.map((u) => u.dealer.id)).size,
      medianPrice: prices.length >= 5 ? pct(prices, 0.5) : null,
      typeHubs,
      budgetHubs: [],
    });
  }
  return states.sort((a, b) => b.units - a.units || a.name.localeCompare(b.name));
}

/** Parse a /rvs/... path. Returns null for anything that is not a known hub shape. */
export function parseHubPath(path: string): HubKey | null {
  const m = /^\/rvs\/([a-z-]+)(?:\/(brand|city)\/([a-z0-9-]+)|\/([a-z-]+)(?:\/under-(\d+)|\/brand\/([a-z0-9-]+))?)?\/?$/.exec(path);
  if (!m) return null;
  const state = SLUG_TO_STATE.get(m[1]);
  if (!state) return null;
  if (m[2] === "city") return { state, type: null, cap: null, city: m[3] };
  if (m[2] === "brand") return { state, type: null, cap: null, brand: m[3] };
  const type = m[4] ? SLUG_TO_TYPE.get(m[4]) ?? undefined : null;
  if (type === undefined) return null;
  const cap = m[5] ? Number(m[5]) : null;
  if (cap != null && (!type || !(PRICE_CAPS as readonly number[]).includes(cap))) return null;
  return m[6] ? { state, type, cap, brand: m[6] } : { state, type, cap };
}

// ── rendering ───────────────────────────────────────────────────────────────

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const jsonLd = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
function clipHubMeta(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const stop = cut.lastIndexOf(" ");
  return `${(stop > 80 ? cut.slice(0, stop) : cut).trimEnd()}…`;
}

function pct(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))];
}

export const HUB_CSS = `
:root{--ink950:#040B12;--ink900:#07131D;--ink800:#0E2231;--aqua:#2DE2D2;--aqua-deep:#086A63;--ink:#16202A;--muted:#4B5B6B;--line:#DCE4EC;--bg:#F4F7FA}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:var(--ink);background:var(--bg)}
header{background:var(--ink950);border-bottom:1px solid rgba(255,255,255,.12)}header .wrap{display:flex;align-items:center;flex-wrap:wrap;gap:16px;padding:16px}header a{color:#EAF2F5;text-decoration:none;font-weight:700}header .brand{font-size:1.15rem;letter-spacing:-.02em}header .brand span{color:var(--aqua)}header nav{margin-left:auto;display:flex;flex-wrap:wrap;gap:16px}header nav a{color:#A3B5C1;font-weight:500;font-size:.94rem}header nav a:hover{color:var(--aqua)}
.wrap{max-width:1100px;margin:0 auto;padding:0 16px}main{padding:28px 0 56px}
h1{font-size:2rem;line-height:1.18;margin:8px 0 10px;letter-spacing:-.02em}h2{font-size:1.35rem;margin:36px 0 12px}
a{color:var(--aqua-deep)}.crumbs{font-size:.9rem;color:var(--muted)}.crumbs a{color:var(--muted)}
.lead{color:var(--muted);margin:0 0 18px;max-width:74ch}.stats{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0}
.stat{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 16px;min-width:150px}.stat b{display:block;font-size:1.25rem;color:var(--ink950)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px;padding:0;list-style:none}
.card{background:#fff;border:1px solid var(--line);border-radius:12px;overflow:hidden;transition:border-color .15s}.card:hover{border-color:var(--aqua-deep)}.card a{text-decoration:none;color:inherit;display:block}
.card img{width:100%;aspect-ratio:4/3;object-fit:cover;background:#e9edf2;display:block}.card .body{padding:12px 14px}
.card .t{font-weight:600;color:var(--ink)}.card .p{color:var(--aqua-deep);font-weight:700}.card .m{color:var(--muted);font-size:.88rem}
.state-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:8px}.state-card h3{margin:0;font-size:1.08rem}.state-card h3 a{color:var(--ink950);text-decoration:none}.state-card h3 a:hover{color:var(--aqua-deep)}.state-meta{color:var(--muted);font-size:.88rem;margin:0}
.pager{margin:22px 0;display:flex;gap:16px;align-items:center}h1 small{font-size:.9rem;color:var(--muted);font-weight:400}
.links{display:flex;flex-wrap:wrap;gap:8px;padding:0;list-style:none}.links a{display:inline-block;background:#fff;border:1px solid var(--line);border-radius:999px;padding:5px 13px;text-decoration:none;font-size:.9rem;font-weight:500}.links a:hover{border-color:var(--aqua-deep)}
.links--sm a{font-size:.8rem;padding:3px 10px}
footer{background:var(--ink950);color:#A3B5C1;padding:24px 0;font-size:.9rem}footer a{color:#A3B5C1;text-decoration:none}footer a:hover{color:var(--aqua)}
`;

const CANONICAL_TYPE_PAGES: Array<{ type: string; label: string; href: string }> = [
  { type: "travel_trailer", label: "Travel Trailers for Sale", href: "/travel-trailers-for-sale" },
  { type: "fifth_wheel", label: "Fifth Wheels for Sale", href: "/fifth-wheels-for-sale" },
  { type: "class_a", label: "Class A Motorhomes for Sale", href: "/class-a-rvs-for-sale" },
  { type: "class_b", label: "Class B Camper Vans for Sale", href: "/class-b-rvs-for-sale" },
  { type: "class_c", label: "Class C Motorhomes for Sale", href: "/class-c-rvs-for-sale" },
  { type: "toy_hauler", label: "Toy Haulers for Sale", href: "/toy-haulers-for-sale" },
];

/** Server-rendered national /rvs state & category directory. */
export function renderHubDirectory(): string | null {
  const state = hubState();
  const cacheKey = "__directory__";
  const hit = state.html.get(cacheKey);
  if (hit) return hit;

  const states = listStateHubs();
  if (states.length === 0) return null;

  const totalDealers = states.reduce((sum, s) => sum + s.dealers, 0);
  const url = `${SITE}/rvs`;
  const title = "RVs for Sale by State — Nationwide Dealer Inventory Directory";
  const description = `Browse over 150,000 RVs for sale across ${states.length} US states on MatchRV. Compare travel trailers, fifth wheels, motorhomes, median prices, and local dealerships.`;

  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: title,
      url,
      description,
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: states.length,
        itemListElement: states.map((s, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: `RVs for Sale in ${s.name}`,
          url: `${SITE}${s.url}`,
        })),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "MatchRV", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "RVs by State", item: url },
      ],
    },
  ];

  const cards = states
    .map((s) => {
      const subLinks = s.typeHubs
        .slice(0, 4)
        .map((t) => `<li><a href="${esc(t.url)}">${esc(t.label)} (${t.units.toLocaleString("en-US")})</a></li>`)
        .join("");
      return `<li class="state-card"><h3><a href="${esc(s.url)}">${esc(s.name)}</a></h3><p class="state-meta"><strong>${s.units.toLocaleString("en-US")}</strong> RVs · ${s.dealers} ${s.dealers === 1 ? "dealer" : "dealers"}${s.medianPrice ? ` · median ${esc(usd(s.medianPrice))}` : ""}</p>${subLinks ? `<ul class="links links--sm">${subLinks}</ul>` : ""}</li>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | MatchRV</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="/favicon.ico">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)} | MatchRV">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:site_name" content="MatchRV">
<meta property="og:image" content="https://matchrv.com/home-assets/hero-night.webp">
<script type="application/ld+json">${jsonLd(ld)}</script>
<style>${HUB_CSS}</style>
</head>
<body>
${discoveryHeader()}
<main class="wrap">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">MatchRV</a> › RVs by State</nav>
<h1>RVs for Sale by State</h1>
<p class="lead">Browse over 150,000 RVs from dealer websites across ${states.length} US states on MatchRV. Every state page lists current units, median asking prices, RV type breakdowns, and price caps — updated from dealer websites.</p>
<div class="stats">
<div class="stat"><b>over 150,000</b>RVs</div>
<div class="stat"><b>${states.length}</b>active states</div>
<div class="stat"><b>${totalDealers.toLocaleString("en-US")}</b>state dealerships</div>
</div>
<h2>Browse nationwide by RV type</h2>
<ul class="links">${CANONICAL_TYPE_PAGES.map((t) => `<li><a href="${esc(t.href)}">${esc(t.label)}</a></li>`).join("")}<li><a href="/rvs-for-sale">All RVs for Sale</a></li><li><a href="/rvs/makes">RVs by make</a></li><li><a href="/rvs/near-tacoma">RVs near Tacoma</a></li></ul>
<h2>Browse by state</h2>
<ul class="grid">${cards}</ul>
<h2>Need help narrowing it down?</h2>
<p>Describe your trip, sleeping needs, and tow vehicle in <a href="/outfitter">MatchRV AI Outfitter</a>, or swipe dealer listings in <a href="/swipe">Swipe mode</a>. Check trailer weights against your truck in the <a href="/tow-guide">Tow Fit Guide</a>.</p>
</main>
<footer><div class="wrap"><a href="/">Home</a> · <a href="/shop">Shop</a> · <a href="/rvs-for-sale">All RVs</a> · <a href="/about">About</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></div></footer>
</body>
</html>`;
  state.html.set(cacheKey, html);
  return html;
}

/** Clean Markdown view of /rvs for AI crawlers and agents. */
export function renderHubDirectoryMarkdown(): string | null {
  const states = listStateHubs();
  if (states.length === 0) return null;
  const lines = [
    `# RVs for Sale by State — MatchRV`,
    ``,
    `Canonical: ${SITE}/rvs`,
    ``,
    `MatchRV lists over 150,000 RVs from dealer websites across ${states.length} US states.`,
    ``,
    `## Browse by RV Type`,
    ...CANONICAL_TYPE_PAGES.map((t) => `- [${t.label}](${SITE}${t.href})`),
    `- [RVs by make](${SITE}/rvs/makes)`,
    `- [RVs near Tacoma](${SITE}/rvs/near-tacoma)`,
    ``,
    `## Active State Hubs`,
    ...states.map(
      (s) =>
        `- [${s.name}](${SITE}${s.url}) — ${s.units.toLocaleString("en-US")} RVs across ${s.dealers} ${s.dealers === 1 ? "dealer" : "dealers"}${s.medianPrice ? `, median ${usd(s.medianPrice)}` : ""}`,
    ),
    ``,
  ];
  return lines.join("\n");
}

/** Hub pages kept in memory; the rest re-render (a few ms each). */
const HTML_CACHE_MAX = 300;

export function hubPageCount(unitCount: number): number {
  return Math.max(1, Math.ceil(unitCount / HUB_PAGE_UNITS));
}

function guideLinksForHub(k: HubKey): string {
  const links: Array<{ href: string; label: string }> = [{ href: "/guides", label: "RV shopping guides" }];
  if (k.type === "travel_trailer" || !k.type) {
    links.push({ href: "/guides/best-travel-trailers-under-30000", label: "Best travel trailers under $30K" });
    links.push({ href: "/guides/best-travel-trailers-under-20000", label: "Best travel trailers under $20K" });
    links.push({ href: "/guides/best-bunkhouse-travel-trailers-for-families", label: "Bunkhouse travel trailers for families" });
  }
  if (k.type === "travel_trailer" || k.type === "fifth_wheel" || !k.type) {
    links.push({ href: "/guides/travel-trailer-vs-fifth-wheel", label: "Travel trailer vs fifth wheel" });
  }
  if (k.type === "class_a" || k.type === "fifth_wheel" || !k.type) {
    links.push({ href: "/guides/class-a-vs-fifth-wheel-full-time", label: "Class A vs fifth wheel for full-time living" });
  }
  if (k.type === "class_b" || k.type === "class_c" || !k.type) {
    links.push({ href: "/guides/class-b-vs-class-c", label: "Class B vs Class C" });
  }
  links.push({ href: "/guides/what-can-a-half-ton-truck-tow", label: "What can a half-ton truck tow" });
  links.push({ href: "/guides/how-much-does-an-rv-cost", label: "How much does an RV cost" });
  return `<h2>Shopper guides</h2><ul class="links">${links.map((l) => `<li><a href="${esc(l.href)}">${esc(l.label)}</a></li>`).join("")}</ul>`;
}

export interface HubPageData {
  label: string;
  /** Canonical URL of this page (with ?page=N past page 1). */
  url: string;
  page: number;
  pages: number;
  total: number;
  dealers: number;
  stateName: string;
  /** Units on this page, in the same order as the HTML page. */
  units: CanonicalUnit[];
  prevUrl: string | null;
  nextUrl: string | null;
}

/**
 * The data behind one hub page (same units, order and paging as
 * renderHubPage), for non-HTML renderings such as Markdown. Null exactly when
 * renderHubPage would return null.
 */
export function hubPageData(path: string, page = 1): HubPageData | null {
  const k = parseHubPath(path);
  if (!k) return null;
  const units = hubs().get(keyStr(k));
  if (!units) return null;
  const pages = hubPageCount(units.length);
  if (!Number.isInteger(page) || page < 1 || page > pages) return null;
  const first = `${SITE}${hubPath(k)}`;
  const at = (n: number) => (n > 1 ? `${first}?page=${n}` : first);
  return {
    label: hubLabel(k),
    url: at(page),
    page,
    pages,
    total: units.length,
    dealers: new Set(units.map((u) => u.dealer.id)).size,
    stateName: US_STATES[k.state]!,
    units: units.slice((page - 1) * HUB_PAGE_UNITS, page * HUB_PAGE_UNITS),
    prevUrl: page > 1 ? at(page - 1) : null,
    nextUrl: page < pages ? at(page + 1) : null,
  };
}

/**
 * Rendered hub page, or null when the path is not a hub with enough units or
 * the page number is past the end. Every page links the next, so each
 * indexable unit is reachable from a crawlable page, not only the sitemap.
 */
export function renderHubPage(path: string, page = 1, leads?: ReadonlyMap<string, string>): string | null {
  const k = parseHubPath(path);
  if (!k) return null;
  const state = hubState();
  const htmlCache = state.html;
  const all = state.hubs;
  const units = all.get(keyStr(k));
  if (!units) return null;
  const pages = hubPageCount(units.length);
  if (!Number.isInteger(page) || page < 1 || page > pages) return null;
  const cacheKey = `${keyStr(k)}|${page}${leads ? "|photo" : ""}`;
  const hit = htmlCache.get(cacheKey);
  if (hit) return hit;

  const firstUrl = `${SITE}${hubPath(k)}`;
  const url = page > 1 ? `${firstUrl}?page=${page}` : firstUrl;
  const pageUrl = (n: number) => (n > 1 ? `${hubPath(k)}?page=${n}` : hubPath(k));
  const label = hubLabel(k);
  const pageSuffix = page > 1 ? ` (Page ${page} of ${pages})` : "";
  const stateName = US_STATES[k.state]!;
  const prices = units.map(advertisablePrice).filter((p): p is number => p != null).sort((a, b) => a - b);
  const dealers = new Set(units.map((u) => u.dealer.id)).size;
  const newCount = units.filter((u) => u.condition === "new").length;
  const usedCount = units.filter((u) => u.condition === "used").length;
  const dry = units.map((u) => u.dryWeightLbs?.value).filter((n): n is number => typeof n === "number").sort((a, b) => a - b);
  const sleeps = units.map((u) => u.sleeps?.value).filter((n): n is number => typeof n === "number").sort((a, b) => a - b);

  const n = state.names;
  const brandName = k.brand ? n.brand.get(k.brand) ?? k.brand : null;
  const cityName = k.city ? n.city.get(`${k.state}|${k.city}`) ?? k.city : null;
  const what = k.type ? `${brandName ? `${brandName} ` : ""}${typeLower(k.type)}` : brandName ? brandRvs(brandName) : "RVs";
  const where = cityName ? `in ${cityName}, ${stateName}` : `in ${stateName}`;
  const lead: string[] = [`MatchRV tracks ${units.length.toLocaleString("en-US")} ${what}${k.cap ? ` listed at or under ${usd(k.cap)}` : ""} at ${dealers} ${dealers === 1 ? "dealership" : "dealerships"} ${where}.`];
  if (!k.type) {
    const byType = new Map<string, number>();
    for (const u of units) byType.set(u.rvType, (byType.get(u.rvType) ?? 0) + 1);
    const top = [...byType.entries()].filter(([t]) => TYPE_PLURAL[t]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (top.length) lead.push(`The most common types are ${top.map(([t, c]) => `${typeLower(t)} (${c.toLocaleString("en-US")})`).join(", ")}.`);
  }
  if (prices.length >= 5) lead.push(`Most are priced between ${usd(pct(prices, 0.1))} and ${usd(pct(prices, 0.9))}, with a median asking price of ${usd(pct(prices, 0.5))}.`);
  if (dry.length >= 5 && k.type && ["travel_trailer", "fifth_wheel", "toy_hauler", "popup_camper"].includes(k.type)) {
    lead.push(`Where the dealer lists it, the median dry weight is ${Math.round(pct(dry, 0.5)).toLocaleString("en-US")} lbs, so plan your tow vehicle around that plus cargo.`);
  }
  if (sleeps.length >= 5) lead.push(`Median sleeping capacity is ${pct(sleeps, 0.5)}.`);
  lead.push(`Prices and availability come from each dealer's own website when MatchRV last saw them; confirm with the dealership before you visit.`);

  const shown = units.slice((page - 1) * HUB_PAGE_UNITS, page * HUB_PAGE_UNITS);
  const cards = shown.map((u) => {
    const price = advertisablePrice(u);
    const facts = [
      u.sleeps?.value != null ? `Sleeps ${u.sleeps.value}` : null,
      u.lengthFt?.value != null ? `${u.lengthFt.value} ft` : null,
      u.dryWeightLbs?.value != null ? `${Math.round(u.dryWeightLbs.value).toLocaleString("en-US")} lbs dry` : null,
    ].filter(Boolean).join(" · ");
    const img = leads?.get(u.id) ?? presentPhotoLedLead(u.images);
    return `<li class="card"><a href="${esc(unitUrl(u.id))}">${img ? `<img src="${esc(img)}" alt="${esc(u.title)}" loading="lazy" width="400" height="300">` : ""}<div class="body"><div class="t">${esc(`${u.condition === "new" ? "New" : u.condition === "used" ? "Used" : ""} ${u.title}`.trim())}</div><div class="p">${price != null ? esc(usd(price)) : "Price on request"}</div><div class="m">${esc(dealerDisplayName(u))}${unitLocation(u) ? ` · ${esc(unitLocation(u))}` : ""}</div>${facts ? `<div class="m">${esc(facts)}</div>` : ""}</div></a></li>`;
  }).join("");

  // Related hubs: other price caps for this type, other types in this state.
  const related: HubRef[] = [];
  if (k.type && !k.brand) {
    for (const cap of PRICE_CAPS) {
      const rk = { state: k.state, type: k.type, cap };
      const capped = all.get(keyStr(rk));
      if (cap !== k.cap && capped && isIndexableHubCount(capped.length)) related.push({ url: hubPath(rk), label: `Under ${usd(cap)}` });
    }
  }
  const typeLinks: HubRef[] = [];
  for (const t of Object.keys(TYPE_SLUG)) {
    // On a brand hub, link the same brand's other types; elsewhere, the state's types.
    const rk: HubKey = { state: k.state, type: t, cap: null, brand: k.brand ?? null };
    const typed = all.get(keyStr(rk));
    if (t !== k.type && typed && isIndexableHubCount(typed.length)) typeLinks.push({ url: hubPath(rk), label: `${brandName ? `${brandName} ` : ""}${TYPE_PLURAL[t]}` });
  }
  // Brand links (largest first) on state and state × type hubs.
  const brandLinks: Array<HubRef & { units: number }> = [];
  if (!k.brand && !k.city && !k.cap) {
    for (const [bs, bn] of n.brand) {
      const rk: HubKey = { state: k.state, type: k.type, cap: null, brand: bs };
      const list = all.get(keyStr(rk));
      if (list && isIndexableHubCount(list.length)) brandLinks.push({ url: hubPath(rk), label: bn, units: list.length });
    }
    brandLinks.sort((a, b) => b.units - a.units || a.label.localeCompare(b.label));
  }
  const makeLinks: Array<HubRef & { units: number }> = [];
  if (k.city || k.state) {
    const counts = new Map<string, { name: string; n: number }>();
    for (const u of units) {
      const brand = unitBrand(u);
      if (!brand) continue;
      const slug = slugify(brand);
      const cur = counts.get(slug);
      if (cur) cur.n += 1;
      else counts.set(slug, { name: brand, n: 1 });
    }
    for (const [slug, v] of counts) makeLinks.push({ url: `/rvs/make/${slug}`, label: v.name, units: v.n });
    makeLinks.sort((a, b) => b.units - a.units || a.label.localeCompare(b.label));
  }
  const localMakeUrls = new Map(brandLinks.map((row) => [row.label, row.url]));
  // Dealer-city links on the state hub and on city hubs (other cities in the state).
  const cityLinks: Array<HubRef & { units: number }> = [];
  if (!k.type && !k.brand) {
    const prefix = `${k.state}|`;
    for (const [ck, cn] of n.city) {
      if (!ck.startsWith(prefix)) continue;
      const rk: HubKey = { state: k.state, type: null, cap: null, city: ck.slice(prefix.length) };
      if (rk.city === k.city) continue;
      const list = all.get(keyStr(rk));
      if (list && isIndexableHubCount(list.length)) cityLinks.push({ url: hubPath(rk), label: cn, units: list.length });
    }
    cityLinks.sort((a, b) => b.units - a.units || a.label.localeCompare(b.label));
  }

  const crumbs: HubRef[] = [
    { url: "/", label: "MatchRV" },
    { url: "/rvs", label: "RVs by State" },
    { url: hubPath({ state: k.state, type: null, cap: null }), label: `RVs in ${stateName}` },
  ];
  if (k.type) crumbs.push({ url: hubPath({ state: k.state, type: k.type, cap: null }), label: TYPE_PLURAL[k.type] });
  if (k.cap) crumbs.push({ url: hubPath(k), label: `Under ${usd(k.cap)}` });
  if (brandName) crumbs.push({ url: hubPath(k), label: brandName });
  if (cityName) crumbs.push({ url: hubPath(k), label: cityName });

  const priceRange = prices.length ? `${usd(prices[0]!)}–${usd(prices[prices.length - 1]!)}` : "";
  const description = clipHubMeta(`${units.length.toLocaleString("en-US")} ${what} for sale ${where}${k.cap ? ` under ${usd(k.cap)}` : ""} at ${dealers} ${dealers === 1 ? "dealer" : "dealers"}${priceRange ? `, ${priceRange}` : ""}. Specs, photos and tow fit on MatchRV.`);
  const robots = isIndexableHubCount(units.length) ? "" : `<meta name="robots" content="noindex,follow">`;
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: label,
      url,
      description,
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: units.length,
        itemListElement: shown.map((u, i) => {
          const item: Record<string, unknown> = { "@type": "Vehicle", name: u.title, url: unitUrl(u.id) };
          const brand = unitBrand(u);
          if (brand) item.brand = { "@type": "Brand", name: brand };
          if (u.model) item.model = u.model;
          if (u.year) item.vehicleModelDate = String(u.year);
          const price = advertisablePrice(u);
          if (price != null) item.offers = { "@type": "Offer", priceCurrency: "USD", price, url: unitUrl(u.id) };
          return { "@type": "ListItem", position: (page - 1) * HUB_PAGE_UNITS + i + 1, url: unitUrl(u.id), name: u.title, item };
        }),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.label, item: `${SITE}${c.url}` })),
    },
  ];

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(label + pageSuffix)} | MatchRV</title>
<meta name="description" content="${esc(description)}">
${robots}
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="/favicon.ico">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(label + pageSuffix)} | MatchRV">
${page > 1 ? `<link rel="prev" href="${esc(SITE + pageUrl(page - 1))}">` : ""}${page < pages ? `<link rel="next" href="${esc(SITE + pageUrl(page + 1))}">` : ""}
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:site_name" content="MatchRV">
<meta property="og:image" content="https://matchrv.com/home-assets/hero-night.webp">
<script type="application/ld+json">${jsonLd(ld)}</script>
<style>${HUB_CSS}</style>
</head>
<body>
${discoveryHeader()}
<main class="wrap">
<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map((c, i) => (i === crumbs.length - 1 ? esc(c.label) : `<a href="${esc(c.url)}">${esc(c.label)}</a>`)).join(" › ")}</nav>
<h1>${esc(label)}${page > 1 ? ` <small>page ${page}</small>` : ""}</h1>
<p class="lead">${esc(lead.join(" "))}</p>
<div class="stats">
<div class="stat"><b>${units.length.toLocaleString("en-US")}</b>listings</div>
<div class="stat"><b>${dealers}</b>dealerships</div>
${prices.length >= 5 ? `<div class="stat"><b>${esc(usd(pct(prices, 0.5)))}</b>median price</div>` : ""}
${newCount || usedCount ? `<div class="stat"><b>${newCount.toLocaleString("en-US")} / ${usedCount.toLocaleString("en-US")}</b>new / used</div>` : ""}
</div>
${pages > 1 ? `<p class="muted">${k.state === "WA" && !k.type && !k.city && !k.brand ? "Rotating among dealers, newest sightings first within each group." : "Most recently seen first."} Showing ${((page - 1) * HUB_PAGE_UNITS + 1).toLocaleString("en-US")} to ${((page - 1) * HUB_PAGE_UNITS + shown.length).toLocaleString("en-US")} of ${units.length.toLocaleString("en-US")}.</p>` : ""}
<ul class="grid">${cards}</ul>
${pages > 1 ? `<nav class="pager" aria-label="Pages">${page > 1 ? `<a rel="prev" href="${esc(pageUrl(page - 1))}">← Previous</a>` : ""} Page ${page} of ${pages} ${page < pages ? `<a rel="next" href="${esc(pageUrl(page + 1))}">Next →</a>` : ""}</nav>` : ""}
${related.length ? `<h2>By price</h2><ul class="links">${related.map((r) => `<li><a href="${esc(r.url)}">${esc(r.label)}</a></li>`).join("")}</ul>` : ""}
${makeLinks.length ? `<h2>By make</h2><ul class="links">${makeLinks.slice(0, 40).map((r) => `<li><a href="${esc(localMakeUrls.get(r.label) ?? r.url)}">${esc(r.label)}</a></li>`).join("")}</ul>` : ""}
${cityLinks.length ? `<h2>${k.city ? `Other cities in ${esc(stateName)}` : "By dealer city"}</h2><ul class="links">${cityLinks.slice(0, 40).map((r) => `<li><a href="${esc(r.url)}">${esc(r.label)}</a></li>`).join("")}</ul>` : ""}
${typeLinks.length ? `<h2>${brandName ? `Other ${esc(brandRvs(brandName))}` : "Other RV types"} in ${esc(stateName)}</h2><ul class="links">${typeLinks.map((r) => `<li><a href="${esc(r.url)}">${esc(r.label)}</a></li>`).join("")}</ul>` : ""}
<p><a href="/rvs/makes">Browse RVs by make</a>${k.state === "WA" ? ` · <a href="/rvs/near-tacoma">RVs near Tacoma</a> · <a href="/shop?zip=98444&amp;radius_miles=40">Search within 40 miles of ZIP 98444</a>` : ""}</p>
${guideLinksForHub(k)}
<h2>Not sure which one fits?</h2>
<p>Tell the <a href="/shop">MatchRV RV Outfitter</a> how you camp, who is coming and what you tow with, and it narrows this list to the units that actually fit. The <a href="/tow-guide">tow guide</a> explains GVWR, hitch weight and payload.</p>
</main>
<footer><div class="wrap"><a href="/">Home</a> · <a href="/about">About</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></div></footer>
</body>
</html>`;
  if (htmlCache.size >= HTML_CACHE_MAX) htmlCache.delete(htmlCache.keys().next().value!);
  htmlCache.set(cacheKey, html);
  return html;
}

/**
 * Hub cards use the same lead-photo rule as the rest of the site: a floorplan
 * or spec sheet steps aside when a camera photo exists. The stored unit is unchanged.
 */
export async function renderHubPageVisual(path: string, page = 1): Promise<string | null> {
  const k = parseHubPath(path);
  if (!k) return null;
  const units = hubState().hubs.get(keyStr(k));
  if (!units) return null;
  const pages = hubPageCount(units.length);
  if (!Number.isInteger(page) || page < 1 || page > pages) return null;
  const shown = units.slice((page - 1) * HUB_PAGE_UNITS, page * HUB_PAGE_UNITS);
  const leads = new Map<string, string>();
  for (const unit of shown) {
    const lead = presentPhotoLedLead(unit.images);
    if (lead) leads.set(unit.id, lead);
  }
  return renderHubPage(path, page, leads);
}
