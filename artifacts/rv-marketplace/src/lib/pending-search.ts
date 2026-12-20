/** Search a guest asked to save. Completed after the existing sign-in succeeds. */
export const PENDING_SEARCH_KEY = "mrv_pending_search_v1";

export interface PendingSearch {
  name: string;
  filters: Record<string, unknown>;
}

export function stashPendingSearch(pending: PendingSearch, store: Pick<Storage, "setItem"> = sessionStorage): void {
  store.setItem(PENDING_SEARCH_KEY, JSON.stringify(pending));
}

export function takePendingSearch(store: Pick<Storage, "getItem" | "removeItem"> = sessionStorage): PendingSearch | null {
  try {
    const raw = store.getItem(PENDING_SEARCH_KEY);
    if (!raw) return null;
    store.removeItem(PENDING_SEARCH_KEY);
    const parsed = JSON.parse(raw) as PendingSearch;
    if (!parsed || typeof parsed.name !== "string" || !parsed.filters || typeof parsed.filters !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveSearchNow(pending: PendingSearch): Promise<{ ok: boolean; status: number }> {
  const res = await fetch("/api/user/searches", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pending),
  });
  return { ok: res.ok, status: res.status };
}
