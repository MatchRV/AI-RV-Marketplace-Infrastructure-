import { getLuxuryCatalogPool, publishedPrice } from "../services/swipe-deck";
import type { LuxuryEvaluatedEntry } from "./luxury-eligibility";
import { escapeHtml } from "./listing-seo";

const collections: Record<string, string> = {
  "/marathon": "Marathon Coach", "/loki": "LOKI Coach", "/newell": "Newell Coach",
  "/tiffin-diesel": "Tiffin", "/newmar": "Newmar",
};

/** Public asking prices only. Never substitute the range estimate used for inquiry-only units. */
export function coachExamples(entries: LuxuryEvaluatedEntry[], path: string) {
  const pool = entries.filter(({ decision: d, unit }) =>
    d.eligible && !d.isPriceOnRequest && !!publishedPrice(unit) && !!d.photos.leadExterior &&
    (path === "/prevost" ? d.isPrevostConversion :
      !collections[path] || (d.conversionBuilder ?? d.manufacturer) === collections[path]));
  pool.sort((a, b) => (b.unit.provenance.lastSeenAt ?? "").localeCompare(a.unit.provenance.lastSeenAt ?? "") ||
    b.unit.year - a.unit.year || a.unit.id.localeCompare(b.unit.id));
  const seen = new Set<string>();
  const first: LuxuryEvaluatedEntry[] = [], rest: LuxuryEvaluatedEntry[] = [];
  for (const entry of pool) {
    const group = entry.decision.displayMake || entry.unit.make;
    (seen.has(group) ? rest : first).push(entry);
    seen.add(group);
    if (first.length === 6) break;
  }
  return first.concat(rest).slice(0, 6);
}

export function renderCoachExamples(path: string): string {
  const criteria = '<p><strong>What verified means here</strong> · MatchRV screens listing data for coach type, model, powertrain or completed conversion, and an exterior photo. We do not inspect coaches. Confirm condition, availability and the asking price with the seller.</p>';
  try {
    const cards = coachExamples(getLuxuryCatalogPool().entries, path).map(({unit, decision: d}) => {
      const name = [unit.year, d.displayMake || unit.make, d.displayModel || unit.model].join(" ");
      const price = publishedPrice(unit)!.toLocaleString("en-US", {style:"currency",currency:"USD",maximumFractionDigits:0});
      const place = [unit.dealer.city, unit.dealer.state].filter(Boolean).join(", ");
      const href = "https://luxury.matchrv.com/listing/" + encodeURIComponent(unit.id);
      const photo = d.photos.leadExterior!;
      const img = /^https:\/\//i.test(photo) ? `<img loading="lazy" referrerpolicy="no-referrer" width="320" height="200" style="max-width:100%;object-fit:cover" src="${escapeHtml(photo)}" alt="${escapeHtml(name)}">` : "";
      return `<li><a href="${escapeHtml(href)}">${img}<h3>${escapeHtml(name)}</h3></a><strong>${price}</strong> ${escapeHtml(place)}</li>`;
    });
    if (cards.length) return `<section aria-label="Priced coaches"><h2>Coaches with published asking prices</h2><ul style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px;list-style:none;padding:0">${cards.join("")}</ul>${criteria}</section>`;
  } catch {
    console.warn("[luxury] Priced examples unavailable");
  }
  return '<p>No priced examples to show right now. <a href="https://luxury.matchrv.com/luxury-registry">Request a coach search</a>.</p>' + criteria;
}
