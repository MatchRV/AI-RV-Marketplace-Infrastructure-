/** Cookie banners and site boilerplate scraped as listing "descriptions" (mirrors rv-marketplace/src/lib/listing-claims.ts). */
const BOILERPLATE_START = [
  /^this (web ?)?site uses cookies/i,
  /^we use cookies/i,
  /^(by (using|continuing|browsing)|cookies? (policy|settings|notice|consent))/i,
  /^(accept|allow) (all )?cookies/i,
  /^(please )?enable javascript/i,
  /^javascript (is )?(disabled|required)/i,
  /^your browser (is )?(out of date|not supported)/i,
];
const BOILERPLATE_ANYWHERE = /\b(uses cookies to (improve|enhance|give)|accept (all )?cookies|cookie (policy|preferences)|enable javascript to)\b/i;

/** Cookie banners and site boilerplate scraped as "descriptions" are not about the RV. */
export function isBoilerplateDescription(text: string | null | undefined): boolean {
  const t = (text ?? "").trim();
  if (!t) return true;
  if (BOILERPLATE_START.some((re) => re.test(t))) return true;
  return t.length < 400 && BOILERPLATE_ANYWHERE.test(t);
}

/**
 * Some dealer-site harvests stored a customer testimonial widget as the unit's description
 * ("My salesman was Mike…"). That isn't the dealer describing this RV, so it is withheld rather
 * than shown as "Dealer's description". Conservative: a real description that trips this is hidden
 * (the shopper still gets specs and the dealer link), never mislabeled.
 */
const CUSTOMER_REVIEW = /\b(salesperson|sales person|salesman|highly recommend|would recommend|we (bought|purchased)|our (new )?(truck|camper|trailer|rv)\b|great experience|5 stars|five stars|thank you .* team|walk-?through, he)/i;
const REVIEW_PHRASES = /\b(recommend(ed)? (them|this dealer|working with|to anyone|.{0,20}dealership)|helped (me|us)|helping (me|us)|(purchase|purchasing|buying|shopping) experience|(was|were) (amazing|excellent|wonderful|fantastic|so helpful|very helpful|great to work with)|excellent staff|service dep(t|artment)|treated (me|us)|answered all (my|our) questions|(fantastic|great|wonderful|amazing|excellent|awesome) experience|we (have )?purchased|we love how|thank you to)\b/i;
export function looksLikeCustomerReview(text: string): boolean {
  if (CUSTOMER_REVIEW.test(text) || REVIEW_PHRASES.test(text)) return true;
  // Dealer copy is written as "we"/"you"; a shopper writes "I"/"my".
  return (text.match(/\b(I|me|my|I'm|I've|I'd|I\u2019m|I\u2019ve)\b/g) ?? []).length >= 2;
}
export function cleanDescriptionText(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  return !t || isBoilerplateDescription(t) || looksLikeCustomerReview(t) ? null : t;
}
