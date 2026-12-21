import { unitMakeModel } from "@workspace/agent-core";
import { perSnapshot } from "../services/agent-inventory";
import { getScreenedInventory } from "../services/screened-inventory";
import { isMotorhomeUnit, unitMatchesMake, deckEligible, toCard } from "../services/swipe-deck";
import { escapeHtml as esc, listingCanonicalUrl } from "./listing-seo";

const origin = "https://tiffin.matchrv.com";
const comparison = "/compare/tiffin-vs-newmar";
const pairs = [
  ["Allegro Bus","Dutch Star"], ["Phaeton","Ventana"], ["Allegro RED","Kountry Star"],
  ["Allegro Open Road","Bay Star"], ["Zephyr","King Aire"]
];
const series = ["Allegro Bus","Allegro RED","Allegro Open Road","Allegro Breeze","Allegro Bay","Phaeton","Wayfarer","Zephyr","Byway","GH1","GH2","GT1","GT2"];
const slug = (name:string) => name === "Allegro Open Road" ? "/open-road-allegro" : "/"+name.toLowerCase().replace(/ /g,"-");
const names = new Map<string,string>([
  ["/models","Tiffin motorhomes by model"], ["/used","Used Tiffin motorhomes"], ["/under-150k","Tiffin motorhomes under $150,000"],
  ["/washington","Tiffin motorhomes in Washington"], ["/diesel-pushers","Tiffin diesel pushers"],
  [comparison,"Tiffin vs. Newmar motorhomes"], ["/newmar","Newmar motorhomes"]
]);
for(const name of series) names.set(slug(name),"Tiffin "+name+" for sale");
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
    if(key===comparison) return true;
    if(key==="/newmar") return brand==="Newmar";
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
  const title=esc(names.get(key)!);
  const rows=subset(key);
  const nav=guideUrls().map(url=>'<a href="'+url+'">'+esc(names.get(url.slice(origin.length))!)+'</a>').join(" ");
  const show=(items:typeof rows)=>items.map(({card:c,url,brand})=>{
    const href=brand==="Tiffin" ? origin+new URL(url).pathname : url;
    return '<article><a href="'+esc(href)+'">'+esc(c.year+" "+c.make+" "+c.model)+'</a><p>$'+c.priceUsd.toLocaleString("en-US")+' · '+esc(c.city+", "+c.state)+'</p><small>'+esc([c.condition,c.lengthFt && c.lengthFt+" ft",c.sleeps && "Sleeps "+c.sleeps].filter(Boolean).join(" · "))+'</small></article>';
  }).join("");
  const matchups=key!==comparison ? "" : pairs.map(([left,right])=>{
    const side=(brand:string,line:string)=>{
      const matches=rows.filter(r=>r.brand===brand && (r.series===line || (!r.series && r.card.model.toLowerCase().startsWith(line.toLowerCase()))));
      return '<section><h3>'+brand+' '+line+' ('+matches.length+')</h3>'+(show(matches.slice(0,3)) || "No matching listings today.")+'</section>';
    };
    return '<div class="pair">'+side("Tiffin",left)+side("Newmar",right)+'</div>';
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} | MatchRV</title><link rel="canonical" href="${origin+key}">
  ${rows.length?"":'<meta name="robots" content="noindex,follow" >'}
  <meta name="description" content="${title}. Compare advertised prices and locations from dealer listings and check availability with the dealer.">
  <style>body{margin:auto;padding:5vw;max-width:1080px;background:#06141f;color:#eef6fa;font:17px/1.55 system-ui}a{color:#78eade;text-underline-offset:4px}h1{font-size:clamp(32px,5vw,60px);line-height:1.1}nav{display:flex;gap:14px;flex-wrap:wrap;margin:26px 0}article{padding:18px;background:#102937;border-radius:14px;margin:10px 0;overflow-wrap:anywhere}article a{font-weight:bold}article p{margin:5px 0}.pair,.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px}.pair{border-top:1px solid #41606d}small{color:#bed1dc}</style></head>
  <body><a href="/">MatchRV / Tiffin</a><main><h1>${title}</h1>
  <p>${rows.length.toLocaleString("en-US")} dealer listings. Confirm availability, options and total price with the dealer.</p>
  ${key===comparison?"<p>These pairs are starting points. Compare similar years, mileage, chassis, service history and floorplans. Ask for a walkthrough with the slides closed before making a trip. Up to three recent listings per model appear below.</p>":""}
  ${key==="/diesel-pushers"?"<p>Only listings explicitly described as diesel pushers in the title appear here. Confirm engine placement with the dealer.</p>":""}
  <a href="/#finder">Find a Tiffin by budget and ZIP</a> · <a href="/#wanted">Request a Tiffin search</a>
  ${matchups}<nav>${nav}</nav>${key===comparison?"":'<div class="grid">'+show(rows)+'</div>'}</main>
  <p>MatchRV is independent. Neither manufacturer sponsors or endorses this guide.</p></body></html>`;
}
