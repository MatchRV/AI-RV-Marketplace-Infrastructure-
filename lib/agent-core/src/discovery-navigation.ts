/** The server landing page, state directory and React shopper share these links. */
export const discoveryLinks = [
  ["/", "Discover"], ["/tow-guide", "Tow Fit"], ["/outfitter", "Ask AI"],
] as const;
export const moreLinks = [
  ["/shop", "Shop grid"], ["/swipe", "Swipe"], ["/compare", "Compare"], ["/rvs", "By State"],
  ["/saved", "Saved"], ["/messages", "Inquiries"], ["/searches", "Saved searches"],
  ["/luxury", "Luxury coaches"], ["/guides", "Guides"], ["/account", "Account"],
] as const;
export const discoveryCss = `
header.mrv-nav{position:relative;z-index:40;background:#fff;color:#102d47;border-bottom:1px solid #dce5ec;padding:0;font:600 15px/1.25 system-ui,sans-serif}
.mrv-nav>div{display:flex;align-items:center;gap:clamp(14px,3vw,36px);max-width:1120px;margin:auto;padding:0 18px;min-height:68px;box-sizing:border-box}
.mrv-nav a,.mrv-nav summary,.mrv-nav button{display:flex;align-items:center;color:#15334b;min-height:44px;font:inherit;text-decoration:none;cursor:pointer;white-space:nowrap}
.mrv-nav a:hover,.mrv-nav summary:hover,.mrv-nav a[aria-current=page]{color:#006d69}
.mrv-nav a:first-child{margin-right:auto}
.mrv-nav img{display:block;width:132px;height:auto;object-fit:contain}
.mrv-nav details{position:relative;padding:0;border:0}
.mrv-nav summary{list-style:none}
.mrv-nav summary::-webkit-details-marker{display:none}
.mrv-nav summary:after{content:"";width:6px;height:6px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg);margin:-4px 2px 0 7px}
.mrv-nav details>div{position:absolute;top:100%;right:0;padding:8px 18px;background:white;box-shadow:0 12px 34px #0c294622;border:1px solid #dae5ed;min-width:180px;border-radius:14px;max-height:70vh;overflow:auto}
@media(max-width:540px){.mrv-nav>div{gap:clamp(9px,3vw,16px);padding:0 12px;min-height:58px}.mrv-nav img{width:84px}header.mrv-nav{font-size:13px}}
@media(max-width:360px){.mrv-nav>div{padding:0 8px;gap:8px}.mrv-nav img{width:65px}header.mrv-nav{font-size:12px}}
`;
export function discoveryHeader() {
  const link = ([href, label]: readonly [string, string]) => `<a href="${href}">${label}</a>`;
  return `<style>${discoveryCss}</style><header class="mrv-nav"><div role="navigation" aria-label="Shoppers"><a href="/" aria-label="MatchRV home"><img src="/matchrv-logo-wordmark.png" width="931" height="284" alt="MatchRV"></a>${discoveryLinks.map(link).join("")}<details><summary>More</summary><div>${moreLinks.map(link).join("")}<a href="/sign-in">Sign in</a></div></details></div></header>`;
}
