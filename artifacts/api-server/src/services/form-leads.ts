/**
 * Website form leads without a database.
 *
 * Production runs with DISABLE_DB=1, which used to answer every website lead form
 * (contact, contact-a-dealer, Match Report email, sell-your-RV, price alerts) with
 * 503 — those leads were dropped. In that mode each submission is now appended to a
 * private JSONL file on the data disk (mode 600) and pushed to MatchRV ops over the
 * same ntfy channel dealer-inquiry alerts use. The owner reads them on
 * /ops/leads-dashboard/forms. Nothing is ever sent to a dealer or to the shopper here.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { emitOpsAlert } from "./dealer-inquiries";

export type FormLeadKind = "contact" | "buyer_lead" | "match_report" | "sell" | "price_alert";

export const FORM_LEAD_LABEL: Record<FormLeadKind, string> = {
  contact: "Contact form",
  buyer_lead: "Contact / shopper request",
  match_report: "Match Report email",
  sell: "Sell my RV",
  price_alert: "Price alert signup",
};

export interface FormLead {
  id: string;
  at: string;
  kind: FormLeadKind;
  /** The source the page reported (e.g. personal_shopper_inquiry), when it sent one. */
  source: string | null;
  host: string | null;
  page: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  message: string | null;
  /** Everything else the form sent, size-capped. */
  details: Record<string, unknown>;
}

export function formLeadsPath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.FORM_LEADS_PATH) return env.FORM_LEADS_PATH;
  const anchor = env.LEARNED_FACTS_PATH || env.INQUIRIES_PATH || env.ATTRIBUTION_PATH;
  return join(anchor ? dirname(anchor) : join(process.cwd(), "data"), "site-form-leads.jsonl");
}

const str = (v: unknown, max = 2000): string | null => {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
};

/** Keep the rest of the form, but never let one submission grow the file without bound. */
function capDetails(v: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (val == null || val === "") continue;
    const json = JSON.stringify(val);
    if (json === undefined) continue;
    out[k.slice(0, 60)] = json.length > 4000 ? `${json.slice(0, 4000)}…` : val;
  }
  return out;
}

export function isEmail(v: string | null): v is string {
  return !!v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/** Append one lead. Throws only if the disk write fails (the caller then answers 500 so the shopper can retry). */
export function saveFormLead(input: Omit<FormLead, "id" | "at">, now = new Date()): FormLead {
  const lead: FormLead = { id: `fl_${now.getTime().toString(36)}_${randomBytes(4).toString("hex")}`, at: now.toISOString(), ...input, details: capDetails(input.details) };
  const file = formLeadsPath();
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(lead)}\n`, { mode: 0o600 });
  return lead;
}

/** Newest first. Skips damaged lines instead of failing the page. */
export function listFormLeads(limit = 200): FormLead[] {
  const file = formLeadsPath();
  if (!existsSync(file)) return [];
  const out: FormLead[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line) as FormLead); } catch { /* skip */ }
  }
  return out.reverse().slice(0, limit);
}

/** FORM_LEAD_RETENTION_DAYS: unset = keep. A positive whole number turns the purge on. */
export function formLeadRetentionDays(env: NodeJS.ProcessEnv = process.env): number | null {
  const n = Number(env.FORM_LEAD_RETENTION_DAYS);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Delete website form leads older than `days` (default FORM_LEAD_RETENTION_DAYS).
 * Rewrites the file atomically and keeps lines it cannot date. Returns how many were removed.
 */
export function purgeFormLeads(opts: { days?: number | null; now?: number } = {}): number {
  const days = opts.days ?? formLeadRetentionDays();
  const file = formLeadsPath();
  if (!days || !existsSync(file)) return 0;
  const cutoff = (opts.now ?? Date.now()) - days * 86_400_000;
  const keep: string[] = [];
  let removed = 0;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    let at = NaN;
    try { at = Date.parse((JSON.parse(line) as FormLead).at); } catch { /* keep damaged lines */ }
    if (Number.isFinite(at) && at < cutoff) { removed += 1; continue; }
    keep.push(line);
  }
  if (!removed) return 0;
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, keep.length ? `${keep.join("\n")}\n` : "", { mode: 0o600 });
  renameSync(tmp, file);
  return removed;
}

/** Push to ops. Never throws; the lead is already on disk. */
export async function alertFormLead(lead: FormLead): Promise<"sent" | "unconfigured" | "failed"> {
  const lines = [
    `${FORM_LEAD_LABEL[lead.kind]}${lead.source ? ` (${lead.source})` : ""}`,
    lead.name && `Name: ${lead.name}`,
    lead.email && `Email: ${lead.email}`,
    lead.phone && `Phone: ${lead.phone}`,
    lead.message && `Message: ${lead.message.slice(0, 400)}`,
    ...summarizeDetails(lead),
    lead.page && `Page: ${lead.page}`,
    `Saved as ${lead.id} — see matchrv.com/ops/leads-dashboard/forms`,
  ].filter(Boolean) as string[];
  try {
    return await emitOpsAlert({ title: `New MatchRV lead: ${FORM_LEAD_LABEL[lead.kind]}`, body: lines.join("\n") });
  } catch {
    return "failed";
  }
}

export function summarizeDetails(lead: FormLead): string[] {
  const d = lead.details;
  const snap = (d.listingSnapshot && typeof d.listingSnapshot === "object" ? d.listingSnapshot : {}) as Record<string, unknown>;
  const quiz = (d.quiz && typeof d.quiz === "object" ? d.quiz : {}) as Record<string, unknown>;
  const rv = str(snap.title) ?? [str(d.year), str(d.make), str(d.model)].filter(Boolean).join(" ");
  const out = [
    rv && `RV: ${rv}`,
    str(snap.price) && `Price: $${Number(snap.price).toLocaleString("en-US")}`,
    str(snap.dealer ?? snap.dealerName) && `Dealer: ${str(snap.dealer ?? snap.dealerName)}`,
    str(d.subject) && `Subject: ${str(d.subject)}`,
    str(d.askingPrice) && `Asking: $${Number(d.askingPrice).toLocaleString("en-US")}`,
    str(d.condition) && `Condition: ${str(d.condition)}`,
    str(d.listingId) && `Listing: ${str(d.listingId)}`,
    str(quiz.rvType) && `RV type: ${str(quiz.rvType)}`,
    str(quiz.budgetMax) && `Budget up to: $${Number(quiz.budgetMax).toLocaleString("en-US")}`,
    d.smsOptIn === true && "SMS opt-in: yes",
  ];
  return out.filter((x): x is string => typeof x === "string" && x.length > 0);
}
