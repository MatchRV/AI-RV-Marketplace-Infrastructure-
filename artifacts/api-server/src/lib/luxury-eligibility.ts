/**
 * Centralized, fail-closed MatchRV Luxury eligibility and deduplication policy.
 *
 * Applies ONLY to Luxury surfaces (luxury.matchrv.com, /api/swipe/catalog?luxury=1,
 * /api/luxury/*, /mcp/luxury, Luxury Concierge agent, and Luxury SSR gates).
 * Never applied globally to matchrv.com, tiffin.matchrv.com, newmar.matchrv.com,
 * or dealer.matchrv.com.
 */
import type { CanonicalUnit } from "@workspace/agent-core";
import {
  classifyLuxuryPhotos,
  type LuxuryPhotoClassification,
  type LuxuryPhotoVerdict,
} from "./luxury-photos";
import { canonicalLuxuryBrand, LUXURY_CATALOG_BRANDS } from "./luxury-scope";

export { LUXURY_CATALOG_BRANDS };

export const LUXURY_MAX_PRICE_USD = 10_000_000;
export const LUXURY_USED_MIN_PRICE_USD = 25_000;
export const LUXURY_NEW_MIN_PRICE_USD = 150_000;
export const LUXURY_NEW_FLAGSHIP_MIN_PRICE_USD = 250_000;

export const LUXURY_CONVERTERS = [
  "Marathon Coach",
  "Liberty Coach",
  "Millennium Luxury Coaches",
  "Featherlite Coaches",
  "Emerald Luxury Coaches",
  "LOKI Coach",
  "Country Coach",
  "Royale Coach",
  "Angola Coach",
  "Parliament Coach",
  "Vantare",
  "Outlaw Coach",
  "Hoffman Coach",
  "Thompson Coach",
  "American Carriage",
  "Vision Coach",
] as const;

export const LUXURY_MANUFACTURERS = [
  "Tiffin",
  "Newmar",
  "Foretravel",
  "Entegra Coach",
  "American Coach",
  "Newell Coach",
  "Country Coach",
  "Blue Bird Wanderlodge",
  "Monaco",
  "Beaver",
] as const;

export type LuxuryTier = "flagship" | "luxury";

export interface LuxuryEligibilityOptions {
  failedPhotoUrls?: ReadonlySet<string>;
  photoVerdicts?: ReadonlyMap<string, LuxuryPhotoVerdict>;
  allowPriceOnRequest?: boolean;
  nowYear?: number;
  nowMs?: number;
}

export interface LuxuryEligibilityDecision {
  eligible: boolean;
  reasons: string[];
  manufacturer: string | null;
  conversionBuilder: string | null;
  chassisPlatform: string | null;
  modelFamily: string | null;
  tier: LuxuryTier | null;
  isPrevostConversion: boolean;
  isPriceOnRequest: boolean;
  displayMake: string | null;
  displayModel: string | null;
  photos: LuxuryPhotoClassification;
}

const PRICE_SOURCES = new Set(["dealer_listing", "derived_text"]);

const CLASS_B_OR_VAN_RX =
  /\b(class\s*b\+?|camper\s*van|van\s*camper|sprinter|promaster|ford\s*transit|transit\s*chassis|expedition\s*(?:truck|vehicle|rv)|loki\s*(?:expedition|basecamp|discovery|falcon|icarus)|basecamp\s*coach|basecampcoach)\b/i;

const CLASS_C_OR_SUPER_C_RX =
  /\b(super[\s-]*c|class[\s-]*c|mini[\s-]*motorhome|cabover|freightliner\s*(?:m2|s2rv)|s2rv|\bf-?550\b|\bf-?600\b|\be-?450\b|\be-?350\b|chevy\s*4500|express\s*4500|international\s*cv)\b/i;

const TOWABLE_RX =
  /\b(fifth[\s-]*wheels?|travel\s*trailers?|toy[\s-]*haulers?|stacker\s*trailers?|cargo\s*trailers?|car\s*haulers?|enclosed\s*trailers?|horse\s*trailers?|living\s*quarters?\s*trailer|pop[\s-]*up\s*campers?|truck\s*campers?|park\s*models?|destination\s*trailers?)\b/i;

const GAS_POWERTRAIN_RX =
  /\b(ford\s*f-?53|\bf-?53\b|7\.3\s*l\b|\bv-?10\b|6\.8\s*l\b|triton|godzilla|gasoline|\bgas\s+(?:engine|chassis|motorhome|class\s*a|powered)\b|\bchevy\s*workhorse\s*gas\b|\bgmc\s*8\.1\b)\b/i;

const BARE_OR_COMMERCIAL_BUS_RX =
  /\b(bare\s*shell|bare\s*chassis|shell\s*only|unfinished\s*conversion|commercial\s*bus|passenger\s*bus|shuttle\s*bus|charter\s*bus|tour\s*bus|band\s*bus|star\s*bus|star\s*coach|entertainer|executive\s*\/\s*vip\s*bus|vip\s*bus|seated\s*coach|bunk\s*bus|coach\s*bus|transit\s*bus|school\s*bus)\b/i;

const SALE_PENDING_OR_SOLD_RX =
  /\b(sale\s+pending|pending\s+sale|under\s+contract|deposit\s+taken|\bsold\b)\b/i;

const DIESEL_EVIDENCE_RX =
  /\b(diesel|cummins|detroit\s*diesel|volvo\s*d13|cat\s*c\d{1,2}|caterpillar|spartan\s*(?:k\d|chassis)|freightliner\s*(?:sl|xc|xcm|xcr)|tag\s*axle|pusher)\b/i;

const PREVOST_MENTION_RX = /\bprevost\b/i;

interface ConverterRule {
  builder: (typeof LUXURY_CONVERTERS)[number];
  rx: RegExp;
  excludeRx?: RegExp;
}

const CONVERTER_RULES: readonly ConverterRule[] = [
  { builder: "Marathon Coach", rx: /\bmarathon(?:\s+coach)?\b/i },
  {
    builder: "Liberty Coach",
    rx: /\bliberty(?:\s+coach)?\b/i,
    excludeRx: /\bliberty\s+outdoors\b/i,
  },
  {
    builder: "Millennium Luxury Coaches",
    rx: /\b(?:millennium|millineum)(?:\s+(?:luxury\s+)?coach(?:es)?)?\b/i,
  },
  {
    builder: "Featherlite Coaches",
    rx: /\bfeatherlite(?:\s+(?:coaches?|coach|vogue|vantare))?\b/i,
    excludeRx: /\bstacker|trailer\b/i,
  },
  {
    builder: "Emerald Luxury Coaches",
    rx: /\bemerald(?:\s+(?:luxury\s+)?coach(?:es)?)\b/i,
  },
  {
    builder: "LOKI Coach",
    rx: /\bloki(?:\s+coach)?\b/i,
    excludeRx: /\b(?:expedition|basecamp|discovery|falcon|icarus)\b/i,
  },
  {
    builder: "Country Coach",
    rx: /\bcountry\s+coach\b/i,
  },
  {
    builder: "Royale Coach",
    rx: /\broyale?(?:\s+coach)?\b/i,
  },
  { builder: "Angola Coach", rx: /\bangola(?:\s+coach)?\b/i },
  { builder: "Parliament Coach", rx: /\bparliament(?:\s+coach)?\b/i },
  { builder: "Vantare", rx: /\bvantare\b/i },
  { builder: "Outlaw Coach", rx: /\boutlaw(?:\s+coach)?\b/i },
  { builder: "Hoffman Coach", rx: /\bhoffman(?:\s+coach)?\b/i },
  { builder: "Thompson Coach", rx: /\bthompson(?:\s+coach)?\b/i },
  { builder: "American Carriage", rx: /\bamerican\s+carriage\b/i },
  { builder: "Vision Coach", rx: /\bvision\s+coach\b/i },
];

export function isSentinelPrice(price: number): boolean {
  if (!Number.isFinite(price) || price <= 0) return true;
  const rounded = Math.round(price);
  const s = String(rounded);
  // All-same digits (e.g. 111111, 555555, 888888, 999999, 1111111, 9999999)
  if (/^(\d)\1{5,}$/.test(s)) return true;
  // Leading digit + 5+ repeated non-9 digits (e.g. 955555, 1222222, 1333333, 1444444, 1555555)
  if (/^\d([0-8])\1{4,}$/.test(s)) return true;
  // Classic placeholder sequences
  if (
    rounded === 123456 ||
    rounded === 1234567 ||
    rounded === 1999999 ||
    rounded === 987654 ||
    rounded === 999999 ||
    rounded === 9999999
  ) {
    return true;
  }
  return false;
}

export function extractPrevostPlatform(text: string): string {
  if (/\bh\s*3[\s-]*45\b/i.test(text)) return "Prevost H3-45";
  if (/\bx\s*3[\s-]*45\b|\bprevost\s+x\s*3\b/i.test(text)) return "Prevost X3-45";
  if (/\bx\s*l\s*(?:ii|2)\b|\bxlii\b/i.test(text)) return "Prevost XLII";
  if (/\bxl[\s-]*45\b/i.test(text)) return "Prevost XL45";
  if (/\bxl[\s-]*40\b/i.test(text)) return "Prevost XL40";
  if (/\ble\s*mirage\b/i.test(text)) return "Prevost LeMirage";
  return "Prevost";
}

function unitText(u: CanonicalUnit): string {
  return [u.make, u.model, u.trim ?? "", u.title ?? ""].join(" ");
}

function fullUnitText(u: CanonicalUnit): string {
  return [
    u.make,
    u.model,
    u.trim ?? "",
    u.title ?? "",
    u.powertrain?.chassis?.value ?? "",
    u.powertrain?.engine?.value ?? "",
    (u.description ?? "").slice(0, 600),
  ].join(" ");
}

function publishedPriceUsd(u: CanonicalUnit): number | null {
  const p = u.priceUsd;
  if (!p || p.value === null || !(p.value > 0)) return null;
  if (!p.source || !PRICE_SOURCES.has(p.source)) return null;
  return p.value;
}

export function isVerifiedPriceOnRequest(u: CanonicalUnit): boolean {
  return Boolean(
    u.provenance?.harvestMethod?.startsWith("luxury_converter_adapter:") &&
      u.priceUsd?.value === null &&
      typeof u.priceUsd?.note === "string" &&
      /price on request/i.test(u.priceUsd.note),
  );
}

function cleanNewellModel(rawModel: string, title: string): string {
  const m = rawModel.trim();
  const buildMatch = /\bp\s*50\b|\bp\s*2000\b|\bbuild\s*#?\s*\d{3,5}\b|\b\d{4}\b/i.exec(`${m} ${title}`);
  if (!m || /^\*+$/.test(m) || /^newell(?:\s+coach)?$/i.test(m)) {
    if (/\bp\s*50\b/i.test(`${m} ${title}`)) return "P50";
    if (/\bp\s*2000\b/i.test(`${m} ${title}`)) return "P2000";
    if (/\b45\s*l\b/i.test(title)) return "45L";
    if (buildMatch && !/^(?:19|20)\d{2}$/.test(buildMatch[0])) return buildMatch[0].toUpperCase();
    return "Custom Coach";
  }
  return m;
}

interface ClassificationResult {
  manufacturer: string | null;
  conversionBuilder: string | null;
  chassisPlatform: string | null;
  modelFamily: string | null;
  tier: LuxuryTier | null;
  isPrevostConversion: boolean;
  displayMake: string | null;
  displayModel: string | null;
  rejectionReason: string | null;
}

function classifyBrandAndModel(
  u: CanonicalUnit,
  coreText: string,
  broadText: string,
): ClassificationResult {
  const empty = (rejectionReason: string): ClassificationResult => ({
    manufacturer: null,
    conversionBuilder: null,
    chassisPlatform: null,
    modelFamily: null,
    tier: null,
    isPrevostConversion: false,
    displayMake: null,
    displayModel: null,
    rejectionReason,
  });

  const makeLower = (u.make ?? "").trim().toLowerCase();
  const modelText = `${u.model ?? ""} ${u.trim ?? ""} ${u.title ?? ""}`;
  const hasDieselEvidence =
    u.powertrain?.fuelType?.value === "diesel" || DIESEL_EVIDENCE_RX.test(broadText);

  // ── 1. Prevost Conversions (distinguish chassis from converter!) ─────────
  const mentionsPrevost =
    PREVOST_MENTION_RX.test(coreText) ||
    PREVOST_MENTION_RX.test(u.powertrain?.chassis?.value ?? "") ||
    Boolean(
      u.provenance?.harvestMethod?.startsWith("luxury_converter_adapter:") &&
        PREVOST_MENTION_RX.test(u.powertrain?.chassis?.value ?? ""),
    );

  if (mentionsPrevost) {
    for (const rule of CONVERTER_RULES) {
      if (rule.rx.test(coreText) && !(rule.excludeRx && rule.excludeRx.test(broadText))) {
        const chassisPlatform = extractPrevostPlatform(`${coreText} ${u.powertrain?.chassis?.value ?? ""}`);
        const rawModel = (u.model ?? "").trim();
        const displayModel =
          rawModel && !new RegExp(`^${rule.builder.split(" ")[0]}$`, "i").test(rawModel) && !/^prevost$/i.test(rawModel)
            ? rawModel
            : chassisPlatform;
        return {
          manufacturer: rule.builder,
          conversionBuilder: rule.builder,
          chassisPlatform,
          modelFamily: chassisPlatform,
          tier: "flagship",
          isPrevostConversion: true,
          displayMake: rule.builder,
          displayModel,
          rejectionReason: null,
        };
      }
    }
    return empty("unverified_prevost_converter");
  }

  // ── 2. Newell Coach ──────────────────────────────────────────────────────
  if (/\bnewell(?:\s+coach)?\b/i.test(coreText)) {
    const cleanModel = cleanNewellModel(u.model ?? "", u.title ?? "");
    return {
      manufacturer: "Newell Coach",
      conversionBuilder: null,
      chassisPlatform: null,
      modelFamily: /\bp\s*50\b/i.test(`${cleanModel} ${u.title}`) ? "P50" : "Custom Coach",
      tier: "flagship",
      isPrevostConversion: false,
      displayMake: "Newell Coach",
      displayModel: cleanModel,
      rejectionReason: null,
    };
  }

  // ── 3. Tiffin ────────────────────────────────────────────────────────────
  if (/\btiffin\b/i.test(coreText) || /\b(?:allegro\s+(?:bus|red|breeze|bay|open\s*road)|phaeton|zephyr|wayfarer|byway|cahaba)\b/i.test(makeLower)) {
    if (/\b(wayfarer|cahaba|gh\s*-?1|gh\s*-?2|gt\s*-?1|gt\s*-?2|midas|open\s*trail|open\s*road|allegro\s*bay)\b/i.test(modelText)) {
      return empty("tiffin_nonqualifying_or_gas_model");
    }
    if (/\bzephyr\b/i.test(modelText)) {
      return { manufacturer: "Tiffin", conversionBuilder: null, chassisPlatform: null, modelFamily: "Zephyr", tier: "flagship", isPrevostConversion: false, displayMake: "Tiffin", displayModel: u.model.trim() || "Zephyr", rejectionReason: null };
    }
    if (/\ballegro\s*bus\b/i.test(modelText)) {
      return { manufacturer: "Tiffin", conversionBuilder: null, chassisPlatform: null, modelFamily: "Allegro Bus", tier: "flagship", isPrevostConversion: false, displayMake: "Tiffin", displayModel: u.model.trim() || "Allegro Bus", rejectionReason: null };
    }
    if (/\bphaeton\b/i.test(modelText)) {
      return { manufacturer: "Tiffin", conversionBuilder: null, chassisPlatform: null, modelFamily: "Phaeton", tier: "luxury", isPrevostConversion: false, displayMake: "Tiffin", displayModel: u.model.trim() || "Phaeton", rejectionReason: null };
    }
    if (/\ballegro\s*red\b/i.test(modelText)) {
      return { manufacturer: "Tiffin", conversionBuilder: null, chassisPlatform: null, modelFamily: "Allegro RED", tier: "luxury", isPrevostConversion: false, displayMake: "Tiffin", displayModel: u.model.trim() || "Allegro RED", rejectionReason: null };
    }
    if (/\b(?:allegro\s*)?breeze\b/i.test(modelText)) {
      return { manufacturer: "Tiffin", conversionBuilder: null, chassisPlatform: null, modelFamily: "Allegro Breeze", tier: "luxury", isPrevostConversion: false, displayMake: "Tiffin", displayModel: u.model.trim() || "Allegro Breeze", rejectionReason: null };
    }
    if (/\bbyway\b/i.test(modelText)) {
      return { manufacturer: "Tiffin", conversionBuilder: null, chassisPlatform: null, modelFamily: "Byway", tier: "luxury", isPrevostConversion: false, displayMake: "Tiffin", displayModel: u.model.trim() || "Byway", rejectionReason: null };
    }
    return empty("tiffin_nonqualifying_or_gas_model");
  }

  // ── 4. Newmar ────────────────────────────────────────────────────────────
  if (/\bnewmar\b/i.test(coreText)) {
    if (/\b(bay\s*star|baystar|canyon\s*star|super\s*star|supreme\s*aire|grand\s*star|freedom\s*aire|summit\s*aire|cypress|torrey\s*pine|scottsdale)\b/i.test(modelText)) {
      return empty("newmar_nonqualifying_or_gas_model");
    }
    if (/\bking\s*aire\b/i.test(modelText)) {
      return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: "King Aire", tier: "flagship", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "King Aire", rejectionReason: null };
    }
    if (/\bessex\b/i.test(modelText)) {
      return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: "Essex", tier: "flagship", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "Essex", rejectionReason: null };
    }
    if (/\blondon\s*aire\b/i.test(modelText)) {
      return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: "London Aire", tier: "flagship", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "London Aire", rejectionReason: null };
    }
    if (/\bmountain\s*aire\b/i.test(modelText)) {
      return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: "Mountain Aire", tier: "flagship", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "Mountain Aire", rejectionReason: null };
    }
    if (/\bnew\s*aire\b/i.test(modelText)) {
      return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: "New Aire", tier: "luxury", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "New Aire", rejectionReason: null };
    }
    if (/\bdutch\s*star\b/i.test(modelText)) {
      return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: "Dutch Star", tier: "luxury", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "Dutch Star", rejectionReason: null };
    }
    if (/\bventana(?:\s*le)?\b/i.test(modelText)) {
      return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: /\bventana\s*le\b/i.test(modelText) ? "Ventana LE" : "Ventana", tier: "luxury", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "Ventana", rejectionReason: null };
    }
    if (/\bnorthern\s*star\b/i.test(modelText)) {
      return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: "Northern Star", tier: "luxury", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "Northern Star", rejectionReason: null };
    }
    if (/\bkountry\s*star\b/i.test(modelText)) {
      // Kountry Star became diesel-pusher-only in 2019; earlier years require explicit diesel proof.
      if (u.year >= 2019 || hasDieselEvidence) {
        return { manufacturer: "Newmar", conversionBuilder: null, chassisPlatform: null, modelFamily: "Kountry Star", tier: "luxury", isPrevostConversion: false, displayMake: "Newmar", displayModel: u.model.trim() || "Kountry Star", rejectionReason: null };
      }
      return empty("newmar_kountry_star_unverified_fuel");
    }
    return empty("newmar_nonqualifying_or_gas_model");
  }

  // ── 5. Foretravel ────────────────────────────────────────────────────────
  if (/\bforetravel\b/i.test(coreText)) {
    if (/\bpresidential\b/i.test(modelText)) {
      return { manufacturer: "Foretravel", conversionBuilder: null, chassisPlatform: null, modelFamily: "Presidential", tier: "flagship", isPrevostConversion: false, displayMake: "Foretravel", displayModel: u.model.trim() || "REALM Presidential", rejectionReason: null };
    }
    if (/\brealm\b/i.test(modelText)) {
      return { manufacturer: "Foretravel", conversionBuilder: null, chassisPlatform: null, modelFamily: "REALM", tier: "flagship", isPrevostConversion: false, displayMake: "Foretravel", displayModel: u.model.trim() || "REALM", rejectionReason: null };
    }
    if (/\bih[\s-]*45\b/i.test(modelText)) {
      return { manufacturer: "Foretravel", conversionBuilder: null, chassisPlatform: null, modelFamily: "IH-45", tier: "flagship", isPrevostConversion: false, displayMake: "Foretravel", displayModel: u.model.trim() || "IH-45", rejectionReason: null };
    }
    if (/\bphenix\b/i.test(modelText)) {
      return { manufacturer: "Foretravel", conversionBuilder: null, chassisPlatform: null, modelFamily: "Phenix", tier: "luxury", isPrevostConversion: false, displayMake: "Foretravel", displayModel: u.model.trim() || "Phenix", rejectionReason: null };
    }
    if (/\bn[iu]mbus\b/i.test(modelText)) {
      return { manufacturer: "Foretravel", conversionBuilder: null, chassisPlatform: null, modelFamily: "Nimbus", tier: "luxury", isPrevostConversion: false, displayMake: "Foretravel", displayModel: u.model.trim() || "Nimbus", rejectionReason: null };
    }
    if (/\bu[\s-]?(?:240|270|280|295|300|320)\b/i.test(modelText)) {
      return { manufacturer: "Foretravel", conversionBuilder: null, chassisPlatform: null, modelFamily: "U-Series", tier: "luxury", isPrevostConversion: false, displayMake: "Foretravel", displayModel: u.model.trim() || "U-Series", rejectionReason: null };
    }
    if (/\bunicoach\b|\bunihome\b|\bgrand\s*villa\b|\bic[\s-]*37\b/i.test(modelText) || (u.year >= 1995 && !/\bgas\b/i.test(broadText))) {
      return { manufacturer: "Foretravel", conversionBuilder: null, chassisPlatform: null, modelFamily: "Foretravel", tier: "luxury", isPrevostConversion: false, displayMake: "Foretravel", displayModel: u.model.trim() || "Motorcoach", rejectionReason: null };
    }
    return empty("foretravel_unverified_model");
  }

  // ── 6. Entegra Coach ─────────────────────────────────────────────────────
  if (/\bentegra\b/i.test(coreText)) {
    if (/\b(vision|emblem|odyssey|qwest|esteem|accolade|condor|ethos|launch|expanse|arc)\b/i.test(modelText)) {
      return empty("entegra_nonqualifying_model");
    }
    if (/\bcornerstone\s+reserve\b/i.test(modelText)) {
      return { manufacturer: "Entegra Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "Cornerstone Reserve", tier: "flagship", isPrevostConversion: false, displayMake: "Entegra Coach", displayModel: u.model.trim() || "Cornerstone Reserve", rejectionReason: null };
    }
    if (/\bcornerstone\b/i.test(modelText)) {
      return { manufacturer: "Entegra Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "Cornerstone", tier: "flagship", isPrevostConversion: false, displayMake: "Entegra Coach", displayModel: u.model.trim() || "Cornerstone", rejectionReason: null };
    }
    if (/\banthem\b/i.test(modelText)) {
      return { manufacturer: "Entegra Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "Anthem", tier: "flagship", isPrevostConversion: false, displayMake: "Entegra Coach", displayModel: u.model.trim() || "Anthem", rejectionReason: null };
    }
    if (/\baspire\b/i.test(modelText)) {
      return { manufacturer: "Entegra Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "Aspire", tier: "luxury", isPrevostConversion: false, displayMake: "Entegra Coach", displayModel: u.model.trim() || "Aspire", rejectionReason: null };
    }
    if (/\br[ei]atta\s*xl\b/i.test(modelText)) {
      return { manufacturer: "Entegra Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "Reatta XL", tier: "luxury", isPrevostConversion: false, displayMake: "Entegra Coach", displayModel: u.model.trim() || "Reatta XL", rejectionReason: null };
    }
    if (/\br[ei]atta\b/i.test(modelText)) {
      return { manufacturer: "Entegra Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "Reatta", tier: "luxury", isPrevostConversion: false, displayMake: "Entegra Coach", displayModel: u.model.trim() || "Reatta", rejectionReason: null };
    }
    // Historical Insignia (2015–2020) was Class A diesel; modern Insignia 24B is a Class B van.
    if (/\binsignia\b/i.test(modelText)) {
      if (u.year >= 2015 && u.year <= 2020 && hasDieselEvidence) {
        return { manufacturer: "Entegra Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "Insignia", tier: "luxury", isPrevostConversion: false, displayMake: "Entegra Coach", displayModel: u.model.trim() || "Insignia", rejectionReason: null };
      }
      return empty("entegra_nonqualifying_model");
    }
    return empty("entegra_nonqualifying_model");
  }

  // ── 7. American Coach ────────────────────────────────────────────────────
  if (/\bamerican\s+coach\b/i.test(coreText) || /\bamerican\s+(?:eagle|dream|heritage|tradition|revolution|allegiance)\b/i.test(coreText)) {
    if (/\b(patriot|passage)\b/i.test(modelText)) {
      return empty("american_coach_nonqualifying_model");
    }
    if (/\beagle\b/i.test(modelText)) {
      return { manufacturer: "American Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "American Eagle", tier: "flagship", isPrevostConversion: false, displayMake: "American Coach", displayModel: u.model.trim() || "American Eagle", rejectionReason: null };
    }
    if (/\bdream\b/i.test(modelText)) {
      return { manufacturer: "American Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "American Dream", tier: "flagship", isPrevostConversion: false, displayMake: "American Coach", displayModel: u.model.trim() || "American Dream", rejectionReason: null };
    }
    if (/\bheritage\b/i.test(modelText)) {
      return { manufacturer: "American Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "American Heritage", tier: "flagship", isPrevostConversion: false, displayMake: "American Coach", displayModel: u.model.trim() || "American Heritage", rejectionReason: null };
    }
    if (/\btradition\b/i.test(modelText)) {
      return { manufacturer: "American Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "American Tradition", tier: "luxury", isPrevostConversion: false, displayMake: "American Coach", displayModel: u.model.trim() || "American Tradition", rejectionReason: null };
    }
    if (/\brevolution\b/i.test(modelText)) {
      return { manufacturer: "American Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "American Revolution", tier: "luxury", isPrevostConversion: false, displayMake: "American Coach", displayModel: u.model.trim() || "American Revolution", rejectionReason: null };
    }
    if (/\ballegiance\b/i.test(modelText)) {
      return { manufacturer: "American Coach", conversionBuilder: null, chassisPlatform: null, modelFamily: "American Allegiance", tier: "luxury", isPrevostConversion: false, displayMake: "American Coach", displayModel: u.model.trim() || "American Allegiance", rejectionReason: null };
    }
    return empty("american_coach_nonqualifying_model");
  }

  // ── 8. Featherlite Vogue (non-Prevost luxury Class A motorcoach) ─────────
  if (/\bfeatherlite\b/i.test(coreText) && /\bvogue\b/i.test(modelText) && !/\bstacker|trailer\b/i.test(broadText)) {
    return {
      manufacturer: "Featherlite Coaches",
      conversionBuilder: "Featherlite Coaches",
      chassisPlatform: null,
      modelFamily: "Vogue",
      tier: "luxury",
      isPrevostConversion: false,
      displayMake: "Featherlite Coaches",
      displayModel: u.model.trim() || "Vogue",
      rejectionReason: null,
    };
  }

  // ── 9. Historical luxury diesel-pusher builders ──────────────────────────
  if (/\bcountry\s+coach\b/i.test(coreText)) {
    if (/\b(magna|affinity|intrigue|allure|inspire|lexa|tribute)\b/i.test(modelText)) {
      const fam =
        /\bmagna\b/i.test(modelText) ? "Magna"
        : /\baffinity\b/i.test(modelText) ? "Affinity"
        : /\bintrigue\b/i.test(modelText) ? "Intrigue"
        : /\ballure\b/i.test(modelText) ? "Allure"
        : /\binspire\b/i.test(modelText) ? "Inspire"
        : /\blexa\b/i.test(modelText) ? "Lexa"
        : "Tribute";
      return {
        manufacturer: "Country Coach",
        conversionBuilder: null,
        chassisPlatform: null,
        modelFamily: fam,
        tier: fam === "Magna" || fam === "Affinity" ? "flagship" : "luxury",
        isPrevostConversion: false,
        displayMake: "Country Coach",
        displayModel: u.model.trim() || fam,
        rejectionReason: null,
      };
    }
    return empty("country_coach_unverified_model");
  }

  if (/\bwanderlodge\b|\bblue\s*bird\b/i.test(coreText) && /\b(wanderlodge|lxi|m380|m450|\bpt\b|\bwb\b)\b/i.test(modelText)) {
    return {
      manufacturer: "Blue Bird Wanderlodge",
      conversionBuilder: null,
      chassisPlatform: null,
      modelFamily: "Wanderlodge",
      tier: "flagship",
      isPrevostConversion: false,
      displayMake: "Blue Bird Wanderlodge",
      displayModel: u.model.trim() || "Wanderlodge",
      rejectionReason: null,
    };
  }

  if (/\bmonaco\b/i.test(coreText)) {
    if (/\bsignature\b/i.test(modelText)) {
      return { manufacturer: "Monaco", conversionBuilder: null, chassisPlatform: null, modelFamily: "Signature", tier: "flagship", isPrevostConversion: false, displayMake: "Monaco", displayModel: u.model.trim() || "Signature", rejectionReason: null };
    }
    if (/\bexecutive\b/i.test(modelText)) {
      return { manufacturer: "Monaco", conversionBuilder: null, chassisPlatform: null, modelFamily: "Executive", tier: "flagship", isPrevostConversion: false, displayMake: "Monaco", displayModel: u.model.trim() || "Executive", rejectionReason: null };
    }
    return empty("monaco_nonqualifying_model");
  }

  if (/\bbeaver\b/i.test(coreText)) {
    if (/\bmarquis\b/i.test(modelText)) {
      return { manufacturer: "Beaver", conversionBuilder: null, chassisPlatform: null, modelFamily: "Marquis", tier: "flagship", isPrevostConversion: false, displayMake: "Beaver", displayModel: u.model.trim() || "Marquis", rejectionReason: null };
    }
    return empty("beaver_nonqualifying_model");
  }

  // Anything else fails closed for Luxury!
  return empty("manufacturer_not_in_luxury_allowlist");
}

const RAW_SLUG_TOKEN_RX =
  /\b(?:19|20)\d{2}-[A-Z0-9]+(?:-[A-Z0-9]+)+\b/gi;
const TRAILING_SLUG_SUFFIX_RX =
  /\s+\b(?:PREVOST|FORETRAVEL|MARATHON|LIBERTY|MILLENNIUM|FEATHERLITE|EMERA|FEATH|REALM-PR)[A-Z0-9-]{2,}\b$/i;

/**
 * Remove legacy raw truncated URL slug IDs (e.g. "2024-PREVOST-H3-45-EMERA",
 * "2010-PREVOST-H3-45-FEATH", "2024-FORETRAVEL-REALM-PR") while preserving
 * genuine platform/floorplan codes (H3-45, X3-45, XLII-45, IH-45, 36LA).
 */
export function sanitizeLuxuryDisplayModel(rawModel: string | null | undefined, fallback: string): string {
  const cleaned = (rawModel ?? "")
    .replace(RAW_SLUG_TOKEN_RX, " ")
    .replace(TRAILING_SLUG_SUFFIX_RX, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[-–·\s]+|[-–·\s]+$/g, "")
    .trim();
  if (!cleaned) return fallback;
  if (/^(?:19|20)\d{2}-/.test(cleaned)) return fallback;
  return cleaned;
}

/**
 * Evaluate whether a canonical unit may appear anywhere on MatchRV Luxury.
 * Fails closed whenever evidence conflicts or is insufficient.
 */
export function evaluateLuxuryEligibility(
  u: CanonicalUnit,
  opts: LuxuryEligibilityOptions = {},
): LuxuryEligibilityDecision {
  const reasons: string[] = [];
  const photos = classifyLuxuryPhotos(u.images, {
    failedUrls: opts.failedPhotoUrls,
    verdicts: opts.photoVerdicts,
  });
  const coreText = unitText(u);
  const broadText = fullUnitText(u);
  const nowYear = opts.nowYear ?? new Date().getFullYear();

  const fail = (extra: string[] = [], partial: Partial<LuxuryEligibilityDecision> = {}): LuxuryEligibilityDecision => ({
    eligible: false,
    reasons: [...new Set([...reasons, ...extra])],
    manufacturer: partial.manufacturer ?? null,
    conversionBuilder: partial.conversionBuilder ?? null,
    chassisPlatform: partial.chassisPlatform ?? null,
    modelFamily: partial.modelFamily ?? null,
    tier: partial.tier ?? null,
    isPrevostConversion: partial.isPrevostConversion ?? false,
    isPriceOnRequest: partial.isPriceOnRequest ?? false,
    displayMake: partial.displayMake ?? null,
    displayModel: partial.displayModel ?? null,
    photos,
  });

  // 1. Availability & freshness
  if (u.status !== "available") reasons.push(`status_${u.status || "unknown"}`);
  if (SALE_PENDING_OR_SOLD_RX.test(`${u.stockNumber ?? ""} ${u.title ?? ""}`)) {
    reasons.push("sale_pending_or_sold_marker");
  }
  const seenMs = u.provenance?.lastSeenAt ? Date.parse(u.provenance.lastSeenAt) : NaN;
  const maxAgeDays = Math.max(1, Number(process.env.STALE_LISTING_MAX_AGE_DAYS ?? 30) || 30);
  if (Number.isFinite(seenMs)) {
    const refMs = opts.nowMs ?? Date.now();
    if (refMs - seenMs > maxAgeDays * 86_400_000) reasons.push("stale_listing");
  }

  // 2. Year & basic dealer metadata
  if (!Number.isInteger(u.year) || u.year < 1980 || u.year > nowYear + 2) reasons.push("invalid_year");
  if (!u.dealer?.name || !u.dealer.city || !u.dealer.state) reasons.push("missing_dealer_metadata");

  // 3. RV Class & cross-check exclusions
  if (u.rvType !== "class_a") reasons.push(`non_class_a_${u.rvType}`);
  if (CLASS_B_OR_VAN_RX.test(coreText)) reasons.push("excluded_class_b_or_expedition");
  if (CLASS_C_OR_SUPER_C_RX.test(coreText)) reasons.push("excluded_class_c_or_super_c");
  if (TOWABLE_RX.test(coreText)) reasons.push("excluded_towable");
  if (BARE_OR_COMMERCIAL_BUS_RX.test(coreText)) reasons.push("excluded_commercial_or_bare_bus");
  if (u.powertrain?.fuelType?.value === "gas" || GAS_POWERTRAIN_RX.test(broadText)) {
    reasons.push("excluded_gas_powertrain");
  }

  // 4. Manufacturer / converter + model-year-aware allowlist
  const cls = classifyBrandAndModel(u, coreText, broadText);
  if (cls.rejectionReason) reasons.push(cls.rejectionReason);
  const cleanDisplayModel = cls.displayModel
    ? sanitizeLuxuryDisplayModel(
        cls.displayModel,
        cls.chassisPlatform ?? cls.modelFamily ?? "Motorcoach",
      )
    : cls.chassisPlatform ?? cls.modelFamily ?? null;

  // 5. Price & sentinel checks
  const por = opts.allowPriceOnRequest !== false && isVerifiedPriceOnRequest(u);
  const price = publishedPriceUsd(u);
  if (!por) {
    if (price === null) {
      reasons.push("missing_price");
    } else if (isSentinelPrice(price)) {
      reasons.push("sentinel_placeholder_price");
    } else if (price > LUXURY_MAX_PRICE_USD) {
      reasons.push("price_above_luxury_ceiling");
    } else {
      const isNewOrCurrent = u.condition === "new" || u.year >= nowYear;
      const minFloor = isNewOrCurrent
        ? cls.tier === "flagship"
          ? LUXURY_NEW_FLAGSHIP_MIN_PRICE_USD
          : LUXURY_NEW_MIN_PRICE_USD
        : LUXURY_USED_MIN_PRICE_USD;
      if (price < minFloor) {
        reasons.push("price_below_luxury_floor");
      }
    }
  }

  // 6. Photography check (mandatory usable exterior photo)
  if (!photos.leadExterior) {
    reasons.push(photos.exclusionReason ?? "no_usable_exterior_photo");
  }

  if (reasons.length > 0) {
    return fail([], {
      manufacturer: cls.manufacturer,
      conversionBuilder: cls.conversionBuilder,
      chassisPlatform: cls.chassisPlatform,
      modelFamily: cls.modelFamily,
      tier: cls.tier,
      isPrevostConversion: cls.isPrevostConversion,
      isPriceOnRequest: por,
      displayMake: cls.displayMake,
      displayModel: cleanDisplayModel,
    });
  }

  return {
    eligible: true,
    reasons: [],
    manufacturer: cls.manufacturer,
    conversionBuilder: cls.conversionBuilder,
    chassisPlatform: cls.chassisPlatform,
    modelFamily: cls.modelFamily,
    tier: cls.tier,
    isPrevostConversion: cls.isPrevostConversion,
    isPriceOnRequest: por,
    displayMake: cls.displayMake,
    displayModel: cleanDisplayModel,
    photos,
  };
}

export function isLuxuryEligibleUnit(
  u: CanonicalUnit,
  opts: LuxuryEligibilityOptions = {},
): boolean {
  return evaluateLuxuryEligibility(u, opts).eligible;
}

export interface LuxuryEvaluatedEntry {
  unit: CanonicalUnit;
  decision: LuxuryEligibilityDecision;
}

function normalizedUrlKey(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname.toLowerCase().replace(/\/+$/, "");
    if (!path || path === "/") return null;
    return `${host}${path}`;
  } catch {
    return null;
  }
}

const BUILD_DEDUP_BUILDERS = new Set([
  "loki coach",
  "marathon coach",
  "liberty coach",
  "millennium luxury coaches",
  "featherlite coaches",
  "emerald luxury coaches",
  "parliament coach",
]);

function extractBuildNumber(u: CanonicalUnit, decision: LuxuryEligibilityDecision): string | null {
  const loki = /\b(LC\d{3,4})\b/i.exec(`${u.stockNumber ?? ""} ${u.model ?? ""} ${u.title ?? ""}`);
  if (loki) return `loki coach:${loki[1].toUpperCase()}`;

  const builder = (decision.conversionBuilder ?? "").trim().toLowerCase();
  if (!builder || !BUILD_DEDUP_BUILDERS.has(builder)) return null;

  const stock = (u.stockNumber ?? "").trim().toUpperCase();
  if (stock && !/^ID-/i.test(stock) && /^[0-9]{3,5}(?:-[A-Z]|[A-Z])?$/.test(stock)) {
    return `${builder}:${stock}`;
  }
  const titleMatch = /(?:build|coach)\s*#?\s*([0-9]{3,5}(?:-[A-Z]|[A-Z])?)|#\s*([0-9]{3,5}(?:-[A-Z]|[A-Z])?)/i.exec(
    u.title ?? "",
  );
  const raw = (titleMatch?.[1] ?? titleMatch?.[2] ?? "").toUpperCase();
  return raw ? `${builder}:${raw}` : null;
}

function isMarketCheckStub(u: CanonicalUnit): boolean {
  return /^stk:[^:]+:id-/i.test(u.id) && !u.provenance?.listingUrl && u.images.length <= 1;
}

function richnessScore(e: LuxuryEvaluatedEntry): number {
  let score = 0;
  if (e.decision.conversionBuilder) score += 20;
  if (e.decision.photos.hasCompleteGallery) score += 15;
  score += Math.min(10, e.decision.photos.exteriorCandidates.length);
  if (e.unit.vin && /^[A-HJ-NPR-Z0-9]{17}$/i.test(e.unit.vin)) score += 10;
  if (e.unit.provenance?.listingUrl) score += 8;
  if (e.unit.stockNumber && !/^id-/i.test(e.unit.stockNumber)) score += 4;
  if (e.unit.provenance?.harvestMethod?.startsWith("luxury_converter_adapter:")) score += 6;
  return score;
}

function pickPreferred(a: LuxuryEvaluatedEntry, b: LuxuryEvaluatedEntry): LuxuryEvaluatedEntry {
  const sa = richnessScore(a);
  const sb = richnessScore(b);
  if (sa !== sb) return sa > sb ? a : b;
  const ta = Date.parse(a.unit.provenance?.lastSeenAt ?? "") || 0;
  const tb = Date.parse(b.unit.provenance?.lastSeenAt ?? "") || 0;
  if (ta !== tb) return ta > tb ? a : b;
  return a.unit.id.localeCompare(b.unit.id) <= 0 ? a : b;
}

/**
 * Deduplicate eligible Luxury entries by reliable identity keys:
 * VIN (17-char), normalized listing URL, builder-scoped converter build number,
 * (dealerDomain, real stockNumber), and same-dealer MarketCheck stub collapse.
 */
export function deduplicateLuxuryUnits(
  entries: readonly LuxuryEvaluatedEntry[],
): { kept: LuxuryEvaluatedEntry[]; duplicateCount: number } {
  const sorted = [...entries].sort((a, b) => richnessScore(b) - richnessScore(a) || a.unit.id.localeCompare(b.unit.id));
  const byVin = new Map<string, LuxuryEvaluatedEntry>();
  const byUrl = new Map<string, LuxuryEvaluatedEntry>();
  const byBuild = new Map<string, LuxuryEvaluatedEntry>();
  const byDealerStock = new Map<string, LuxuryEvaluatedEntry>();
  const richByDealerYearPrice = new Map<string, LuxuryEvaluatedEntry>();
  const kept: LuxuryEvaluatedEntry[] = [];
  let duplicateCount = 0;

  for (const entry of sorted) {
    const u = entry.unit;
    const vin = u.vin && /^[A-HJ-NPR-Z0-9]{17}$/i.test(u.vin.trim()) ? u.vin.trim().toUpperCase() : null;
    const urlKey = normalizedUrlKey(u.provenance?.listingUrl);
    const buildNo = extractBuildNumber(u, entry.decision);
    const dealerDomain = (u.provenance?.dealerDomain ?? u.dealer?.id ?? "").toLowerCase().replace(/^www\./, "");
    const stock = u.stockNumber?.trim().toUpperCase();
    const builderScope = (entry.decision.conversionBuilder ?? "").trim().toLowerCase();
    const stockKey =
      dealerDomain && stock && !/^ID-/i.test(stock)
        ? builderScope
          ? `${dealerDomain}:${builderScope}:${stock}`
          : `${dealerDomain}:${stock}`
        : null;
    const price = publishedPriceUsd(u);
    const makeKey = (entry.decision.conversionBuilder ?? entry.decision.manufacturer ?? "").toLowerCase();
    const dypKey =
      dealerDomain && price !== null
        ? `${dealerDomain}:${u.year}:${price}:${entry.decision.isPrevostConversion ? "prevost" : makeKey}`
        : null;

    let existing: LuxuryEvaluatedEntry | undefined;
    if (vin && byVin.has(vin)) existing = byVin.get(vin);
    else if (urlKey && byUrl.has(urlKey)) existing = byUrl.get(urlKey);
    else if (buildNo && byBuild.has(buildNo)) existing = byBuild.get(buildNo);
    else if (stockKey && byDealerStock.has(stockKey)) existing = byDealerStock.get(stockKey);
    else if (isMarketCheckStub(u) && dypKey && richByDealerYearPrice.has(dypKey)) {
      existing = richByDealerYearPrice.get(dypKey);
    }

    if (existing) {
      duplicateCount++;
      const winner = pickPreferred(existing, entry);
      if (winner !== existing) {
        const idx = kept.indexOf(existing);
        if (idx >= 0) kept[idx] = winner;
        if (vin) byVin.set(vin, winner);
        if (urlKey) byUrl.set(urlKey, winner);
        if (buildNo) byBuild.set(buildNo, winner);
        if (stockKey) byDealerStock.set(stockKey, winner);
        if (dypKey && !isMarketCheckStub(winner.unit)) richByDealerYearPrice.set(dypKey, winner);
      }
      continue;
    }

    kept.push(entry);
    if (vin) byVin.set(vin, entry);
    if (urlKey) byUrl.set(urlKey, entry);
    if (buildNo) byBuild.set(buildNo, entry);
    if (stockKey) byDealerStock.set(stockKey, entry);
    if (dypKey && !isMarketCheckStub(u)) richByDealerYearPrice.set(dypKey, entry);
  }

  return { kept, duplicateCount };
}

/** Match a Luxury brand/converter filter value against an evaluated Luxury decision. */
export function luxuryEntryMatchesMake(
  decision: LuxuryEligibilityDecision,
  rawMake: string,
): boolean {
  const canonical = canonicalLuxuryBrand(rawMake);
  if (!canonical) return false;
  return decision.manufacturer === canonical || decision.conversionBuilder === canonical;
}
