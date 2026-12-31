import { buildCorpus, extractSpecsFromText, type CanonicalUnit } from "@workspace/agent-core";
import { cleanDescriptionText } from "../lib/description-boilerplate";

const fields = ["lengthFt", "sleeps", "slideouts", "dryWeightLbs", "gvwrLbs", "hitchWeightLbs",
  "freshWaterGal", "greyWaterGal", "blackWaterGal", "entryDoors"] as const;

// Different branches of a dealer group can publish one vehicle. Only join a
// stock record to a VIN record on the identical unit page, with corroboration.
export function stockPage(u: CanonicalUnit): string | null {
  const url = u.provenance?.listingUrl;
  const stock = u.stockNumber?.trim().toUpperCase();
  if (!url || !stock || stock.length < 4 || !/^https?:\/\/[^/]+\/[^?#]*\d{3}/i.test(url)) return null;
  return url + "|" + stock;
}

function supplement(target: CanonicalUnit, source: CanonicalUnit) {
  for (const field of fields) {
    const fact = source[field];
    if (target[field]?.value == null && fact?.value != null && fact.source === "dealer_listing") {
      target[field] = { ...fact };
    }
  }
  if (!cleanDescriptionText(target.description)) {
    const text = cleanDescriptionText(source.description);
    if (text) target.description = text;
  }
}

// Only parse explicit, unit-level labels. No model-number decoding, tow
// ratings inferred from prose, size badges or borrowed floorplan specs.
const labels = [
  ["sleeps", /\bsleeps(?:\s+up\s+to)?\s*:?\s*(\d{1,2})\b(?!\s*(?:[-–/+]|\bto\b|\bor\b))/gi, 1, 14],
  ["slideouts", /\b(?:# of |number of )?slide[ -]?outs?\s*:\s*(\d)\b/gi, 0, 6],
  ["freshWaterGal", /\bfresh water(?: tank)?(?: capacity)?\s*:\s*(\d{1,3})\s*gal(?:lons?)?\b/gi, 1, 300],
  ["greyWaterGal", /\bgr[ae]y water(?: tank)?(?: capacity)?\s*:\s*(\d{1,3})\s*gal(?:lons?)?\b/gi, 1, 300],
  ["blackWaterGal", /\bblack water(?: tank)?(?: capacity)?\s*:\s*(\d{1,3})\s*gal(?:lons?)?\b/gi, 1, 300],
] as const;

export function fillLabeledSpecs(u: CanonicalUnit) {
  const labelsOnly = (u.features ?? []).filter(s => typeof s === "string" &&
    /^(?:sleeps|(?:# of |number of )?slide[ -]?outs?|(?:fresh|gr[ae]y|black) water|(?:exterior |overall )?length)\b/i.test(s.trim()));
  const relevant = /\bsleeps\b|water.{0,16}:|slide.{0,6}:|(?:exterior |overall )?length\s*:/i;
  if (!labelsOnly.length && !relevant.test(u.description ?? "")) return;
  const description = cleanDescriptionText(u.description);
  const text = [description, ...labelsOnly].filter(Boolean).join("\n");
  if (!text) return;
  if (u.lengthFt?.value == null && /\b(?:(?:exterior|overall) length|length)\s*:/i.test(text)) {
    const lengths = new Set<number>();
    for (const line of text.split(/\n|[;!]|\.\s/)) {
      if (!/\b(?:(?:exterior|overall) length|length)\s*:/i.test(line) || /\b(?:bed|awning|garage|box|body|slide|sofa|dinette|shower|to|or)\b/i.test(line)) continue;
      for (const part of line.split(/(?=\b(?:(?:exterior|overall) length|length)\s*:)/i)) {
        if (!/^(?:(?:exterior|overall) length|length)\s*:/i.test(part)) continue;
        const ft = extractSpecsFromText(buildCorpus(null, part, [])).lengthFt;
        if (ft != null) lengths.add(ft);
      }
    }
    if (lengths.size === 1) u.lengthFt = { value: [...lengths][0], source: "derived_text", confidence: "medium", sourceUrl: u.provenance?.listingUrl };
  }
  for (const [key, pattern, min, max] of labels) {
    if (u[key]?.value != null) continue;
    const values = new Set(Array.from(text.matchAll(pattern), m => Number(m[1])));
    const [value] = values;
    if (values.size !== 1 || value < min || value > max) continue;
    u[key] = { value, source: "derived_text", confidence: "medium", sourceUrl: u.provenance?.listingUrl };
  }
}

// Never copy price, location, status, photos or observation date between records.
export function recoverListingFacts(units: CanonicalUnit[]) {
  const stock = new Map<string, CanonicalUnit | null>();
  const pairs = new Map<string, CanonicalUnit | null>();
  for (const u of units) {
    fillLabeledSpecs(u);
    if (!u.id.startsWith("stk:")) continue;
    const key = stockPage(u);
    if (key) stock.set(key, stock.has(key) ? null : u);
  }
  for (const u of units) {
    if (!u.vin || !u.id.startsWith("vin:")) continue;
    const key = stockPage(u);
    if (key && stock.get(key)) pairs.set(key, pairs.has(key) ? null : u);
  }
  for (const [key, a] of pairs) {
    const b = stock.get(key);
    if (!a || !b || (b.vin && b.vin !== a.vin) || a.year !== b.year || a.rvType !== b.rvType ||
        a.make.toLowerCase() !== b.make.toLowerCase() || a.provenance.dealerDomain !== b.provenance.dealerDomain ||
        a.status !== "available" || b.status !== "available") continue;
    if (fields.some(k => a[k]?.source === "dealer_listing" && b[k]?.source === "dealer_listing" &&
        a[k].value != null && b[k].value != null && a[k].value !== b[k].value)) continue;
    supplement(a, b);
    supplement(b, a);
  }
}
