import { Router, type IRouter, type Request, type Response } from "express";
import {
  createArrivalAlertSubscription,
  unsubscribeArrivalAlert,
} from "../services/arrival-alerts";
import { DataDirFrozenError, DATA_DIR_FROZEN_RETRY_AFTER_SECONDS } from "../services/data-dir-freeze";

const router: IRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post("/arrival-alerts", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const query = typeof body.query === "string" ? body.query.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const location = typeof body.location === "string" ? body.location.trim() : null;
  const phone = typeof body.phone === "string" ? body.phone.trim() : null;
  const rawMaxPrice = body.maxPriceUsd;
  const maxPriceUsd =
    typeof rawMaxPrice === "number" && Number.isFinite(rawMaxPrice) && rawMaxPrice > 0
      ? rawMaxPrice
      : null;

  if (query.length < 2 || query.length > 160) {
    res.status(400).json({ error: "invalid_query", message: "Please provide the RV model or name (2–160 characters)." });
    return;
  }
  if (!EMAIL_RE.test(email) || email.length > 160) {
    res.status(400).json({ error: "invalid_email", message: "Please provide a valid email address." });
    return;
  }

  try {
    const { subscription, liveMatches } = createArrivalAlertSubscription({
      query,
      email,
      location,
      maxPriceUsd,
      phone,
    });
    res.status(201).json({
      ok: true,
      id: subscription.id,
      active: subscription.active,
      query: subscription.query,
      liveMatches,
      liveMatchCount: liveMatches.length,
    });
  } catch (err) {
    if (err instanceof DataDirFrozenError) {
      res.setHeader("Retry-After", String(DATA_DIR_FROZEN_RETRY_AFTER_SECONDS));
      res.status(503).json({ error: err.code, message: err.message });
      return;
    }
    console.error("[arrival-alerts] create error:", err);
    res.status(500).json({ error: "internal_error", message: "Unable to save arrival alert right now." });
  }
});

router.get("/arrival-alerts/unsubscribe/:id", (req: Request, res: Response) => {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const token = typeof req.query.token === "string" ? req.query.token : "";

  try {
    const ok = unsubscribeArrivalAlert(id, token);
    if (!ok) {
      res.status(404).type("html").send("<!doctype html><html><body><h2>Link invalid or expired</h2><p>We could not find an active MatchRV arrival alert for this link.</p></body></html>");
      return;
    }
    res.status(200).type("html").send("<!doctype html><html><body style='font-family:sans-serif;max-width:520px;margin:40px auto;'><h2>Unsubscribed</h2><p>You will no longer receive MatchRV arrival emails for this RV.</p></body></html>");
  } catch (err) {
    if (err instanceof DataDirFrozenError) {
      res.setHeader("Retry-After", String(DATA_DIR_FROZEN_RETRY_AFTER_SECONDS));
      res.status(503).type("text/plain").send("Temporarily unavailable; please retry in a moment.");
      return;
    }
    res.status(500).type("text/plain").send("Unable to process unsubscribe request.");
  }
});

export default router;
