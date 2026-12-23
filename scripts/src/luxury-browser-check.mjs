// UI-only test of the compiled bundle; every API response is fictional and
// all off-origin traffic is blocked. Does not start the MatchRV API server.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");
const root = fileURLToPath(new URL("../../artifacts/rv-marketplace/dist/public/", import.meta.url));
const out = resolve("luxury-ui-check");
await mkdir(out,{recursive:true});
const mime = {".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".woff2":"font/woff2"};
const server = createServer(async(req,res)=>{
  try {
    const pathname = decodeURIComponent(new URL(req.url,"http://localhost").pathname);
    if (pathname.startsWith("/api/")) {res.writeHead(500).end("Unmocked API");return;}
    let file = resolve(root,"."+pathname);
    assert(file === root.slice(0,-1) || file.startsWith(root));
    try {if (!(await stat(file)).isFile()) file=resolve(root,"index.html");}
    catch {if (extname(pathname)) {res.writeHead(404).end();return;} file=resolve(root,"index.html");}
    res.writeHead(200,{"content-type":mime[extname(file)]||"application/octet-stream"}).end(await readFile(file));
  } catch {res.writeHead(404).end();}
});
server.listen(0,"127.0.0.1");await once(server,"listening");
const origin="http://luxury.localhost:"+server.address().port;
const browser=await chromium.launch({headless:true,args:["--disable-background-networking"]});
const received=[];
const listing={id:"lx_fictional",make:"Newmar",model:"King Aire",year:2016,priceUsd:700000,region:"West",reviewedAt:"2026-12-23T00:00:00.000Z",expiresAt:"2027-01-22T00:00:00.000Z"};
let rejectFactory=true;
try{
  const context=await browser.newContext({viewport:{width:1440,height:960},serviceWorkers:"block"});
  await context.route("**/*",async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin)return route.abort();
    if(!u.pathname.startsWith("/api/"))return route.continue();
    const req=route.request();
    if(u.pathname==="/api/swipe/catalog")return route.fulfill({json:{items:[],total:0,nextOffset:null,snapshotVersion:"fictional"}});
    if(u.pathname==="/api/luxury/collection")return route.fulfill({json:{items:[listing]}});
    if(req.method()==="POST" && u.pathname.startsWith("/api/luxury/")){
      const body=req.postDataJSON();received.push({path:u.pathname,body});
      if(u.pathname.endsWith("/factory") && rejectFactory){rejectFactory=false;return route.fulfill({status:503,json:{error:"Synthetic transient failure"}});}
      return route.fulfill({json:{ok:true,id:"lx_fictional_receipt",...(u.pathname.endsWith("/registry")?{withdrawalCode:"a".repeat(48)}:{})}});
    }
    return route.fulfill({json:{}});
  });
  const page=await context.newPage();
  const fatal=[];
  page.on("pageerror",error=>fatal.push(String(error)));
  const waitVisible=loc=>loc.waitFor({state:"visible",timeout:15000});
  const campaign="?utm_source=youtube&utm_medium=video&utm_campaign=luxury_andrew_steele";
  await page.goto(origin+"/"+campaign);
  await waitVisible(page.getByRole("heading",{name:"A more personal way to buy or sell."}));
  assert.match(await page.getByRole("link",{name:"Plan a build"}).getAttribute("href"),/utm_campaign=luxury_andrew_steele/);
  await page.screenshot({path:resolve(out,"home-desktop.png"),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  const notice=page.getByRole("region",{name:"Privacy notice"});
  await waitVisible(notice);
  assert.notEqual(await notice.evaluate(el=>getComputedStyle(el).position),"fixed");
  await page.screenshot({path:resolve(out,"home-mobile-first-visit.png"),fullPage:true});
  await notice.getByRole("button",{name:"Opt out",exact:true}).click();
  await notice.waitFor({state:"hidden",timeout:15000});
  await waitVisible(page.getByRole("heading",{name:"A more personal way to buy or sell."}));
  await page.screenshot({path:resolve(out,"home-mobile.png"),fullPage:true});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth+1),"Mobile home horizontal overflow");
  await page.getByRole("link",{name:"Plan a build"}).click();
  async function open(path,title){
    await page.goto(origin+path+campaign);
    await waitVisible(page.getByRole("heading",{name:title,exact:true}));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth+1),"Mobile overflow: "+path);
    await page.screenshot({path:resolve(out,path.slice(1)+".png"),fullPage:true});
  }
  async function basic({kind,brand=true,model="",budget=true}){
    const form=page.locator("form").filter({has:page.getByLabel("Name",{exact:true})});
    await form.getByLabel("Name",{exact:true}).fill("Synthetic Buyer");
    await form.getByLabel("Email",{exact:true}).fill("buyer@example.test");
    if(brand)await form.getByLabel("Coach brand / conversion builder").selectOption("Newmar");
    if(model)await form.getByLabel("Model or floorplan").fill(model);
    if(budget)await form.getByLabel(kind==="seller"?"Asking price (USD)":"Maximum budget (USD)").fill("700000");
    if(kind==="seller"){await form.getByLabel("Model / conversion year").fill("2016");await form.getByLabel("Region (no street address)").fill("West");}
    const consent=form.getByRole("checkbox");
    const before=received.length;
    await form.getByRole("button",{name:kind==="factory"?"Request an order consultation":kind==="seller"?"Submit my application":kind==="registry"?"Request matching alerts":"Request details",exact:true}).click();
    assert.equal(received.length,before,"No consent must not send");
    await consent.check();
    await form.getByRole("button",{name:kind==="factory"?"Request an order consultation":kind==="seller"?"Submit my application":kind==="registry"?"Request matching alerts":"Request details",exact:true}).click();
    if(kind==="factory"){await waitVisible(page.getByText("Synthetic transient failure",{exact:true}));await form.getByRole("button",{name:"Request an order consultation",exact:true}).click();}
    await waitVisible(page.getByRole("heading",{name:"Request received",exact:true}));
    const last=received.at(-1);
    assert.equal(last.path,"/api/luxury/requests/"+kind);
    assert.equal(last.body.consent,true);
    assert.equal(last.body.utm_campaign,"luxury_andrew_steele");
    if(kind==="collection-interest")assert.equal(last.body.listingId,listing.id);
  }
  await open("/factory-order","Factory Order Concierge");
  await basic({kind:"factory",model:"King Aire"});
  await open("/seller-application","Sell your luxury coach");
  await basic({kind:"seller",model:"King Aire"});
  await open("/private-collection","The Private Collection");
  await page.getByRole("button",{name:"Request details",exact:true}).click();
  await basic({kind:"collection-interest",brand:false,budget:false});
  await open("/luxury-registry","The Luxury Registry");
  await basic({kind:"registry",model:"King Aire"});
  await waitVisible(page.getByText("a".repeat(48),{exact:true}));
  await page.getByLabel("Enrollment reference").fill("lx_fictional_receipt");
  await page.getByLabel("Withdrawal code",{exact:true}).fill("a".repeat(48));
  await page.getByRole("button",{name:"Withdraw alerts",exact:true}).click();
  await waitVisible(page.getByText("Enrollment withdrawn.",{exact:true}));
  assert.equal(received.at(-1).path,"/api/luxury/registry/withdraw");
  assert.deepEqual(fatal,[],"Unexpected browser runtime error");
  console.log("PASS compiled desktop/mobile layout and four consent-gated fictional forms, retry, attribution, registry withdrawal");
  await context.close();
} finally {await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
