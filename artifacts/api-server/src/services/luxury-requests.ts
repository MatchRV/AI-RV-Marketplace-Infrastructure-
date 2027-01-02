import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { formLeadsPath, isEmail } from "./form-leads";
import { dataDirAcceptsWrites } from "./data-dir-freeze";
import { forceDryRun, sendLuxuryOwnerEmail } from "./dealer-inquiries";

export const BRANDS = ["Any qualifying luxury brand", "Tiffin", "Newmar", "Foretravel", "Newell", "Entegra Coach", "American Coach", "Marathon Coach", "Liberty Coach", "Millennium Luxury Coaches", "LOKI Coach", "Featherlite Coaches", "Emerald Luxury Coaches", "Country Coach", "Blue Bird Wanderlodge", "Monaco", "Beaver", "Other Prevost conversion"] as const;
export type Kind = "factory" | "seller" | "registry" | "collection-interest" | "allegro-hd";
const kinds: Kind[] = ["factory", "seller", "registry", "collection-interest", "allegro-hd"];
const sources = ["google","bing","youtube","instagram","facebook","chatgpt","newsletter","andrew-steele","direct","organic"];
const media = ["cpc","organic","video","social","referral","email"];
const campaigns = ["allegro_hd_tampa","luxury_factory_order","luxury_private_collection","luxury_registry","luxury_inventory","luxury_andrew_steele","luxury_campaign_loki","luxury_campaign_prevost","luxury_campaign_tiffin","luxury_campaign_marathon","luxury_campaign_newell","luxury_price_request","luxury_guides"];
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
type RecordRow = { ownerAlert?: LuxuryOwnerAlert; id: string; kind: Kind; at: string; name: string; email: string; make: string; model: string; budget: number | null; year: number | null; region: string; notes: string; listingId: string; consentVersion: string; attribution: { source: string; medium: string; campaign: string }; withdrawalHash?: string; withdrawnAt?: string; verifiedAt?: string; publication?: Publication };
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
  const model = text(b.model,100), region = text(b.region,60);
  let notes = text(b.notes,1000);
  const budget = integer(b.budget,1,10000000), year = integer(b.year,1980,2035);
  const listingId = text(b.listingId,80);
  if (!name || !isEmail(email) || b.consent !== true || (k !== "collection-interest" && !make)) throw new LuxuryError(400,"Enter your name, email, coach brand and explicit consent.");
  if ((k === "factory" || k === "registry") && !budget) throw new LuxuryError(400,"Enter a maximum budget.");
  if (k === "seller" && (!model || !year || !budget || !region)) throw new LuxuryError(400,"Enter model, model year, asking price and region.");
  if (b.mrv_hp) throw new LuxuryError(400,"Unable to accept request.");
  const state = read();
  if (k === "collection-interest" && !state.rows.some(r => r.publication?.id === listingId && Date.parse(r.publication.expiresAt) > now)) throw new LuxuryError(404,"This coach is not currently in the collection.");
  if(k==="allegro-hd"){
    if(make!=="Tiffin" || model!=="Allegro HD 32 UD" || year!==2027 || !/^[0-9]{5}$/.test(region)
      || !member(["price","local","buy"],b.intent) || !member(["Exploring","Within 90 days","3–6 months","6+ months"],b.timeline)
      || !member(["Yes","No","Undecided"],b.trade)) throw new LuxuryError(400,"Check your Allegro HD details.");
    notes = "Intent "+b.intent+" / Timeline "+b.timeline+" / Trade "+b.trade;
    const prior=state.rows.find(row=>row.kind===k && row.email===email && row.notes===notes && row.region===region && now-Date.parse(row.at)<900000);
    if(prior){
      return {id:prior.id,duplicate:true};
    }
  }
  const id = "lx_" + randomBytes(16).toString("hex");
  const code = k === "registry" ? randomBytes(24).toString("hex") : undefined;
  const r: RecordRow = { ownerAlert: email.endsWith(".test") || forceDryRun() ? "suppressed" : process.env.LUXURY_OWNER_ALERTS === "1" ? "pending" : "disabled", id, kind:k, at:new Date(now).toISOString(), name,email,make,model,budget,year,region,notes,listingId,consentVersion:k==="allegro-hd"?"hd-request-email-v1":CONSENT_VERSION,
    attribution:{ source:member(sources,b.utm_source)||"direct", medium:member(media,b.utm_medium)||"", campaign:member(campaigns,b.utm_campaign)||"" },
    ...(code ? {withdrawalHash:hash(code)} : {}) };
  state.rows.push(r);
  write(state);
  if(k==="allegro-hd") console.info("hd_saved",r.attribution,b.intent);
  return { id, ...(code ? {withdrawalCode:code} : {}) };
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
