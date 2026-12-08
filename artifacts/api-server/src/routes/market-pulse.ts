import { Router, type IRouter, type Request, type Response } from "express";
import { buildMarketReport, buildUnitIntel, getPulseHistory, type ConditionFilter } from "../services/market-pulse";

/**
 * Shopper-side RV Market Pulse. Read-only and public on both hosts (like
 * /api/listings): asking-price comps, price history and the market overview.
 *
 * Not here on purpose: dealer workspace, repricing advice, ingestion, buyer
 * closing-price uploads and email alerts. Those need Jonathan's go and their
 * own auth and privacy review.
 */
const router: IRouter = Router();

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown) => {
  const n = Number(v);
  return typeof v === "string" && v.trim() && Number.isFinite(n) ? n : null;
};

router.get("/pulse", (req: Request, res: Response) => {
  const c = String(req.query.condition ?? "ALL").toUpperCase();
  const condition: ConditionFilter = c === "USED" || c === "NEW" ? c : "ALL";
  try {
    res.setHeader("Cache-Control", "public, max-age=900");
    res.json(buildMarketReport(condition));
  } catch (err) {
    console.error("[market-pulse] report failed:", err);
    res.status(503).json({ error: "unavailable" });
  }
});

router.get("/market-pulse/health", (_req: Request, res: Response) => {
  const h = getPulseHistory();
  res.json({ ok: true, history: h ? { builtAt: h.builtAt, trackingSince: h.trackingSince, units: Object.keys(h.units).length } : null });
});

router.get("/market-pulse/listings/match", (req: Request, res: Response) => {
  const q = req.query;
  const condition = str(q.condition)?.toLowerCase() ?? null;
  try {
    res.setHeader("Cache-Control", "public, max-age=900");
    res.json(
      buildUnitIntel({
        unitId: str(q.unit_id),
        vin: str(q.vin),
        make: str(q.make),
        model: str(q.model),
        floorplanCode: str(q.floorplan_code),
        year: num(q.year),
        condition,
        askingPrice: q.is_call_for_price === "true" ? null : num(q.asking_price),
      }),
    );
  } catch (err) {
    console.error("[market-pulse] unit intel failed:", err);
    res.status(503).json({ error: "unavailable" });
  }
});

export default router;
