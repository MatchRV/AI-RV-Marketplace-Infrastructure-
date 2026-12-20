/**
 * Guest compare list. Lives in localStorage so Altar / side-by-side compare
 * works without an account. At most 4 RVs, matching the homepage promise.
 */
import type { SwipeCard } from "./swipe-deck";

export const COMPARE_KEY = "mrv_compare_v1";
export const COMPARE_LIMIT = 4;

export interface CompareItem {
  id: string;
  year: number;
  make: string;
  model: string;
  priceUsd: number;
  lengthFt?: number;
  sleeps?: number;
  city: string;
  state: string;
  photo: string;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadCompare(store: Pick<Storage, "getItem"> | null = storage()): CompareItem[] {
  if (!store) return [];
  try {
    const raw = store.getItem(COMPARE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row): row is CompareItem => row && typeof row.id === "string").slice(0, COMPARE_LIMIT);
  } catch {
    return [];
  }
}

export function saveCompare(items: CompareItem[], store: Pick<Storage, "setItem"> | null = storage()): CompareItem[] {
  const next = items.slice(0, COMPARE_LIMIT);
  try {
    store?.setItem(COMPARE_KEY, JSON.stringify(next));
  } catch {
    /* private mode: compare still works for this page view if the caller keeps state */
  }
  return next;
}

/** Prefer a real dealer spec, then the value saved with the compare item, then the listing record. */
export function compareFact(spec: string | undefined, saved: string | number | undefined, listing: string | number | null | undefined): string {
  const clean = (value: string | number | null | undefined): string | undefined => {
    if (value == null) return undefined;
    const text = String(value).trim();
    if (!text || /^(unknown|not listed)$/i.test(text)) return undefined;
    return text;
  };
  return clean(spec) ?? clean(saved) ?? clean(listing) ?? "Unknown";
}

export function compareItemFromCard(card: Pick<SwipeCard, "id" | "year" | "make" | "model" | "priceUsd" | "lengthFt" | "sleeps" | "city" | "state" | "photo">): CompareItem {
  return {
    id: card.id,
    year: card.year,
    make: card.make,
    model: card.model,
    priceUsd: card.priceUsd,
    ...(card.lengthFt != null ? { lengthFt: card.lengthFt } : {}),
    ...(card.sleeps != null ? { sleeps: card.sleeps } : {}),
    city: card.city,
    state: card.state,
    photo: card.photo,
  };
}

export function toggleCompare(item: CompareItem, current = loadCompare()): { items: CompareItem[]; added: boolean; full: boolean } {
  const exists = current.some((row) => row.id === item.id);
  if (exists) return { items: saveCompare(current.filter((row) => row.id !== item.id)), added: false, full: false };
  if (current.length >= COMPARE_LIMIT) return { items: current, added: false, full: true };
  return { items: saveCompare([...current, item]), added: true, full: false };
}
