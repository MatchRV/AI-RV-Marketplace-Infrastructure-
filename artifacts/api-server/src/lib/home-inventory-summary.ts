import { classifyHost } from "./site-host";

const DEFAULT_TTL_MS = 5 * 60_000;

/** Share one bounded cache between the gateway and its JSON count endpoint.
 * Cache unknown/failure too: a failing read must not scan on every request.
 */
export function createLiveListingCount(
  readEligible: () => number,
  now: () => number = Date.now,
  ttlMs = DEFAULT_TTL_MS,
  onUnavailable: () => void = () => {},
): () => number | null {
  let cached: { count: number | null; expiresAt: number } | undefined;
  return () => {
    if (cached && now() < cached.expiresAt) return cached.count;
    let count: number | null = null;
    try {
      const eligible = readEligible();
      if (Number.isSafeInteger(eligible) && eligible > 0) count = eligible;
    } catch {
      onUnavailable();
    }
    cached = { count, expiresAt: now() + ttlMs };
    return count;
  };
}

/** The global count is not a count of the inventory on a branded/dealer host. */
export function inventorySummaryForHost(hostname: string, readCount: () => number | null) {
  if (classifyHost(hostname) !== "consumer") return { status: 404 as const, count: null };
  return { status: 200 as const, count: readCount() };
}
