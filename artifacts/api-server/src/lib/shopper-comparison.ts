import { publicListingId, type CanonicalUnit } from "@workspace/agent-core";
import { advertisablePrice } from "./unit-insights";
import { listingCanonicalUrl } from "./listing-seo";

const esc = (s: unknown) => String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const money = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const categories = [
  ["travel_trailer","Travel trailers",25000,40000], ["fifth_wheel","Fifth wheels",50000,75000],
  ["class_a","Class A motorhomes",75000,120000], ["class_c","Class C motorhomes",60000,90000],
  ["toy_hauler","Toy haulers",40000,70000]
] as const;
type Guide = { slug:string; title:string; type?:string; max?:number; used?:boolean; city?:string; wa?:boolean };
export const guides: Guide[] = [];
for (const [type,label,low,high] of categories) {
  const slug = type.replaceAll("_","-");
  for (const max of [low,high]) guides.push({slug:slug+"-under-"+max,title:label+" under "+money(max),type,max});
  guides.push({slug:"used-"+slug,title:"Used "+label.toLowerCase(),type,used:true},
    {slug:slug+"-washington",title:label+" in Washington",type,wa:true});
}
for (const city of ["Tacoma","Puyallup","Kent","Seattle","Fife"]) {
  guides.push({slug:city.toLowerCase()+"-wa",title:"RVs in "+city+", WA",city,wa:true});
}

export const entryScript = `<script>
(() => {
  try {
    if (navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
    const path = location.pathname.split("/")[1];
    const body = {event:"website_entry",path:"/"+(["","app","compare-rvs","listing","rvs","swipe","market-pulse","guides"].includes(path)?path:"other")};
    // Only coarse, known referral signals leave the browser.
    try {
      const domains = ["chatgpt.com", "chat.openai.com", "google.com", "bing.com", "perplexity.ai", "claude.ai", "gemini.google.com", "facebook.com"];
      const ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www[.]/, "") : "";
      if (domains.includes(ref)) body.ref_domain = ref;
      const tag = new URL(location.href).searchParams.get("utm_source")?.toLowerCase();
      if (tag && [...domains, "chatgpt", "google", "bing", "facebook"].includes(tag)) body.utm_source = tag;
    } catch { /* Unavailable referrer should not drop the event. */ }
    fetch("/api/analytics/product",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),keepalive:true,referrerPolicy:"no-referrer"}).catch(()=>{});
  } catch {}
})();
</script>`;

type Row = { u: CanonicalUnit; price: number; id:string };
const style = `body{margin:auto;max-width:1100px;padding:24px;background:#f5f8fa;color:#112e40;overflow-wrap:anywhere;font:16px/1.5 system-ui}
a{color:#00655e;font-weight:650}nav,.grid{display:flex;flex-wrap:wrap;gap:14px}nav{justify-content:space-between}
article,form,.panel{background:white;border-radius:16px;padding:18px;margin:16px 0}article{min-width:0;flex:1 1 245px;margin:0}
button,input{font:inherit;padding:10px;border:1px solid #81949a;border-radius:8px;max-width:90%}
button{background:#005c56;color:white;cursor:pointer}img{width:100%;max-height:190px;object-fit:contain}
table{border-collapse:collapse;width:100%}th,td{text-align:left;min-width:120px;padding:12px;border-bottom:1px solid #cad6dc}
h1{line-height:1.12}summary,label{cursor:pointer}label{display:block;padding:10px 0}input[type=checkbox]{width:20px;height:20px;vertical-align:middle}`;

function median(rows: Row[]) {
  const mid = Math.floor(rows.length / 2);
  return rows.length ? money((rows[mid]!.price + rows[rows.length-1-mid]!.price)/2) : "—";
}

const prices = new WeakMap<readonly CanonicalUnit[], Row[]>();
function sortedPrices(units: readonly CanonicalUnit[]): Row[] {
  const cached = prices.get(units);
  if (cached) return cached;
  const rows: Row[] = [];
  for (const u of units) {
    const price = advertisablePrice(u);
    if (price && Number.isFinite(price) && price > 0) rows.push({ u, price, id:publicListingId(u.id) });
  }
  rows.sort((a,b)=>a.price-b.price);
  prices.set(units,rows);
  return rows;
}

export function comparison(units: readonly CanonicalUnit[], slug: string, params: URLSearchParams) {
  const guide = guides.find(g=>g.slug===slug);
  if (slug && !guide) return null;
  const needle = (params.get("q") || "").trim().slice(0,70).toLowerCase();
  const ids = [...new Set(params.getAll("id"))].slice(0,4);
  const rows = sortedPrices(units).filter(({u,price}) => {
    if (guide?.type && u.rvType!==guide.type) return false;
    if (guide?.wa && !["WA","WASHINGTON"].includes((u.dealer.state || "").toUpperCase())) return false;
    if (guide?.city && u.dealer.city?.trim().toLowerCase()!==guide.city.toLowerCase()) return false;
    if (guide?.used && u.condition!=="used") return false;
    if (needle && ![u.title,u.dealer.city,u.dealer.state].join(" ").toLowerCase().includes(needle)) return false;
    return !guide?.max || price < guide.max;
  });
  const title = guide?.title || "Compare RVs for sale";
  const picked = rows.filter(r=>ids.includes(r.id)).slice(0,4);
  const base = "/compare-rvs"+(slug?"/"+slug:"");
  const noindex = params.has("q") || params.has("id") || params.has("page") || rows.length<3;
  const view = (r:Row) => '<a href="'+esc(listingCanonicalUrl(r.u.id))+'">'+esc(r.u.title)+'</a>';
  const city = (r:Row) => esc([r.u.dealer.city,r.u.dealer.state].filter(Boolean).join(", ") || "Location unavailable");
  const field = (name:string, value:(r:Row)=>string) => '<tr><th scope="row">'+name+'</th>'+picked.map(r=>'<td>'+value(r)+'</td>').join("")+'</tr>';
  const matrix = picked.length<2 ? "" : '<section class="panel" style="overflow:auto"><h2>Side by side</h2><table><tbody>'+
    field("RV",view)+field("Asking price",r=>money(r.price))+field("Dealer",r=>esc(r.u.dealer.name))+field("Location",city)+
    field("Length (ft)",r=>esc(r.u.lengthFt?.value ?? "—"))+
    field("Sleeps",r=>esc(r.u.sleeps?.value ?? "—"))+field("Dry weight (lb)",r=>esc(r.u.dryWeightLbs?.value ?? "—"))+
    field("GVWR (lb)",r=>esc(r.u.gvwrLbs?.value ?? "—"))+'</tbody></table><p>Missing specifications appear as —. Open an RV to see details and contact the dealer.</p></section>';
  const page = Math.min(Math.max(1,Math.floor(Number(params.get("page"))||1)),Math.max(1,Math.ceil(rows.length/24)));
  const pagination = (n:number) => base+"?page="+n+"&amp;q="+encodeURIComponent(needle);
  const cards = rows.slice((page-1)*24,page*24).map(r=>{
    const photo = r.u.images?.[0] || "";
    return '<article>'+(/^https:\/\//i.test(photo)?'<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(photo)+'" alt="">':"")+
      '<h3>'+view(r)+'</h3><strong>'+money(r.price)+'</strong> · '+city(r)+'<br>'+esc(r.u.dealer.name)+
      '<label><input type="checkbox" name="id" value="'+esc(r.id)+'" '+(ids.includes(r.id)?"checked":"")+'> Compare this RV</label>'+
      '<a href="'+esc(listingCanonicalUrl(r.u.id))+'">View RV and check availability</a></article>';
  }).join("");
  const links = guides.map(g=>'<li><a href="/compare-rvs/'+g.slug+'">'+esc(g.title)+'</a></li>').join("");
  const report = !slug && !needle ? '<details class="panel" open><summary>Market Pulse · asking prices by RV type</summary><ul>'+categories.map(([type,label])=>{
    const group = rows.filter(r=>r.u.rvType===type);
    return '<li>'+label+' · '+group.length+' listings · '+(group.length>=3?median(group)+" median":"too few to report")+'</li>';
  }).join("")+'</ul></details>' : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(title)} | MatchRV</title><link rel="canonical" href="https://matchrv.com${base}">
  ${noindex?'<meta name="robots" content="noindex,follow">':""}<style>${style}</style></head><body>
  <nav><a href="/">MatchRV</a><a href="/compare-rvs">All RVs</a><a href="#guides">Browse by budget or city</a></nav>
  <h1>${esc(title)}</h1><p>${rows.length.toLocaleString("en-US")} priced listings ${rows.length>=3?" · Median asking price "+median(rows):""}</p>
  <p>Based on current screened dealer listings with usable asking prices, before taxes and fees. These are asking prices, not sales. Confirm price and availability with the dealer.</p>
  <form action="${base}"><input aria-label="Model or location" name="q" placeholder="Model, city or state" value="${esc(needle)}"> <button>Filter</button></form>
  ${params.getAll("id").length>4?"<p>Showing the first four selections.</p>":""}
  ${ids.length && picked.length<2?"<p>Select at least two available RVs on this page.</p>":""}${matrix}
  ${report}
  ${rows.length?`<form action="${base}"><input type="hidden" name="q" value="${esc(needle)}"><input type="hidden" name="page" value="${page}">
  <p>Choose 2–4 RVs on this page. No account needed.</p><button>Compare selected RVs</button><div class="grid">${cards}</div>
  <button>Compare selected RVs</button></form><nav>${page>1?'<a href="'+pagination(page-1)+'">Previous</a>':""}Page ${page} of ${Math.ceil(rows.length/24)}${page*24<rows.length?'<a href="'+pagination(page+1)+'">Next</a>':""}</nav>`:"<p>No current priced matches. Try another location or budget below.</p>"}
  <h2 id="guides">Browse comparisons</h2><ul>${links}</ul>${entryScript}</body></html>`;
}
