import { describe, it, expect, beforeEach } from "vitest";
import { buildAgentJourneyDiagnostics, AGENT_JOURNEY_STAGES } from "../src/services/agent-journey-diagnostics";
import { __resetAttribution, attributionRows, type AttributionContext } from "../src/services/attribution";
import { recordToolOutcome } from "../src/services/mcp-attribution";
import { buildAttributionReport } from "../src/services/attribution-report";

describe("agent-journey-diagnostics", () => {
  it("computes the 5-stage attribution funnel with step conversion and drop-off diagnostics", () => {
    const diag = buildAgentJourneyDiagnostics({
      aiInventorySearches: 100,
      relevantRvRecommendations: 70,
      specificInventoryEngagements: 28,
      customerInquiries: 10,
      confirmedDealershipReceipts: 6,
      zeroMatchSearches: 30,
      inquiryPreviews: 14,
      deliveredToDealer: 8,
      queuedForMatchrv: 1,
      failedDeliveries: 1,
      dealers: [
        {
          dealerId: "dealer-a",
          dealerName: "Tacoma RV",
          recommended: 40,
          engaged: 10,
          inquired: 5,
          delivered: 5,
          confirmedReceipt: 4,
        },
        {
          dealerId: "dealer-b",
          dealerName: "Fife RV Center",
          recommended: 30,
          engaged: 18,
          inquired: 5,
          delivered: 3,
          confirmedReceipt: 2,
        },
      ],
    });

    expect(diag.stages.map((s) => s.label)).toEqual(AGENT_JOURNEY_STAGES.map((s) => s.label));
    expect(diag.stages.map((s) => s.count)).toEqual([100, 70, 28, 10, 6]);
    expect(diag.stages[1].conversionFromPreviousPct).toBe(70);
    expect(diag.stages[1].dropOffCount).toBe(30);
    expect(diag.stages[1].dropOffPct).toBe(30);
    expect(diag.stages[2].conversionFromPreviousPct).toBe(40);
    expect(diag.stages[2].dropOffCount).toBe(42);
    expect(diag.stages[2].dropOffPct).toBe(60);
    expect(diag.stages[3].conversionFromPreviousPct).toBe(35.7);
    expect(diag.stages[3].dropOffPct).toBe(64.3);
    expect(diag.stages[4].conversionFromPreviousPct).toBe(60);
    expect(diag.stages[4].dropOffCount).toBe(4);
    expect(diag.overallConversionPct).toBe(6);

    // Steepest drop-off is Stage 3 -> Stage 4 (64.3% drop-off)
    expect(diag.primaryBottleneck?.fromStage).toBe("specific_inventory_engagement");
    expect(diag.primaryBottleneck?.toStage).toBe("customer_inquiry");
    expect(diag.primaryBottleneck?.dropOffPct).toBe(64.3);
    expect(diag.primaryBottleneck?.likelyCause).toContain("4 shopper(s) previewed");

    // Diagnostics signals
    expect(diag.diagnostics.zeroMatchSearches).toBe(30);
    expect(diag.diagnostics.zeroMatchRatePct).toBe(30);
    expect(diag.diagnostics.unconfirmedInquiries).toBe(4);

    // Dealer attribution
    expect(diag.byDealer).toHaveLength(2);
    const tacoma = diag.byDealer.find((d) => d.dealerId === "dealer-a")!;
    expect(tacoma.receiptRatePct).toBe(80);
    expect(tacoma.biggestDropOff).toBe("Recommendation → Engagement (-75%)");
  });

  it("diagnoses zero-match searches when Search -> Recommendation is the steepest drop-off", () => {
    const diag = buildAgentJourneyDiagnostics({
      aiInventorySearches: 50,
      relevantRvRecommendations: 10,
      specificInventoryEngagements: 8,
      customerInquiries: 6,
      confirmedDealershipReceipts: 5,
      zeroMatchSearches: 40,
    });
    expect(diag.primaryBottleneck?.fromStage).toBe("ai_inventory_search");
    expect(diag.primaryBottleneck?.toStage).toBe("relevant_rv_recommendation");
    expect(diag.primaryBottleneck?.dropOffPct).toBe(80);
    expect(diag.primaryBottleneck?.likelyCause).toContain("40 AI inventory search(es) returned zero matches");
  });

  it("handles zero traffic cleanly without NaN or division by zero", () => {
    const diag = buildAgentJourneyDiagnostics({
      aiInventorySearches: 0,
      relevantRvRecommendations: 0,
      specificInventoryEngagements: 0,
      customerInquiries: 0,
      confirmedDealershipReceipts: 0,
    });
    expect(diag.overallConversionPct).toBeNull();
    expect(diag.primaryBottleneck).toBeNull();
    expect(diag.stages.every((s) => s.count === 0)).toBe(true);
  });
});

describe("mcp-attribution 5-stage event recording", () => {
  beforeEach(() => {
    __resetAttribution();
  });

  const verifiedCtx: AttributionContext = {
    surface: "mcp",
    tier: "verified_partner",
    clientId: "partner-1",
    clientName: "Partner One",
    hostLabel: null,
    sessionHash: "sess-1",
    scopes: ["read", "inquiry"],
    limits: null,
    rejectedKey: false,
  };

  const unverifiedCtx: AttributionContext = {
    surface: "mcp",
    tier: "unverified_host",
    clientId: null,
    clientName: null,
    hostLabel: "chatgpt_app",
    sessionHash: "sess-2",
    scopes: [],
    limits: null,
    rejectedKey: false,
  };

  it("records search, recommendation, dealer_recommendation, zero_match_search, and engagement without double-counting", () => {
    const dealerFor = (id: string) => (id.startsWith("u1") ? "dealer-1" : "dealer-2");

    // 1) Shortlist search returning 3 units across 2 dealers
    recordToolOutcome(
      verifiedCtx,
      { tool: "search_rvs", args: {} },
      {
        status: "shortlist",
        results: [
          { unit_id: "u1a" },
          { unit_id: "u1b" },
          { unit_id: "u2a" },
        ],
      },
      dealerFor,
    );

    // 2) Zero-match search
    recordToolOutcome(
      verifiedCtx,
      { tool: "search_rvs", args: {} },
      { status: "shortlist", results: [] },
      dealerFor,
    );

    // 3) Unit engagement (detail view)
    recordToolOutcome(
      verifiedCtx,
      { tool: "get_rv", args: {} },
      { unit: { id: "u1a", dealer: { id: "dealer-1" } } },
      dealerFor,
    );

    // 4) Separate unverified search (must not mix into verifiedPartners)
    recordToolOutcome(
      unverifiedCtx,
      { tool: "search_rvs", args: {} },
      { status: "shortlist", results: [{ unit_id: "u2a" }] },
      dealerFor,
    );

    const today = new Date().toISOString().slice(0, 10);
    const rows = attributionRows(today, today);
    const verifiedRecs = rows.filter((r) => r.tier === "verified_partner" && r.event === "recommendation");
    expect(verifiedRecs).toHaveLength(1);
    expect(verifiedRecs[0].count).toBe(1);

    const report = buildAttributionReport({ from: today, to: today });
    expect(report.verifiedPartners.agentJourney.stages.map((s) => s.count)).toEqual([2, 1, 1, 0, 0]);
    expect(report.verifiedPartners.agentJourney.diagnostics.zeroMatchSearches).toBe(1);
    expect(report.unverified.agentJourney.stages.map((s) => s.count)).toEqual([1, 1, 0, 0, 0]);
  });
});
