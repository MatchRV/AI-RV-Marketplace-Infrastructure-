export const allegroHD = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>2027 Tiffin Allegro HD 32 UD | Specs & pricing updates | MatchRV Luxury</title>
<link rel="canonical" href="https://luxury.matchrv.com/tiffin/allegro-hd-32-ud">
<meta name="description" content="Explore Tiffin’s F-600 4×4 motorhome ahead of its Tampa debut. Request pricing, local availability or buying help from MatchRV.">
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1180px;padding:0 5%;background:radial-gradient(ellipse at top left,#22423e,#09191b 65%);color:ivory;font:17px/1.5 system-ui}header,footer{padding:24px 0;border-bottom:1px solid #ffffff38}a,small{color:#e6c795}header a{text-decoration:none;letter-spacing:3px}main{display:grid;grid-template-columns:1.2fr 1fr;gap:6%;padding:6vh 0}h1,h2{font:normal clamp(42px,6vw,80px)/1 Georgia;margin:18px 0}h2{font-size:32px}small{letter-spacing:2px;font-size:12px}aside{background:#faf6ed;color:#102726;border-radius:14px;padding:clamp(18px,3vw,36px);align-self:start}label{display:block;margin:14px 0;font-size:15px}input,select,button{font:inherit;font-size:16px;padding:12px;width:100%;border:1px solid #788985;border-radius:6px;background:white;color:inherit}input[type=checkbox]{width:20px;height:20px;vertical-align:middle}button{background:#16433b;color:white;cursor:pointer}button:disabled{opacity:.6}dl{display:grid;grid-template-columns:auto 1fr;font-size:16px}dt,dd{padding:12px 0;border-top:1px solid #ffffff38}dd{text-align:right;margin-left:14px}dt{color:#e6c795}footer{font-size:14px} @media(max-width:800px){main{display:flex;flex-direction:column;gap:20px}article{display:contents}section{order:2}main{padding-top:24px}}
</style>
<header><a href="/">MatchRV · LUXURY</a></header>
<main><article><div><small>TAMPA DEBUT &nbsp; / &nbsp; 2027 MODEL</small>
<h1>Tiffin Allegro<br>HD 32 UD</h1>
<p>Ford F-600 4×4 · 330 hp · 6.7L Power Stroke V8 diesel</p>
<p>Tiffin plans to debut the 32 UD at the Florida RV SuperShow. Its announcement didn’t include a price. Local stock and arrival dates are unconfirmed.</p></div>
<section><h2>Inside the 32 UD</h2>
<dl><dt>Living space</dt><dd>Two slide-outs</dd><dt>Ceiling</dt><dd>84 inches</dd><dt>Interior</dt><dd>Theater seating and handcrafted cabinetry</dd><dt>Solar</dt><dd>600 watts</dd><dt>Fresh water</dt><dd>85 gallons</dd><dt>Connectivity</dt><dd>Starlink prep</dd></dl>
<p>Source · Tiffin Motorhomes’ 2027 Allegro HD announcement</p><a href="/">Explore MatchRV Luxury</a></section></article>
<aside><h2>What would you like to know?</h2>
<form method="post" id="request">
<label>How can we help?<select name="intent"><option value="price">Email me when pricing is available</option><option value="local">Check availability near me</option><option value="buy">Help me buy a 32 UD</option></select></label>
<label>Name<input required name="name" maxlength="100" autocomplete="name"></label>
<label>Email<input required type="email" name="email" autocomplete="email" maxlength="200"></label>
<label>ZIP code<input required name="zip" inputmode="numeric" autocomplete="postal-code" pattern="[0-9]{5}" maxlength="5"></label>
<label>Purchase timeline<select name="timeline"><option>Exploring</option><option>Within 90 days</option><option>3–6 months</option><option>6+ months</option></select></label>
<label>Trade-in<select name="trade"><option>Undecided</option><option>Yes</option><option>No</option></select></label>
<label><input type="checkbox" required name="consent"> I agree to receive email from MatchRV about this Allegro HD request. I can opt out by replying.</label>
<button disabled>Send request</button><noscript>Please enable JavaScript to submit.</noscript></form>
<p role="status"></p></aside></main>
<footer>MatchRV is an independent shopping service. Your request is free and does not reserve a coach. · <a href="https://matchrv.com/privacy">Privacy</a></footer>
<script>
const f=document.querySelector('form'),btn=f.querySelector('button'),statusBox=document.querySelector('[role=status]');
const q=new URLSearchParams(location.search), ref=document.referrer?new URL(document.referrer).hostname:'';
const source=['facebook','instagram','google','bing','chatgpt','youtube','newsletter'].find(x=>x===q.get('utm_source')) || ['facebook','instagram','google','bing','chatgpt','youtube'].find(x=>ref===x+'.com'||ref.endsWith('.'+x+'.com'))||'direct';
const medium=['email','organic','social','referral','cpc','video'].find(x=>x===q.get('utm_medium'))||'';
const post=(path,data)=>fetch('/api/luxury/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),keepalive:true});
function track(event){
 if(navigator.globalPrivacyControl||navigator.doNotTrack==='1')return;
 post('hd-events',{event,source,medium,intent:f.elements.intent.value}).catch(()=>{});
}
track('view');btn.disabled=false;
f.addEventListener('input',()=>track('start'),{once:true});
f.addEventListener('invalid',()=>track('invalid'),{capture:true,once:true});
f.elements.intent.onchange=()=>track('intent');
f.onsubmit=async e=>{
 e.preventDefault();if(btn.disabled)return;
 btn.disabled=true;track('submit');statusBox.textContent='Saving…';
 const d=Object.fromEntries(new FormData(f));
 try{
 const r=await post('requests/allegro-hd',{...d,consent:f.elements.consent.checked,make:'Tiffin',model:'Allegro HD 32 UD',year:2027,region:d.zip,utm_source:source,utm_medium:medium,utm_campaign:'allegro_hd_tampa'});
 if(!r.ok||!/^lx_[a-f0-9]{32}$/.test((await r.json()).id))throw Error();
 f.hidden=true;statusBox.textContent='Request saved. MatchRV will use your email for this request.';track('receipt');
 }catch{btn.disabled=false;statusBox.textContent='We couldn’t confirm your request. Check your details and try again.';track('error')}
};
</script></html>`;
