import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isOrderOnlyOffer } from "@workspace/agent-core";
import { getInventory } from "../src/services/agent-inventory";
import { getScreenedInventory } from "../src/services/screened-inventory";
import { querySnapshotListings, getSnapshotListingById } from "../src/services/snapshot-listings";
import { getListingRows } from "../src/services/outfitter-inventory";
import { refreshValidatedProductFeed } from "../src/services/product-feed";
import { listingImageDecodeCallCount } from "../src/lib/photo-look";
import { prepareInquiry, sendInquiry, __resetInquiries, __setTransport, formatInquiryForwardText, isTestInquiry, opsGet, opsUpdate } from "../src/services/dealer-inquiries";
import { resolveSource, emptyAttribution, classifyTraffic } from "../src/services/lead-attribution";
import { classifyUserAgent } from "../src/services/bot-detect";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

describe("order-only stock", () => {
  it("keeps the Steinbring Essex factory-order ad out of verified stock and listings search", () => {
    const essex = {
      vin: null,
      stockNumber: "27EXDP",
      title: "2027 Newmar Essex 4551",
      description: "Now ordering 2027 Newmar motorhomes! Contact us now for more details.",
      images: [] as string[],
    };
    expect(isOrderOnlyOffer(essex)).toBe(true);
    const screened = getScreenedInventory();
    expect(screened.units.some((u) => isOrderOnlyOffer(u))).toBe(false);
    const listed = querySnapshotListings({ search: "27EXDP", limit: "24" });
    expect(listed.rows.some((r) => r.order_only === true)).toBe(false);
    const essexPhoto = "https://d17qgzvii7d4wm.cloudfront.net/s3/img.rv/3200/i/5096859/o/1_3200_5096859_309192763.jpg";
    const orderRows = getListingRows().filter((r) => r.order_only === true);
    for (const row of orderRows.slice(0, 20)) {
      expect(row.price).toBe(0);
      expect(row.market_value).toBe(0);
    }
    const opened = getSnapshotListingById("stk:steinbring.com:garfield:27EXDP");
    if (opened) {
      expect(opened.order_only).toBe(true);
      expect(Number(opened.price)).toBe(0);
      expect((opened.images as string[] | undefined) ?? []).not.toContain(essexPhoto);
    }
  });

  it("still opens a real in-stock listing", () => {
    const unit = getInventory().units.find((u) => u.status === "available" && !u.orderOnly && u.images.length > 0);
    expect(unit).toBeTruthy();
    const row = getSnapshotListingById(unit!.id);
    expect(row?.order_only).not.toBe(true);
  });
});

describe("validated product feed", () => {
  it("exports only https exterior or unlabeled leads and does not decode images", () => {
    const before = listingImageDecodeCallCount();
    const feed = refreshValidatedProductFeed();
    expect(listingImageDecodeCallCount()).toBe(before);
    expect(feed.exported).toBeGreaterThan(0);
    for (const item of feed.items.slice(0, 40)) {
      expect(item.imageLink.startsWith("https://")).toBe(true);
      expect(item.imageLink).not.toMatch(/unit_tech_drawing|floor[-_]?plan/i);
    }
    expect(feed.items.every((item) => !isOrderOnlyOffer(getInventory().byId.get(item.id)))).toBe(true);
  });
});

describe("referral and lead id", () => {
  beforeEach(() => {
    __resetInquiries();
    __setTransport({
      emailConfigured: () => true,
      opsPushConfigured: () => true,
      async sendEmail() {},
      async notifyOps() {},
    });
  });
  afterEach(() => __setTransport(null));

  it("classifies a ChatGPT website referral as chatgpt_app", () => {
    const attr = { ...emptyAttribution(), declared_source: "website" as const, utm_source: "chatgpt", referrer_host: "chatgpt.com" };
    const classification = classifyUserAgent(CHROME);
    expect(resolveSource({ channel: "http", attr, agent: null, classification }).source).toBe("chatgpt_app");
  });

  it("keeps the ChatGPT source and lead id on a dry-run inquiry, and marks test traffic", async () => {
    const unit = getInventory().units.find((u) => u.status === "available" && !u.orderOnly)!;
    const attr = { ...emptyAttribution(), declared_source: "chatgpt_app" as const, utm_source: "chatgpt", referrer_host: "chatgpt.com" };
    const prepared = prepareInquiry(unit, { name: "TEST Shopper", email: "test.shopper@example.com", message: "Ask about build time and a quote" }, Date.now(), { leadSource: attr });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    const sent = await sendInquiry({
      confirmationToken: prepared.confirmationToken,
      confirmed: true,
      dryRun: true,
      requesterKey: "test",
      scope: null,
      lookupUnit: (id) => getInventory().byId.get(id),
      referral: attr,
      userAgent: CHROME,
    });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.inquiry.leadId).toMatch(/^lead_/);
    expect(sent.inquiry.referralSource).toBe("chatgpt_app");
    const stored = opsGet(sent.inquiry.inquiryId);
    expect(stored?.leadId).toBe(sent.inquiry.leadId);
    expect(stored?.referralSource).toBe("chatgpt_app");
    expect(stored?.trafficClass).toBe("test");
    expect(formatInquiryForwardText(stored!)).toContain(sent.inquiry.leadId!);
    expect(formatInquiryForwardText(stored!)).toContain("chatgpt_app");
  });

  it("does not mint a real lead id for bot traffic", async () => {
    const unit = getInventory().units.find((u) => u.status === "available" && !u.orderOnly)!;
    const prepared = prepareInquiry(unit, { name: "Pat Shopper", email: "pat.shopper@example.com", message: "Is this still available?" });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(classifyTraffic(GOOGLEBOT, emptyAttribution(), "http").traffic).toBe("bot");
    const sent = await sendInquiry({
      confirmationToken: prepared.confirmationToken,
      confirmed: true,
      requesterKey: "bot",
      scope: null,
      lookupUnit: (id) => getInventory().byId.get(id),
      userAgent: GOOGLEBOT,
    });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.inquiry.leadId).toBeUndefined();
    expect(opsGet(sent.inquiry.inquiryId)?.trafficClass).toBe("bot");
  });

  it("keeps the ChatGPT source and lead id through mocked delivery and dealer acknowledgment", async () => {
    const unit = getInventory().units.find((u) => u.status === "available" && !u.orderOnly)!;
    const attr = { ...emptyAttribution(), declared_source: "website" as const, utm_source: "chatgpt", referrer_host: "chatgpt.com" };
    const emails: string[] = [];
    const alerts: string[] = [];
    __setTransport({
      emailConfigured: () => true,
      opsPushConfigured: () => true,
      async sendEmail(mail) { emails.push(mail.text ?? ""); },
      async notifyOps(msg) { alerts.push(`${msg.title}\n${msg.body}`); },
    });
    const prepared = prepareInquiry(unit, { name: "Pat Shopper", email: "pat.shopper@example.com", message: "Is this still available?" }, Date.now(), { leadSource: attr });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    const sent = await sendInquiry({
      confirmationToken: prepared.confirmationToken,
      confirmed: true,
      requesterKey: "chatgpt-human",
      scope: null,
      lookupUnit: (id) => getInventory().byId.get(id),
      referral: attr,
      userAgent: CHROME,
    });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.inquiry.leadId).toMatch(/^lead_/);
    expect(sent.inquiry.referralSource).toBe("chatgpt_app");
    const stored = opsGet(sent.inquiry.inquiryId);
    expect(stored?.leadId).toBe(sent.inquiry.leadId);
    expect(stored?.referralSource).toBe("chatgpt_app");
    expect(formatInquiryForwardText(stored!)).toContain(sent.inquiry.leadId!);
    expect(formatInquiryForwardText(stored!)).toContain("chatgpt_app");
    if (emails.length) {
      expect(emails.join("\n")).toContain(sent.inquiry.leadId!);
      expect(emails.join("\n")).toContain("chatgpt_app");
    }
    const acked = opsUpdate(sent.inquiry.inquiryId, { status: "delivered", dealerReply: "Received, we will call the shopper." });
    expect(acked?.leadId).toBe(sent.inquiry.leadId);
    expect(acked?.referralSource).toBe("chatgpt_app");
    expect(acked?.dealerReply?.text).toContain("Received");
    expect(acked?.trafficClass).not.toBe("test");
    expect(acked?.trafficClass).not.toBe("bot");
    expect(alerts.join("\n")).toContain(sent.inquiry.leadId!);
    expect(alerts.join("\n")).toContain("chatgpt_app");
    expect(alerts.join("\n")).toMatch(/delivered|forward/i);
  });

  it("keeps bot, test, and /ar anomaly traffic out of dealer delivery and real leads", async () => {
    const unit = getInventory().units.find((u) => u.status === "available" && !u.orderOnly)!;
    const emails: string[] = [];
    const alerts: string[] = [];
    __setTransport({
      emailConfigured: () => true,
      opsPushConfigured: () => true,
      async sendEmail(mail) { emails.push(mail.text ?? ""); },
      async notifyOps(msg) { alerts.push(msg.body); },
    });

    const botPrep = prepareInquiry(unit, { name: "Pat Shopper", email: "pat.shopper@example.com", message: "Is this still available?" });
    expect(botPrep.ok).toBe(true);
    if (!botPrep.ok) return;
    const bot = await sendInquiry({
      confirmationToken: botPrep.confirmationToken,
      confirmed: true,
      requesterKey: "bot-hold",
      scope: null,
      lookupUnit: (id) => getInventory().byId.get(id),
      userAgent: GOOGLEBOT,
    });
    expect(bot.ok).toBe(true);
    if (!bot.ok) return;
    expect(bot.inquiry.leadId).toBeUndefined();
    expect(opsGet(bot.inquiry.inquiryId)?.trafficClass).toBe("bot");
    expect(opsGet(bot.inquiry.inquiryId)?.status).toBe("dry_run");

    const testPrep = prepareInquiry(unit, { name: "TEST Shopper", email: "test.shopper@example.com", message: "Is this still available?" });
    expect(testPrep.ok).toBe(true);
    if (!testPrep.ok) return;
    const testSend = await sendInquiry({
      confirmationToken: testPrep.confirmationToken,
      confirmed: true,
      requesterKey: "test-hold",
      scope: null,
      lookupUnit: (id) => getInventory().byId.get(id),
      userAgent: CHROME,
    });
    expect(testSend.ok).toBe(true);
    if (!testSend.ok) return;
    expect(opsGet(testSend.inquiry.inquiryId)?.trafficClass).toBe("test");
    expect(isTestInquiry(opsGet(testSend.inquiry.inquiryId)!)).toBe(true);

    const ar = { ...emptyAttribution(), declared_source: "website" as const, landing_page: "/ar" };
    const arPrep = prepareInquiry(unit, { name: "Pat Shopper", email: "ar.shopper@example.com", message: "Is this still available?" }, Date.now(), { leadSource: ar });
    expect(arPrep.ok).toBe(true);
    if (!arPrep.ok) return;
    const arSend = await sendInquiry({
      confirmationToken: arPrep.confirmationToken,
      confirmed: true,
      requesterKey: "ar-hold",
      scope: null,
      lookupUnit: (id) => getInventory().byId.get(id),
      referral: ar,
      userAgent: CHROME,
    });
    expect(arSend.ok).toBe(true);
    if (!arSend.ok) return;
    expect(arSend.inquiry.leadId).toBeUndefined();
    expect(opsGet(arSend.inquiry.inquiryId)?.trafficClass).toBe("anomaly");
    expect(emails.join("\n")).not.toContain(arSend.inquiry.inquiryId);
    expect(alerts.join("\n")).not.toContain("ar.shopper@example.com");
    expect(opsGet(arSend.inquiry.inquiryId)?.status).toBe("dry_run");
  });
});
