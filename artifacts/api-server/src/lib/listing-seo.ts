/**
 * Crawler-readable unit page injection (MAT-32 lite).
 * Same HTML for humans and bots — no UA sniffing / cloaking.
 */
import { publicListingId, type CanonicalUnit } from "@workspace/agent-core";
import { presentListingPhotos } from "../services/listing-photo-present";
import { isBoilerplateDescription } from "./description-boilerplate";
import {
  advertisablePrice,
  bareTitle,
  buildUnitInsights,
  dealerDisplayName,
  type UnitInsights,
} from "./unit-insights";

const SITE = "https://matchrv.com";

export interface ListingSeoOptions {
  origin?: string;
  siteName?: string;
  stripSitewideJsonLd?: boolean;
  brandHub?: { label: string; url: string } | null;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** JSON-LD must not contain a literal `</script>` sequence. */
export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function isRealVin(vin: string | null | undefined): vin is string {
  return typeof vin === "string" && /^[A-HJ-NPR-Z0-9]{17}$/i.test(vin.trim());
}

/**
 * schema.org availability for a unit, or `undefined` when MatchRV doesn't know.
 * Unknown stays unknown: an `unknown` status emits no availability at all
 * (never InStock). `pending` means a buyer has it on hold → Reserved.
 */
export function availability(unit: Pick<CanonicalUnit, "status">): string | undefined {
  if (unit.status === "available") return "https://schema.org/InStock";
  if (unit.status === "pending") return "https://schema.org/Reserved";
  if (unit.status === "sold") return "https://schema.org/SoldOut";
  if (unit.status === "removed") return "https://schema.org/OutOfStock";
  return undefined;
}

function condition(unit: CanonicalUnit): string {
  return unit.condition === "new"
    ? "https://schema.org/NewCondition"
    : "https://schema.org/UsedCondition";
}

export function listingCanonicalUrl(unitId: string, origin = SITE): string {
  // Keep colon ids readable in paths (browsers + our SPA accept them).
  // publicListingId is a no-op except for ids that embed a dealer URL.
  return `${origin}/listing/${publicListingId(unitId)}`;
}

export function buildUnitJsonLd(unit: CanonicalUnit, options?: ListingSeoOptions): Record<string, unknown> {
  const origin = options?.origin ?? SITE;
  const url = listingCanonicalUrl(unit.id, origin);
  // A price that fails the sanity checks (below the class floor, or
  // contradicted by the dealer's own text) is not advertised.
  const price = advertisablePrice(unit);
  const photos = listingPhotos(unit, 5);
  const seller: Record<string, unknown> = {
    "@type": "AutoDealer",
    name: dealerDisplayName(unit),
    address: {
      "@type": "PostalAddress",
      addressLocality: unit.dealer.city || undefined,
      addressRegion: unit.dealer.state || undefined,
      addressCountry: "US",
    },
  };
  if (unit.dealer.website) seller.url = unit.dealer.website;

  const offer: Record<string, unknown> = {
    "@type": "Offer",
    url,
    priceCurrency: "USD",
    itemCondition: condition(unit),
    seller,
  };
  const avail = availability(unit);
  if (avail) offer.availability = avail;
  if (typeof price === "number" && Number.isFinite(price)) {
    offer.price = price;
  }

  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["Product", "Vehicle"],
    name: unit.title,
    brand: { "@type": "Brand", name: unit.make },
    model: unit.model,
    vehicleModelDate: String(unit.year),
    url,
    offers: offer,
  };
  if (photos.length) ld.image = photos.length === 1 ? photos[0] : photos;
  if (isRealVin(unit.vin)) ld.vehicleIdentificationNumber = unit.vin.trim().toUpperCase();
  if (unit.description && !isBoilerplateDescription(unit.description)) ld.description = unit.description.slice(0, 500);
  return ld;
}

function breadcrumbJsonLd(unit: CanonicalUnit, insights: UnitInsights, options?: ListingSeoOptions): Record<string, unknown> {
  const origin = options?.origin ?? SITE;
  const siteName = options?.siteName ?? "MatchRV";
  const hub = options?.brandHub !== undefined ? options.brandHub : insights.hub;
  const items: Array<{ name: string; item: string }> = [{ name: siteName, item: `${origin}/` }];
  if (hub) items.push({ name: hub.label, item: hub.url });
  items.push({ name: unit.title, item: listingCanonicalUrl(unit.id, origin) });
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, item: x.item })),
  };
}

export function buildListingHeadInjection(
  unit: CanonicalUnit,
  insights: UnitInsights = buildUnitInsights(unit),
  options?: ListingSeoOptions,
): string {
  const origin = options?.origin ?? SITE;
  const siteName = options?.siteName ?? "MatchRV";
  const url = listingCanonicalUrl(unit.id, origin);
  const title = origin === "https://luxury.matchrv.com"
    ? insights.seo.title.replace(/\|\s*MatchRV$/, "| MatchRV Luxury")
    : insights.seo.title;
  const desc = insights.seo.description;
  const image = listingPhotos(unit, 1)[0] ?? `${SITE}/opengraph.jpg`;
  const ld = safeJsonLd(buildUnitJsonLd(unit, options));
  const crumbs = safeJsonLd(breadcrumbJsonLd(unit, insights, options));

  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(desc)}" />`,
    // Pages that add nothing over the dealer's listing, or whose data failed a
    // check, stay out of the index but still pass link equity.
    // A listing the dealer no longer shows is served with 410 and noindex.
    ...(insights.indexable && !isGoneListing(unit) ? [] : [`<meta name="robots" content="noindex, follow" />`]),
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:type" content="product" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(desc)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(unit.title)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(siteName)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(desc)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    `<script type="application/ld+json" id="matchrv-unit-jsonld">${ld}</script>`,
    `<script type="application/ld+json" id="matchrv-unit-breadcrumbs">${crumbs}</script>`,
  ].join("\n    ");
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** A listing that is gone from the dealer's site: served with 410 and kept out of the index. */
export function isGoneListing(unit: Pick<CanonicalUnit, "status">): boolean {
  return unit.status === "sold" || unit.status === "removed";
}

/** Buyer-app routes for a unit (the app reads the raw unit id). */
export function appInquiryUrl(unitId: string): string {
  return `/app/inquiry/${encodeURIComponent(unitId)}`;
}
export function appDetailUrl(unitId: string): string {
  return `/app/rv/${encodeURIComponent(unitId)}`;
}

/**
 * Photos worth showing: http(s) URLs that look like images, de-duplicated by
 * file stem so a dealer's resized copies ("-562x422") count once.
 */
export function listingPhotos(unit: Pick<CanonicalUnit, "images">, max = 8): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of unit.images ?? []) {
    if (typeof raw !== "string" || !/^https?:\/\//i.test(raw)) continue;
    let path: string;
    try {
      path = new URL(raw).pathname;
    } catch {
      continue;
    }
    const file = path.split("/").pop() ?? "";
    // "/.png" style entries are page URLs with an extension glued on, not photos.
    if (!file || file.startsWith(".")) continue;
    const stem = file.replace(/-\d{2,4}x\d{2,4}(?=\.[a-z]+$)/i, "").toLowerCase();
    if (seen.has(stem)) continue;
    seen.add(stem);
    out.push(raw);
  }
  // Floorplans stay in the gallery, after the photos. Slice after the reorder
  // so a share image is not the drawing just because the dealer listed it first.
  return presentListingPhotos(out).slice(0, max);
}

function photoGallery(unit: CanonicalUnit): string {
  const photos = listingPhotos(unit);
  if (!photos.length) return "";
  const name = bareTitle(unit) || unit.title;
  const items = photos
    .map((src, i) => {
      const alt = `${name}, photo ${i + 1} of ${photos.length}`;
      // First photo is the main image: load it now. The rest wait until scrolled to.
      const load = i === 0 ? `fetchpriority="high"` : `loading="lazy"`;
      return `<li><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="800" height="600" ${load} decoding="async" referrerpolicy="no-referrer" style="max-width:100%;height:auto;aspect-ratio:4/3;object-fit:cover"></li>`;
    })
    .join("");
  return `<section id="photos"><h2>Photos</h2><ul style="list-style:none;padding:0">${items}</ul><p>Photos from the dealer's listing.</p></section>`;
}

/**
 * Crawler-readable unit page. Everything MatchRV adds over the dealer's
 * listing is here: specs with their source, the tow check, price context
 * against similar listings, similar units and the shopping hub. React
 * replaces it on mount and shows the same sections (ListingInsights).
 */
export function buildListingBodySummary(
  unit: CanonicalUnit,
  insights: UnitInsights = buildUnitInsights(unit),
  options?: ListingSeoOptions,
): string {
  const origin = options?.origin ?? SITE;
  const siteName = options?.siteName ?? "MatchRV";
  const hub = options?.brandHub !== undefined ? options.brandHub : insights.hub;
  const isLuxury = origin === "https://luxury.matchrv.com";
  const dealer = dealerDisplayName(unit);
  const advertised = advertisablePrice(unit);
  const price = advertised != null ? usd(advertised) : "Price on request";
  const cond = unit.condition === "new" ? "New" : unit.condition === "used" ? "Used" : "";
  const parts: string[] = [];
  if (hub) {
    parts.push(`<nav aria-label="Breadcrumb"><a href="/">${escapeHtml(siteName)}</a> › <a href="${escapeHtml(hub.url)}">${escapeHtml(hub.label)}</a></nav>`);
  } else if (isLuxury) {
    parts.push(`<nav aria-label="Breadcrumb"><a href="https://luxury.matchrv.com/">MatchRV Luxury</a></nav>`);
  }
  parts.push(
    `<h1>${escapeHtml(unit.title)}</h1>`,
    `<p>${escapeHtml([cond, `${unit.year} ${unit.make} ${unit.model}`.replace(/\s+/g, " ").trim(), insights.typeLabel].filter(Boolean).join(" "))}</p>`,
    `<p>Price: ${escapeHtml(price)}</p>`,
    `<p>Dealer: ${escapeHtml(dealer)}${insights.location ? ` — ${escapeHtml(insights.location)}` : ""}</p>`,
  );
  // Freshness, stated plainly: what the dealer's site showed and when MatchRV
  // last saw it. Unknown status prints nothing (never "available").
  const statusText = unit.status === "available" ? "Listed as available" : unit.status === "pending" ? "Listed as sale pending" : unit.status === "sold" ? "Listed as sold" : unit.status === "removed" ? "No longer listed" : null;
  const seenOn = /^\d{4}-\d{2}-\d{2}/.test(unit.provenance.lastSeenAt ?? "") ? unit.provenance.lastSeenAt.slice(0, 10) : null;
  if (statusText && seenOn) parts.push(`<p>Availability: ${escapeHtml(statusText)} on the dealer's site when MatchRV last saw it on <time datetime="${escapeHtml(seenOn)}">${escapeHtml(seenOn)}</time>. Confirm with the dealership.</p>`);
  else if (seenOn) parts.push(`<p>Last seen on the dealer's site: <time datetime="${escapeHtml(seenOn)}">${escapeHtml(seenOn)}</time>. Confirm availability with the dealership.</p>`);
  if (isGoneListing(unit)) {
    parts.push(`<p><strong>This RV is no longer listed by the dealer.</strong>${insights.hub ? ` <a href="${escapeHtml(insights.hub.url)}">See ${escapeHtml(insights.hub.label)}</a>.` : ` <a href="/rvs">Browse RVs for sale</a>.`}</p>`);
  } else {
    // Contact goes through MatchRV's two-step inquiry (preview, then confirm), same as the app button.
    parts.push(`<p><a href="${escapeHtml(appInquiryUrl(unit.id))}" rel="nofollow">Contact Dealer</a> · <a href="${escapeHtml(appDetailUrl(unit.id))}" rel="nofollow">Open in the MatchRV app</a></p>`);
  }
  parts.push(photoGallery(unit));

  if (insights.priceContext) {
    parts.push(`<section id="price-context"><h2>How this price compares</h2><p>${escapeHtml(insights.priceContext.summary)}</p></section>`);
  }
  if (insights.tow) {
    const t = insights.tow;
    const list = (label: string, names: string[]) =>
      names.length ? `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(names.join(", "))}</p>` : "";
    parts.push(
      `<section id="tow-check"><h2>What can tow it</h2><p>${escapeHtml(t.summary)}</p>${list("Rated with margin in any configuration", t.comfortable)}${list("Some configurations only", t.dependsOnConfig)}${list("Not rated for it", t.tooHeavy)}<p>Planning guidance from MatchRV's tow reference table, not a safety determination. Check your vehicle's door-jamb sticker and owner's manual. <a href="/tow-guide">How tow ratings work</a>.</p></section>`,
    );
  }
  if (insights.specs.length) {
    const rows = insights.specs.map((r) => `<tr><th scope="row">${escapeHtml(r.label)}</th><td>${escapeHtml(r.value)}</td><td>${escapeHtml(r.source)}</td></tr>`).join("");
    parts.push(`<section id="specs"><h2>Specs</h2><table><thead><tr><th>Spec</th><th>Value</th><th>Source</th></tr></thead><tbody>${rows}</tbody></table></section>`);
  }
  if (insights.offGrid) {
    const o = insights.offGrid;
    parts.push(`<section id="off-grid"><h2>Off-grid readiness</h2><p>MatchRV off-grid score: ${escapeHtml(String(o.score))} out of 100, from ${escapeHtml(o.knownInputs.join("; "))}.${o.missingInputs.length ? ` Not stated by the dealer: ${escapeHtml(o.missingInputs.join(", "))}.` : ""}</p></section>`);
  }
  if (insights.dealerDescription) {
    parts.push(`<section id="dealer-description"><h2>From ${escapeHtml(dealer)}'s listing</h2><blockquote>${escapeHtml(insights.dealerDescription)}</blockquote></section>`);
  }
  if (insights.similar.length) {
    const items = insights.similar.map((s) => `<li><a href="${escapeHtml(s.url)}">${escapeHtml(s.title)}</a>${s.priceUsd != null ? ` — ${escapeHtml(usd(s.priceUsd))}` : ""}${s.location ? `, ${escapeHtml(s.location)}` : ""}</li>`).join("");
    parts.push(`<section id="similar"><h2>Similar ${escapeHtml(bareTitle(unit).replace(/^\d{4}\s+/, ""))} listings</h2><ul>${items}</ul></section>`);
  }
  if (hub) parts.push(`<p><a href="${escapeHtml(hub.url)}">See all ${escapeHtml(hub.label.replace(/ for Sale in /, " in "))}</a></p>`);
  parts.push(`<p><a href="${escapeHtml(listingCanonicalUrl(unit.id, origin))}">View on ${escapeHtml(siteName)}</a></p>`);
  return `<div id="matchrv-crawler-summary" data-unit-id="${escapeHtml(unit.id)}">${parts.join("")}</div>`;
}

export function buildUnknownListingHead(unitId: string, options?: ListingSeoOptions): string {
  // Unknown ids stay on the URL that was requested. Do not mint a slug for
  // a unit MatchRV does not have.
  const origin = options?.origin ?? SITE;
  const siteName = options?.siteName ?? "MatchRV";
  const url = `${origin}/listing/${unitId}`;
  return [
    `<title>Listing not found | ${escapeHtml(siteName)}</title>`,
    `<meta name="robots" content="noindex" />`,
    `<meta name="description" content="This RV listing was not found on ${escapeHtml(siteName)}." />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
  ].join("\n    ");
}

/**
 * Drop the SPA shell's generic title, description, Open Graph and canonical
 * tags so crawlers see only the page-specific tags that follow.
 * Attribute order varies (`data-rh` may come first).
 */
export function stripShellSeoTags(shellHtml: string, options?: { stripSitewideJsonLd?: boolean }): string {
  let out = shellHtml
    .replace(/<title>[^<]*<\/title>/gi, "")
    .replace(/<meta\b[^>]*(?:name|property)=["'](?:description|og:site_name|og:title|og:description|og:url|og:type|og:image|og:image:alt|twitter:title|twitter:description|twitter:image|twitter:card)["'][^>]*>/gi, "")
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, "");
  if (options?.stripSitewideJsonLd) {
    out = out.replace(/<script\s+type=["']application\/ld\+json["']>\s*\{[\s\S]*?<\/script>\s*/gi, "");
  }
  return out;
}

/**
 * Inject unit-specific head tags + crawler summary into the SPA shell.
 * Replaces the default <title> and description; appends OG/JSON-LD before </head>.
 * Puts a noscript-visible summary inside #root (React replaces on mount).
 */
export function injectListingIntoShell(
  shellHtml: string,
  unit: CanonicalUnit | null,
  unitId: string,
  options?: ListingSeoOptions,
): string {
  const insights = unit ? buildUnitInsights(unit) : null;
  const isLuxury = options?.origin === "https://luxury.matchrv.com";
  const headExtra = unit && insights ? buildListingHeadInjection(unit, insights, options) : buildUnknownListingHead(unitId, options);
  const bodySummary = unit && insights
    ? buildListingBodySummary(unit, insights, options)
    : isLuxury
      ? `<div id="matchrv-crawler-summary"><h1>Coach listing not found</h1><p>This motorcoach is not in MatchRV Luxury's verified active catalog. It may have been sold or withdrawn.</p><p><a href="https://luxury.matchrv.com/">Browse verified luxury motorcoaches</a> · <a href="https://luxury.matchrv.com/luxury-guides">Read Luxury Buyer Guides</a></p></div>`
      : `<div id="matchrv-crawler-summary"><h1>Listing not found</h1><p>This RV is not in MatchRV's current inventory. The dealer may have sold it or taken it down.</p><p><a href="/rvs">Browse RVs for sale by type and state</a> · <a href="/app/">Search all RVs in the MatchRV app</a></p></div>`;

  let html = stripShellSeoTags(shellHtml, { stripSitewideJsonLd: options?.stripSitewideJsonLd });
  html = html.replace(/<\/head>/i, `    ${headExtra}\n  </head>`);
  html = html.replace(
    /<div id="root"><\/div>/i,
    `<div id="root">${bodySummary}</div>`,
  );
  return html;
}
