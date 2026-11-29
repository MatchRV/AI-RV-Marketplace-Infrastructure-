# P2 — Category and Location Landing Pages

Implemented on `matchrv.com` alongside the app-inspired consumer redesign:

1. **Prerendered canonical RV type pages:** `/rvs-for-sale`, `/travel-trailers-for-sale`, `/fifth-wheels-for-sale`, `/class-a-rvs-for-sale`, `/class-b-rvs-for-sale`, `/class-c-rvs-for-sale`, and `/toy-haulers-for-sale` are now prerendered, included in `https://matchrv.com/sitemaps/core.xml`, hydrated with live inventory counts (`withLiveInventory`), and emit `CollectionPage`, `BreadcrumbList`, and `FAQPage` JSON-LD.
2. **National state & location directory (`/rvs` and `/rvs.md`):** Server-rendered standalone HTML (and Markdown for AI crawlers) listing only active US states and state × type hubs that satisfy `MIN_HUB_UNITS`, eliminating dead state guesses. Included at the top of `https://matchrv.com/sitemaps/hubs.xml`.
3. **Verified internal hub links (`/api/hubs/summary`):** Category pages and `/shop` pull active state hubs from the live snapshot so internal state links never 404.
4. **Protected contracts untouched:** `/listing/{id}`, `/mcp`, `/mcp/v1`, `/api/*`, `/.well-known/*`, and `/ops/*` remain unchanged.
