import { escapeHtml } from "./listing-seo";

export const LUXURY_TITLE = "Luxury motorcoaches for sale & personal search | MatchRV";
export const LUXURY_DESCRIPTION = "Shop Tiffin, Newmar and Foretravel motorhomes. Request a personal search for Newell, Entegra, American Coach and Prevost conversions including Marathon, Liberty and LOKI Coach.";
export const LUXURY_CANONICAL = "https://luxury.matchrv.com/";
const IMAGE = "https://matchrv.com/home-assets/hero-night.webp";

export function renderLuxuryPage(html: string, surface: "apex" | "luxury" | "newmar" = "apex"): string {
  const newmar = surface === "newmar";
  const canonical = newmar ? "https://newmar.matchrv.com/" : LUXURY_CANONICAL;
  const path = surface === "apex" ? "/luxury" : "/";
  const title = escapeHtml(newmar ? "Newmar motorhomes for sale | MatchRV Luxury" : LUXURY_TITLE);
  const description = escapeHtml(newmar ? "Explore new and pre-owned Newmar motorhomes from live dealer listings. Compare floorplans, model years and request a personal coach search on independent MatchRV." : LUXURY_DESCRIPTION);
  const root = `<div id="root"><main><h1>${newmar ? "Newmar motorhomes for sale" : "Luxury motorhomes for sale — Tiffin, Newmar &amp; Foretravel"}</h1><p>Explore current dealer inventory and find your next coach. MatchRV is independent and not affiliated with these manufacturers.</p><nav>${newmar ? "" : `<a href="${path}?make=Tiffin">Shop Tiffin</a> · `}<a href="${path}?make=Newmar">Shop Newmar</a> · ${newmar ? "" : `<a href="${path}?make=Foretravel">Shop Foretravel</a> · `}<a href="${path}?view=swipe">Swipe coaches</a> · <a href="https://tiffin.matchrv.com/compare/tiffin-vs-newmar">Read the Tiffin vs. Newmar model-year comparison</a></nav>${newmar ? "" : `<section><h2>Flagship collections</h2><p>Tiffin Zephyr, Allegro Bus and Phaeton; Newmar King Aire, Essex, London Aire, Mountain Aire and New Aire; Foretravel REALM and Presidential.</p><h2>Specialty motorcoach searches</h2><p>Request help finding a Newell, Entegra Coach (Cornerstone Reserve, Cornerstone, Anthem, Aspire, Reatta XL, Reatta), American Coach (American Eagle, American Dream), or a completed Prevost conversion. These are personal-search options, not a claim of current availability.</p><h3>Prevost conversion builders</h3><p>Marathon Coach, Liberty Coach, Millennium Luxury Coaches, LOKI Coach, Featherlite Coaches and Emerald Luxury Coaches. Distinguish the conversion builder and conversion year from the Prevost chassis. Consult <a href="https://prevostcar.com/motorhome/converter-partners">Prevost’s converter directory</a>.</p></section>`}</main></div>`;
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

