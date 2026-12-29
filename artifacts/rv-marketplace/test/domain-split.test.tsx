import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../src/contexts/auth-context";
import { Home } from "../src/pages/home";
import { Shop } from "../src/pages/shop";
import { DealerHome } from "../src/pages/dealer-home";
import { migrationTarget, setPrerenderSite } from "../src/lib/site-host";

function render(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <HelmetProvider>
          <Router hook={() => ["/", () => {}]}>{node}</Router>
        </HelmetProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("consumer and dealer host routing", () => {
  it("matches the server redirect rules for production hostnames", () => {
    expect(migrationTarget("matchrv.com", "/book", "?when=today")).toBe("https://dealer.matchrv.com/book?when=today");
    expect(migrationTarget("dealer.matchrv.com", "/listing/abc", "")).toBe("https://matchrv.com/listing/abc");
    expect(migrationTarget("matchrv.com", "/mcp", "")).toBeNull();
    expect(migrationTarget("dealer.matchrv.com", "/api/out", "?unit=1")).toBeNull();
    expect(migrationTarget("localhost", "/lotai", "")).toBeNull();
    expect(migrationTarget("dealer.matchrv.com", "/dealers", "")).toBeNull();
    expect(migrationTarget("matchrv.com", "/dealers", "")).toBe("https://dealer.matchrv.com/dealers");
    expect(migrationTarget("dealer.matchrv.local", "/", "")).toBeNull();
  });

  it("renders the guest inventory grid and search on the shopper homepage with a footer dealer link", () => {
    setPrerenderSite("consumer");
    try {
      const html = render(<Home />);
      expect(html).toContain('aria-label="Search RVs or ask a question"');
      expect(html).toContain('data-testid="shop-grid-view"');
      expect(html).toContain('data-testid="filter-price-max"');
      expect(html).toContain('data-testid="catalog-count"');
      expect(html).not.toContain("Interactive Sneak Peek");
      expect(html).not.toContain("Sign In to View Matches");
      expect(html).toContain("https://matchrv.com/");
      expect(html).toContain("https://dealer.matchrv.com/");
      expect(html).toContain('href="/rvs"');
      expect(html).not.toContain("Get my free snapshot");
      expect(html).not.toContain("129,000");
      expect(html).not.toContain("$599");
      expect(html).not.toContain("$1,499");
    } finally {
      setPrerenderSite(null);
    }
  });

  it("keeps dealer.matchrv.com purely dealer-focused with only a subtle footer shopper link", () => {
    setPrerenderSite("dealer");
    try {
      const html = render(<DealerHome />);
      expect(html).toContain("AI visibility for RV dealerships");
      expect(html).toContain("Dealer Resources");
      expect(html).not.toContain("Shopping for an RV?");
      expect(html).not.toContain(">Shop RVs<");
      expect(html).toContain("Shopper site");
      expect(html).toContain("https://matchrv.com/");
    } finally {
      setPrerenderSite(null);
    }
  });

  it("keeps /shop on shopping, not dealer-infrastructure marketing", () => {
    const html = render(<Shop />);
    expect(html).toContain('data-testid="view-swipe"');
    expect(html).toContain('href="/swipe"');
    expect(html).toContain('href="/rvs"');
    expect(html).toContain('value="travel_trailer"');
    expect(html).not.toContain("inventory infrastructure");
    expect(html).not.toContain("129,000");
    expect(html).not.toMatch(/tinder|dating/i);
  });
});
