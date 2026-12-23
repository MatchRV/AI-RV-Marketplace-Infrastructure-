import { Router, type IRouter, type Request, type Response } from "express";
import { allowHit, sameOrigin, secretEquals } from "./lead-pages";
import { LuxuryError, submitLuxury, publicCollection, withdrawRegistry, opsRequests, opsRequest, reviewSeller, verifyRegistry, registryForMatching, deleteLuxuryRequest, notifyLuxuryOwner } from "../services/luxury-requests";
import { queryEligibleCatalog } from "../services/swipe-deck";
import { isLuxuryCatalogBrand } from "../lib/luxury-scope";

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
router.get("/collection", (_req,res) => run(res, () => ({items:publicCollection()})));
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
router.get("/ops/requests",(_req,res)=>run(res,()=>({items:opsRequests()})));
router.get("/ops/requests/:id",(req,res)=>run(res,()=>({item:opsRequest(String(req.params.id))})));
router.post("/ops/requests/:id/test-owner-email",async(req,res)=>{
  if (!req.is("application/json") || body(req).confirm !== true) {res.status(400).json({error:"Explicit test confirmation required."});return;}
  if (!allowHit("luxury-owner-test:"+req.ip,3,3600000)) {res.sendStatus(429);return;}
  try { res.json({status:await notifyLuxuryOwner(String(req.params.id),true)}); }
  catch(e) { if(e instanceof LuxuryError) res.status(e.status).json({error:e.message}); else res.status(503).json({error:"Owner notice temporarily unavailable."}); }
});
router.post("/ops/seller/:id",(req,res)=>run(res,()=>{reviewSeller(String(req.params.id),body(req));return {ok:true};}));
router.post("/ops/registry/:id/verify",(req,res)=>run(res,()=>{verifyRegistry(String(req.params.id),body(req).confirmed);return {ok:true};}));
router.delete("/ops/requests/:id",(req,res)=>run(res,()=>{deleteLuxuryRequest(String(req.params.id));return {ok:true};}));
router.get("/ops/registry/:id/matches",(req,res)=>run(res,()=>{
  const p=registryForMatching(String(req.params.id));
  const matches = publicCollection().filter(c=>c.make===p.make && (!p.model || c.model.toLowerCase().includes(p.model.toLowerCase())) && c.priceUsd<=p.budget);
  // Do not widen a specialty request to a different make or treat a converter as a chassis.
  const catalog=isLuxuryCatalogBrand(p.make) ? queryEligibleCatalog({makes:[p.make],motorhomesOnly:true,priceMaxUsd:p.budget, ...(p.model ? {models:[p.model]} : {}),limit:12}) : null;
  return {privateCollection:matches, dealerCatalog:catalog, delivery:"manual_review_only"};
}));
export default router;
