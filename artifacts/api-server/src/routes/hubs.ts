import { Router, type IRouter, type Request, type Response } from "express";
import { listStateHubs, TYPE_SLUG } from "../lib/inventory-hubs";

const router: IRouter = Router();

/**
 * Public, snapshot-backed summary of active SEO state & budget hubs.
 * Consumer category pages and /shop use this so they only link hubs
 * that actually meet MIN_HUB_UNITS and never produce 404 internal links.
 */
router.get("/hubs/summary", (req: Request, res: Response) => {
  try {
    const rawType = typeof req.query.type === "string" ? req.query.type.trim() : "";
    const rvType = rawType && TYPE_SLUG[rawType] ? rawType : undefined;
    const states = listStateHubs(rvType);
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({
      type: rvType ?? null,
      states,
    });
  } catch (err) {
    console.error("[hubs-summary] failed:", err);
    res.status(503).json({ error: "hubs_unavailable", states: [] });
  }
});

export default router;
