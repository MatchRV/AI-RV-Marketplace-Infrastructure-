import express from "express";
import { once } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { submitLuxury, publicCollection, withdrawRegistry, opsRequests, reviewSeller, verifyRegistry, registryForMatching, deleteLuxuryRequest } from "../src/services/luxury-requests";
import { freezeDataDir, __resetDataDirFreezeForTests } from "../src/services/data-dir-freeze";
import { migrationTarget } from "../src/lib/site-host";
import { renderLuxuryServicePage } from "../src/lib/luxury-seo";
import leadPagesRouter, { renderLuxuryRequests } from "../src/routes/lead-pages";

vi.mock("../src/services/swipe-deck",async(importOriginal)=>({...await importOriginal<typeof import("../src/services/swipe-deck")>(),queryEligibleCatalog:vi.fn(()=>({items:[],total:0,snapshotVersion:"synthetic"}))}));
let dir:string;
const base={name:"Synthetic Buyer",email:"buyer@example.test",make:"Newmar",model:"King Aire",budget:700000,consent:true};
beforeEach(()=>{dir=mkdtempSync(join(tmpdir(),"luxury-test-"));vi.stubEnv("LUXURY_REQUESTS_PATH",join(dir,"requests.json"));__resetDataDirFreezeForTests();});
afterEach(()=>{__resetDataDirFreezeForTests();vi.unstubAllEnvs();rmSync(dir,{recursive:true,force:true});});
describe("luxury concierge persistence (fictional data only)",()=>{
  it("validates explicit consent and filters attribution without external delivery",()=>{
    expect(()=>submitLuxury("factory",{...base,consent:false})).toThrow();
    const {id}=submitLuxury("factory",{...base,utm_source:"youtube",utm_campaign:"luxury_andrew_steele",utm_medium:"video",ignored:"private"});
    expect(opsRequests()[0]).toMatchObject({id,kind:"factory",attribution:{source:"youtube",campaign:"luxury_andrew_steele",medium:"video"}});
    expect(readFileSync(join(dir,"requests.json"),"utf8")).not.toContain("ignored");
    expect(publicCollection()).toEqual([]);
  });
  it("never publishes an application before explicit review; exposes only public fields and expires",()=>{
    const {id}=submitLuxury("seller",{...base,year:2016,region:"West",notes:"private seller note"});
    expect(publicCollection()).toEqual([]);
    const approval={action:"approve",ownershipVerified:true,conditionReviewed:true,permissionToPublish:true,model:"King Aire",year:2016,priceUsd:700000,region:"West"};
    expect(()=>reviewSeller(id,{...approval,permissionToPublish:false})).toThrow();
    reviewSeller(id,approval,100000);
    expect(publicCollection(100001)).toHaveLength(1);
    expect(JSON.stringify(publicCollection(100001))).not.toMatch(/example.test|Synthetic Buyer|private seller note/);
    expect(publicCollection(100000+30*86400000)).toEqual([]);
    reviewSeller(id,approval);
    expect(submitLuxury("collection-interest",{...base,listingId:id}).id).toMatch(/^lx_/);
    reviewSeller(id,{action:"remove"});
    expect(()=>submitLuxury("collection-interest",{...base,listingId:id})).toThrow();
  });
  it("requires verified opt-in, stores a hash, and withdrawal blocks future matching",()=>{
    const {id,withdrawalCode}=submitLuxury("registry",base);
    expect(withdrawalCode).toBeTruthy();
    expect(readFileSync(join(dir,"requests.json"),"utf8")).not.toContain(withdrawalCode!);
    expect(JSON.stringify(opsRequests())).not.toContain("withdrawalHash");
    expect(()=>registryForMatching(id)).toThrow();
    verifyRegistry(id,true);
    expect(registryForMatching(id)).toEqual({make:"Newmar",model:"King Aire",budget:700000});
    expect(()=>withdrawRegistry(id,"0".repeat(48))).toThrow();
    withdrawRegistry(id,withdrawalCode);
    expect(()=>registryForMatching(id)).toThrow();
    expect(opsRequests()[0]?.alertEligible).toBe(false);
    deleteLuxuryRequest(id);
    expect(opsRequests()).toEqual([]);
  });
  it("expires consent and refuses writes during a data freeze",async()=>{
    const {id}=submitLuxury("registry",base,100000);
    verifyRegistry(id,true,100001);
    expect(()=>registryForMatching(id,100000+90*86400000)).toThrow();
    await freezeDataDir();
    expect(()=>submitLuxury("factory",base)).toThrow();
  });
  it("has canonical host routing and crawlable pages",()=>{
    expect(migrationTarget("matchrv.com","/factory-order","?utm_source=youtube")).toBe("https://luxury.matchrv.com/factory-order?utm_source=youtube");
    expect(migrationTarget("luxury.matchrv.com","/factory-order")).toBeNull();
    expect(renderLuxuryServicePage("<html><head></head><body><div id=\"root\"></div></body></html>","/factory-order")).toContain('href="https://luxury.matchrv.com/factory-order"');
  });
});

it("protects an isolated HTTP queue, persists requests, and uses strict shared inventory filters",async()=>{
  const token="fictional-test-token-not-a-real-secret";
  const {default:router}=await import("../src/routes/luxury-requests");
  const {queryEligibleCatalog}=await import("../src/services/swipe-deck");
  const app=express(); app.use(express.json()); app.use("/api/luxury",router); app.use(leadPagesRouter);
  const server=app.listen(0,"127.0.0.1"); await once(server,"listening");
  const addr=server.address(); if(!addr||typeof addr==="string")throw Error("No test listener");
  const url="http://127.0.0.1:"+addr.port+"/api/luxury";
  const post=(path:string,value:unknown,auth=false)=>fetch(url+path,{method:"POST",headers:{"Content-Type":"application/json",...(auth?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(value)});
  try{
    vi.stubEnv("LEADS_DASHBOARD_TOKEN","");
    expect((await fetch(url+"/ops/requests")).status).toBe(404);
    vi.stubEnv("LEADS_DASHBOARD_TOKEN",token);
    expect((await fetch(url+"/ops/requests")).status).toBe(401);
    const dashboard=url.replace("/api/luxury","/ops/leads-dashboard/luxury");
    expect((await fetch(dashboard)).status).toBe(401);
    const r=await post("/requests/registry",base); expect(r.status).toBe(200);
    const enrollment=await r.json();
    const ops={headers:{Authorization:"Bearer "+token}};
    const rowResponse=await fetch(url+"/ops/requests/"+enrollment.id,ops);
    expect(rowResponse.status).toBe(200);
    expect(await rowResponse.json()).toMatchObject({item:{id:enrollment.id,kind:"registry",alertEligible:false}});
    expect((await fetch(url+"/ops/requests/"+enrollment.id)).status).toBe(401);
    const owner=await fetch(dashboard,ops);
    expect(owner.headers.get("cache-control")).toBe("no-store");
    expect(owner.headers.get("x-robots-tag")).toContain("noindex");
    const ownerHtml=await owner.text();
    expect(ownerHtml).toContain(enrollment.id);
    expect(ownerHtml).toContain("buyer@example.test");
    expect(ownerHtml).not.toContain(enrollment.withdrawalCode);
    expect(renderLuxuryRequests([{...opsRequests()[0]!,notes:"<img src=x onerror=alert(1)>"}])).toContain("&lt;img");
    expect((await fetch(url+"/ops/registry/"+enrollment.id+"/matches",ops)).status).toBe(404);
    expect((await post("/ops/registry/"+enrollment.id+"/verify",{confirmed:true},true)).status).toBe(200);
    expect((await fetch(url+"/ops/registry/"+enrollment.id+"/matches",ops)).status).toBe(200);
    expect(queryEligibleCatalog).toHaveBeenCalledWith({makes:["Newmar"],models:["King Aire"],motorhomesOnly:true,priceMaxUsd:700000,limit:12});
    expect((await post("/registry/withdraw",{id:enrollment.id,code:enrollment.withdrawalCode})).status).toBe(200);
    expect((await fetch(url+"/ops/registry/"+enrollment.id+"/matches",ops)).status).toBe(404);
    const pub=await fetch(url+"/collection");expect(pub.headers.get("cache-control")).toBe("no-store");
    expect(await pub.json()).toEqual({items:[]});
  } finally {server.closeAllConnections(); await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
