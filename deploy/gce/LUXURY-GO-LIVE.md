# MatchRV Luxury native storefront launch

- Flagship: https://luxury.matchrv.com/ (Tiffin and Newmar)
- Dedicated Newmar storefront: https://newmar.matchrv.com/ (Newmar only)
- Existing Tiffin experience: https://tiffin.matchrv.com/ (unchanged)
- Compatibility route: https://matchrv.com/luxury (canonical is the flagship)

Both new subdomains serve the app directly on their own origin, not an apex redirect. CNAMEs to matchrv.com are necessary but not sufficient: Caddy must also accept both hosts and issue TLS certificates. Preserve all existing DNS, Caddy, authentication, data and dealer inquiry settings.

## Release checklist

1. Use the approved merge SHA **on the active Tiffin release branch**, not an older default branch. Run the workspace test/build jobs. Upload the exact source archive to the current release staging path described in GO-LIVE.md; avoid replacing existing live files.
2. On matchrv-core, use that release's go-live.sh with root privileges. Example, with the actual approved SHA in `SHA` and the exact release script available in the operator's source checkout:

   ```sh
   sudo bash deploy/gce/go-live.sh stage "$SHA"
   sudo bash deploy/gce/go-live.sh smoke "$SHA"
   sudo bash deploy/gce/go-live.sh switch "$SHA"
   sudo bash /opt/matchrv/current/deploy/gce/luxury-caddy.sh apply
   sudo bash /opt/matchrv/current/deploy/gce/luxury-caddy.sh verify
   ```

   Do not bypass a failed smoke or switch check. If switch fails, run the go-live.sh rollback. The Caddy helper backs up and adds only the missing new native vhosts, validates, reloads, and checks HTTPS. If it detects pre-existing aliases/imports, review rather than overwrite them. Do not use the legacy wholesale Caddy install command.
3. Verify in a public browser: each page stays on its own hostname; inventory counts and actual pictures load; Newmar never includes Tiffin units; combined search and brand filtering work; model filter, grid, swipe, guests' compare cart, listing details and inquiries work. Confirm quick-search URL, query persistence, and responsive layout at phone and desktop widths. Check the personal-search form accepts a consented request and surfaces success only after a saved response. Test valid submissions only in a non-delivering environment; do not send fake leads to a real dealer.
4. Verify the existing Tiffin comparison, apex, dealer and MCP surfaces remain healthy. Confirm native sitemap, canonicals and robots, and inspect Caddy and MatchRV logs.
5. Monitor qualified site-form requests and dealer inquiries by source, real human visitors, inventory engagement and request-to-contact conversion. Do not count automated traffic as buyer demand. Use actual attribution to decide which model comparisons and inventory collections should be expanded next.

Rollback the application using `go-live.sh rollback`; roll back the new Caddy hosts using `luxury-caddy.sh rollback` only if no subsequent Caddy edits have been made. Leave DNS for the existing company, dealer, Tiffin and email services unchanged.
