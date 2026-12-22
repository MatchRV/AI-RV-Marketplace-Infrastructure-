import { unitMakeModel } from "@workspace/agent-core";
import { perSnapshot } from "../services/agent-inventory";
import { getScreenedInventory } from "../services/screened-inventory";
import { isMotorhomeUnit, unitMatchesMake, deckEligible, toCard } from "../services/swipe-deck";
import { escapeHtml as esc, listingCanonicalUrl } from "./listing-seo";
import { comparisons, comparisonTitle, comparisonDescription, comparisonIntro, generalFaq, type GuideModel } from "./tiffin-comparison-content";

const origin = "https://tiffin.matchrv.com";
const comparison = "/compare/tiffin-vs-newmar";
const models = comparisons.flatMap(p => p.extra ? [p.left,p.right,p.extra] : [p.left,p.right]);
const wantedHref = "/?wanted=compare#wanted";
const modelByPath = new Map(models.map(m => [m.path,m]));
const norm = (value: string | null | undefined) => (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
export function matchesGuideModel(brand: string, series: string | null | undefined, model: string, target: GuideModel) {
  if (brand !== target.brand) return false;
  const normalizedModel = norm(model).replace(new RegExp("^"+norm(brand)+" "),"");
  const actual = norm(series);
  const targetName = norm(target.series);
  const aliases = targetName === "allegro open road" ? [targetName,"open road allegro","open road"] :
    targetName === "allegro red" ? [targetName,"allegro red 360"] : [targetName];
  // These are distinct product lines, even if an ambiguous dealer title or
  // inventory normalizer collapses them into a shorter series name.
  if (targetName === "allegro red" && (/^allegro red 340(?: |$)/.test(normalizedModel) || /^allegro red 340(?: |$)/.test(actual))) return false;
  if (targetName === "bay star" && (/^bay star sport(?: |$)/.test(normalizedModel) || /^bay star sport(?: |$)/.test(actual))) return false;
  if (actual) return aliases.includes(actual);
  return aliases.some(a => normalizedModel === a || normalizedModel.startsWith(a+" "));
}
const series = ["Allegro Bus","Allegro RED","Allegro Open Road","Allegro Breeze","Allegro Bay","Phaeton","Wayfarer","Zephyr","Byway","GH1","GH2","GT1","GT2"];
const slug = (name:string) => name === "Allegro Open Road" ? "/open-road-allegro" : "/"+name.toLowerCase().replace(/ /g,"-");
const names = new Map<string,string>([
  ["/models","Tiffin motorhomes by model"], ["/used","Used Tiffin motorhomes"], ["/under-150k","Tiffin motorhomes under $150,000"],
  ["/washington","Tiffin motorhomes in Washington"], ["/diesel-pushers","Tiffin diesel pushers"],
  [comparison,"Tiffin vs. Newmar motorhomes"], ["/newmar","Newmar motorhomes"]
]);
for(const name of series) names.set(slug(name),"Tiffin "+name+" for sale");
for(const m of models) if(m.brand==="Newmar") names.set(m.path,"Newmar "+m.series+" for sale");
export function guidePath(path:string) {
  const key = path.toLowerCase().replace(/\/$/,"");
  return names.has(key) ? key : null;
}
const catalog = perSnapshot(() => {
  const rows = [];
  for(const u of getScreenedInventory().units) {
    if(!isMotorhomeUnit(u) || !deckEligible(u)) continue;
    const mm=unitMakeModel(u);
    if(mm.brand!=="Tiffin" && mm.brand!=="Newmar") continue;
    if(!unitMatchesMake(u,mm.brand)) continue;
    rows.push({brand:mm.brand, series:mm.series, card:toCard(u,null), url:listingCanonicalUrl(u.id),
      dieselPusher:/\bdiesel[ -]pusher\b/i.test(u.title ?? "") && !/\b(non|not|no)\b/i.test(u.title ?? "")});
  }
  return rows.sort((a,b)=>b.card.year-a.card.year || a.card.priceUsd-b.card.priceUsd);
});
function subset(key:string) {
  return catalog().filter(({brand,series:line,card,dieselPusher})=>{
    if(key===comparison) return models.some(m=>matchesGuideModel(brand,line,card.model,m));
    if(key==="/newmar") return brand==="Newmar";
    const target=modelByPath.get(key);
    if(target) return matchesGuideModel(brand,line,card.model,target);
    if(brand!=="Tiffin") return false;
    if(key==="/models") return true;
    if(key==="/washington") return card.state==="WA";
    if(key==="/under-150k") return card.priceUsd>0 && card.priceUsd<150000;
    if(key==="/used") return card.condition==="used";
    if(key==="/diesel-pushers") return dieselPusher;
    return !!line && slug(line)===key;
  });
}
export function guideUrls() {
  return [...names.keys()].filter(k=>k==="/models" || k===comparison || subset(k).length>0).map(k=>origin+k);
}
export function guideHtml(key:string) {
  const isCompare=key===comparison;
  const target=modelByPath.get(key);
  const title=esc(isCompare ? comparisonTitle : names.get(key)!);
  const rows=subset(key);
  const nav=guideUrls().map(url=>'<a href="'+esc(url)+'">'+esc(names.get(url.slice(origin.length))!)+'</a>').join(" ");
  const show=(items:typeof rows, buyerCta=false)=>items.map(({card:c,url,brand})=>{
    const href=brand==="Tiffin" ? origin+new URL(url).pathname : url;
    const price=c.priceUsd>0 ? "$"+c.priceUsd.toLocaleString("en-US") : "Ask dealer for price";
    return '<article><a href="'+esc(href)+'">'+esc(c.year+" "+c.make+" "+c.model)+'</a><p>'+esc(price+' · '+c.city+", "+c.state)+'</p><small>'+esc([c.condition,c.lengthFt && c.lengthFt+" ft",c.sleeps && "Sleeps "+c.sleeps].filter(Boolean).join(" · "))+'</small>'+
      (buyerCta?'<p><a class="cta" href="'+esc(href)+'">View coach &amp; ask dealer</a></p>':"")+'</article>';
  }).join("");
  const faq=(entries:typeof generalFaq)=>entries.map(e=>'<details><summary>'+esc(e.q)+'</summary><p>'+esc(e.a)+'</p></details>').join("");
  const specs=(s:typeof comparisons[number]["specs"][number])=>'<h3>'+esc(s.heading)+'</h3><div class="table-wrap" tabindex="0" role="region" aria-label="'+esc(s.heading)+'"><table><thead><tr><th scope="col">Feature</th><th scope="col">'+esc(s.left)+'</th><th scope="col">'+esc(s.right)+'</th></tr></thead><tbody>'+
    s.rows.map(([label,left,right])=>'<tr><th scope="row">'+esc(label)+'</th><td>'+esc(left)+'</td><td>'+esc(right)+'</td></tr>').join("")+'</tbody></table></div>';
  const matchups=!isCompare ? "" : comparisons.map(p=>{
    const side=(m:GuideModel)=>{
      const matches=rows.filter(r=>matchesGuideModel(r.brand,r.series,r.card.model,m));
      return '<section><h4>'+esc(m.brand+" "+m.series)+' ('+matches.length.toLocaleString("en-US")+')</h4>'+
        (show(matches.slice(0,3),true) || '<p>No matching listings in the current screened inventory.</p>')+
        '<p><a href="'+esc(m.path)+'">Browse all '+esc(m.brand+" "+m.series)+' listings</a></p></section>';
    };
    return '<section class="matchup" id="'+esc(p.id)+'"><h2>'+esc(p.heading)+'</h2><p>'+esc(p.summary)+'</p>'+
      p.specs.map(specs).join("")+'<h3>How to choose</h3>'+p.decision.map(d=>'<p>'+esc(d)+'</p>').join("")+
      '<p><strong>Ask the dealer:</strong> '+esc(p.question)+'</p>'+
      faq(p.faq)+'<p><strong>Manufacturer sources:</strong> '+p.sources.map(s=>'<a href="'+esc(s.href)+'">'+esc(s.label)+'</a>').join(' · ')+'</p>'+
      '<h3>Live dealer listings — all model years</h3><p>These are three sample listings per series, not necessarily the example floorplans shown above.</p><div class="pair">'+side(p.left)+side(p.right)+(p.extra?side(p.extra):"")+'</div>'+
      '<p><a class="cta" href="'+wantedHref+'">Request help finding either brand</a></p></section>';
  }).join("");
  const intro=isCompare ? '<p>'+esc(comparisonIntro)+'</p><nav aria-label="Comparison sections">'+comparisons.map(p=>'<a href="#'+esc(p.id)+'">'+esc(p.heading)+'</a>').join(" ")+'</nav><p><a href="/models">Browse all Tiffin models</a> · <a href="/newmar">Browse all Newmar models</a> · <a href="'+wantedHref+'">Request a coach search</a></p><p><strong>Ratings:</strong> GVWR is the maximum loaded coach weight; GCWR is the maximum coach-plus-towed weight. Verify the actual VIN, chassis and model year, axle ratings, receiver, actual loaded weight, tongue load and towing/braking limits. Combined-rating headroom is not a towing guarantee.</p>' : "";
  const description=esc(isCompare ? comparisonDescription : names.get(key)!+". Compare advertised prices and locations from dealer listings and check availability with the dealer.");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} | MatchRV</title><link rel="canonical" href="${origin+key}">
  ${rows.length||isCompare?"":'<meta name="robots" content="noindex,follow" >'}
  <meta name="description" content="${description}">
  <style>body{margin:auto;padding:5vw;max-width:1080px;background:#06141f;color:#eef6fa;font:17px/1.55 system-ui}a{color:#78eade;text-underline-offset:4px}h1{font-size:clamp(32px,5vw,60px);line-height:1.1}nav{display:flex;gap:14px;flex-wrap:wrap;margin:26px 0}article{padding:18px;background:#102937;border-radius:14px;margin:10px 0;overflow-wrap:anywhere}article a{font-weight:bold}article p{margin:5px 0}.pair,.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px}.pair{border-top:1px solid #41606d}small{color:#bed1dc}.matchup{border-top:1px solid #41606d;margin:36px 0;padding-top:18px}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:0.94rem}th,td{border-bottom:1px solid #41606d;text-align:left;vertical-align:top;padding:10px}thead th{background:#102937}.cta{display:inline-block;border:1px solid #78eade;padding:9px 14px;border-radius:9px}details{background:#102937;padding:12px;margin:10px 0;border-radius:8px}summary{cursor:pointer;font-weight:600}.matchup h4{font-size:1.1rem;margin-bottom:0}@media(max-width:560px){th,td{padding:6px;font-size:0.86rem}}</style></head>
  <body><a href="/">MatchRV / Tiffin</a><main><h1>${title}</h1>
  <p>${rows.length.toLocaleString("en-US")} screened dealer listings${isCompare?" across the models covered here":""}. Confirm availability, options and total price with the dealer.</p>
  ${intro}
  ${key==="/diesel-pushers"?"<p>Only listings explicitly described as diesel pushers in the title appear here. Confirm engine placement with the dealer.</p>":""}
  ${isCompare?"":target?'<a href="'+comparison+'">Back to Tiffin vs. Newmar</a> · <a href="'+wantedHref+'">Request a coach search</a>':key==="/newmar"?'<a href="'+comparison+'">Compare Tiffin and Newmar</a> · <a href="'+wantedHref+'">Request a coach search</a>':'<a href="/#finder">Find a Tiffin by budget and ZIP</a> · <a href="/#wanted">Request a Tiffin search</a>'}
  ${matchups}${isCompare?'<section><h2>Frequently asked questions</h2>'+faq(generalFaq)+'</section>':rows.length?'<div class="grid">'+show(rows,!!target||key==="/newmar")+'</div>':'<p>No matching screened listings today. <a href="'+(target||key==="/newmar"?wantedHref:"/#wanted")+'">Request a search</a>.</p>'}<nav aria-label="Other buying guides">${nav}</nav></main>
  <p>MatchRV is independent. Neither manufacturer sponsors or endorses this guide.</p></body></html>`;
}
