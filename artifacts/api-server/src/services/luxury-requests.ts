import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { formLeadsPath, isEmail } from "./form-leads";
import { dataDirAcceptsWrites } from "./data-dir-freeze";
import { forceDryRun, sendLuxuryOwnerEmail } from "./dealer-inquiries";
import { cleanAttributionObject, cleanTag } from "./lead-attribution";
import { ALLEGRO_HD_MAKE, ALLEGRO_HD_MODEL, ALLEGRO_HD_YEAR } from "../lib/allegro-hd";

export const BRANDS = ["Any qualifying luxury brand", "Tiffin", "Newmar", "Foretravel", "Newell", "Entegra Coach", "American Coach", "Marathon Coach", "Liberty Coach", "Millennium Luxury Coaches", "LOKI Coach", "Featherlite Coaches", "Emerald Luxury Coaches", "Country Coach", "Blue Bird Wanderlodge", "Monaco", "Beaver", "Other Prevost conversion"] as const;
export type Kind = "factory" | "seller" | "registry" | "collection-interest" | "allegro-hd-price-alert" | "allegro-hd-interest";
const kinds: Kind[] = ["factory", "seller", "registry", "collection-interest"];
const allegroHdKinds = ["allegro-hd-price-alert", "allegro-hd-interest"] as const;
const ALLEGRO_HD_TIMELINES = ["Exploring", "Within 90 days", "3–6 months", "6+ months"] as const;
export const ALLEGRO_HD_CONSENT_VERSION = "luxury-hd-2027-01-02-v1";
const sources = ["google","bing","youtube","instagram","facebook","chatgpt","newsletter","andrew-steele","direct","organic"];
const media = ["cpc","organic","video","social","referral","email"];
const campaigns = ["luxury_factory_order","luxury_private_collection","luxury_registry","luxury_inventory","luxury_andrew_steele","luxury_campaign_loki","luxury_campaign_prevost","luxury_campaign_tiffin","luxury_campaign_marathon","luxury_campaign_newell","luxury_price_request","luxury_guides"];
const DAY = 86400000;
export const CONSENT_VERSION = "luxury-2026-12-23-v1";
const text = (v: unknown, max: number) => typeof v === "string" && v.trim().length <= max ? v.trim() : "";
const integer = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export class LuxuryError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
type Publication = { id: string; make: string; model: string; year: number; priceUsd: number; region: string; reviewedAt: string; expiresAt: string };
export type LuxuryOwnerAlert = "pending" | "sending" | "accepted" | "failed" | "disabled" | "suppressed" | "unconfigured";
type RecordRow = {
  ownerAlert?: LuxuryOwnerAlert;
  id: string;
  kind: Kind;
  at: string;
  name: string;
  email: string;
  make: string;
  model: string;
  budget: number | null;
  year: number | null;
  region: string;
  notes: string;
  listingId: string;
  consentVersion: string;
  attribution: {
    source: string;
    medium: string;
    campaign: string;
    utm_term?: string;
    utm_content?: string;
    referrer?: string;
    landing_page?: string;
    source_host?: string;
    session_id?: string;
    client?: string;
  };
  leadId?: string;
  zip?: string;
  timeline?: string;
  tradeIn?: "yes" | "no";
  deliveryStatus?: "unverified" | "verified" | "failed";
  saleAttribution?: { recordedAt: string; source: string; saleId?: string } | null;
  withdrawalHash?: string;
  withdrawnAt?: string;
  verifiedAt?: string;
  publication?: Publication;
};
type State = { rows: RecordRow[] };

function path() { return process.env.LUXURY_REQUESTS_PATH || join(dirname(formLeadsPath()), "luxury-requests.json"); }
function read(): State {
  const file = path();
  if (!existsSync(file)) return { rows: [] };
  if (statSync(file).size > 8 * 1024 * 1024) throw new LuxuryError(503,"Service temporarily unavailable.");
  const state = JSON.parse(readFileSync(file,"utf8")) as State;
  if (!Array.isArray(state.rows)) throw new Error("Invalid luxury store");
  return state;
}
function write(state: State) {
  if (!dataDirAcceptsWrites()) throw new LuxuryError(503,"Changes are temporarily paused. Please retry.");
  const file = path(), payload = JSON.stringify(state);
  if (payload.length > 7 * 1024 * 1024 || state.rows.length > 3000) throw new LuxuryError(503,"Service temporarily unavailable.");
  mkdirSync(dirname(file), {recursive:true, mode:0o700});
  const temp = file + "." + randomBytes(8).toString("hex") + ".tmp";
  writeFileSync(temp, payload, {mode:0o600, flag:"wx"});
  renameSync(temp,file);
}
const active = (r: RecordRow, now: number) => r.kind === "registry" && !r.withdrawnAt && Date.parse(r.at) + 90*DAY > now;
export function publicCollection(now = Date.now()): Publication[] {
  return read().rows.flatMap(r => r.publication && Date.parse(r.publication.expiresAt) > now ? [{
    id:r.publication.id, make:r.publication.make, model:r.publication.model, year:r.publication.year,
    priceUsd:r.publication.priceUsd, region:r.publication.region, reviewedAt:r.publication.reviewedAt, expiresAt:r.publication.expiresAt
  }] : []);
}
function member(list: readonly string[], v: unknown) { return typeof v === "string" && list.includes(v) ? v : ""; }

export function submitLuxury(kind: unknown, b: Record<string, unknown>, now = Date.now()) {
  if (!member(kinds,kind)) throw new LuxuryError(400,"Unknown request.");
  const k = kind as Kind;
  const name = text(b.name,100), email = text(b.email,200).toLowerCase(), make = member(BRANDS,b.make);
  const model = text(b.model,100), region = text(b.region,60), notes = text(b.notes,1000);
  const budget = integer(b.budget,1,10000000), year = integer(b.year,1980,2035);
  const listingId = text(b.listingId,80);
  if (!name || !isEmail(email) || b.consent !== true || (k !== "collection-interest" && !make)) throw new LuxuryError(400,"Enter your name, email, coach brand and explicit consent.");
  if ((k === "factory" || k === "registry") && !budget) throw new LuxuryError(400,"Enter a maximum budget.");
  if (k === "seller" && (!model || !year || !budget || !region)) throw new LuxuryError(400,"Enter model, model year, asking price and region.");
  if (b.mrv_hp) throw new LuxuryError(400,"Unable to accept request.");
  const state = read();
  if (k === "collection-interest" && !state.rows.some(r => r.publication?.id === listingId && Date.parse(r.publication.expiresAt) > now)) throw new LuxuryError(404,"This coach is not currently in the collection.");
  const id = "lx_" + randomBytes(16).toString("hex");
  const code = k === "registry" ? randomBytes(24).toString("hex") : undefined;
  const r: RecordRow = { ownerAlert: email.endsWith(".test") || forceDryRun() ? "suppressed" : process.env.LUXURY_OWNER_ALERTS === "1" ? "pending" : "disabled", id, kind:k, at:new Date(now).toISOString(), name,email,make,model,budget,year,region,notes,listingId,consentVersion:CONSENT_VERSION,
    attribution:{ source:member(sources,b.utm_source)||"direct", medium:member(media,b.utm_medium)||"", campaign:member(campaigns,b.utm_campaign)||"" },
    ...(code ? {withdrawalHash:hash(code)} : {}) };
  state.rows.push(r);
  write(state);
  return { id, ...(code ? {withdrawalCode:code} : {}) };
}

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function allegroAttribution(b: Record<string, unknown>) {
  const nested = b.attribution && typeof b.attribution === "object" && !Array.isArray(b.attribution)
    ? b.attribution as Record<string, unknown>
    : {};
  const cleaned = cleanAttributionObject({
    ...nested,
    utm_source: nested.utm_source ?? b.utm_source,
    utm_medium: nested.utm_medium ?? b.utm_medium,
    utm_campaign: nested.utm_campaign ?? b.utm_campaign,
    utm_term: nested.utm_term ?? b.utm_term,
    utm_content: nested.utm_content ?? b.utm_content,
    referrer: nested.referrer ?? b.referrer,
    landing_page: nested.landing_page ?? b.landing_page,
    source_host: nested.source_host ?? b.source_host,
  });
  return {
    source: cleaned.utm_source || member(sources, b.utm_source) || "direct",
    medium: cleaned.utm_medium || member(media, b.utm_medium) || "",
    campaign: cleaned.utm_campaign || cleanTag(b.utm_campaign) || "",
    ...(cleaned.utm_term ? { utm_term: cleaned.utm_term } : {}),
    ...(cleaned.utm_content ? { utm_content: cleaned.utm_content } : {}),
    ...(cleaned.referrer_host ? { referrer: cleaned.referrer_host } : {}),
    ...(cleaned.landing_page ? { landing_page: cleaned.landing_page } : {}),
    ...(cleaned.source_host ? { source_host: cleaned.source_host } : {}),
    ...(cleaned.session_id ? { session_id: cleaned.session_id } : {}),
    ...(cleaned.declared_source ? { client: cleaned.declared_source } : {}),
  };
}

/** Consented Allegro HD 32 UD price-alert or local-search save. Deduped on email + model + form + UTC day. */
export function submitAllegroHd(b: Record<string, unknown>, now = Date.now()) {
  const form = b.form === "price-alert" || b.form === "purchase-interest" ? b.form : "";
  if (!form) throw new LuxuryError(400, "Unknown request.");
  const kind = form === "price-alert" ? "allegro-hd-price-alert" : "allegro-hd-interest";
  const email = text(b.email, 200).toLowerCase();
  if (!isEmail(email) || b.consent !== true) throw new LuxuryError(400, "Enter a valid email and explicit consent.");
  if (b.mrv_hp) throw new LuxuryError(400, "Unable to accept request.");
  const zip = text(b.zip, 10);
  const timeline = text(b.timeline, 40);
  const tradeIn = b.tradeIn === "yes" || b.tradeIn === "no" ? b.tradeIn : "";
  const tradeDetails = text(b.tradeDetails, 500);
  if (form === "purchase-interest") {
    if (!/^[0-9]{5}$/.test(zip)) throw new LuxuryError(400, "Enter a 5-digit ZIP code.");
    if (!(ALLEGRO_HD_TIMELINES as readonly string[]).includes(timeline)) throw new LuxuryError(400, "Choose a purchase timeline.");
    if (!tradeIn) throw new LuxuryError(400, "Tell us whether you have a trade-in.");
  }
  const state = read();
  const day = utcDay(now);
  const existing = state.rows.find((row) =>
    row.kind === kind && row.email === email && row.model === ALLEGRO_HD_MODEL && row.at.slice(0, 10) === day,
  );
  if (existing) return { id: existing.id, leadId: existing.leadId, duplicate: true as const };
  const id = "lx_" + randomBytes(16).toString("hex");
  const leadId = "lead_" + randomBytes(12).toString("base64url");
  const notes = form === "purchase-interest"
    ? [`ZIP ${zip}`, `Timeline ${timeline}`, `Trade-in ${tradeIn}`, tradeIn === "yes" && tradeDetails ? tradeDetails : ""].filter(Boolean).join(" · ")
    : "Price alert";
  const row: RecordRow = {
    ownerAlert: email.endsWith(".test") || forceDryRun() ? "suppressed" : process.env.LUXURY_OWNER_ALERTS === "1" ? "pending" : "disabled",
    id,
    kind,
    at: new Date(now).toISOString(),
    name: "",
    email,
    make: ALLEGRO_HD_MAKE,
    model: ALLEGRO_HD_MODEL,
    budget: null,
    year: ALLEGRO_HD_YEAR,
    region: form === "purchase-interest" ? zip : "",
    notes,
    listingId: "",
    consentVersion: ALLEGRO_HD_CONSENT_VERSION,
    attribution: allegroAttribution(b),
    leadId,
    deliveryStatus: "unverified",
    saleAttribution: null,
    ...(form === "purchase-interest" && (tradeIn === "yes" || tradeIn === "no") ? { zip, timeline, tradeIn } : {}),
  };
  state.rows.push(row);
  write(state);
  return { id, leadId, duplicate: false as const };
}

export function recordAllegroHdDelivery(id: string, status: unknown) {
  if (status !== "verified" && status !== "failed") throw new LuxuryError(400, "Record verified or failed delivery.");
  const state = read();
  const row = state.rows.find((r) => r.id === id);
  if (!row || !(allegroHdKinds as readonly string[]).includes(row.kind)) throw new LuxuryError(404, "No matching request.");
  row.deliveryStatus = status;
  write(state);
  return { id: row.id, leadId: row.leadId, deliveryStatus: row.deliveryStatus };
}

export function recordAllegroHdSale(id: string, b: Record<string, unknown>, now = Date.now()) {
  const source = text(b.source, 80);
  if (!source) throw new LuxuryError(400, "Enter a sale-attribution source.");
  const saleId = text(b.saleId, 80);
  const state = read();
  const row = state.rows.find((r) => r.id === id);
  if (!row || !(allegroHdKinds as readonly string[]).includes(row.kind)) throw new LuxuryError(404, "No matching request.");
  row.saleAttribution = { recordedAt: new Date(now).toISOString(), source, ...(saleId ? { saleId } : {}) };
  write(state);
  return { id: row.id, leadId: row.leadId, saleAttribution: row.saleAttribution };
}

export function withdrawRegistry(id: unknown, code: unknown, now = Date.now()) {
  const state = read();
  const r = state.rows.find(r => r.id === id && r.kind === "registry");
  if (!r?.withdrawalHash || typeof code !== "string" || !/^[a-f0-9]{48}$/.test(code) ||
      !timingSafeEqual(Buffer.from(hash(code)), Buffer.from(r.withdrawalHash))) throw new LuxuryError(404,"No matching enrollment.");
  if (!r.withdrawnAt) { r.withdrawnAt = new Date(now).toISOString(); delete r.verifiedAt; write(state); }
}
export function opsRequests(now = Date.now()) {
  return read().rows.map(({withdrawalHash: _hash, ...r}) => ({...r, alertEligible:active(r,now) && Boolean(r.verifiedAt)})).reverse();
}
export function opsRequest(id: string, now = Date.now()) {
  const row = read().rows.find(r=>r.id === id);
  if (!row) throw new LuxuryError(404,"No matching request.");
  const {withdrawalHash: _hash,...r} = row;
  return {...r, alertEligible:active(row,now) && Boolean(row.verifiedAt)};
}
export function reviewSeller(id: string, b: Record<string,unknown>, now = Date.now()) {
  const state = read(), r = state.rows.find(r => r.id === id && r.kind === "seller");
  if (!r) throw new LuxuryError(404,"No application.");
  if (b.action === "remove") { delete r.publication; write(state); return; }
  const model = text(b.model,60), region = member(["Northeast","Southeast","Midwest","Southwest","West","Canada"],b.region);
  const year = integer(b.year,1980,2035), priceUsd = integer(b.priceUsd,1,10000000);
  if (b.action !== "approve" || b.ownershipVerified !== true || b.conditionReviewed !== true || b.permissionToPublish !== true || !model || !/^[a-zA-Z0-9 .&()-]+$/.test(model) || !region || !year || !priceUsd) throw new LuxuryError(400,"Complete the publication review and public fields.");
  r.publication = {id:r.id,make:r.make,model,year,priceUsd,region,reviewedAt:new Date(now).toISOString(),expiresAt:new Date(now+30*DAY).toISOString()};
  write(state);
}
export function verifyRegistry(id: string, confirmed: unknown, now = Date.now()) {
  const state = read(), r = state.rows.find(r => r.id === id);
  if (!r || !active(r,now)) throw new LuxuryError(404,"No active enrollment.");
  if (confirmed !== true) throw new LuxuryError(400,"Confirm the mailbox owner explicitly opted in.");
  r.verifiedAt = new Date(now).toISOString(); write(state);
}
export function registryForMatching(id: string, now = Date.now()) {
  const r = read().rows.find(r => r.id === id);
  if (!r || !active(r,now) || !r.verifiedAt) throw new LuxuryError(404,"No verified active enrollment.");
  return {make:r.make, model:r.model, budget:r.budget!};
}
export function deleteLuxuryRequest(id: string) {
  const state = read();
  state.rows = state.rows.filter(r => r.id !== id);
  write(state);
}

/** Only the business owner receives a fixed, PII-free notification. Receipt
 * persistence precedes any send. Never automatically retry an ambiguous send. */
export async function notifyLuxuryOwner(id: string, test = false): Promise<LuxuryOwnerAlert> {
  if (process.env.LUXURY_OWNER_ALERTS !== "1" || forceDryRun()) return "disabled";
  const state = read(), r = state.rows.find(row => row.id === id);
  if (!r) throw new LuxuryError(404,"No matching request.");
  if (test) {
    if (r.ownerAlert !== "suppressed" || r.name !== "TEST ONLY — DO NOT CONTACT" ||
        !/^luxury-probe-[a-f0-9]{16}-factory@example\.test$/.test(r.email) || r.kind !== "factory")
      throw new LuxuryError(400,"Only the designated synthetic factory probe is eligible.");
  } else if (r.ownerAlert !== "pending") return r.ownerAlert ?? "disabled";
  r.ownerAlert = "sending";
  write(state);
  const result = await sendLuxuryOwnerEmail(r.kind, r.id, test);
  // Do not resurrect a deleted row or overwrite a more recent state.
  const current = read(), saved = current.rows.find(row => row.id === id);
  if (saved?.ownerAlert === "sending") { saved.ownerAlert = result; write(current); }
  return result;
}
