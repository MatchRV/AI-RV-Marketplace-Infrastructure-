import { describe, expect, it } from "vitest";
import { reviewBucket } from "../src/services/form-review";
import { sanitizeProductEvent } from "../src/services/product-analytics";

describe("shopper conversion", () => {
  it("keeps contactable historical forms separate from confirmed sends", () => {
    const lead = { kind: "buyer_lead", source: "contact_dealer", message: "Available?", phone: "5550100" };
    expect(reviewBucket(lead)).toBe("Check for existing inquiry");
    expect(reviewBucket({ ...lead, phone: null })).toBe("No outreach");
    expect(reviewBucket({ ...lead, source: "saved_listing" })).toBe("No outreach");
    expect(reviewBucket({ ...lead, name: "Test" })).toBe("Possible test");
    expect(reviewBucket({ ...lead, kind: "price_alert" })).toBe("Other form");
  });

  it("browser actions cannot forge a conversion or include message data", () => {
    const step = { event: "website_inquiry_step", source: "website", action: "preview_ready", message: "private" };
    expect(sanitizeProductEvent(step)?.action).toBe("preview_ready");
    expect(sanitizeProductEvent(step)).not.toHaveProperty("message");
    expect(sanitizeProductEvent({ ...step, action: "delivered" })).toBeNull();
    expect(sanitizeProductEvent({ ...step, event: "inquiry_outcome" })).toBeNull();
  });
});
