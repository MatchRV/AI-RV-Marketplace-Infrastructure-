// Explicit post-deployment check, run by the VM operator only.
// Default: no external traffic, buyer details, notifications, approvals or restarts.
// Optional --notify-owner enables one synthetic email to the configured internal owner only.
import assert from "node:assert/strict";
import { hostname } from "node:os";
import { randomBytes } from "node:crypto";
import { request } from "node:http";
assert.equal(process.argv[2],"--verify-live");
assert.equal(hostname(),"matchrv-core-20261108");
const notifyOwner=process.argv.includes("--notify-owner");
const token=process.env.LEADS_DASHBOARD_TOKEN;
assert(token && token.length>=24,"Set the owner token securely in this process environment.");
const marker="luxury-probe-"+randomBytes(8).toString("hex");
const host="luxury.matchrv.com", base="/api/luxury";
const ids=[];
function call(path,{method="GET",body,auth=false}={}){
  return new Promise((resolve,reject)=>{
    const req=request({hostname:"127.0.0.1",port:10000,path,method,timeout:15000,headers:{Host:host,Origin:"https://"+host,...(auth?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{})}},res=>{
      let raw="";
      res.on("data",chunk=>{raw+=chunk.toString();if(raw.length>8*1024*1024)req.destroy(new Error("Response too large"));});
      res.on("end",()=>{let data;try{data=JSON.parse(raw);}catch{}resolve({status:res.statusCode,headers:res.headers,data,raw});});
      res.on("error",reject);
    });
    req.on("timeout",()=>req.destroy(new Error("Request timed out")));req.on("error",reject);
    req.end(body?JSON.stringify(body):undefined);
  });
}
async function expect(path,status,options){
  const r=await call(path,options);
  if(r.status!==status)throw new Error(path.split("?")[0]+" HTTP "+r.status+" expected "+status);
  return r;
}
const test=(kind)=>({
  name:"TEST ONLY — DO NOT CONTACT",
  email:marker+"-"+kind+"@example.test",
  make:"Newmar",
  model:"King Aire",
  budget:700000,
  year:2016,
  region:"West",
  notes:marker,
  consent:true,
  utm_source:"youtube",
  utm_medium:"video",
  utm_campaign:"luxury_andrew_steele",
});
let failed=false;
try {
  for(const path of ["/","/factory-order","/private-collection","/seller-application","/luxury-registry","/loki"]) await expect(path,200);
  await expect(base+"/ops/requests",401);
  await expect("/ops/leads-dashboard/luxury",401);
  const owner=await expect("/ops/leads-dashboard/luxury",200,{auth:true});
  assert.equal(owner.headers["cache-control"],"no-store");
  assert(owner.headers["x-robots-tag"]?.includes("noindex"));
  await expect(base+"/requests/factory",400,{method:"POST",body:{...test("no-consent"),consent:false}});
  await expect(base+"/requests/collection-interest",404,{method:"POST",body:{...test("not-a-listing"),listingId:"lx_no_such_"+marker}});
  for(const kind of ["factory","seller","registry"]){
    const r=await expect(base+"/requests/"+kind,200,{method:"POST",body:test(kind)});
    const id=r.data?.id; assert(typeof id==="string" && /^lx_[a-f0-9]{32}$/.test(id));ids.push(id);
    console.log("Recorded temporary "+kind+" test reference "+id);
    const got=await expect(base+"/ops/requests/"+id,200,{auth:true});
    assert(got.data?.item?.id===id && got.data.item.email===test(kind).email && got.data.item.kind===kind && typeof got.data.item.consentVersion==="string");
    assert.equal(got.data.item.attribution?.source,"youtube");
    assert.equal(got.data.item.attribution?.medium,"video");
    assert.equal(got.data.item.attribution?.campaign,"luxury_andrew_steele");
    assert(!Object.hasOwn(got.data.item,"withdrawalHash"));
    assert.equal(got.data.item.ownerAlert,"suppressed");
    if(kind==="factory" && notifyOwner){
      const notified=await expect(base+"/ops/requests/"+id+"/test-owner-email",200,{method:"POST",body:{confirm:true},auth:true});
      assert.equal(notified.data?.status,"accepted","Owner email not accepted by configured transport");
      const notice=await expect(base+"/ops/requests/"+id,200,{auth:true});
      assert.equal(notice.data.item.ownerAlert,"accepted");
      console.log("Owner SMTP accepted test "+id+"; operator must confirm actual inbox receipt.");
    }
    if(kind==="seller"){
      assert(!got.data.item.publication);
      const collection=await expect(base+"/collection",200);
      assert(!collection.data.items.some(item=>item.id===id),"Test listing must never publish");
    }
    if(kind==="registry"){
      assert.equal(got.data.item.alertEligible,false);
      await expect(base+"/registry/withdraw",200,{method:"POST",body:{id,code:r.data.withdrawalCode}});
      const withdrawn=await expect(base+"/ops/requests/"+id,200,{auth:true});
      assert.equal(withdrawn.data.item.alertEligible,false);assert(withdrawn.data.item.withdrawnAt);
      for(const pubPath of ["/",base+"/collection",base+"/catalog/summary"]){
        const pub=await expect(pubPath,200);
        for(const needle of [marker,test(kind).email,r.data.withdrawalCode]){
          assert(!pub.raw.includes(needle),"Public endpoint leaked synthetic PII: "+pubPath);
        }
      }
    }
  }
  const dashboard=await expect("/ops/leads-dashboard/luxury",200,{auth:true});
  assert(ids.every(id=>dashboard.raw.includes(id)),"Owner queue missing a test reference");
  console.log("PASS live HTTP writes, attribution, authenticated readback, public non-leakage and owner queue; no public fake listing or registry activation.");
  console.log("Collection inquiry negative control only; no real listing used.");
} catch(error){failed=true;console.error("FAIL "+String(error.message).slice(0,250));}
finally{
  // Use exact ids only; never delete a real request or sweep the lead store.
  for(const id of ids){
    try{
      await expect(base+"/ops/requests/"+id,200,{method:"DELETE",auth:true});
      await expect(base+"/ops/requests/"+id,404,{auth:true});
      console.log("Removed and verified test "+id);
    }catch{failed=true;console.error("CLEANUP REQUIRED for test "+id);}
  }
  if(failed)console.error("For any interrupted write, review only the exact test marker: "+marker);
  process.exitCode=failed?1:0;
}
