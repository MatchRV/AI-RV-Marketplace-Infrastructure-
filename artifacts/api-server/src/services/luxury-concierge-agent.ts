/**
 * Dedicated MatchRV Luxury Concierge agent service.
 *
 * Operates strictly on the shared MatchRV inventory through the centralized
 * Luxury eligibility pool (`queryEligibleCatalog({ luxuryOnly: true })` and
 * `getLuxuryCatalogPool()`). Never invents coaches, prices, or equipment, and
 * routes shoppers transparently to MatchRV Luxury service flows.
 */
import { canonicalLuxuryBrand } from "../lib/luxury-scope";
import { LUXURY_MAX_PRICE_USD } from "../lib/luxury-eligibility";
import { getLuxuryCatalogPool, queryEligibleCatalog, type SwipeCard } from "./swipe-deck";

export type LuxuryIntent =
  | "find_coach"
  | "compare_flagships"
  | "rare_search"
  | "factory_build"
  | "sell_coach"
  | "registry"
  | "personal_assistance";

export interface LuxuryConciergeRequest {
  query: string;
  make?: string;
  model?: string;
  budgetMaxUsd?: number;
  slides?: number;
  condition?: "new" | "used";
  limit?: number;
}

export interface LuxuryConciergeAction {
  label: string;
  href: string;
}

export interface LuxuryConciergeResponse {
  intent: LuxuryIntent;
  message: string;
  coaches: SwipeCard[];
  totalMatching: number;
  comparison?: Array<{
    brand: string;
    chassisOrPlatform: string;
    flagshipModels: string[];
    keyNotes: string;
  }>;
  nextActions: LuxuryConciergeAction[];
  disclaimer: string;
}

const FLAGSHIP_COMPARISON_NOTES = [
  {
    brand: "Newmar",
    chassisOrPlatform: "Spartan / Freightliner diesel pushers",
    flagshipModels: ["King Aire", "Essex", "London Aire", "Mountain Aire"],
    keyNotes: "Widely recognized for Comfort Drive steering, luxury cabinetry, and strong flagship model breadth.",
  },
  {
    brand: "Tiffin",
    chassisOrPlatform: "PowerGlide / Freightliner diesel pushers",
    flagshipModels: ["Zephyr", "Allegro Bus", "Phaeton"],
    keyNotes: "Known for long-running Allegro Bus and Phaeton support community and Red Bay service heritage.",
  },
  {
    brand: "Entegra Coach",
    chassisOrPlatform: "Spartan K3 diesel pushers",
    flagshipModels: ["Cornerstone Reserve", "Cornerstone", "Anthem", "Aspire"],
    keyNotes: "Quiet ride, Spartan chassis integration, and strong value in pre-owned flagship diesels.",
  },
  {
    brand: "Foretravel",
    chassisOrPlatform: "Spartan / proprietary IH-45 chassis",
    flagshipModels: ["REALM", "Presidential", "IH-45"],
    keyNotes: "Low-volume Nacogdoches-built coaches favored by buyers evaluating structure and ride quality.",
  },
  {
    brand: "Newell Coach",
    chassisOrPlatform: "Custom Newell diesel-pusher chassis",
    flagshipModels: ["P50", "Custom Coach"],
    keyNotes: "Direct-built bespoke coaches with Porsche Design styling; evaluate each build's service history individually.",
  },
  {
    brand: "Prevost conversions",
    chassisOrPlatform: "Prevost H3-45 / X3-45 stainless shell",
    flagshipModels: ["Marathon Coach", "Liberty Coach", "Millennium", "LOKI Coach", "Featherlite", "Emerald"],
    keyNotes: "Separate the Prevost platform year from the converter build year, slide configuration, and electrical architecture.",
  },
];

function detectIntent(q: string): LuxuryIntent {
  const lower = q.toLowerCase();
  if (/\b(sell|list my|consign|private collection|sell my coach)\b/.test(lower)) return "sell_coach";
  if (/\b(factory order|custom build|commission|new build|build slot|order a)\b/.test(lower)) return "factory_build";
  if (/\b(register|alert|notify|registry|watch list|when one arrives)\b/.test(lower)) return "registry";
  if (/\b(compare|versus|\bvs\.?\b|difference between)\b/.test(lower)) return "compare_flagships";
  if (/\b(help|concierge|speak|call|advisor|personal assistance)\b/.test(lower)) return "personal_assistance";
  if (/\b(rare|hard to find|specific build|off[- ]market|loki|emerald|wanderlodge|build #|build number)\b/.test(lower)) return "rare_search";
  return "find_coach";
}

function parseQueryFilters(req: LuxuryConciergeRequest) {
  const q = req.query || "";
  const lower = q.toLowerCase();

  let make: string | undefined = req.make ? (canonicalLuxuryBrand(req.make) ?? undefined) : undefined;
  if (!make) {
    for (const candidate of [
      "LOKI Coach",
      "Marathon Coach",
      "Liberty Coach",
      "Millennium Luxury Coaches",
      "Featherlite Coaches",
      "Emerald Luxury Coaches",
      "Newell Coach",
      "Entegra Coach",
      "American Coach",
      "Country Coach",
      "Blue Bird Wanderlodge",
      "Foretravel",
      "Newmar",
      "Tiffin",
      "Monaco",
      "Beaver",
    ]) {
      const short = candidate.split(" ")[0].toLowerCase();
      if (lower.includes(candidate.toLowerCase()) || (short.length >= 4 && new RegExp(`\\b${short}\\b`, "i").test(q))) {
        make = candidate;
        break;
      }
    }
  }

  let model = req.model?.trim() || undefined;
  if (!model) {
    for (const fam of [
      "King Aire",
      "London Aire",
      "Mountain Aire",
      "New Aire",
      "Dutch Star",
      "Ventana",
      "Essex",
      "Allegro Bus",
      "Allegro RED",
      "Allegro Breeze",
      "Phaeton",
      "Zephyr",
      "Byway",
      "Cornerstone Reserve",
      "Cornerstone",
      "Anthem",
      "Aspire",
      "Reatta XL",
      "Reatta",
      "American Eagle",
      "American Dream",
      "American Heritage",
      "American Tradition",
      "Presidential",
      "REALM",
      "IH-45",
      "Phenix",
      "Nimbus",
      "Marquis",
      "Signature",
      "Executive",
    ]) {
      if (lower.includes(fam.toLowerCase())) {
        model = fam;
        break;
      }
    }
  }

  let slides = req.slides;
  if (slides == null) {
    if (/\bquad[\s-]*slide/i.test(q)) slides = 4;
    else if (/\btriple[\s-]*slide/i.test(q)) slides = 3;
    else if (/\bdouble[\s-]*slide|\bdual[\s-]*slide/i.test(q)) slides = 2;
  }

  let budgetMaxUsd = req.budgetMaxUsd;
  if (budgetMaxUsd == null) {
    const mMatch = /\$\s*(\d+(?:\.\d+)?)\s*m(?:illion)?\b/i.exec(q);
    const kMatch = /\$\s*(\d{2,4})\s*k\b/i.exec(q);
    const rawMatch = /\$\s*([\d,]{6,9})\b/.exec(q);
    if (mMatch) budgetMaxUsd = Math.round(Number(mMatch[1]) * 1_000_000);
    else if (kMatch) budgetMaxUsd = Number(kMatch[1]) * 1_000;
    else if (rawMatch) budgetMaxUsd = Number(rawMatch[1].replace(/,/g, ""));
  }
  if (budgetMaxUsd != null && (!Number.isFinite(budgetMaxUsd) || budgetMaxUsd < 25_000 || budgetMaxUsd > LUXURY_MAX_PRICE_USD)) {
    budgetMaxUsd = undefined;
  }

  let condition = req.condition;
  if (!condition) {
    if (/\bpre-owned|used\b/i.test(q)) condition = "used";
    else if (/\bnew\b/i.test(q)) condition = "new";
  }

  return { make, model, slides, budgetMaxUsd, condition };
}

/** Handle a Luxury Concierge request using strictly verified Luxury inventory only. */
export function runLuxuryConcierge(req: LuxuryConciergeRequest): LuxuryConciergeResponse {
  const intent = detectIntent(req.query);
  const filters = parseQueryFilters(req);
  const limit = Math.max(1, Math.min(12, req.limit ?? 6));

  const catalog = queryEligibleCatalog({
    luxuryOnly: true,
    makes: filters.make ? [filters.make] : undefined,
    models: filters.model ? [filters.model] : undefined,
    priceMaxUsd: filters.budgetMaxUsd,
    slides: filters.slides,
    condition: filters.condition,
    sort: "best_match",
    offset: 0,
    limit,
  });

  const baseActions: LuxuryConciergeAction[] = [
    { label: "Factory Order Concierge", href: "/factory-order" },
    { label: "Luxury Registry alerts", href: "/luxury-registry" },
    { label: "Sell your coach", href: "/seller-application" },
  ];

  const disclaimer =
    "MatchRV is independent and not affiliated with any manufacturer or conversion builder. Only verified Class A diesel pushers and completed luxury conversions with usable exterior photography appear in results. Confirm equipment, build year, service history, price, and availability directly with the seller.";

  if (intent === "factory_build") {
    return {
      intent,
      message:
        "I can help you structure your factory-build brief — preferred manufacturer or Prevost converter, platform, slide configuration, bath layout, electrical system, finishes, and timeline. No orders or deposits are taken on MatchRV.",
      coaches: catalog.items.slice(0, 3),
      totalMatching: catalog.total,
      nextActions: [{ label: "Start Factory Order brief", href: "/factory-order" }, ...baseActions.slice(1)],
      disclaimer,
    };
  }

  if (intent === "sell_coach") {
    return {
      intent,
      message:
        "Apply to present your motorcoach in the reviewed Private Collection. Every submission requires manual review of ownership, condition, asking price, photography, and explicit permission before publication.",
      coaches: [],
      totalMatching: 0,
      nextActions: [
        { label: "Apply to sell your coach", href: "/seller-application" },
        { label: "View Private Collection", href: "/private-collection" },
      ],
      disclaimer,
    };
  }

  if (intent === "registry") {
    return {
      intent,
      message:
        "Join the Luxury Registry with your target make/converter, floorplan, slide count, and maximum budget. Alerts require mailbox-owner confirmation and can be withdrawn at any time.",
      coaches: catalog.items.slice(0, 3),
      totalMatching: catalog.total,
      nextActions: [{ label: "Enroll in Luxury Registry", href: "/luxury-registry" }, { label: "Explore LOKI Coach", href: "/loki" }],
      disclaimer,
    };
  }

  if (intent === "compare_flagships") {
    const qLower = req.query.toLowerCase();
    const mentioned = FLAGSHIP_COMPARISON_NOTES.filter(
      (n) => qLower.includes(n.brand.toLowerCase().split(" ")[0]) || n.flagshipModels.some((m) => qLower.includes(m.toLowerCase())),
    );
    const comparison = mentioned.length >= 2 ? mentioned : FLAGSHIP_COMPARISON_NOTES.slice(0, 4);
    return {
      intent,
      message:
        "Compare flagship diesel pushers and completed Prevost conversions by chassis architecture, conversion year (distinct from chassis year), slide count, electrical package, and individual service history.",
      coaches: catalog.items.slice(0, 4),
      totalMatching: catalog.total,
      comparison,
      nextActions: [
        { label: "Tiffin vs. Newmar guide", href: "https://tiffin.matchrv.com/compare/tiffin-vs-newmar" },
        { label: "Open Compare shortlist", href: "/compare" },
        ...baseActions,
      ],
      disclaimer,
    };
  }

  if (intent === "rare_search" || filters.make === "LOKI Coach" || catalog.total === 0) {
    const label = [filters.make, filters.model, filters.slides ? `${filters.slides}-slide` : null].filter(Boolean).join(" ") || "your target build";
    return {
      intent: catalog.total === 0 ? "rare_search" : intent,
      message:
        catalog.total > 0
          ? `Found ${catalog.total} verified matching Luxury coach${catalog.total === 1 ? "" : "es"} for ${label}. For off-market builds or upcoming production slots, enroll in the Luxury Registry.`
          : `There are currently no verified available listings matching ${label} in the live Luxury catalog. Rather than substituting unrelated coaches, you can submit a personal acquisition request or join the Luxury Registry.`,
      coaches: catalog.items,
      totalMatching: catalog.total,
      nextActions: [
        ...(filters.make === "LOKI Coach" ? [{ label: "View LOKI Coach collection", href: "/loki" }] : []),
        { label: "Join Luxury Registry", href: "/luxury-registry" },
        { label: "Factory Order Concierge", href: "/factory-order" },
      ],
      disclaimer,
    };
  }

  return {
    intent,
    message: `Showing ${catalog.items.length} of ${catalog.total} verified Class A diesel coaches${filters.make ? ` (${filters.make})` : ""}${filters.model ? ` — ${filters.model}` : ""}${filters.budgetMaxUsd ? ` up to $${filters.budgetMaxUsd.toLocaleString("en-US")}` : ""}.`,
    coaches: catalog.items,
    totalMatching: catalog.total,
    nextActions: [
      { label: "Browse full Luxury catalog", href: "/#luxury-explorer" },
      { label: "LOKI Coach collection", href: "/loki" },
      ...baseActions,
    ],
    disclaimer,
  };
}

export function luxuryAgentMeta() {
  const pool = getLuxuryCatalogPool();
  return {
    name: "MatchRV Luxury Concierge",
    endpoint: "/mcp/luxury",
    publishedToExternalDirectories: false,
    eligibleLuxuryCount: pool.entries.length,
    snapshotVersion: pool.snapshotVersion,
  };
}
