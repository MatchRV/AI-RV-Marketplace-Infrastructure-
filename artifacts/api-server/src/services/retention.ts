/**
 * Daily retention sweep for shopper contact details, matching the Privacy Policy.
 *
 * Off unless a period is set, so deploying this changes no data:
 *   FORM_LEAD_RETENTION_DAYS  website form leads (contact, sell, price alert, Match Report)
 *   LEAD_PII_RETENTION_DAYS   name, email, phone and message on tracked leads (counts stay)
 * Dealer inquiries already purge on their own (INQUIRY_RETENTION_DAYS, default 90).
 * Logs counts only, never contact details.
 */
import { formLeadRetentionDays, purgeFormLeads } from "./form-leads";
import { purgeLeadPii } from "./lead-store";
import { piiRetentionDays } from "./lead-tracking-config";

const DAY_MS = 24 * 60 * 60 * 1000;
let timer: ReturnType<typeof setInterval> | null = null;

export function runRetentionSweep(now = Date.now()): { formLeads: number; leadPii: number } {
  let formLeads = 0;
  let leadPii = 0;
  try { formLeads = purgeFormLeads({ now }); } catch (err) { console.warn("[retention] form lead purge failed:", err instanceof Error ? err.name : "error"); }
  try { leadPii = purgeLeadPii({ now }); } catch (err) { console.warn("[retention] lead contact purge failed:", err instanceof Error ? err.name : "error"); }
  if (formLeads || leadPii) console.log(`[retention] removed ${formLeads} form leads, cleared contact details on ${leadPii} leads`);
  return { formLeads, leadPii };
}

/** Starts the sweep (first run after one minute, then daily). False when no period is set. */
export function startRetentionSweep(): boolean {
  const form = formLeadRetentionDays();
  const pii = piiRetentionDays();
  if (!form && !pii) return false;
  if (timer) return true;
  console.log(`[retention] sweep on: form leads ${form ?? "kept"} days, lead contact details ${pii ?? "kept"} days`);
  setTimeout(() => runRetentionSweep(), 60_000).unref();
  timer = setInterval(() => runRetentionSweep(), DAY_MS);
  timer.unref();
  return true;
}
