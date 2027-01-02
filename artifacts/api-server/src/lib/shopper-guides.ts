/**
 * Server-rendered shopper question pages at /guides/<slug>.
 * Copy comes from shopper-guide-config.ts. Counts, prices and listing
 * links come from the current inventory snapshot.
 */
import {
  evaluateTowFit,
  resolveTowVehicle,
  TOWABLE_TYPES,
  type CanonicalUnit,
} from "@workspace/agent-core";
import { getInventory, perSnapshot } from "../services/agent-inventory";
import { escapeHtml, safeJsonLd } from "./listing-seo";
import { rotateDealers } from "./dealer-mix";
import { HUB_CSS, listHubUrls } from "./inventory-hubs";
import { formatPublicCount, publicSnapshotStats } from "./public-snapshot";
import { presentPhotoLedLead } from "../services/listing-photo-present";
import {
  SHOPPER_GUIDE_BY_SLUG,
  SHOPPER_GUIDES,
  TOW_CAVEAT,
  type GuideFilter,
  type ShopperGuide,
} from "./shopper-guide-config";
import {
  advertisablePrice,
  dealerDisplayName,
  isIndexableUnit,
  RV_TYPE_LABEL,
  unitLocation,
  unitUrl,
} from "./unit-insights";

const SITE = "https://matchrv.com";
const SAMPLE_UNITS = 12;

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function clipMeta(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const stop = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("."));
  return `${(stop > 80 ? cut.slice(0, stop) : cut).trimEnd()}…`;
}

function isBunkhouse(unit: CanonicalUnit): boolean {
  const text = `${unit.title} ${unit.model} ${unit.floorplanCode ?? ""} ${unit.trim ?? ""}`;
  return /\bbunk(?:house|s)?\b/i.test(text) || /\bBH[A-Z0-9]*\b/.test(text);
}

function matchesFilter(unit: CanonicalUnit, filter: GuideFilter): boolean {
  if (!isIndexableUnit(unit)) return false;
  const price = advertisablePrice(unit);
  switch (filter.kind) {
    case "type_price":
      return unit.rvType === filter.rvType && price != null && price <= filter.maxPrice;
    case "types":
      return filter.rvTypes.includes(unit.rvType);
    case "bunkhouse":
      return unit.rvType === "travel_trailer" && isBunkhouse(unit);
    case "couples": {
      const sleeps = unit.sleeps.value;
      return (
        sleeps != null &&
        sleeps >= 2 &&
        sleeps <= 4 &&
        !isBunkhouse(unit) &&
        ["travel_trailer", "fifth_wheel", "class_b", "class_c", "popup_camper"].includes(unit.rvType)
      );
    }
    case "tow": {
      if (!TOWABLE_TYPES.includes(unit.rvType)) return false;
      const tow = resolveTowVehicle(`${filter.vehicleQuery} rated ${filter.maxLbs} lbs`);
      const fit = evaluateTowFit(unit, tow);
      return fit.verdict === "fits_with_margin" || fit.verdict === "marginal";
    }
    case "all_priced":
      return price != null;
  }
}

interface GuideLive {
  units: CanonicalUnit[];
  examples?: CanonicalUnit[];
  count: number;
  dealers: number;
  low: number | null;
  high: number | null;
  byType: Array<{ type: string; label: string; count: number; low: number | null; high: number | null }>;
}

/** Keep the full market count separate from the comparison shortlist. */
export function comparisonTrailers(units: CanonicalUnit[]): CanonicalUnit[] {
  const rows = units.filter(u => {
    const price = advertisablePrice(u);
    return price != null && price > 0 && price <= 30_000 && u.rvType === "travel_trailer"
      && !/\b(?:salvage|parts only|as[- ]is|wholesale only|handyman|water damage|project trailer|rebuildable)\b/i.test(u.title)
      && u.images.length >= 3 && presentPhotoLedLead(u.images);
  });
  if (!rows.length) return [];
  const published = new Map(rows.map(u => [u, advertisablePrice(u)!]));
  const price = (u: CanonicalUnit) => published.get(u)!;
  const prices = rows.map(price).sort((a, b) => a - b);
  const median = prices[Math.floor(prices.length / 2)];
  const completeness = (u: CanonicalUnit) =>
    Number(!!u.dryWeightLbs?.value) + Number(!!u.sleeps?.value) + Number(!!u.floorplanCode);
  const ranked = rows.filter(u => price(u) >= prices[Math.floor(prices.length * 0.1)])
    .sort((a, b) => completeness(b) - completeness(a) ||
      Math.abs(price(a) - median) - Math.abs(price(b) - median) ||
      b.year - a.year || a.id.localeCompare(b.id));
  return rotateDealers(ranked).slice(0, SAMPLE_UNITS);
}

const liveFor = perSnapshot(() => {
  const units = getInventory().units;
  const map = new Map<string, GuideLive>();
  for (const guide of SHOPPER_GUIDES) {
    const matched = units.filter((u) => matchesFilter(u, guide.filter));
    matched.sort((a, b) => (advertisablePrice(a) ?? 9e9) - (advertisablePrice(b) ?? 9e9) || a.title.localeCompare(b.title));
    const prices = matched.map(advertisablePrice).filter((p): p is number => p != null).sort((a, b) => a - b);
    const typeMap = new Map<string, CanonicalUnit[]>();
    for (const u of matched) {
      const list = typeMap.get(u.rvType) ?? [];
      list.push(u);
      typeMap.set(u.rvType, list);
    }
    map.set(guide.slug, {
      units: matched,
      examples: guide.slug === "best-travel-trailers-under-30000" ? comparisonTrailers(matched) : undefined,
      count: matched.length,
      dealers: new Set(matched.map((u) => u.dealer.id).filter(Boolean)).size,
      low: prices[0] ?? null,
      high: prices[prices.length - 1] ?? null,
      byType: [...typeMap.entries()]
        .map(([type, list]) => {
          const p = list.map(advertisablePrice).filter((n): n is number => n != null).sort((a, b) => a - b);
          return { type, label: RV_TYPE_LABEL[type] ?? type, count: list.length, low: p[0] ?? null, high: p[p.length - 1] ?? null };
        })
        .sort((a, b) => b.count - a.count),
    });
  }
  return map;
});

export function shopperGuideUrls(): string[] {
  return [`${SITE}/guides`, ...SHOPPER_GUIDES.map((g) => `${SITE}/guides/${g.slug}`)];
}

export function renderShopperGuide(slug: string): string | null {
  const guide = SHOPPER_GUIDE_BY_SLUG.get(slug);
  if (!guide) return null;
  return renderGuidePage(guide, liveFor().get(slug)!);
}

export function renderShopperGuideIndex(): string {
  const stats = publicSnapshotStats();
  const title = "RV shopping questions, answered from dealer listings";
  const description = clipMeta(
    `${SHOPPER_GUIDES.length} MatchRV guides on price, tow ratings and RV types, with counts from the ${stats.builtOn ?? "current"} inventory snapshot.`,
  );
  const items = SHOPPER_GUIDES.map(
    (g) => `<li class="state-card"><h3><a href="/guides/${escapeHtml(g.slug)}">${escapeHtml(g.title)}</a></h3><p class="state-meta">${escapeHtml(g.question)}</p></li>`,
  ).join("");
  return pageShell({
    title,
    description,
    url: `${SITE}/guides`,
    body: `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">MatchRV</a> › Guides</nav>
<h1>RV shopping questions</h1>
<p class="lead">Plain answers for common RV shopping questions. Live counts and prices come from the MatchRV inventory snapshot${stats.builtOn ? ` built on ${escapeHtml(stats.builtOn)}` : ""} (${formatPublicCount(stats.units)} units from ${formatPublicCount(stats.dealers)} dealers).</p>
<ul class="grid">${items}</ul>
<p>Older buyer guides remain at <a href="/guides/how-to-buy-a-used-rv">How to buy a used RV</a>, <a href="/guides/rv-cost-guide">RV cost guide</a> and <a href="/guides/tow-vehicle-guide">tow vehicle guide</a>.</p>`,
    faqs: [],
  });
}

function existingHubLinks(guide: ShopperGuide): Array<{ href: string; label: string }> {
  const hubs = new Set(listHubUrls().map((u) => new URL(u).pathname));
  return guide.hubLinks.filter((l) => !l.href.startsWith("/rvs/") || hubs.has(l.href) || l.href === "/rvs");
}

function renderGuidePage(guide: ShopperGuide, live: GuideLive): string {
  const stats = publicSnapshotStats();
  const compare = guide.slug === "best-travel-trailers-under-30000";
  const range = !compare && live.low != null && live.high != null ? `${usd(live.low)}–${usd(live.high)}` : null;
  const description = clipMeta(
    `${guide.title.replace(/\?$/, "")}: ${formatPublicCount(live.count)} matching units${range ? `, ${range}` : ""} in the current MatchRV snapshot.`,
  );
  const sample = live.examples ?? live.units.slice(0, SAMPLE_UNITS);
  const cards = sample
    .map((u) => {
      const photo = presentPhotoLedLead(u.images);
      const price = advertisablePrice(u);
      const loc = unitLocation(u);
      const facts = [u.dryWeightLbs?.value && Math.round(u.dryWeightLbs.value).toLocaleString("en-US") + " lb dry", u.sleeps?.value && "Sleeps " + u.sleeps.value].filter(Boolean).join(" · ");
      return `<li class="card"><a href="${escapeHtml(unitUrl(u.id))}">${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(u.title)}" width="800" height="600" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}<div class="body"><div class="t">${escapeHtml(u.title)}</div><div class="p">${price != null ? escapeHtml(usd(price)) : "Price on request"}</div><div class="m">${escapeHtml(dealerDisplayName(u))}${loc ? ` · ${escapeHtml(loc)}` : ""}</div>${compare && facts ? `<div class="m">${escapeHtml(facts)}</div>` : ""}</div></a></li>`;
    })
    .join("");

  const typeRows = live.byType
    .map((t) => `<li>${escapeHtml(t.label)}: ${formatPublicCount(t.count)} units${t.low != null && t.high != null ? `, ${usd(t.low)}–${usd(t.high)}` : ""}</li>`)
    .join("");

  const towBlock = guide.towSources?.length
    ? `<h2>Published tow ratings</h2>
<ul>${guide.towSources
        .map(
          (s) =>
            `<li><strong>${escapeHtml(s.vehicle)}</strong> (${escapeHtml(s.years)}): up to ${s.maxLbs.toLocaleString("en-US")} lbs${s.minLbs != null ? `; some configurations ${s.minLbs.toLocaleString("en-US")} lbs` : ""}. ${escapeHtml(s.note)} Source: <a href="${escapeHtml(s.sourceUrl)}" rel="noopener noreferrer">${escapeHtml(s.sourceName)}</a>.</li>`,
        )
        .join("")}</ul>
<p>${escapeHtml(TOW_CAVEAT)}</p>
<p>Matching units below use MatchRV tow-fit checks against the published maximum for this page, with the usual 20% planning margin. Confirm the rating on your own truck.</p>`
    : "";

  const hubLinks = existingHubLinks(guide);
  const snapshotLine = stats.builtOn
    ? `Inventory snapshot built on ${stats.builtOn}: ${formatPublicCount(stats.units)} units from ${formatPublicCount(stats.dealers)} dealers.`
    : `Inventory snapshot: ${formatPublicCount(stats.units)} units from ${formatPublicCount(stats.dealers)} dealers.`;

  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">MatchRV</a> › <a href="/guides">Guides</a> › ${escapeHtml(guide.title)}</nav>
<h1>${escapeHtml(guide.question)}</h1>
<p class="lead">${escapeHtml(guide.answer)}</p>
<div class="stats">
<div class="stat"><b>${formatPublicCount(live.count)}</b>matching units</div>
<div class="stat"><b>${formatPublicCount(live.dealers)}</b>dealerships</div>
${range ? `<div class="stat"><b>${escapeHtml(range)}</b>asking price range</div>` : ""}
</div>
<p class="lead">${escapeHtml(snapshotLine)}</p>
${towBlock}
<h2>Live inventory</h2>
${compare && live.count ? `<p>For comparison, we start near the median asking price, skip the lowest tenth of prices and look for at least three photos. We favor listings with a floorplan code, dry weight and sleeping capacity, then rotate dealers. Inspect the trailer before buying.</p><p><a href="/shop?type=travel_trailer&amp;price_max=30000">See all travel trailers up to $30,000</a></p>` : live.count ? `<p>${formatPublicCount(live.count)} matching units in this snapshot${range ? `, with asking prices from ${usd(live.low!)} to ${usd(live.high!)}` : ""}.</p>` : `<p>No matching units are in the current snapshot. Check back after the next inventory update, or <a href="/shop">search all RVs</a>.</p>`}
${!compare && typeRows ? `<ul>${typeRows}</ul>` : ""}
${cards ? `<ul class="grid">${cards}</ul>` : ""}
${!compare && live.count > SAMPLE_UNITS ? `<p>Showing ${SAMPLE_UNITS} of ${formatPublicCount(live.count)} matching listings, lowest asking price first.</p>` : ""}
${hubLinks.length ? `<h2>Related pages</h2><ul class="links">${hubLinks.map((l) => `<li><a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a></li>`).join("")}</ul>` : ""}
<h2>FAQ</h2>
${guide.faqs.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join("\n")}
<p>MatchRV does not sell RVs. Confirm price, availability and specs with the dealership.</p>`;

  return pageShell({
    title: guide.title,
    description,
    url: `${SITE}/guides/${guide.slug}`,
    body,
    faqs: guide.faqs,
  });
}

function pageShell(opts: { title: string; description: string; url: string; body: string; faqs: Array<{ q: string; a: string }> }): string {
  const faqLd = opts.faqs.length
    ? `<script type="application/ld+json">${safeJsonLd({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: opts.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      })}</script>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)} | MatchRV</title>
<meta name="description" content="${escapeHtml(opts.description)}">
<link rel="canonical" href="${escapeHtml(opts.url)}">
<link rel="icon" href="/favicon.ico">
<meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(opts.title)} | MatchRV">
<meta property="og:description" content="${escapeHtml(opts.description)}">
<meta property="og:url" content="${escapeHtml(opts.url)}">
<meta property="og:site_name" content="MatchRV">
<meta property="og:image" content="https://matchrv.com/home-assets/hero-night.webp">
${faqLd}
<style>${HUB_CSS}
details{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 16px;margin:10px 0}summary{cursor:pointer;font-weight:700}
</style>
</head>
<body>
<header><div class="wrap"><a class="brand" href="/">Match<span>RV</span></a><nav><a href="/shop">Shop</a><a href="/swipe">Swipe or browse</a><a href="/outfitter">Ask AI</a><a href="/compare">Compare</a><a href="/guides">Guides</a><a href="/rvs">By State</a><a href="/tow-guide">Tow Fit</a></nav></div></header>
<main class="wrap">
${opts.body}
</main>
<footer><div class="wrap"><a href="/">Home</a> · <a href="/guides">Guides</a> · <a href="/rvs">RVs by state</a> · <a href="/about">About</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></div></footer>
</body>
</html>`;
}

export function isShopperGuidePath(path: string): boolean {
  if (path === "/guides" || path === "/guides/") return true;
  const m = /^\/guides\/([a-z0-9-]+)\/?$/.exec(path);
  return Boolean(m && SHOPPER_GUIDE_BY_SLUG.has(m[1]!));
}
