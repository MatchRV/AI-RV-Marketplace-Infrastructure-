import { parseShopperText } from "@workspace/agent-core";
import { defaultShopFilters, serializeShopSearch, type ShopFilters } from "./shop-state";

const request = /\b(?:show (?:me|us)|find (?:me|us)|search for|looking for|like to see|in stock|want to (?:see|buy|browse|look at)|do you have|are there any|what .+ (?:are available|for sale|do you have)|for sale)\b/i;
const question = /^(?:who|what|which|when|where|why|how|can|could|would|should|will|does|do|is|are|has|have|tell me about|explain|compare|help me (?:choose|decide))\b|\b(?:vs\.?|versus|pros and cons|difference between)\b/i;
const money = /(?:\$\s*\d[\d,]*(?:\.\d+)?\s*[km]?\b|\b\d[\d,]*(?:\.\d+)?\s*[km]\b|\b\d{1,3}(?:,\d{3})+\b|\b\d{6,7}\b)(?!\s*(?:lbs?|pounds?|miles?|mi|down|per month|\/mo)\b)/gi;

export function dollars(raw: string) {
  const cleaned = raw.toLowerCase().replace(/[$,\s]/g, "");
  const scale = cleaned.endsWith("k") ? 1000 : cleaned.endsWith("m") ? 1000000 : 1;
  return Math.round(Number(cleaned.replace(/[km]$/, "")) * scale);
}

/** A new RV starts a new search. A price or location alone refines the displayed inventory. */
export function interpretShopInput(raw: string, current = defaultShopFilters(), chat = false): ShopFilters | null {
  const text = raw.trim().replace(/[’]/g, "'")
    .replace(/\b(i|we)'d\b/gi, "$1 would").replace(/\bwe're\b/gi, "we are")
    .replace(/\bclass[ -]?([abc])'?s?\b(?:\s+vans?\b)?/ig, "Class $1")
    .replace(/\b(5th|fifth)-wheels?\b/ig, "$1 wheel")
    .replace(/\b(Holiday Rambler|Newmar|Tiffin|Jayco|Airstream|Winnebago)s\b/ig, "$1")
    .replace(/\b(?:no more than|not over|at most|up to|(?<!no )less than)\b/ig, "under")
    .replace(/\b(?:no less than|at least|more than)\b/ig, "over")
    .replace(/\b(?:interested in|in the market for)\b/ig, "looking for")
    .replace(/\bbudget (?:of|is)\b/ig, "budget")
    .replace(/\s+/g, " ");
  const asksForStock = request.test(text) && !/^(?:how (?:do|can|to)|why|should|is it|what (?:is|are the differences))\b/i.test(text);
  if (!asksForStock && (question.test(text) || /\b(?:any good|worth it|reliable|best for|good for|can i tow|should i buy)\b/i.test(text) || /^(?:hello|hi|hey|thanks)\b/i.test(text))) return null;
  // Keep personal details and financing questions out of anonymous catalog URLs.
  if (/@|\b\d{10,}\b|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\b(?:per month|a month|monthly|down payment|payments?|financing)\b|\/mo\b/i.test(text)) return null;

  const parsed = parseShopperText(text);
  const c = parsed.constraints;
  const types = c.rvTypes ?? [];
  const type = types.length === 1 ? types[0]
    : types.length === 3 && types.every(t => t.startsWith("class_")) ? "motorhome" : "";
  let terms = text.replace(/[?!.]+$/, "").replace(/\bin (?:stock|inventory|(?:my|the) area)\b/ig, " ");
  let radius: number | null = null;
  terms = terms.replace(/\b(?:within\s+)?(\d{1,4})\s*(?:miles?|mi)\b(?:\s+(?:of|from))?/i, (_, miles) => {
    radius = Math.min(3000, Math.max(5, Number(miles)));
    return " near ";
  });
  let place = "", zip = "";
  terms = terms.replace(/\b(?:near|around|in|from|zip)\s+(\d{5})\b|(?<![\d$])\b(\d{5})\b(?!\s*(?:lbs?|miles?))/i, (match, a, b, index) => {
    if (!a && /(?:under|over|budget|below|above|max|minimum|starting at|\$)\s*$/i.test(terms.slice(0, index))) return match;
    zip = a || b;
    return " ";
  });
  let min = c.priceMinUsd ?? null, max = c.priceMaxUsd ?? null;
  terms = terms.replace(/\b(under|over|below|above|up to|at least|budget(?: is)?|max)\s+(\d{4,7})\b(?!\s*(?:lb|pound|mi))/ig, "$1 $$$2");
  terms = terms.replace(money, (match, index) => {
    const n = dollars(match);
    if (n < 1000 || n > 2_000_000) return match;
    const floor = /(?:over|above|at least|more than|minimum|starting at)\s*$/i.test(terms.slice(0, index)) ||
      /^\s*(?:\+|or more|and up)/i.test(terms.slice(index + match.length));
    if (floor || min === n) min = n;
    else max = n;
    return " ";
  });
  const condition = /\b(?:used|pre[- ]?owned)\b/i.test(text) ? "used" : /\bnew\b(?!\s+(?:york|jersey|mexico|hampshire|orleans))/i.test(text) ? "new" : "";
  let length = c.lengthMaxFt ?? null;
  terms = terms.replace(/\b(\d{1,2}(?:\.\d+)?)\s*[- ]?(?:feet|foot|ft)\b/i, (_, ft) => {
    if (+ft >= 8 && +ft <= 60) length = +ft;
    return " ";
  });
  terms = terms.replace(/\b(?:sleeps?|family of|party of|group of)\s+\d{1,2}\b|\b\d+\s+people\b/ig, " ")
    .replace(/\b(?:no more than|less than|at most|up to|at least|more than|starting at|and up|or more|or less|under|below|above|over|between|minimum|maximum|max|min|budget|price|around|about|for sale|near me)\b/ig, " ");
  if (!zip) terms = terms.replace(/\b(?:near|in|from)\s+([a-z][a-z .,'-]*?)\s*$/i, (_, city) => {
    place = city.trim().slice(0, 80);
    return " ";
  });
  terms = terms.replace(/\b(?:class[ -]?[abc]|diesel pushers?|camper vans?|travel trailers?|tt|(?:fifth|5th)[ -]?wheels?|toy haulers?|truck campers?|pop[- ]?ups?(?: campers?)?|tent trailers?|motor ?homes?|motor ?coaches|motor ?coach|rvs?|new|used|pre[- ]?owned)\b/ig, " ")
    .replace(/\b(?:i'?m|we're|i|we|am|are|would|could|can|you|do|have|like|want|need|looking|interested|look|at|please|show|see|find|me|us|my|perfect|help|buy|browse|search|available|inventory|listings?|options?|what|there|any|some|all|your|a|an|the|to|for|in|near|is|with|that|and|of|within|miles?|only|cash|total|up)\b/ig, " ")
    .replace(/[,!?+$:]/g, " ").replace(/\s+[-–]\s+/g, " ").replace(/\s+/g, " ").trim();
  const fuel = c.fuelType ?? (/\bgas\b/i.test(terms) && !parsed.fuelMentionUnclear ? "gas" : "");
  if (fuel) terms = terms.replace(/\b(?:gas|gasoline|diesels?|pushers?)\b/ig, " ").replace(/\s+/g, " ").trim();
  const named = Boolean(type || c.makes?.length || c.models?.length || condition || fuel);
  const refine = !terms && !type && !c.makes?.length && !c.models?.length &&
    Boolean(min || max || length || c.sleepsMin || zip || place || fuel || condition);
  if (!asksForStock && !named && !refine && (chat || text.endsWith("?") || text.split(" ").length > 7)) return null;
  if (min != null && max != null && min > max) [min, max] = [max, min];
  const next = refine ? { ...current } : defaultShopFilters(current.view);
  if (!refine) {
    next.q = terms.slice(0, 120);
    next.rvType = type;
  }
  if (condition) next.condition = condition;
  if (fuel) next.fuel = fuel;
  if (min != null) next.priceMinUsd = min;
  if (min != null && max == null && next.priceMaxUsd != null && next.priceMaxUsd < min) next.priceMaxUsd = null;
  if (max != null && min == null && next.priceMinUsd != null && next.priceMinUsd > max) next.priceMinUsd = null;
  if (max != null) next.priceMaxUsd = max;
  if (length) next.lengthMaxFt = length;
  if (c.sleepsMin) next.sleepsMin = Math.min(12, c.sleepsMin);
  if (zip || place) Object.assign(next, { zip, place, radiusMiles: radius ?? 150 });
  next.page = 1;
  return next;
}

export function inventoryUrl(filters: ShopFilters) {
  const qs = serializeShopSearch(filters);
  return "/shop" + qs + (filters.priceMaxUsd || filters.priceMinUsd ? "" : (qs ? "&" : "?") + "refine=1");
}

/** Explicit inventory asks leave the Outfitter interview and open the catalog. Short interview answers stay in chat. */
export function inventoryAskUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || !request.test(text)) return null;
  const filters = interpretShopInput(text, undefined, true);
  return filters ? inventoryUrl(filters) : null;
}
