# MatchRV Luxury launch: Tiffin and Newmar

The primary combined shopping URL is **https://matchrv.com/luxury**.
Keep **https://tiffin.matchrv.com/** as its own working storefront.
The comparison guide remains on the existing Tiffin host. No new separate inventory or authentication system is required.

## Stage and verify first

Use the existing release process on matchrv-core (see GO-LIVE.md and go-live.sh).
Do not switch to an untested release, and do not use the repository's old wholesale Caddy install command:
the checked-in Caddyfile may not include the deployed Tiffin vhost. Preserve the live config.

1. Run workspace validation (`pnpm test`, `pnpm build:web`, `pnpm build:api`). Stage the approved merge SHA and run the existing smoke check.
2. On the staging port, verify the combined page and its filtered variants render, the comparison route returns the five comparison sections, and the catalog returns only the appropriate make(s). For example:

   ```sh
   curl -fsS -H 'Host: matchrv.com' http://127.0.0.1:10002/luxury
   curl -fsS -H 'Host: matchrv.com' 'http://127.0.0.1:10002/api/swipe/catalog?make=Tiffin%2CNewmar&limit=25'
   curl -fsS -H 'Host: matchrv.com' 'http://127.0.0.1:10002/api/swipe/catalog?make=Tiffin&limit=25'
   curl -fsS -H 'Host: matchrv.com' 'http://127.0.0.1:10002/api/swipe/catalog?make=Newmar&limit=25'
   curl -fsS -H 'Host: tiffin.matchrv.com' http://127.0.0.1:10002/compare/tiffin-vs-newmar
   ```

3. Inspect both brand counts, photo cards, brand filtering, grid/swipe consistency, and the four-unit compare cart. Exercise the existing inquiry flow in a non-delivering test context; do not generate a fake buyer lead to a dealer. Verify the coach-search form fails closed for empty submissions and retains the customer's consent. Verify the existing Tiffin, buyer, dealer, and MCP surfaces.
4. Only when stage passes, switch with the existing go-live script. Confirm canonical metadata, sitemap, llms.txt, and the same checks over public HTTPS. Roll back using go-live.sh rollback if a critical test fails.

## Optional vanity names (after stage validation, before public launch)

Add only new records at the current authoritative DNS provider (do not edit existing apex, dealer, Tiffin, email or verification records):

| Name | Type | Target |
| --- | --- | --- |
| luxury | CNAME | matchrv.com. |
| newmar | CNAME | matchrv.com. |

These are aliases to the existing service, not new hosting. Verify they do not already exist with different targets and that the apex points to the current MatchRV origin. The current public page uses the apex as canonical, so the aliases should redirect to it.

Add the following **additive** blocks to the *live* Caddy configuration, after confirming no existing matching Caddy sites. Keep the Tiffin vhost, all security rules, admin restrictions, and the existing upstream imports. Back up the live Caddyfile; use `caddy validate --config /etc/caddy/Caddyfile` and reload, not restart. Allow Caddy to provision TLS after DNS resolves. Do not replace the live config with the historical file in this repository.

```caddy
luxury.matchrv.com {
    @root path /
    redir @root https://matchrv.com/luxury?{http.request.uri.query} 302
    redir https://matchrv.com{uri} 302
}
newmar.matchrv.com {
    @root path /
    redir @root https://matchrv.com/luxury?make=Newmar&{http.request.uri.query} 302
    redir https://matchrv.com{uri} 302
}
```

Verify with HTTPS requests, including query preservation. Change temporary redirects to permanent only after testing. If anything fails, restore the saved live Caddyfile, validate/reload, and remove only the newly created alias records. Never change the working Tiffin hostname or its certificate.
