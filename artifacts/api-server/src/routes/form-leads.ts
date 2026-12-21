import { opsGet } from "../services/dealer-inquiries";
/**
 * Website lead forms when the server runs without a database (DISABLE_DB=1).
 * Mounted on /api ahead of the "database_disabled" 503 guard, only in that mode.
 * Same paths, required fields and success shapes as the database handlers in
 * routes/site.ts, routes/leads.ts and routes/match-report.ts, so the pages work unchanged.
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { alertFormLead, isEmail, saveFormLead, type FormLeadKind } from "../services/form-leads";
import { allowHit } from "./lead-pages";

const router: IRouter = Router();

const s = (v: unknown, max = 2000): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const body = (req: Request): Record<string, unknown> => (req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body as Record<string, unknown> : {});

function pageOf(req: Request): string | null {
  const ref = req.get("referer");
  if (!ref) return null;
  try { const u = new URL(ref); return `${u.host}${u.pathname}`.slice(0, 200); } catch { return null; }
}

/** One Match Report alert per email per day, like the database handler. In memory: a restart may repeat one alert. */
const recentMatchReport = new Map<string, number>();

/**
 * Hidden form field that people never see or fill, but form-filling bots do.
 * A filled one is still saved (so a real lead is never lost to an autofill
 * mistake), marked spam_check="honeypot", and does not page ops.
 */
export const HONEYPOT_FIELD = "mrv_hp";
export const EMAIL_ERROR = "Please enter a valid email address.";

function honeypotHit(b: Record<string, unknown>): boolean {
  const v = b[HONEYPOT_FIELD];
  return typeof v === "string" && v.trim() !== "";
}

function save(req: Request, res: Response, kind: FormLeadKind, fields: { name?: string | null; email?: string | null; phone?: string | null; message?: string | null; source?: string | null }, rest: Record<string, unknown>, ok: (id: string) => unknown, alert = true): void {
  if (!allowHit(`form-lead:${req.ip}`, 40, 60 * 60 * 1000)) {
    res.status(429).json({ error: "Too many submissions. Please try again later." });
    return;
  }
  const b = body(req);
  const { [HONEYPOT_FIELD]: _hp, ...details } = rest;
  if (honeypotHit(b)) {
    details.spam_check = "honeypot";
    alert = false;
  }
  rest = details;
  let lead;
  try {
    lead = saveFormLead({
      kind,
      source: fields.source ?? null,
      host: s(req.hostname, 120),
      page: pageOf(req),
      name: fields.name ?? null,
      email: fields.email ?? null,
      phone: fields.phone ?? null,
      message: fields.message ?? null,
      details: rest,
    });
  } catch (err) {
    console.error("[form-leads] could not save a lead:", err instanceof Error ? err.message : "error");
    res.status(500).json({ error: "We could not save that. Please try again or call us." });
    return;
  }
  console.log(`[form-leads] saved ${lead.id} (${kind}${lead.source ? `/${lead.source}` : ""})`);
  if (alert) void alertFormLead(lead).then((r) => { if (r !== "sent") console.warn(`[form-leads] alert for ${lead.id}: ${r}`); });
  res.json(ok(lead.id));
}

router.post("/contact", (req, res) => {
  const b = body(req);
  const name = s(b.name, 200), email = s(b.email, 200), subject = s(b.subject, 300), message = s(b.message, 5000);
  if (!name || !email || !subject || !message) { res.status(400).json({ error: "Missing required fields" }); return; }
  if (!isEmail(email)) { res.status(400).json({ error: EMAIL_ERROR }); return; }
  save(req, res, "contact", { name, email, phone: s(b.phone, 40), message, source: "contact_page" }, { subject }, () => ({ ok: true }));
});

router.post("/sell", (req, res) => {
  const b = body(req);
  const { name, email, phone, description, ...rest } = b;
  if (!s(name) || !s(email) || !b.year || !s(b.make) || !s(b.model) || !s(b.type) || !s(b.condition)) { res.status(400).json({ error: "Missing required fields" }); return; }
  if (!isEmail(s(email, 200))) { res.status(400).json({ error: EMAIL_ERROR }); return; }
  save(req, res, "sell", { name: s(name, 200), email: s(email, 200), phone: s(phone, 40), message: s(description, 5000), source: "sell_page" }, rest, () => ({ ok: true }));
});

router.post("/leads", (req, res) => {
  const b = body(req);
  const { contactName, contactEmail, contactPhone, message, leadSource, conversation: _conversation, ...rest } = b;
  const name = s(contactName, 200), email = s(contactEmail, 200), phone = s(contactPhone, 40);
  // Preserve the profile. Suppress a second ops alert only after a confirmed
  // matching handoff. Missing, failed, changed or unconfirmed requests still alert.
  let alreadyNotified = false;
  if (leadSource === "contact_dealer" && typeof b.linkedInquiryId === "string" && /^inq_[A-Za-z0-9_-]{12}$/.test(b.linkedInquiryId)) {
    try {
      const i = opsGet(b.linkedInquiryId);
      alreadyNotified = Boolean(i && !i.dryRun && i.status !== "failed" &&
        i.preview.unit.id === String(b.listingId) &&
        email && email.toLowerCase() === i.preview.shopper.email?.toLowerCase() &&
        s(message,5000) === i.preview.message &&
        (i.delivery.dealerEmailAccepted || i.delivery.opsNotified.email));
    } catch { /* preserve the backup alert */ }
  }
  // A "save listing" call carries no contact details: keep it, but only page ops when someone can be reached.
  save(req, res, "buyer_lead", { name, email, phone, message: s(message, 5000), source: s(leadSource, 80) ?? "contact_dealer" }, rest,
    (id) => ({ ok: true, leadId: id }), Boolean(email || phone) && !alreadyNotified);
});

router.post("/price-alerts", (req, res) => {
  const b = body(req);
  const email = s(b.email, 200)?.toLowerCase() ?? null;
  if (!email || !email.includes("@")) { res.status(400).json({ message: "Valid email required" }); return; }
  const { email: _e, ...rest } = b;
  save(req, res, "price_alert", { email, source: s(b.placement, 40) ?? "price_alert_email" }, rest, () => ({ ok: true }));
});

router.post("/match-report/lead", (req, res) => {
  const b = body(req);
  const email = s(b.email, 200)?.toLowerCase() ?? null;
  if (!isEmail(email)) { res.status(400).json({ error: "A valid email is required." }); return; }
  const now = Date.now();
  const last = recentMatchReport.get(email);
  const alert = !last || now - last > 24 * 60 * 60 * 1000;
  if (alert) recentMatchReport.set(email, now);
  const { email: _e, source, ...rest } = b;
  save(req, res, "match_report", { email, source: s(source, 80) ?? "match_report" }, rest, (id) => ({ ok: true, id }), alert);
});

export default router;
