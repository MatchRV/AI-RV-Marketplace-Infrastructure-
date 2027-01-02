import { afterEach, describe, expect, it, vi } from "vitest";

const trackEventMock = vi.fn();
const trackLeadMock = vi.fn(() => true);
const captureMock = vi.fn();
let allowed = true;

vi.mock("@/lib/analytics", () => ({
  trackEvent: (...args: unknown[]) => trackEventMock(...args),
  trackLead: (...args: unknown[]) => trackLeadMock(...args),
}));
vi.mock("@/lib/posthog", () => ({
  posthog: { capture: (...args: unknown[]) => captureMock(...args) },
}));
vi.mock("@/lib/privacy-choice", () => ({
  trackingAllowed: () => allowed,
}));

import { sanitizeLuxuryProps, trackLuxuryConversion, trackLuxuryEvent } from "@/lib/luxury-analytics";

describe("luxury-analytics privacy guardrails", () => {
  afterEach(() => {
    allowed = true;
    trackEventMock.mockClear();
    trackLeadMock.mockClear();
    captureMock.mockClear();
    vi.unstubAllGlobals();
  });

  it("drops PII keys and email-like strings from event payloads", () => {
    const clean = sanitizeLuxuryProps({
      lead_path: "find_my_coach",
      make: "Marathon Coach",
      email: "buyer@example.com" as never,
      name: "Secret Buyer" as never,
      surface: "buyer@example.com",
      utm_campaign: "luxury_prevost",
    });
    expect(clean).toEqual({
      lead_path: "find_my_coach",
      make: "Marathon Coach",
      utm_campaign: "luxury_prevost",
    });
  });

  it("sends nothing when GPC or opt-out disables tracking", () => {
    allowed = false;
    expect(trackLuxuryEvent("luxury_call_click", { surface: "header" })).toBe(false);
    expect(trackLuxuryConversion("find_my_coach", { make: "LOKI Coach" })).toBe(false);
    expect(trackEventMock).not.toHaveBeenCalled();
    expect(trackLeadMock).not.toHaveBeenCalled();
    expect(captureMock).not.toHaveBeenCalled();
  });

  it("keeps Allegro HD analytics free of email, phone, name, and ZIP", () => {
    const clean = sanitizeLuxuryProps({
      lead_path: "allegro_hd_interest",
      surface: "allegro_hd_32_ud",
      make: "Tiffin",
      utm_source: "tampa_show",
      utm_medium: "qr",
      utm_campaign: "allegro_hd_32_ud",
      utm_term: "super_c",
      utm_content: "booth",
      referrer: "news.example",
      email: "shopper@example.com" as never,
      phone: "8135550100" as never,
      name: "Secret Shopper" as never,
      zip: "33602" as never,
    });
    expect(clean).toEqual({
      lead_path: "allegro_hd_interest",
      surface: "allegro_hd_32_ud",
      make: "Tiffin",
      utm_source: "tampa_show",
      utm_medium: "qr",
      utm_campaign: "allegro_hd_32_ud",
      utm_term: "super_c",
      utm_content: "booth",
      referrer: "news.example",
    });
    expect(JSON.stringify(clean)).not.toMatch(/@|33602|8135550100|Secret Shopper/);
    expect(trackLuxuryEvent("luxury_hd_page_view", { surface: "allegro_hd_32_ud", make: "Tiffin" })).toBe(true);
    expect(JSON.stringify(captureMock.mock.calls)).not.toMatch(/@|33602/);
  });

  it("tracks allowlisted Luxury conversion events when tracking is permitted", () => {
    expect(
      trackLuxuryConversion("price_request", {
        make: "LOKI Coach",
        unitId: "conv:loki:LC039",
        dedupeKey: "price_req:LC039",
      }),
    ).toBe(true);
    expect(trackEventMock).toHaveBeenCalledWith(
      "luxury_form_submit",
      expect.objectContaining({
        listingId: "conv:loki:LC039",
        metadata: expect.objectContaining({
          lead_path: "price_request",
          make: "LOKI Coach",
          luxury_surface: true,
        }),
      }),
    );
    expect(captureMock).toHaveBeenCalledTimes(1);
    expect(trackLeadMock).toHaveBeenCalledWith(
      "buyers_agent_inquiry",
      expect.objectContaining({ formId: "luxury_price_request" }),
    );
  });
});
