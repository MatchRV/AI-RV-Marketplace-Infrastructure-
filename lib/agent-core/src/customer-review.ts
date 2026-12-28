/**
 * Customer-review text that some dealer harvests stored as the unit description.
 * A review is not the dealer describing this RV, so it is not used as the listing description.
 *
 * Pattern matches the Washington listing-standard audit (Dec 27, 2026).
 */
const REVIEW =
  /\b(salesperson|salesman|review|we bought|we purchased|highly recommend|customer service|great experience|pleased with|thank you|thanks for|staff|sales representative|wonderful salesperson)\b/i;

export function looksLikeCustomerReview(text: string | null | undefined): boolean {
  const cleaned = (text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 && REVIEW.test(cleaned);
}

/** Description safe to show or score. Reviews and empty text become null. Source records stay unchanged. */
export function listingDescription(text: string | null | undefined): string | null {
  const cleaned = (text ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned || looksLikeCustomerReview(cleaned)) return null;
  return cleaned;
}
