import type { CanonicalUnit } from "./types.js";

// Confirmed sold on the dealer's own page, 2027-01-01:
// https://berrylandcampers.com/trailers/travel-trailer/coachmen/apex/nano/N012560/overview
// Restrict the exclusion to this dealer, stock identity and model year.
export function confirmedSold(unit: Pick<CanonicalUnit, "id" | "year">) {
  return unit.year === 2022 && unit.id.toLowerCase() === "stk:berrylandcampers.com:ponchatoula:n012560";
}

const tags = /(?:<|&lt;|&#60;)\/?[a-z][^<>]{0,500}?(?:>|&gt;|&#62;)/gi;
const conditionPrefix = /^(?:brand\s+)?(new|used|pre[- ]?owned)\s+(?!mar\b)/i;
export function cleanUnitText(value: string) {
  return value.replace(tags, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

// Keep the structured condition authoritative. Never infer "new" from sales copy.
// On conflicting or broken titles prefer the structured identity over scraped markup.
export function listingTitle(unit: {title: string; year?: number; make?: string; model?: string; condition?: string | null}) {
  const raw = unit.title || "";
  const clean = cleanUnitText(raw);
  const prefix = clean.match(conditionPrefix);
  const conflict = prefix && (prefix[1].toLowerCase() === "new" ? "new" : "used") !== unit.condition;
  if (clean && !conflict && !/<|&lt;|&#60;/i.test(raw)) return clean;
  const identity = cleanUnitText([unit.year, unit.make, unit.model].filter(Boolean).join(" "));
  if (unit.make && unit.model) return identity;
  return (conflict ? clean.replace(conditionPrefix, "") : clean) || identity || "RV listing";
}

export function listingCopy(value: string | null | undefined, condition: string | null | undefined) {
  if (!value) return null;
  const clean = /<|&lt;|&#60;|&nbsp;/i.test(value) ? cleanUnitText(value) : value.trim();
  const claim = clean.match(/^(?:the (?:rv|trailer|motorhome) for sale is (?:a |an )?)?(?:brand\s+)?(new|used|pre[- ]?owned)\s+(?:19|20)\d{2}\b/i);
  if (claim && (claim[1].toLowerCase() === "new" ? "new" : "used") !== condition) return null;
  return clean || null;
}
