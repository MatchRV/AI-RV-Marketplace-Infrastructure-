type CardUnit = {
  id: string; title: string; rvType?: string | null;
  dealer: { id: string; city?: string | null; state?: string | null };
};

const escapeText = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Select a small, diverse sample from the already screened snapshot. */
export function homeInventory<T extends CardUnit>(units: readonly T[], priceOf: (unit: T) => number | null | undefined): string {
  const cards: string[] = [];
  const dealers = new Set<string>();
  const types = new Set<string>();
  for (const unit of units) {
    if (!unit.rvType || !unit.id || !unit.title || !unit.dealer.id || types.has(unit.rvType) || dealers.has(unit.dealer.id)) continue;
    const price = priceOf(unit);
    if (!price || price <= 0 || !Number.isFinite(price)) continue;
    dealers.add(unit.dealer.id);
    types.add(unit.rvType);
    const city = [unit.dealer.city, unit.dealer.state].filter(Boolean).join(", ");
    cards.push(`<a href="/listing/${encodeURIComponent(unit.id)}">${escapeText(unit.title)}<strong>$${price.toLocaleString("en-US")}</strong><small>${escapeText(city)}</small></a>`);
    if (cards.length === 3) break;
  }
  return cards.length ? `<h2 style="margin-top:32px">Explore dealer listings</h2><div class="sample-rvs">${cards.join("")}</div><p class="hint">Last listed prices. Confirm availability with the dealer.</p>` : "";
}
