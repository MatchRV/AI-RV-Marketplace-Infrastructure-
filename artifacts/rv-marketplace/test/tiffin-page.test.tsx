import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router as WouterRouter } from "wouter";
import { AuthProvider } from "@/contexts/auth-context";
import { Tiffin } from "@/pages/tiffin";
import { catalogQueryString, parseShopSearch } from "@/lib/shop-state";

describe("Tiffin Ritual page", () => {
  it("renders swipe and grid with Tiffin-only filters and MatchRV branding", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <HelmetProvider>
          <AuthProvider>
            <WouterRouter ssrPath="/tiffin">
              <Tiffin />
            </WouterRouter>
          </AuthProvider>
        </HelmetProvider>
      </QueryClientProvider>,
    );
    expect(html).toContain("Tiffin motorhomes");
    expect(html).toContain("dealer listings");
    expect(html).toContain("not sponsored or endorsed by Tiffin");
    expect(html).toContain('data-testid="shop-explorer"');
    expect(html).toContain('data-testid="view-grid"');
    expect(html).toContain('data-testid="view-swipe"');
    expect(html).toContain('data-testid="filter-series"');
    expect(html).toContain('data-testid="filter-condition"');
    expect(html).toContain('data-testid="tiffin-live-count"');
    expect(html).toContain("MatchRV");
    expect(html).toContain("mrv-app-glow");
    expect(html).toContain("font-app-display");
    expect(html).toContain("bg-[#040B12]");
    expect(html).not.toMatch(/Discount RV/i);
    expect(html).not.toContain("129,000");
    expect(html).not.toMatch(/tiffin logo/i);
    expect(html).not.toContain("Instrument Serif");
    expect(html).not.toContain("#F3EEE4");
    expect(html).not.toContain("#1C2B22");
    expect(html).not.toContain("tiffin-og");
    expect(html).toContain('href="/tiffin?view=swipe"');
  });

  it("sends locked Tiffin make, series, and year on the catalog query", () => {
    const state = parseShopSearch("?view=swipe&series=Phaeton&year_min=2018&condition=used", "grid");
    const qs = catalogQueryString({ ...state, make: "Tiffin" }, 0, 24);
    expect(qs).toContain("make=Tiffin");
    expect(qs).toContain("model=Phaeton");
    expect(qs).toContain("year_min=2018");
    expect(qs).toContain("condition=used");
  });
});
