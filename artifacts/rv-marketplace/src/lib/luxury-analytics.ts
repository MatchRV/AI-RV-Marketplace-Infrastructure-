import { trackEvent, trackLead } from "@/lib/analytics";
import { posthog } from "@/lib/posthog";
import { trackingAllowed } from "@/lib/privacy-choice";

export type LuxuryEventName =
  | "luxury_form_submit"
  | "luxury_price_request_open"
  | "luxury_call_click"
  | "luxury_text_click"
  | "luxury_compare_toggle"
  | "luxury_save_search"
  | "luxury_filter_change"
  | "luxury_cta_click"
  | "luxury_hd_page_view"
  | "luxury_hd_form_start"
  | "luxury_hd_form_invalid";

export type LuxuryLeadPath =
  | "find_my_coach"
  | "price_request"
  | "factory_order"
  | "seller_application"
  | "luxury_registry"
  | "private_collection"
  | "allegro_hd_price_alert"
  | "allegro_hd_interest";

const ALLOWED_PROP_KEYS = new Set([
  "lead_path",
  "surface",
  "placement",
  "make",
  "chassis",
  "slides",
  "condition",
  "sort",
  "price_disclosed",
  "has_budget",
  "budget_band",
  "action",
  "unit_id",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "referrer",
]);

function readUtmParams(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const out: Record<string, string> = {};
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]) {
      const value = params.get(key)?.trim();
      if (value) out[key] = value.slice(0, 80);
    }
    try {
      if (typeof document !== "undefined" && document.referrer) {
        const host = new URL(document.referrer).hostname;
        if (host && host !== window.location.hostname) out.referrer = host.slice(0, 100);
      }
    } catch {
      /* referrer is optional */
    }
    return out;
  } catch {
    return {};
  }
}

export function sanitizeLuxuryProps(
  input: Record<string, string | number | boolean | undefined> = {},
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries({ ...readUtmParams(), ...input })) {
    if (!ALLOWED_PROP_KEYS.has(key) || value === undefined) continue;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed || /@/.test(trimmed)) continue;
      out[key] = trimmed.slice(0, 100);
    } else if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
    } else if (typeof value === "boolean") {
      out[key] = value;
    }
  }
  return out;
}

function budgetBand(budgetUsd: number | null | undefined): string | undefined {
  if (budgetUsd == null || !Number.isFinite(budgetUsd) || budgetUsd <= 0) return undefined;
  if (budgetUsd <= 250_000) return "under_250k";
  if (budgetUsd <= 500_000) return "250k_500k";
  if (budgetUsd <= 1_000_000) return "500k_1m";
  if (budgetUsd <= 2_000_000) return "1m_2m";
  return "over_2m";
}

/**
 * Privacy-respecting Luxury conversion & engagement event helper.
 * Honors GPC and opt-out (trackingAllowed() === false sends nothing), strips all PII,
 * and sends only allowlisted non-PII attribution & filter properties.
 */
export function trackLuxuryEvent(
  event: LuxuryEventName,
  props: Record<string, string | number | boolean | undefined> = {},
): boolean {
  if (!trackingAllowed()) return false;
  const clean = sanitizeLuxuryProps(props);
  try {
    trackEvent(event, {
      listingId: typeof clean.unit_id === "string" ? clean.unit_id : undefined,
      metadata: { ...clean, luxury_surface: true },
    });
  } catch {
    /* analytics must never break UX */
  }
  try {
    if (typeof posthog?.capture === "function") {
      posthog.capture(event, { ...clean, luxury_surface: true });
    }
  } catch {
    /* analytics must never break UX */
  }
  return true;
}

/** Track a confirmed Luxury lead form submission (call strictly after server acceptance). */
export function trackLuxuryConversion(
  leadPath: LuxuryLeadPath,
  opts: {
    make?: string;
    budgetUsd?: number | null;
    unitId?: string;
    dedupeKey?: string;
    surface?: string;
  } = {},
): boolean {
  if (!trackingAllowed()) return false;
  const clean = sanitizeLuxuryProps({
    lead_path: leadPath,
    surface: opts.surface ?? "luxury",
    make: opts.make || undefined,
    unit_id: opts.unitId || undefined,
    has_budget: opts.budgetUsd != null && opts.budgetUsd > 0,
    budget_band: budgetBand(opts.budgetUsd),
  });
  trackLuxuryEvent("luxury_form_submit", clean);
  try {
    return trackLead(
      leadPath === "seller_application" ? "seller_listing_submit" : "buyers_agent_inquiry",
      {
        formId: `luxury_${leadPath}`,
        dedupeKey: opts.dedupeKey ?? `${leadPath}:${opts.unitId ?? "session"}`,
        listingId: opts.unitId,
        source: `luxury_${leadPath}`,
        surface: opts.surface ?? "luxury",
        placement: leadPath,
        value: opts.budgetUsd ?? undefined,
        metadata: clean,
      },
    );
  } catch {
    return false;
  }
}
