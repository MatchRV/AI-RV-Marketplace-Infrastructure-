/**
 * Nationwide make, model and floorplan hubs, plus the Tacoma-area local hub.
 *
 * Paths:
 *   /rvs/makes
 *   /rvs/make/{make}
 *   /rvs/make/{make}/{model}
 *   /rvs/make/{make}/{model}/{floorplan}
 *   /rvs/near-tacoma
 *
 * Built only from the inventory snapshot. Specs, prices and floorplans come
 * from stored unit fields; nothing is invented. Thin hubs (under
 * MIN_INDEXABLE_HUB_UNITS) stay reachable with noindex,follow and stay out
 * of the sitemap, matching the existing state-hub rule.
 *
 * Request paths classify photo URLs only. They never fetch or decode images.
 */
import {
  discoveryHeader,
  haversineMiles,
  resolveSearchPlace,
  type CanonicalUnit,
} from "@workspace/agent-core";
import { isCargoListing } from "../services/mcp-inventory-quality";
import { listingHasPhotoLedLead, presentPhotoLedLead } from "../services/listing-photo-present";
import { lookupZipCentroid } from "../services/zip-centroids";
import { getInventory, perSnapshot } from "../services/agent-inventory";
import {
  HUB_CSS,
  HUB_PAGE_UNITS,
  MIN_HUB_UNITS,
  MIN_INDEXABLE_HUB_UNITS,
  US_STATES,
  hubPageCount,
  hubExists,
  hubPath,
  isIndexableHubCount,
  slugify,
  unitBrand,
  type HubRef,
} from "./inventory-hubs";
import {
  RV_TYPE_LABEL,
  advertisablePrice,
  dealerDisplayName,
  isIndexableUnit,
  unitLocation,
  unitUrl,
} from "./unit-insights";

const SITE = "https://matchrv.com";
export const TACOMA_HUB_PATH = "/rvs/near-tacoma";
export const TACOMA_ZIP = "98444";
export const TACOMA_RADIUS_MILES = 40;
export const TACOMA_SHOP_HREF = `/shop?zip=${TACOMA_ZIP}&radius_miles=${TACOMA_RADIUS_MILES}`;
export const MAKES_DIRECTORY_PATH = "/rvs/makes";
/** Census ZCTA 98444 internal point (Parkland). Used only if the ZIP table is unavailable. */
const PARKLAND_98444 = { lat: 47.1523, lng: -122.4489 };

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const jsonLd = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
function clipMeta(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const stop = cut.lastIndexOf(" ");
  return `${(stop > 80 ? cut.slice(0, stop) : cut).trimEnd()}…`;
}
function pct(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))];
}

export interface CatalogHubKey {
  kind: "makes" | "make" | "model" | "floorplan" | "tacoma";
  make?: string;
  model?: string;
  floorplan?: string;
}

interface CatalogIndex {
  makes: Map<string, CanonicalUnit[]>;
  models: Map<string, CanonicalUnit[]>;
  floorplans: Map<string, CanonicalUnit[]>;
  makeNames: Map<string, string>;
  modelNames: Map<string, string>;
  floorplanNames: Map<string, string>;
  tacoma: CanonicalUnit[];
  tacomaStandard: CanonicalUnit[];
  html: Map<string, string>;
}

const catalogState = perSnapshot((inv) => ({ ...buildCatalog(inv.units), html: new Map<string, string>() }));

function catalog(): CatalogIndex {
  return catalogState();
}

export function resetCatalogCache(): void {
  catalogState.reset();
}

export function warmCatalogHubs(): number {
  const c = catalog();
  return c.makes.size + c.models.size + c.floorplans.size + (c.tacoma.length ? 1 : 0);
}

function makeNameOf(u: CanonicalUnit): string | null {
  const brand = unitBrand(u);
  if (brand) return brand;
  const make = (u.make ?? "").trim();
  return make || null;
}

function modelNameOf(u: CanonicalUnit): string | null {
  const model = (u.model ?? "").trim().replace(/\s+/g, " ");
  return model || null;
}

function floorplanOf(u: CanonicalUnit): string | null {
  const code = (u.floorplanCode ?? "").trim();
  return code || null;
}

function eligible(u: CanonicalUnit): boolean {
  const state = (u.dealer.state ?? "").toUpperCase();
  if (!US_STATES[state]) return false;
  if (isCargoListing(u) || !isIndexableUnit(u)) return false;
  return true;
}

/** Listing standard for photo-led local results: a usable exterior/unit lead photo plus verified identity and price. */
export function meetsListingStandard(u: CanonicalUnit): boolean {
  if (!listingHasPhotoLedLead(u.images)) return false;
  if (!u.year || !makeNameOf(u) || !modelNameOf(u) || !u.rvType) return false;
  if (advertisablePrice(u) == null) return false;
  if (!u.provenance.listingUrl) return false;
  return true;
}

function tacomaOrigin(): { lat: number; lng: number } {
  return lookupZipCentroid(TACOMA_ZIP) ?? resolveSearchPlace(TACOMA_ZIP) ?? PARKLAND_98444;
}

export function unitMilesFromTacoma(u: CanonicalUnit): number | null {
  const lat = u.dealer.lat;
  const lng = u.dealer.lng;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return haversineMiles(tacomaOrigin(), { lat, lng });
}

export function isTacomaRadiusUnit(u: CanonicalUnit): boolean {
  if ((u.dealer.state ?? "").toUpperCase() !== "WA") return false;
  const miles = unitMilesFromTacoma(u);
  return miles != null && miles <= TACOMA_RADIUS_MILES;
}

function sortUnits(list: CanonicalUnit[], leadStandard: boolean): void {
  list.sort((a, b) => {
    if (leadStandard) {
      const sa = meetsListingStandard(a) ? 0 : 1;
      const sb = meetsListingStandard(b) ? 0 : 1;
      if (sa !== sb) return sa - sb;
    }
    return (b.provenance.lastSeenAt ?? "").localeCompare(a.provenance.lastSeenAt ?? "")
      || (advertisablePrice(a) ?? 9e9) - (advertisablePrice(b) ?? 9e9);
  });
}

function add(map: Map<string, CanonicalUnit[]>, key: string, u: CanonicalUnit): void {
  let a = map.get(key);
  if (!a) map.set(key, (a = []));
  a.push(u);
}

function preferName(spellings: Map<string, number>): string {
  return [...spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
}

function buildCatalog(units: CanonicalUnit[]): Omit<CatalogIndex, "html"> {
  const makes = new Map<string, CanonicalUnit[]>();
  const models = new Map<string, CanonicalUnit[]>();
  const floorplans = new Map<string, CanonicalUnit[]>();
  const makeSpell = new Map<string, Map<string, number>>();
  const modelSpell = new Map<string, Map<string, number>>();
  const floorSpell = new Map<string, Map<string, number>>();
  const tacoma: CanonicalUnit[] = [];

  const bump = (store: Map<string, Map<string, number>>, key: string, name: string) => {
    let sp = store.get(key);
    if (!sp) store.set(key, (sp = new Map()));
    sp.set(name, (sp.get(name) ?? 0) + 1);
  };

  for (const u of units) {
    if (!eligible(u)) continue;
    const makeName = makeNameOf(u);
    const make = makeName ? slugify(makeName) : "";
    if (make) {
      bump(makeSpell, make, makeName!);
      add(makes, make, u);
      const modelName = modelNameOf(u);
      const model = modelName ? slugify(modelName) : "";
      if (model) {
        const mk = `${make}|${model}`;
        bump(modelSpell, mk, modelName!);
        add(models, mk, u);
        const fpName = floorplanOf(u);
        const fp = fpName ? slugify(fpName) : "";
        if (fp) {
          const fk = `${make}|${model}|${fp}`;
          bump(floorSpell, fk, fpName!);
          add(floorplans, fk, u);
        }
      }
    }
    if (isTacomaRadiusUnit(u)) tacoma.push(u);
  }

  const prune = (map: Map<string, CanonicalUnit[]>, leadStandard: boolean) => {
    for (const [k, list] of map) {
      if (list.length < MIN_HUB_UNITS) map.delete(k);
      else sortUnits(list, leadStandard);
    }
  };
  prune(makes, false);
  prune(models, false);
  prune(floorplans, false);
  if (tacoma.length >= MIN_HUB_UNITS) sortUnits(tacoma, true);
  else tacoma.length = 0;

  const namesFrom = (store: Map<string, Map<string, number>>, keep: Map<string, CanonicalUnit[]>) => {
    const out = new Map<string, string>();
    for (const key of keep.keys()) {
      const sp = store.get(key);
      if (sp) out.set(key, preferName(sp));
    }
    return out;
  };

  return {
    makes,
    models,
    floorplans,
    makeNames: namesFrom(makeSpell, makes),
    modelNames: namesFrom(modelSpell, models),
    floorplanNames: namesFrom(floorSpell, floorplans),
    tacoma,
    tacomaStandard: tacoma.filter(meetsListingStandard),
  };
}

export function catalogPath(k: CatalogHubKey): string {
  if (k.kind === "makes") return MAKES_DIRECTORY_PATH;
  if (k.kind === "tacoma") return TACOMA_HUB_PATH;
  if (k.kind === "make") return `/rvs/make/${k.make}`;
  if (k.kind === "model") return `/rvs/make/${k.make}/${k.model}`;
  return `/rvs/make/${k.make}/${k.model}/${k.floorplan}`;
}

export function parseCatalogPath(path: string): CatalogHubKey | null {
  if (path === MAKES_DIRECTORY_PATH || path === `${MAKES_DIRECTORY_PATH}/`) return { kind: "makes" };
  if (path === TACOMA_HUB_PATH || path === `${TACOMA_HUB_PATH}/`) return { kind: "tacoma" };
  const m = /^\/rvs\/make\/([a-z0-9-]+)(?:\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?)?\/?$/.exec(path);
  if (!m) return null;
  if (m[3]) return { kind: "floorplan", make: m[1], model: m[2], floorplan: m[3] };
  if (m[2]) return { kind: "model", make: m[1], model: m[2] };
  return { kind: "make", make: m[1] };
}

function unitsFor(k: CatalogHubKey): CanonicalUnit[] | null {
  const c = catalog();
  if (k.kind === "makes") return [];
  if (k.kind === "tacoma") return c.tacoma.length ? c.tacoma : null;
  if (k.kind === "make") return c.makes.get(k.make!) ?? null;
  if (k.kind === "model") return c.models.get(`${k.make}|${k.model}`) ?? null;
  return c.floorplans.get(`${k.make}|${k.model}|${k.floorplan}`) ?? null;
}

function labelFor(k: CatalogHubKey): string {
  const c = catalog();
  if (k.kind === "makes") return "RVs for Sale by Make";
  if (k.kind === "tacoma") return "RVs for Sale near Tacoma";
  const make = c.makeNames.get(k.make!) ?? k.make!;
  if (k.kind === "make") return `${make} RVs for Sale`;
  const model = c.modelNames.get(`${k.make}|${k.model}`) ?? k.model!;
  if (k.kind === "model") return `${make} ${model} for Sale`;
  const fp = c.floorplanNames.get(`${k.make}|${k.model}|${k.floorplan}`) ?? k.floorplan!;
  return `${make} ${model} ${fp} for Sale`;
}

export function catalogHubsForUnit(unit: CanonicalUnit): HubRef[] {
  if (!eligible(unit)) return [];
  const c = catalog();
  const out: HubRef[] = [];
  const makeName = makeNameOf(unit);
  const make = makeName ? slugify(makeName) : "";
  if (make && c.makes.has(make)) {
    out.push({ url: `${SITE}/rvs/make/${make}`, label: `${c.makeNames.get(make) ?? makeName} RVs for Sale` });
    const modelName = modelNameOf(unit);
    const model = modelName ? slugify(modelName) : "";
    if (model && c.models.has(`${make}|${model}`)) {
      out.push({
        url: `${SITE}/rvs/make/${make}/${model}`,
        label: `${c.makeNames.get(make) ?? makeName} ${c.modelNames.get(`${make}|${model}`) ?? modelName} for Sale`,
      });
      const fpName = floorplanOf(unit);
      const fp = fpName ? slugify(fpName) : "";
      if (fp && c.floorplans.has(`${make}|${model}|${fp}`)) {
        out.push({
          url: `${SITE}/rvs/make/${make}/${model}/${fp}`,
          label: `${c.makeNames.get(make) ?? makeName} ${c.modelNames.get(`${make}|${model}`) ?? modelName} ${c.floorplanNames.get(`${make}|${model}|${fp}`) ?? fpName} for Sale`,
        });
      }
    }
  }
  const city = (unit.dealer.city ?? "").trim();
  const state = (unit.dealer.state ?? "").toUpperCase();
  if (city && US_STATES[state]) {
    const citySlug = slugify(city);
    const cityPath = hubPath({ state, type: null, cap: null, city: citySlug });
    if (hubExists(cityPath)) {
      out.push({
        url: `${SITE}${cityPath}`,
        label: `RVs for Sale in ${city}, ${state}`,
      });
    }
  }
  if (isTacomaRadiusUnit(unit) && c.tacoma.length) {
    out.push({ url: `${SITE}${TACOMA_HUB_PATH}`, label: "RVs for Sale near Tacoma" });
  }
  return out;
}

export function listCatalogHubUrls(): string[] {
  const c = catalog();
  const out: string[] = [];
  if (c.makes.size) out.push(`${SITE}${MAKES_DIRECTORY_PATH}`);
  for (const make of c.makes.keys()) out.push(`${SITE}/rvs/make/${make}`);
  for (const key of c.models.keys()) {
    const [make, model] = key.split("|");
    out.push(`${SITE}/rvs/make/${make}/${model}`);
  }
  for (const key of c.floorplans.keys()) {
    const [make, model, fp] = key.split("|");
    out.push(`${SITE}/rvs/make/${make}/${model}/${fp}`);
  }
  if (c.tacoma.length) out.push(`${SITE}${TACOMA_HUB_PATH}`);
  return out.sort();
}

export function listIndexableCatalogHubUrls(): string[] {
  const c = catalog();
  const out: string[] = [];
  if (c.makes.size) out.push(`${SITE}${MAKES_DIRECTORY_PATH}`);
  for (const [make, units] of c.makes) if (isIndexableHubCount(units.length)) out.push(`${SITE}/rvs/make/${make}`);
  for (const [key, units] of c.models) {
    if (!isIndexableHubCount(units.length)) continue;
    const [make, model] = key.split("|");
    out.push(`${SITE}/rvs/make/${make}/${model}`);
  }
  for (const [key, units] of c.floorplans) {
    if (!isIndexableHubCount(units.length)) continue;
    const [make, model, fp] = key.split("|");
    out.push(`${SITE}/rvs/make/${make}/${model}/${fp}`);
  }
  if (isIndexableHubCount(c.tacoma.length)) out.push(`${SITE}${TACOMA_HUB_PATH}`);
  return out.sort();
}

export interface TacomaRadiusStats {
  zip: string;
  radiusMiles: number;
  origin: { lat: number; lng: number };
  washingtonInRadius: number;
  listingStandard: number;
  missingCoordinates: number;
  dealers: number;
  snapshotBuiltAt: string | null;
  snapshotUnits: number;
}

export function tacomaRadiusStats(): TacomaRadiusStats {
  const inv = getInventory();
  let washingtonInRadius = 0;
  let listingStandard = 0;
  let missingCoordinates = 0;
  const dealers = new Set<string>();
  for (const u of inv.units) {
    if ((u.dealer.state ?? "").toUpperCase() !== "WA") continue;
    if (u.status === "removed") continue;
    if (typeof u.dealer.lat !== "number" || typeof u.dealer.lng !== "number") {
      missingCoordinates += 1;
      continue;
    }
    if (!isTacomaRadiusUnit(u)) continue;
    washingtonInRadius += 1;
    dealers.add(u.dealer.id);
    if (eligible(u) && meetsListingStandard(u)) listingStandard += 1;
  }
  return {
    zip: TACOMA_ZIP,
    radiusMiles: TACOMA_RADIUS_MILES,
    origin: tacomaOrigin(),
    washingtonInRadius,
    listingStandard,
    missingCoordinates,
    dealers: dealers.size,
    snapshotBuiltAt: inv.snapshot?.builtAt ?? null,
    snapshotUnits: inv.units.length,
  };
}

export interface CatalogPageData {
  label: string;
  url: string;
  page: number;
  pages: number;
  total: number;
  dealers: number;
  locationLabel: string;
  units: CanonicalUnit[];
  prevUrl: string | null;
  nextUrl: string | null;
}

export function catalogHubPageData(path: string, page = 1): CatalogPageData | null {
  const k = parseCatalogPath(path);
  if (!k || k.kind === "makes") return null;
  const units = unitsFor(k);
  if (!units) return null;
  const pages = hubPageCount(units.length);
  if (!Number.isInteger(page) || page < 1 || page > pages) return null;
  const first = `${SITE}${catalogPath(k)}`;
  const at = (n: number) => (n > 1 ? `${first}?page=${n}` : first);
  return {
    label: labelFor(k),
    url: at(page),
    page,
    pages,
    total: units.length,
    dealers: new Set(units.map((u) => u.dealer.id)).size,
    locationLabel: k.kind === "tacoma" ? "near Tacoma, WA" : "nationwide",
    units: units.slice((page - 1) * HUB_PAGE_UNITS, page * HUB_PAGE_UNITS),
    prevUrl: page > 1 ? at(page - 1) : null,
    nextUrl: page < pages ? at(page + 1) : null,
  };
}

function vehicleLd(u: CanonicalUnit): Record<string, unknown> {
  const item: Record<string, unknown> = {
    "@type": "Vehicle",
    name: u.title,
    url: unitUrl(u.id),
  };
  const make = makeNameOf(u);
  if (make) item.brand = { "@type": "Brand", name: make };
  if (u.model) item.model = u.model;
  if (u.year) item.vehicleModelDate = String(u.year);
  const price = advertisablePrice(u);
  if (price != null) {
    item.offers = { "@type": "Offer", priceCurrency: "USD", price, url: unitUrl(u.id) };
  }
  return item;
}

function cardsHtml(shown: CanonicalUnit[], leads?: ReadonlyMap<string, string>): string {
  return shown.map((u) => {
    const price = advertisablePrice(u);
    const facts = [
      u.sleeps?.value != null ? `Sleeps ${u.sleeps.value}` : null,
      u.lengthFt?.value != null ? `${u.lengthFt.value} ft` : null,
      u.dryWeightLbs?.value != null ? `${Math.round(u.dryWeightLbs.value).toLocaleString("en-US")} lbs dry` : null,
    ].filter(Boolean).join(" · ");
    const img = leads?.get(u.id) ?? presentPhotoLedLead(u.images);
    const standard = meetsListingStandard(u) ? `<div class="m">Listing standard: verified exterior photo and listed price</div>` : "";
    return `<li class="card"><a href="${esc(unitUrl(u.id))}">${img ? `<img src="${esc(img)}" alt="${esc(u.title)}" loading="lazy" width="400" height="300">` : ""}<div class="body"><div class="t">${esc(`${u.condition === "new" ? "New" : u.condition === "used" ? "Used" : ""} ${u.title}`.trim())}</div><div class="p">${price != null ? esc(usd(price)) : "Price on request"}</div><div class="m">${esc(dealerDisplayName(u))}${unitLocation(u) ? ` · ${esc(unitLocation(u))}` : ""}</div>${facts ? `<div class="m">${esc(facts)}</div>` : ""}${standard}</div></a></li>`;
  }).join("");
}

function leadCopy(k: CatalogHubKey, units: CanonicalUnit[]): string[] {
  const dealers = new Set(units.map((u) => u.dealer.id)).size;
  const prices = units.map(advertisablePrice).filter((p): p is number => p != null).sort((a, b) => a - b);
  const sleeps = units.map((u) => u.sleeps?.value).filter((n): n is number => typeof n === "number").sort((a, b) => a - b);
  const lengths = units.map((u) => u.lengthFt?.value).filter((n): n is number => typeof n === "number").sort((a, b) => a - b);
  const label = labelFor(k).replace(/ for Sale$/, "").replace(/ RVs$/, " RVs");
  const where = k.kind === "tacoma"
    ? `at Washington dealerships within ${TACOMA_RADIUS_MILES} miles of ZIP ${TACOMA_ZIP} (Parkland/Tacoma)`
    : "from dealer websites nationwide";
  const lead: string[] = [
    `MatchRV tracks ${units.length.toLocaleString("en-US")} ${k.kind === "tacoma" ? "RVs" : label} ${where} at ${dealers} ${dealers === 1 ? "dealership" : "dealerships"}.`,
  ];
  if (k.kind === "tacoma") {
    const standard = units.filter(meetsListingStandard).length;
    lead.push(`The Tacoma RV Show is January 21–24, 2027. ${standard.toLocaleString("en-US")} of these units currently meet the listing standard: a verified exterior lead photo of the same unit, plus verified identity and asking price.`);
    lead.push(`Shop the same radius in the grid with ZIP ${TACOMA_ZIP} and a ${TACOMA_RADIUS_MILES}-mile distance filter.`);
  }
  if (!k.kind || k.kind === "make" || k.kind === "tacoma") {
    const byType = new Map<string, number>();
    for (const u of units) byType.set(u.rvType, (byType.get(u.rvType) ?? 0) + 1);
    const top = [...byType.entries()].filter(([t]) => RV_TYPE_LABEL[t]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (top.length) lead.push(`The most common types are ${top.map(([t, c]) => `${RV_TYPE_LABEL[t]} (${c.toLocaleString("en-US")})`).join(", ")}.`);
  }
  if (prices.length >= 5) lead.push(`Most are priced between ${usd(pct(prices, 0.1))} and ${usd(pct(prices, 0.9))}, with a median asking price of ${usd(pct(prices, 0.5))}.`);
  else if (prices.length) lead.push(`Listed asking prices on this page run from ${usd(prices[0]!)} to ${usd(prices[prices.length - 1]!)}.`);
  if (sleeps.length >= 5) lead.push(`Where the dealer lists it, median sleeping capacity is ${pct(sleeps, 0.5)}.`);
  if (lengths.length >= 5) lead.push(`Where the dealer lists it, median length is ${pct(lengths, 0.5)} ft.`);
  if (k.kind === "floorplan") {
    const fp = catalog().floorplanNames.get(`${k.make}|${k.model}|${k.floorplan}`) ?? k.floorplan;
    lead.push(`These listings share the stored floorplan code ${fp}. MatchRV does not add floorplan specs that the dealer or manufacturer record does not state.`);
  }
  lead.push(`Prices and availability come from each dealer's own website when MatchRV last saw them; confirm with the dealership before you visit.`);
  return lead;
}

function relatedLinks(k: CatalogHubKey, units: CanonicalUnit[]): string {
  const c = catalog();
  const blocks: string[] = [];
  if (k.kind === "make") {
    const models: Array<HubRef & { n: number }> = [];
    for (const [key, list] of c.models) {
      if (!key.startsWith(`${k.make}|`)) continue;
      if (!isIndexableHubCount(list.length) && list.length < MIN_HUB_UNITS) continue;
      const model = key.slice(k.make!.length + 1);
      models.push({ url: `/rvs/make/${k.make}/${model}`, label: c.modelNames.get(key) ?? model, n: list.length });
    }
    models.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
    if (models.length) blocks.push(`<h2>Models</h2><ul class="links">${models.slice(0, 40).map((r) => `<li><a href="${esc(r.url)}">${esc(r.label)}</a></li>`).join("")}</ul>`);
  }
  if (k.kind === "model") {
    const plans: Array<HubRef & { n: number }> = [];
    for (const [key, list] of c.floorplans) {
      if (!key.startsWith(`${k.make}|${k.model}|`)) continue;
      const fp = key.split("|")[2]!;
      plans.push({ url: `/rvs/make/${k.make}/${k.model}/${fp}`, label: c.floorplanNames.get(key) ?? fp, n: list.length });
    }
    plans.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
    if (plans.length) blocks.push(`<h2>Floorplans</h2><ul class="links">${plans.slice(0, 40).map((r) => `<li><a href="${esc(r.url)}">${esc(r.label)}</a></li>`).join("")}</ul>`);
    blocks.push(`<p><a href="/rvs/make/${esc(k.make!)}">All ${esc(c.makeNames.get(k.make!) ?? k.make!)} RVs</a></p>`);
  }
  if (k.kind === "floorplan") {
    blocks.push(`<p><a href="/rvs/make/${esc(k.make!)}/${esc(k.model!)}">All ${esc(c.makeNames.get(k.make!) ?? "")} ${esc(c.modelNames.get(`${k.make}|${k.model}`) ?? "")}</a> · <a href="/rvs/make/${esc(k.make!)}">All ${esc(c.makeNames.get(k.make!) ?? k.make!)} RVs</a></p>`);
  }
  const states = new Map<string, number>();
  for (const u of units) {
    const st = (u.dealer.state ?? "").toUpperCase();
    if (US_STATES[st]) states.set(st, (states.get(st) ?? 0) + 1);
  }
  const stateLinks = [...states.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
    .map(([code]) => {
      const slug = US_STATES[code]!.toLowerCase().replace(/\s+/g, "-");
      return `<li><a href="/rvs/${slug}">RVs in ${esc(US_STATES[code]!)}</a></li>`;
    });
  if (stateLinks.length) blocks.push(`<h2>By state</h2><ul class="links">${stateLinks.join("")}</ul>`);
  if (k.kind === "tacoma") {
    const cities = new Map<string, { name: string; n: number }>();
    for (const u of units) {
      const city = (u.dealer.city ?? "").trim();
      if (!city) continue;
      const slug = slugify(city);
      const cur = cities.get(slug);
      if (cur) cur.n += 1;
      else cities.set(slug, { name: city, n: 1 });
    }
    const cityLinks = [...cities.entries()].sort((a, b) => b[1].n - a[1].n)
      .filter(([slug]) => hubExists(`/rvs/washington/city/${slug}`))
      .slice(0, 20)
      .map(([slug, v]) => `<li><a href="/rvs/washington/city/${esc(slug)}">${esc(v.name)}</a></li>`);
    if (cityLinks.length) blocks.push(`<h2>Dealer cities in this radius</h2><ul class="links">${cityLinks.join("")}</ul>`);
    const tacomaCity = hubExists("/rvs/washington/city/tacoma")
      ? ` · <a href="/rvs/washington/city/tacoma">RVs for Sale in Tacoma, WA</a>`
      : "";
    blocks.push(`<p><a href="${esc(TACOMA_SHOP_HREF)}">Search Washington inventory within ${TACOMA_RADIUS_MILES} miles of ZIP ${TACOMA_ZIP}</a> · <a href="/rvs/washington">RVs for Sale in Washington</a>${tacomaCity}</p>`);
  }
  blocks.push(`<p><a href="${MAKES_DIRECTORY_PATH}">Browse RVs by make</a> · <a href="/rvs">RVs by state</a> · <a href="${TACOMA_HUB_PATH}">RVs near Tacoma</a></p>`);
  return blocks.join("");
}

function crumbsFor(k: CatalogHubKey): HubRef[] {
  const crumbs: HubRef[] = [
    { url: "/", label: "MatchRV" },
    { url: "/rvs", label: "RVs by State" },
  ];
  if (k.kind === "makes") {
    crumbs.push({ url: MAKES_DIRECTORY_PATH, label: "RVs by Make" });
    return crumbs;
  }
  if (k.kind === "tacoma") {
    crumbs.push({ url: "/rvs/washington", label: "RVs in Washington" });
    crumbs.push({ url: TACOMA_HUB_PATH, label: "Near Tacoma" });
    return crumbs;
  }
  crumbs.push({ url: MAKES_DIRECTORY_PATH, label: "RVs by Make" });
  const c = catalog();
  crumbs.push({ url: `/rvs/make/${k.make}`, label: c.makeNames.get(k.make!) ?? k.make! });
  if (k.kind === "model" || k.kind === "floorplan") {
    crumbs.push({ url: `/rvs/make/${k.make}/${k.model}`, label: c.modelNames.get(`${k.make}|${k.model}`) ?? k.model! });
  }
  if (k.kind === "floorplan") {
    crumbs.push({ url: catalogPath(k), label: c.floorplanNames.get(`${k.make}|${k.model}|${k.floorplan}`) ?? k.floorplan! });
  }
  return crumbs;
}

function pageShell(opts: {
  title: string;
  description: string;
  url: string;
  robots: string;
  ld: unknown;
  crumbs: HubRef[];
  h1: string;
  lead: string;
  stats: string;
  body: string;
  page: number;
  pages: number;
  pageUrl: (n: number) => string;
}): string {
  const { title, description, url, robots, ld, crumbs, h1, lead, stats, body, page, pages, pageUrl } = opts;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | MatchRV</title>
<meta name="description" content="${esc(description)}">
${robots}
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="/favicon.ico">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)} | MatchRV">
${page > 1 ? `<link rel="prev" href="${esc(SITE + pageUrl(page - 1))}">` : ""}${page < pages ? `<link rel="next" href="${esc(SITE + pageUrl(page + 1))}">` : ""}
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:site_name" content="MatchRV">
<script type="application/ld+json">${jsonLd(ld)}</script>
<style>${HUB_CSS}</style>
</head>
<body>
${discoveryHeader()}
<main class="wrap">
<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map((c, i) => (i === crumbs.length - 1 ? esc(c.label) : `<a href="${esc(c.url)}">${esc(c.label)}</a>`)).join(" › ")}</nav>
<h1>${esc(h1)}${page > 1 ? ` <small>page ${page}</small>` : ""}</h1>
<p class="lead">${esc(lead)}</p>
${stats}
${body}
</main>
<footer><div class="wrap"><a href="/">Home</a> · <a href="/shop">Shop</a> · <a href="/rvs">By State</a> · <a href="${MAKES_DIRECTORY_PATH}">By Make</a> · <a href="/about">About</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></div></footer>
</body>
</html>`;
}

export function renderMakesDirectory(): string | null {
  const c = catalog();
  if (c.makes.size === 0) return null;
  const cacheKey = "__makes__";
  const hit = c.html.get(cacheKey);
  if (hit) return hit;
  const rows = [...c.makes.entries()]
    .map(([slug, units]) => ({ slug, name: c.makeNames.get(slug) ?? slug, units: units.length, indexable: isIndexableHubCount(units.length) }))
    .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name));
  const url = `${SITE}${MAKES_DIRECTORY_PATH}`;
  const title = "RVs for Sale by Make";
  const description = clipMeta(`Browse RVs for sale by manufacturer on MatchRV. MatchRV lists over 150,000 RVs from dealer websites. Compare makes, models and floorplans.`);
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: title,
      url,
      description,
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: rows.length,
        itemListElement: rows.slice(0, 60).map((r, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: `${r.name} RVs for Sale`,
          url: `${SITE}/rvs/make/${r.slug}`,
        })),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbsFor({ kind: "makes" }).map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.label, item: `${SITE}${c.url}` })),
    },
  ];
  const cards = rows.map((r) =>
    `<li class="state-card"><h3><a href="/rvs/make/${esc(r.slug)}">${esc(r.name)}</a></h3><p class="state-meta"><strong>${r.units.toLocaleString("en-US")}</strong> RVs${r.indexable ? "" : " · limited inventory"}</p></li>`,
  ).join("");
  const html = pageShell({
    title,
    description,
    url,
    robots: "",
    ld,
    crumbs: crumbsFor({ kind: "makes" }),
    h1: title,
    lead: `Browse over 150,000 RVs from dealer websites by make. Each make page lists current units, models and stored floorplan codes from the MatchRV snapshot.`,
    stats: `<div class="stats"><div class="stat"><b>over 150,000</b>RVs</div><div class="stat"><b>${rows.length}</b>makes</div></div>`,
    body: `<ul class="grid">${cards}</ul><p><a href="/rvs">RVs by state</a> · <a href="${TACOMA_HUB_PATH}">RVs near Tacoma</a></p>`,
    page: 1,
    pages: 1,
    pageUrl: () => MAKES_DIRECTORY_PATH,
  });
  c.html.set(cacheKey, html);
  return html;
}

export function renderMakesDirectoryMarkdown(): string | null {
  const c = catalog();
  if (c.makes.size === 0) return null;
  const rows = [...c.makes.entries()]
    .map(([slug, units]) => ({ slug, name: c.makeNames.get(slug) ?? slug, units: units.length }))
    .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name));
  return [
    `# RVs for Sale by Make — MatchRV`,
    ``,
    `Canonical: ${SITE}${MAKES_DIRECTORY_PATH}`,
    ``,
    `MatchRV lists over 150,000 RVs from dealer websites.`,
    ``,
    ...rows.map((r) => `- [${r.name}](${SITE}/rvs/make/${r.slug}) — ${r.units.toLocaleString("en-US")} RVs`),
    ``,
  ].join("\n");
}

const HTML_CACHE_MAX = 300;

export function renderCatalogHubPage(path: string, page = 1, leads?: ReadonlyMap<string, string>): string | null {
  const k = parseCatalogPath(path);
  if (!k) return null;
  if (k.kind === "makes") return page === 1 ? renderMakesDirectory() : null;
  const c = catalog();
  const units = unitsFor(k);
  if (!units) return null;
  const pages = hubPageCount(units.length);
  if (!Number.isInteger(page) || page < 1 || page > pages) return null;
  const cacheKey = `${catalogPath(k)}|${page}${leads ? "|photo" : ""}`;
  const hit = c.html.get(cacheKey);
  if (hit) return hit;

  const firstUrl = `${SITE}${catalogPath(k)}`;
  const url = page > 1 ? `${firstUrl}?page=${page}` : firstUrl;
  const pageUrl = (n: number) => (n > 1 ? `${catalogPath(k)}?page=${n}` : catalogPath(k));
  const label = labelFor(k);
  const pageSuffix = page > 1 ? ` (Page ${page} of ${pages})` : "";
  const prices = units.map(advertisablePrice).filter((p): p is number => p != null).sort((a, b) => a - b);
  const dealers = new Set(units.map((u) => u.dealer.id)).size;
  const shown = units.slice((page - 1) * HUB_PAGE_UNITS, page * HUB_PAGE_UNITS);
  const priceRange = prices.length ? `${usd(prices[0]!)}–${usd(prices[prices.length - 1]!)}` : "";
  const where = k.kind === "tacoma" ? "near Tacoma" : "";
  const description = clipMeta(`${units.length.toLocaleString("en-US")} ${label.replace(/ for Sale$/, "")} for sale${where ? ` ${where}` : ""} at ${dealers} ${dealers === 1 ? "dealer" : "dealers"}${priceRange ? `, ${priceRange}` : ""}. Specs, photos and tow fit on MatchRV.`);
  const robots = isIndexableHubCount(units.length) ? "" : `<meta name="robots" content="noindex,follow">`;
  const crumbs = crumbsFor(k);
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
        itemListElement: shown.map((u, i) => ({
          "@type": "ListItem",
          position: (page - 1) * HUB_PAGE_UNITS + i + 1,
          url: unitUrl(u.id),
          name: u.title,
          item: vehicleLd(u),
        })),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.label, item: `${SITE}${c.url}` })),
    },
  ];
  const newCount = units.filter((u) => u.condition === "new").length;
  const usedCount = units.filter((u) => u.condition === "used").length;
  const stats = `<div class="stats">
<div class="stat"><b>${units.length.toLocaleString("en-US")}</b>listings</div>
<div class="stat"><b>${dealers}</b>dealerships</div>
${prices.length >= 5 ? `<div class="stat"><b>${esc(usd(pct(prices, 0.5)))}</b>median price</div>` : ""}
${newCount || usedCount ? `<div class="stat"><b>${newCount.toLocaleString("en-US")} / ${usedCount.toLocaleString("en-US")}</b>new / used</div>` : ""}
${k.kind === "tacoma" ? `<div class="stat"><b>${units.filter(meetsListingStandard).length.toLocaleString("en-US")}</b>listing-standard</div>` : ""}
</div>`;
  const pager = pages > 1 ? `<nav class="pager" aria-label="Pages">${page > 1 ? `<a rel="prev" href="${esc(pageUrl(page - 1))}">← Previous</a>` : ""} Page ${page} of ${pages} ${page < pages ? `<a rel="next" href="${esc(pageUrl(page + 1))}">Next →</a>` : ""}</nav>` : "";
  const html = pageShell({
    title: label + pageSuffix,
    description,
    url,
    robots,
    ld,
    crumbs,
    h1: label,
    lead: leadCopy(k, units).join(" "),
    stats,
    body: `${pages > 1 ? `<p class="muted">Most recently seen first. Showing ${((page - 1) * HUB_PAGE_UNITS + 1).toLocaleString("en-US")} to ${((page - 1) * HUB_PAGE_UNITS + shown.length).toLocaleString("en-US")} of ${units.length.toLocaleString("en-US")}.</p>` : ""}
<ul class="grid">${cardsHtml(shown, leads)}</ul>
${pager}
${relatedLinks(k, units)}
<h2>Not sure which one fits?</h2>
<p>Tell the <a href="/shop">MatchRV RV Outfitter</a> how you camp, who is coming and what you tow with, and it narrows this list to the units that actually fit. The <a href="/tow-guide">tow guide</a> explains GVWR, hitch weight and payload.</p>`,
    page,
    pages,
    pageUrl,
  });
  if (c.html.size >= HTML_CACHE_MAX) c.html.delete(c.html.keys().next().value!);
  c.html.set(cacheKey, html);
  return html;
}

export async function renderCatalogHubPageVisual(path: string, page = 1): Promise<string | null> {
  const k = parseCatalogPath(path);
  if (!k) return null;
  if (k.kind === "makes") return renderMakesDirectory();
  const units = unitsFor(k);
  if (!units) return null;
  const pages = hubPageCount(units.length);
  if (!Number.isInteger(page) || page < 1 || page > pages) return null;
  const shown = units.slice((page - 1) * HUB_PAGE_UNITS, page * HUB_PAGE_UNITS);
  const leads = new Map<string, string>();
  for (const unit of shown) {
    const lead = presentPhotoLedLead(unit.images);
    if (lead) leads.set(unit.id, lead);
  }
  return renderCatalogHubPage(path, page, leads);
}

export function renderCatalogMarkdown(data: CatalogPageData): string {
  const lines = [
    `# ${data.label}${data.page > 1 ? ` (page ${data.page} of ${data.pages})` : ""}`,
    ``,
    `${data.total.toLocaleString("en-US")} listings at ${data.dealers} ${data.dealers === 1 ? "dealership" : "dealerships"} ${data.locationLabel}, as MatchRV last saw them on each dealer's website. Confirm price and availability with the dealership.`,
    ``,
  ];
  for (const u of data.units) {
    const price = advertisablePrice(u);
    const facts = [
      price != null ? usd(price) : "Price on request",
      [dealerDisplayName(u), unitLocation(u)].filter(Boolean).join(", "),
    ].filter(Boolean).join(" · ");
    lines.push(`- [${u.title}](${unitUrl(u.id)}) — ${facts}`);
  }
  lines.push("", `Canonical: ${data.url}`, "");
  return lines.join("\n");
}

export { MIN_INDEXABLE_HUB_UNITS };
