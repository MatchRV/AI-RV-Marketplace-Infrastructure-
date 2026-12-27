/**
 * Sleeping capacity for display. The snapshot stores null when neither the dealer nor the
 * manufacturer published it (inferred "computed" values are cleared on load). Older listing
 * rows turned that null into 2, so shoppers saw "Sleeps 2" on units that sleep more.
 * Unknown stays null here; a stored 0 is also treated as unknown.
 */
export function knownSleeps(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}
