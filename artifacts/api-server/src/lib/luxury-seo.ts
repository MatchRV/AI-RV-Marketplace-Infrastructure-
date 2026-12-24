import { escapeHtml } from "./listing-seo";

export const LUXURY_TITLE = "Luxury motorcoaches for sale & personal search | MatchRV";
export const LUXURY_DESCRIPTION = "Shop verified Class A diesel pushers and completed luxury bus conversions: Tiffin, Newmar, Foretravel, Entegra Coach, American Coach, Newell Coach, and Prevost conversions including Marathon, Liberty, Millennium, Featherlite, Emerald and LOKI Coach.";
export const LUXURY_CANONICAL = "https://luxury.matchrv.com/";
const IMAGE = "https://matchrv.com/home-assets/hero-night.webp";

export function renderLuxuryPage(html: string, surface: "apex" | "luxury" | "newmar" = "apex"): string {
  const newmar = surface === "newmar";
  const canonical = newmar ? "https://newmar.matchrv.com/" : LUXURY_CANONICAL;
  const path = surface === "apex" ? "/luxury" : "/";
  const title = escapeHtml(newmar ? "Newmar motorhomes for sale | MatchRV Luxury" : LUXURY_TITLE);
  const description = escapeHtml(newmar ? "Explore new and pre-owned Newmar motorhomes from live dealer listings. Compare floorplans, model years and request a personal coach search on independent MatchRV." : LUXURY_DESCRIPTION);
  const root = `<div id="root"><main><h1>${newmar ? "Newmar motorhomes for sale" : "Luxury motorcoaches &amp; Class A diesel motorhomes for sale"}</h1><p>Explore verified Class A diesel pushers and completed luxury bus conversions. MatchRV is independent and not affiliated with these manufacturers.</p><nav>${newmar ? "" : `<a href="${path}?make=Tiffin">Shop Tiffin</a> · `}<a href="${path}?make=Newmar">Shop Newmar</a> · ${newmar ? "" : `<a href="${path}?make=Foretravel">Shop Foretravel</a> · <a href="${path}?make=Entegra%20Coach">Shop Entegra Coach</a> · <a href="${path}?make=American%20Coach">Shop American Coach</a> · <a href="/loki">LOKI Coach collection</a> · `}<a href="${path}?view=swipe">Swipe coaches</a> · <a href="https://tiffin.matchrv.com/compare/tiffin-vs-newmar">Read the Tiffin vs. Newmar model-year comparison</a></nav>${newmar ? "" : `<section><nav><a href="/factory-order">Factory order concierge</a> · <a href="/private-collection">Private Collection</a> · <a href="/seller-application">Sell your coach</a> · <a href="/luxury-registry">Luxury Registry</a> · <a href="/loki">LOKI Coach</a></nav><h2>Flagship collections</h2><p>Tiffin Zephyr, Allegro Bus and Phaeton; Newmar King Aire, Essex, London Aire, Mountain Aire and New Aire; Foretravel REALM and Presidential; Entegra Coach (Cornerstone Reserve, Cornerstone, Anthem, Aspire, Reatta XL, Reatta); American Coach (American Eagle, American Dream, American Heritage); Newell Coach; and verified historical diesel pushers.</p><h2>Specialty motorcoach searches</h2><p>Request help finding a Newell, Entegra Coach (Cornerstone Reserve, Cornerstone, Anthem, Aspire, Reatta XL, Reatta), American Coach (American Eagle, American Dream), or a completed Prevost conversion. Personal-search options are not a claim of current availability.</p><h3>Prevost conversion builders</h3><p>Marathon Coach, Liberty Coach, Millennium Luxury Coaches, LOKI Coach, Featherlite Coaches and Emerald Luxury Coaches. Distinguish the conversion builder and conversion year from the Prevost chassis. Consult <a href="https://prevostcar.com/motorhome/converter-partners">Prevost’s converter directory</a>.</p></section>`}</main></div>`;
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<link rel="canonical" href="${canonical}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="MatchRV">',
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${canonical}">`,
    `<meta property="og:image" content="${IMAGE}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${description}">`,
    `<meta name="twitter:image" content="${IMAGE}">`,
  ].join("\n");
  return html
    .replace(/<title>[^<]*<\/title>/gi, "")
    .replace(/<meta\s+(?:name="description"|property="og:(?:type|site_name|title|description|url|image)"|name="twitter:(?:card|title|description|image)")[^>]*>/gi,"")
    .replace(/<link\s+rel="canonical"[^>]*>/gi,"")
    .replace(/<\/head>/i, `${tags}\n</head>`)
    .replace(/<div id="root"><\/div>/i, root);
}


export const LUXURY_SERVICE_PAGES: Record<string, [string,string]> = {
  "/factory-order": ["Factory Order Concierge", "Plan a custom motorcoach, define your preferences and request an independent introduction to the appropriate factory or authorized dealer. No orders or deposits are placed here."],
  "/private-collection": ["Private Collection", "Explore independently reviewed private seller submissions. Availability and asking prices require reconfirmation. No listings are published before approval."],
  "/seller-application": ["Sell your luxury coach", "Apply to have your coach considered for the curated Private Collection. Publication is subject to review and owner permission."],
  "/luxury-registry": ["Luxury Registry", "Tell us what coach you are seeking and request opt-in matching alerts. Enrollment requires mailbox-owner confirmation before alerts; withdraw at any time."],
  "/loki": ["LOKI Coach Prevost Collection", "Explore verified available LOKI Coach Prevost H3-45 VIP motorcoach conversions by slide configuration (double, triple, quad), request a custom build brief, or join the Luxury Registry. LOKI Expedition and Basecamp truck campers are excluded."],
};
export function renderLuxuryServicePage(html: string, path: string): string {
  const [title, description] = LUXURY_SERVICE_PAGES[path]!;
  const canonical = "https://luxury.matchrv.com" + path;
  const t = escapeHtml(title + " | MatchRV Luxury"), d = escapeHtml(description);
  return html.replace(/<title>[^<]*<\/title>/gi,"")
    .replace(/<meta\s+(?:name="description"|property="og:[^"]+"|name="twitter:[^"]+")[^>]*>/gi,"")
    .replace(/<link\s+rel="canonical"[^>]*>/gi,"")
    .replace(/<\/head>/i,'<title>'+t+'</title><meta name="description" content="'+d+'"><link rel="canonical" href="'+canonical+'"></head>')
    .replace(/<div id="root"><\/div>/i,'<div id="root"><main><nav><a href="https://luxury.matchrv.com/">MatchRV Luxury</a></nav><h1>'+escapeHtml(title)+'</h1><p>'+d+'</p><p>MatchRV is independent; no manufacturer endorsement or availability guarantee.</p><a href="https://matchrv.com/privacy">Privacy</a></main></div>');
}
