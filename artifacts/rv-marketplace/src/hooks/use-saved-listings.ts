import { useState, useEffect, useCallback } from "react";

export function useSavedListings(isAuthenticated: boolean) {
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      setSavedIds(new Set());
      return;
    }
    setIsLoading(true);
    fetch("/api/user/saved-ids", { credentials: "include" })
      .then((r) => {
        if (!r.ok) throw new Error("Failed to load");
        return r.json();
      })
      .then((data: { ids: Array<string | number> }) => setSavedIds(new Set((data.ids ?? []).map(String))))
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [isAuthenticated]);

  const toggleSave = useCallback(
    async (listingId: string | number) => {
      if (!isAuthenticated) return false;
      const id = String(listingId);
      const isSaved = savedIds.has(id);
      const method = isSaved ? "DELETE" : "POST";
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (isSaved) next.delete(id);
        else next.add(id);
        return next;
      });
      try {
        const res = await fetch(`/api/listings/${encodeURIComponent(id)}/save`, {
          method,
          credentials: "include",
        });
        if (!res.ok) throw new Error("Failed");
        return true;
      } catch {
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (isSaved) next.add(id);
          else next.delete(id);
          return next;
        });
        return false;
      }
    },
    [isAuthenticated, savedIds],
  );

  const isSaved = useCallback(
    (listingId: string | number) => savedIds.has(String(listingId)),
    [savedIds],
  );

  return { savedIds, isSaved, toggleSave, isLoading };
}
