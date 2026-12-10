/**
 * Agent Journey Diagnostics & 5-Stage Attribution Funnel for MatchRV.
 *
 * Pinpoints precisely where shoppers stop progressing across:
 *   1. AI inventory search
 *   2. Relevant RV recommendation
 *   3. Specific inventory engagement
 *   4. Customer inquiry
 *   5. Confirmed dealership receipt
 *
 * Pure read/aggregation module: holds ids and counts only (zero shopper PII),
 * matching MatchRV's attribution and lead-tracking privacy contracts.
 */

export const AGENT_JOURNEY_STAGES = [
  {
    key: "ai_inventory_search",
    step: 1,
    label: "AI inventory search",
    shortLabel: "AI Search",
    description: "AI agent or shopper queries MatchRV inventory with search criteria.",
  },
  {
    key: "relevant_rv_recommendation",
    step: 2,
    label: "Relevant RV recommendation",
    shortLabel: "RV Recommended",
    description: "Search returns one or more relevant RV matches from live dealer inventory.",
  },
  {
    key: "specific_inventory_engagement",
    step: 3,
    label: "Specific inventory engagement",
    shortLabel: "Unit Engaged",
    description: "Shopper opens unit details, compares units, checks tow fit, or previews an inquiry.",
  },
  {
    key: "customer_inquiry",
    step: 4,
    label: "Customer inquiry",
    shortLabel: "Inquiry Sent",
    description: "Shopper submits a confirmed inquiry for a specific RV.",
  },
  {
    key: "confirmed_dealership_receipt",
    step: 5,
    label: "Confirmed dealership receipt",
    shortLabel: "Dealer Confirmed",
    description: "Dealership confirms receipt via the lead receipt page, reply, or recorded outcome.",
  },
] as const;

export type AgentJourneyStageKey = (typeof AGENT_JOURNEY_STAGES)[number]["key"];

export interface AgentJourneyStageMetric {
  key: AgentJourneyStageKey;
  step: number;
  label: string;
  shortLabel: string;
  description: string;
  count: number;
  pctOfSearch: number | null;
  conversionFromPreviousPct: number | null;
  dropOffCount: number;
  dropOffPct: number | null;
}

export interface AgentJourneyBottleneck {
  fromStage: AgentJourneyStageKey;
  fromLabel: string;
  toStage: AgentJourneyStageKey;
  toLabel: string;
  dropOffCount: number;
  dropOffPct: number;
  likelyCause: string;
}

export interface DealerJourneyRow {
  dealerId: string;
  dealerName: string | null;
  recommended: number;
  engaged: number;
  inquired: number;
  delivered: number;
  confirmedReceipt: number;
  engagementRatePct: number | null;
  inquiryRatePct: number | null;
  receiptRatePct: number | null;
  biggestDropOff: string | null;
}

export interface AgentJourneyDiagnosticSignals {
  zeroMatchSearches: number;
  zeroMatchRatePct: number | null;
  inquiryPreviews: number;
  previewToInquiryDropOff: number;
  deliveredToDealer: number;
  queuedForMatchrv: number;
  failedDeliveries: number;
  unconfirmedInquiries: number;
}

export interface AgentJourneyDiagnostics {
  stages: AgentJourneyStageMetric[];
  overallConversionPct: number | null;
  primaryBottleneck: AgentJourneyBottleneck | null;
  diagnostics: AgentJourneyDiagnosticSignals;
  byDealer: DealerJourneyRow[];
}

export interface DealerJourneyInput {
  dealerId: string;
  dealerName: string | null;
  recommended: number;
  engaged: number;
  inquired: number;
  delivered: number;
  confirmedReceipt: number;
}

export interface AgentJourneyInput {
  aiInventorySearches: number;
  relevantRvRecommendations: number;
  specificInventoryEngagements: number;
  customerInquiries: number;
  confirmedDealershipReceipts: number;
  zeroMatchSearches?: number;
  inquiryPreviews?: number;
  deliveredToDealer?: number;
  queuedForMatchrv?: number;
  failedDeliveries?: number;
  dealers?: DealerJourneyInput[];
}

const pct = (n: number, d: number): number | null =>
  d > 0 ? Math.round((n / d) * 1000) / 10 : null;

function nonNeg(v: number | undefined): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function diagnoseCause(
  fromStage: AgentJourneyStageKey,
  signals: AgentJourneyDiagnosticSignals,
): string {
  switch (fromStage) {
    case "ai_inventory_search":
      if (signals.zeroMatchSearches > 0) {
        return `${signals.zeroMatchSearches} AI inventory search(es) returned zero matches — check missing price, length, sleeps, or tow-weight specs.`;
      }
      return "AI searches did not yield matched RV recommendations — review filter strictness and search-ready inventory coverage.";
    case "relevant_rv_recommendation":
      return "Shoppers received relevant RV recommendations but did not inspect specific units — strengthen unit titles, pricing clarity, and match explanations.";
    case "specific_inventory_engagement":
      if (signals.inquiryPreviews > 0 && signals.previewToInquiryDropOff > 0) {
        return `${signals.previewToInquiryDropOff} shopper(s) previewed an inquiry without sending — review inquiry preview wording and friction.`;
      }
      return "Shoppers engaged with specific units but did not submit an inquiry — improve price transparency, availability confidence, and dealer CTAs.";
    case "customer_inquiry":
      if (signals.failedDeliveries > 0 || signals.queuedForMatchrv > 0) {
        return `${signals.queuedForMatchrv} inquiry(ies) queued for MatchRV forwarding and ${signals.failedDeliveries} failed delivery — configure direct dealer routes and receipt links.`;
      }
      if (signals.unconfirmedInquiries > 0) {
        return `${signals.unconfirmedInquiries} inquiry(ies) have not yet been confirmed by the dealership — follow up on lead receipt link opens and dealer responses.`;
      }
      return "Inquiries were submitted without confirmed dealership receipt — verify direct dealer routing and receipt confirmation links.";
    default:
      return "Monitor funnel progression to identify emerging friction points.";
  }
}

function dealerBiggestDropOff(d: DealerJourneyInput): string | null {
  const transitions: Array<{ label: string; prev: number; next: number }> = [
    { label: "Recommendation → Engagement", prev: d.recommended, next: d.engaged },
    { label: "Engagement → Inquiry", prev: d.engaged, next: d.inquired },
    { label: "Inquiry → Confirmed receipt", prev: d.inquired, next: d.confirmedReceipt },
  ];
  let worst: { label: string; dropPct: number; dropCount: number } | null = null;
  for (const t of transitions) {
    if (t.prev <= 0) continue;
    const dropCount = Math.max(0, t.prev - t.next);
    if (dropCount <= 0) continue;
    const dropPct = Math.round((dropCount / t.prev) * 1000) / 10;
    if (!worst || dropPct > worst.dropPct || (dropPct === worst.dropPct && dropCount > worst.dropCount)) {
      worst = { label: `${t.label} (-${dropPct}%)`, dropPct, dropCount };
    }
  }
  return worst?.label ?? null;
}

export function buildAgentJourneyDiagnostics(input: AgentJourneyInput): AgentJourneyDiagnostics {
  const counts: Record<AgentJourneyStageKey, number> = {
    ai_inventory_search: nonNeg(input.aiInventorySearches),
    relevant_rv_recommendation: nonNeg(input.relevantRvRecommendations),
    specific_inventory_engagement: nonNeg(input.specificInventoryEngagements),
    customer_inquiry: nonNeg(input.customerInquiries),
    confirmed_dealership_receipt: nonNeg(input.confirmedDealershipReceipts),
  };

  const zeroMatchSearches = nonNeg(input.zeroMatchSearches);
  const inquiryPreviews = nonNeg(input.inquiryPreviews);
  const deliveredToDealer = nonNeg(input.deliveredToDealer);
  const queuedForMatchrv = nonNeg(input.queuedForMatchrv);
  const failedDeliveries = nonNeg(input.failedDeliveries);
  const unconfirmedInquiries = Math.max(0, counts.customer_inquiry - counts.confirmed_dealership_receipt);
  const previewToInquiryDropOff = Math.max(0, inquiryPreviews - counts.customer_inquiry);

  const diagnostics: AgentJourneyDiagnosticSignals = {
    zeroMatchSearches,
    zeroMatchRatePct: pct(zeroMatchSearches, counts.ai_inventory_search),
    inquiryPreviews,
    previewToInquiryDropOff,
    deliveredToDealer,
    queuedForMatchrv,
    failedDeliveries,
    unconfirmedInquiries,
  };

  const startCount = counts.ai_inventory_search;
  const stages: AgentJourneyStageMetric[] = AGENT_JOURNEY_STAGES.map((def, idx) => {
    const count = counts[def.key];
    const prevKey = idx > 0 ? AGENT_JOURNEY_STAGES[idx - 1].key : null;
    const prevCount = prevKey ? counts[prevKey] : null;
    const dropOffCount = prevCount != null ? Math.max(0, prevCount - count) : 0;
    const conversionFromPreviousPct = prevCount != null ? pct(count, prevCount) : null;
    const dropOffPct = prevCount != null && prevCount > 0 ? pct(dropOffCount, prevCount) : null;

    return {
      key: def.key,
      step: def.step,
      label: def.label,
      shortLabel: def.shortLabel,
      description: def.description,
      count,
      pctOfSearch: pct(count, startCount),
      conversionFromPreviousPct,
      dropOffCount,
      dropOffPct,
    };
  });

  // Identify the steepest drop-off transition with positive starting volume
  let primaryBottleneck: AgentJourneyBottleneck | null = null;
  for (let i = 1; i < stages.length; i++) {
    const prev = stages[i - 1];
    const curr = stages[i];
    if (prev.count <= 0 || curr.dropOffCount <= 0) continue;
    const dropOffPct = curr.dropOffPct ?? 0;
    if (
      !primaryBottleneck ||
      dropOffPct > primaryBottleneck.dropOffPct ||
      (dropOffPct === primaryBottleneck.dropOffPct && curr.dropOffCount > primaryBottleneck.dropOffCount)
    ) {
      primaryBottleneck = {
        fromStage: prev.key,
        fromLabel: prev.label,
        toStage: curr.key,
        toLabel: curr.label,
        dropOffCount: curr.dropOffCount,
        dropOffPct,
        likelyCause: diagnoseCause(prev.key, diagnostics),
      };
    }
  }

  const byDealer: DealerJourneyRow[] = (input.dealers ?? [])
    .map((d) => {
      const rec = nonNeg(d.recommended);
      const eng = nonNeg(d.engaged);
      const inq = nonNeg(d.inquired);
      const del = nonNeg(d.delivered);
      const conf = nonNeg(d.confirmedReceipt);
      return {
        dealerId: d.dealerId,
        dealerName: d.dealerName,
        recommended: rec,
        engaged: eng,
        inquired: inq,
        delivered: del,
        confirmedReceipt: conf,
        engagementRatePct: pct(eng, rec),
        inquiryRatePct: pct(inq, eng),
        receiptRatePct: pct(conf, inq),
        biggestDropOff: dealerBiggestDropOff({ ...d, recommended: rec, engaged: eng, inquired: inq, delivered: del, confirmedReceipt: conf }),
      };
    })
    .sort((a, b) => b.inquired - a.inquired || b.engaged - a.engaged || b.recommended - a.recommended || a.dealerId.localeCompare(b.dealerId));

  return {
    stages,
    overallConversionPct: pct(counts.confirmed_dealership_receipt, startCount),
    primaryBottleneck,
    diagnostics,
    byDealer,
  };
}
