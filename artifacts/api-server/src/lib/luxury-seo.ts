import { escapeHtml } from "./listing-seo";

export const LUXURY_TITLE = "Tiffin & Newmar motorhomes for sale | MatchRV";
export const LUXURY_DESCRIPTION = "Shop Tiffin and Newmar motorhomes side by side. Browse live dealer inventory, compare model years and floorplans, and request help finding your next coach. Independent MatchRV shopping experience.";
export const LUXURY_CANONICAL = "https://matchrv.com/luxury";
const IMAGE = "https://matchrv.com/home-assets/hero-night.webp";

export function renderLuxuryPage(html: string): string {
  const title = escapeHtml(LUXURY_TITLE);
  const description = escapeHtml(LUXURY_DESCRIPTION);
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<link rel="canonical" href="${LUXURY_CANONICAL}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="MatchRV">',
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${LUXURY_CANONICAL}">`,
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
    .replace(/<div id="root"><\/div>/i, '<div id="root"><main><h1>Tiffin &amp; Newmar motorhomes for sale</h1><p>Compare both brands, explore current dealer inventory and find your next coach. MatchRV is independent and not affiliated with either manufacturer.</p><nav><a href="/luxury?make=Tiffin">Shop Tiffin</a> · <a href="/luxury?make=Newmar">Shop Newmar</a> · <a href="/luxury?view=swipe">Swipe both brands</a> · <a href="https://tiffin.matchrv.com/compare/tiffin-vs-newmar">Read the model-year comparison</a></nav></main></div>');
}
