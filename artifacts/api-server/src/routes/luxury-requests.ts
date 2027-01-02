import { Router, type IRouter, type Request, type Response } from "express";
import { allowHit, sameOrigin, secretEquals } from "./lead-pages";
import { LuxuryError, submitLuxury, submitAllegroHd, recordAllegroHdDelivery, recordAllegroHdSale, publicCollection, withdrawRegistry, opsRequests, opsRequest, reviewSeller, verifyRegistry, registryForMatching, deleteLuxuryRequest, notifyLuxuryOwner } from "../services/luxury-requests";
import { listPublicAllegroHdUnits } from "../lib/allegro-hd";
import { getLuxuryCatalogPool, luxuryCatalogSummary, queryEligibleCatalog } from "../services/swipe-deck";
import { isLuxuryCatalogBrand } from "../lib/luxury-scope";
import { recordClientPhotoFailure } from "../services/luxury-photo-validator";
import { getConverterHealthReports } from "../services/luxury-converters/store";
import { luxuryAgentMeta, runLuxuryConcierge } from "../services/luxury-concierge-agent";
import { LUXURY_MAX_PRICE_USD } from "../lib/luxury-eligibility";

const router: IRouter = Router();
const body = (req: Request): Record<string,unknown> => req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
router.use((_req,res,next) => { res.setHeader("Cache-Control","no-store"); next(); });
function run(res: Response, fn: () => unknown) {
  try { res.json(fn()); } catch (e) {
    if (e instanceof LuxuryError) res.status(e.status).json({error:e.message});
    else res.status(503).json({error:"Service temporarily unavailable. Please retry."});
  }
}
function publicWrite(req: Request,res: Response,next: () => void) {
  if (!sameOrigin(req) || !req.is("application/json")) { res.status(403).json({error:"Same-origin JSON required."}); return; }
  if (!allowHit("luxury:"+req.ip,20,3600000)) { res.status(429).json({error:"Please try later."}); return; }
  next();
}
router.get("/catalog/summary", (_req, res) => {
  try {
    const summary = luxuryCatalogSummary();
    res.setHeader("Cache-Control", "public, max-age=60");
    res.json(summary);
  } catch (err) {
    console.error("[luxury] summary failed:", err);
    res.status(503).json({ error: "Summary temporarily unavailable." });
  }
});
router.post("/photo-failure", (req, res) => {
  if (!sameOrigin(req) || !req.is("application/json")) { res.status(403).json({ error: "Same-origin JSON required." }); return; }
  if (!allowHit("luxury-photo:" + req.ip, 40, 60_000)) { res.status(429).json({ error: "Rate limited." }); return; }
  const b = body(req);
  const unitId = typeof b.unitId === "string" ? b.unitId.trim().slice(0, 160) : "";
  const photoUrl = typeof b.photoUrl === "string" ? b.photoUrl.trim().slice(0, 2048) : "";
  if (!unitId || !photoUrl) { res.status(400).json({ error: "unitId and photoUrl required." }); return; }
  const entry = getLuxuryCatalogPool().byId.get(unitId);
  if (!entry) { res.json({ recorded: false, quarantined: false }); return; }
  const result = recordClientPhotoFailure(photoUrl, entry.unit.images);
  res.json(result);
});
router.get("/agent/meta", (_req, res) => run(res, () => luxuryAgentMeta()));
router.post("/agent/concierge", (req, res) => {
  if (!sameOrigin(req) || !req.is("application/json")) { res.status(403).json({ error: "Same-origin JSON required." }); return; }
  if (!allowHit("luxury-agent:" + req.ip, 30, 60_000)) { res.status(429).json({ error: "Please try again shortly." }); return; }
  const b = body(req);
  const query = typeof b.query === "string" ? b.query.trim().slice(0, 500) : "";
  if (!query) { res.status(400).json({ error: "Enter a coach search or concierge question." }); return; }
  const slides = typeof b.slides === "number" && Number.isInteger(b.slides) && b.slides >= 2 && b.slides <= 4 ? b.slides : undefined;
  const budgetMaxUsd = typeof b.budgetMaxUsd === "number" && Number.isFinite(b.budgetMaxUsd) && b.budgetMaxUsd >= 25_000 && b.budgetMaxUsd <= LUXURY_MAX_PRICE_USD ? Math.round(b.budgetMaxUsd) : undefined;
  const condition = b.condition === "new" || b.condition === "used" ? b.condition : undefined;
  return run(res, () => runLuxuryConcierge({
    query,
    make: typeof b.make === "string" ? b.make.slice(0, 60) : undefined,
    model: typeof b.model === "string" ? b.model.slice(0, 60) : undefined,
    budgetMaxUsd,
    slides,
    condition,
    limit: typeof b.limit === "number" && Number.isInteger(b.limit) ? b.limit : 6,
  }));
});
router.get("/collection", (_req,res) => run(res, () => ({items:publicCollection()})));
router.get("/allegro-hd/units", (_req, res) => {
  try {
    res.setHeader("Cache-Control", "public, max-age=60");
    res.json({ items: listPublicAllegroHdUnits() });
  } catch {
    res.status(503).json({ error: "Inventory temporarily unavailable." });
  }
});
router.post("/requests/allegro-hd", publicWrite, (req, res) => run(res, () => {
  const receipt = submitAllegroHd(body(req));
  if (!receipt.duplicate) {
    void notifyLuxuryOwner(receipt.id).catch(() => { console.warn("[luxury] owner notice unavailable; check private queue"); });
  }
  return receipt;
}));
router.post("/requests/:kind",publicWrite,(req,res) => run(res,()=>{
  const receipt = submitLuxury(req.params.kind,body(req));
  // A failed notification must never turn a saved submission into a failed receipt.
  void notifyLuxuryOwner(receipt.id).catch(()=>{console.warn("[luxury] owner notice unavailable; check private queue");});
  return receipt;
}));
router.post("/registry/withdraw",publicWrite,(req,res) => run(res,()=>{withdrawRegistry(body(req).id,body(req).code);return {ok:true};}));
router.use("/ops",(req,res,next)=>{
  const token = process.env.LEADS_DASHBOARD_TOKEN || "";
  if (token.length < 24) {res.sendStatus(404);return;}
  const auth = req.get("authorization") || "";
  if (!auth.startsWith("Bearer ") || !secretEquals(auth.slice(7),token)) {res.sendStatus(401);return;}
  if (!sameOrigin(req)) {res.sendStatus(403);return;}
  next();
});
router.get("/ops/converters/health",(_req,res)=>run(res,()=>({sources:getConverterHealthReports()})));
router.get("/ops/requests",(_req,res)=>run(res,()=>({items:opsRequests()})));
router.get("/ops/requests/:id",(req,res)=>run(res,()=>({item:opsRequest(String(req.params.id))})));
router.post("/ops/requests/:id/test-owner-email",async(req,res)=>{
  if (!req.is("application/json") || body(req).confirm !== true) {res.status(400).json({error:"Explicit test confirmation required."});return;}
  if (!allowHit("luxury-owner-test:"+req.ip,3,3600000)) {res.sendStatus(429);return;}
  try { res.json({status:await notifyLuxuryOwner(String(req.params.id),true)}); }
  catch(e) { if(e instanceof LuxuryError) res.status(e.status).json({error:e.message}); else res.status(503).json({error:"Owner notice temporarily unavailable."}); }
});
router.post("/ops/requests/:id/delivery",(req,res)=>run(res,()=>recordAllegroHdDelivery(String(req.params.id), body(req).status)));
router.post("/ops/requests/:id/sale-attribution",(req,res)=>run(res,()=>recordAllegroHdSale(String(req.params.id), body(req))));
router.post("/ops/seller/:id",(req,res)=>run(res,()=>{reviewSeller(String(req.params.id),body(req));return {ok:true};}));
router.post("/ops/registry/:id/verify",(req,res)=>run(res,()=>{verifyRegistry(String(req.params.id),body(req).confirmed);return {ok:true};}));
router.delete("/ops/requests/:id",(req,res)=>run(res,()=>{deleteLuxuryRequest(String(req.params.id));return {ok:true};}));
router.get("/ops/registry/:id/matches",(req,res)=>run(res,()=>{
  const p=registryForMatching(String(req.params.id));
  const matches = publicCollection().filter(c=>c.make===p.make && (!p.model || c.model.toLowerCase().includes(p.model.toLowerCase())) && c.priceUsd<=p.budget);
  // Match strictly through the centralized Luxury pool across all approved manufacturers and converters.
  const catalog=isLuxuryCatalogBrand(p.make) ? queryEligibleCatalog({luxuryOnly:true,makes:[p.make],priceMaxUsd:p.budget, ...(p.model ? {models:[p.model]} : {}),limit:12}) : null;
  return {privateCollection:matches, dealerCatalog:catalog, delivery:"manual_review_only"};
}));
export default router;
