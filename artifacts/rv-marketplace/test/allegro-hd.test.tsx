import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HelmetProvider, type HelmetServerState } from "react-helmet-async";
import { Router as WouterRouter } from "wouter";
import { LuxuryAllegroHd } from "@/pages/luxury-allegro-hd";
import {
  ALLEGRO_HD_SPECS,
  validateAllegroHdInterest,
  validateAllegroHdPriceAlert,
} from "@/lib/allegro-hd";
import { LUXURY_SERVICE_PATHS } from "@/lib/site-host";

function renderPage(): { html: string; schemas: Array<Record<string, unknown>> } {
  const helmetContext: { helmet?: HelmetServerState } = {};
  const html = renderToStaticMarkup(
    <HelmetProvider context={helmetContext}>
      <WouterRouter ssrPath="/tiffin/allegro-hd-32-ud">
        <LuxuryAllegroHd />
      </WouterRouter>
    </HelmetProvider>,
  );
  const scriptHtml = `${html}\n${helmetContext.helmet?.script.toString() ?? ""}`;
  const schemas: Array<Record<string, unknown>> = [];
  for (const m of scriptHtml.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'");
    schemas.push(JSON.parse(raw) as Record<string, unknown>);
  }
  return { html, schemas };
}

const decodeHtml = (s: string) =>
  s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

describe("Allegro HD 32 UD Luxury landing page", () => {
  it("renders only verified specs, a price alert, and consent links", () => {
    const { html, schemas } = renderPage();
    const decoded = decodeHtml(html);
    expect(decoded).toContain("2027 Tiffin Allegro HD 32 UD");
    for (const spec of ALLEGRO_HD_SPECS) expect(decoded).toContain(spec.value);
    expect(decoded).toContain("Get a price alert");
    expect(decoded).toContain("https://matchrv.com/privacy");
    expect(decoded).toContain("https://matchrv.com/terms");
    expect(decoded).toMatch(/novalidate/i);
    expect(decoded).toContain("data-ph-no-capture");
    expect(decoded).not.toMatch(/\$[0-9]|MSRP|in stock|available now|asking price/i);
    expect(decoded).not.toContain("Theater seating");
    expect(decoded).not.toContain("Power Stroke");
    const product = schemas.find((schema) => {
      const type = schema["@type"];
      return type === "Product" || (Array.isArray(type) && type.includes("Vehicle"));
    }) ?? schemas.flatMap((schema) => Array.isArray(schema["@graph"]) ? schema["@graph"] as Array<Record<string, unknown>> : []).find((node) => {
      const type = node["@type"];
      return type === "Product" || (Array.isArray(type) && type.includes("Vehicle"));
    });
    expect(product).toBeDefined();
    expect(JSON.stringify(product)).not.toMatch(/offers|"price"/i);
    expect(LUXURY_SERVICE_PATHS).toContain("/tiffin/allegro-hd-32-ud");
  });

  it("requires consent and validates both forms", () => {
    expect(validateAllegroHdPriceAlert({ email: "", consent: false })).toMatchObject({
      email: expect.any(String),
      consent: expect.any(String),
    });
    expect(validateAllegroHdPriceAlert({ email: "not-an-email", consent: true }).email).toBeTruthy();
    expect(validateAllegroHdPriceAlert({ email: "shopper@example.test", consent: true })).toEqual({});
    expect(validateAllegroHdInterest({
      email: "shopper@example.test",
      zip: "3360",
      timeline: "",
      tradeIn: "",
      consent: false,
    })).toMatchObject({
      zip: expect.any(String),
      timeline: expect.any(String),
      tradeIn: expect.any(String),
      consent: expect.any(String),
    });
    expect(validateAllegroHdInterest({
      email: "shopper@example.test",
      zip: "33602-9999",
      timeline: "Within 90 days",
      tradeIn: "yes",
      consent: true,
    }).zip).toBeTruthy();
    expect(validateAllegroHdInterest({
      email: "shopper@example.test",
      zip: "33602",
      timeline: "Within 90 days",
      tradeIn: "no",
      consent: true,
    })).toEqual({});
  });
});
