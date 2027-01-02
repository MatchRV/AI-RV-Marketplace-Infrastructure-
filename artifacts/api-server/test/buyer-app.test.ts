import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { request, type Server } from "node:http";
import app, { consumerHomeIsApp, consumerHomeMode, renderConsumerHome } from "../src/app";

let server: Server;
let base = "";

// A full snapshot load blocks the event loop long enough for a reused HTTP
// keep-alive socket to expire. Each integration request must use a fresh
// connection rather than race the server's idle timeout.
function get(path: string) {
  return fetch(`${base}${path}`, { headers: { Connection: "close" } });
}

beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("buyer app at /app", () => {
  it("serves the app shell with a per-route head: public screens indexable, personal screens noindex", async () => {
    const cases: Array<[string, string | null, string | null]> = [
      ["/app", null, "https://matchrv.com/app"],
      ["/app/", null, "https://matchrv.com/app"],
      ["/app/pulse", null, "https://matchrv.com/app/pulse"],
      ["/app/ask", null, "https://matchrv.com/app/ask"],
      ["/app/inquiry/vin%3AABC123", "noindex, nofollow", null],
      ["/app/compare", "noindex, nofollow", null],
    ];
    for (const [path, robots, canonical] of cases) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("x-robots-tag"), path).toBe(robots);
      const html = await res.text();
      if (canonical) expect(html, path).toContain(`<link rel="canonical" href="${canonical}">`);
      else expect(html, path).not.toContain('rel="canonical"');
      expect(html.match(/<title>/g)?.length, path).toBe(1);
      expect(html).toContain('<div id="root">');
      expect(html).toContain('src="/app/_expo/static/js/web/');
    }
    const titles = await Promise.all(["/app/", "/app/pulse", "/app/ask"].map(async (p) => (await (await get(p)).text()).match(/<title>([^<]*)<\/title>/)?.[1]));
    expect(new Set(titles).size).toBe(3);
  });

  it("/app/rv/<id> carries the listing's head (canonical to /listing) and readable HTML; unknown ids are 404 noindex", async () => {
    const { getInventory } = await import("../src/services/agent-inventory");
    const unit = [...getInventory().byId.values()].find((u) => u.status === "available" && u.images.length > 1)!;
    const res = await get(`/app/rv/${encodeURIComponent(unit.id)}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBeNull();
    const html = await res.text();
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/matchrv\.com\/listing\//);
    expect(html).toContain("<h1>");
    expect(html).toContain("Contact Dealer</a>");
    expect(html).toMatch(/<img [^>]*alt="[^"]+"/);
    expect(html).toContain('src="/app/_expo/static/js/web/');

    const missing = await get("/app/rv/vin%3ANOPE0000000000000");
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain('<meta name="robots" content="noindex">');
  });

  it("serves the hashed bundles with a long cache", async () => {
    const html = await (await get("/app")).text();
    const src = html.match(/src="(\/app\/_expo\/static\/js\/web\/entry-[^"]+\.js)"/)?.[1];
    expect(src).toBeTruthy();
    const res = await get(src!);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/javascript/);
    expect(res.headers.get("cache-control")).toMatch(/max-age=31536000/);
  });
});

function hit(path: string, host: string): Promise<{ status: number; location?: string; body: string }> {
  const port = (server.address() as AddressInfo).port;
  return new Promise((resolve, reject) => {
    const req = request({ hostname: "127.0.0.1", port, path, method: "GET", agent: false, headers: { Host: host } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("matchrv.com/ home", () => {
  it("returns true 404s for unknown client URLs and preserves valid deep links", async () => {
    for (const path of ["/missing-page-xyz", "/guides/no-such-article-xyz", "/rv-financing/no-such-guide"]) {
      const response = await hit(path, "matchrv.com");
      expect(response.status, path).toBe(404);
      expect(response.body).toContain("noindex");
    }
    for (const path of ["/shop", "/browse/travel-trailers", "/sign-in/callback", "/trips/demo", "/messages"]) {
      expect((await hit(path, "matchrv.com")).status, path).toBe(200);
    }
  });
  it("opens the photo-first shopping homepage by default, with category tiles leading into a filtered grid", async () => {
    const res = await hit("/", "matchrv.com");
    expect(res.status).toBe(200);
    expect(res.body).toContain("Shop over 150,000 RVs");
    expect(res.body).toContain('<link rel="canonical" href="https://matchrv.com/">');
    for (const type of ["travel_trailer", "class_a", "class_c", "class_b", "fifth_wheel", "toy_hauler", "truck_camper", "popup_camper"]) {
      expect(res.body).toContain(`href="/shop?type=${type}&amp;refine=1" data-cta="rv_type_select" data-rv-type="${type}"`);
    }
    expect(res.body).toContain('href="/outfitter" data-cta="ask_ai">Not sure? Ask AI');
    expect(res.body).not.toContain('aria-label="Choose your RV filters"');
    expect(res.body).toContain('href="/tow-guide">Tow Fit');
    expect(res.body).toContain('href="/outfitter">Ask AI');
    expect(res.body).not.toContain("home-cards");
    expect(res.body).toContain('href="/shop" data-cta="browse_all">Browse all RVs</a>');
    expect(res.body).not.toContain("Unlock the New Way");
    expect(res.body).not.toContain("Click Here to Enter");
    expect(res.body).not.toContain("portal open");
    expect(res.body).not.toContain('href="/app/"');
    expect(res.body).not.toContain('href="/app/account"');
    expect(res.body).toContain("globalPrivacyControl");
    expect(res.body).toContain('href="/privacy#choices"');
    expect(res.body).toContain("over 150,000");
    expect(res.body).not.toMatch(/live dealer RVs/);
    expect((await hit("/", "www.matchrv.com")).status).toBe(200);
  });

  it("uses the owner-approved public count wording", () => {
    expect(renderConsumerHome(156377)).toContain("over 150,000");
    expect(renderConsumerHome(null)).toContain("over 150,000");
    expect(renderConsumerHome(156377)).not.toContain("156,377");
  });

  it("says plainly what MatchRV is, answers the FAQ with schema, and shows a real freshness date", () => {
    const html = renderConsumerHome(156377, "2026-12-09T00:30:00.000Z");
    expect(html).toMatch(/<h1[^>]*>Shop over 150,000 RVs<\/h1>/);
    expect(html).toContain('id="how-it-works"');
    expect(html).not.toMatch(/coming soon/i);
    expect(html).toContain("Inventory updated December 8, 2026");
    expect(html).not.toContain("<!--MATCHRV_HOME_");
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) expect(html).toContain(`id="${id}"`);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const types = blocks.flatMap((b) => (b["@graph"] ?? [b]).map((n: { "@type": string }) => n["@type"]));
    expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite", "FAQPage"]));
    const faq = blocks.flatMap((b) => b["@graph"] ?? [b]).find((n: { "@type": string }) => n["@type"] === "FAQPage");
    expect(faq.mainEntity.length).toBeGreaterThanOrEqual(5);
    for (const q of faq.mainEntity) expect(html).toContain(`<summary>${q.name.replace(/&/g, "&amp;")}</summary>`);
    expect(renderConsumerHome(null, null)).not.toContain("Inventory updated");
  });

  it("serves the page's photo, logo and fonts", async () => {
    for (const a of ["hero-night.webp", "matchrv-logo-light.png", "bricolage-grotesque.ttf", "inter.ttf", "jetbrains-mono.ttf"]) {
      expect((await hit(`/home-assets/${a}`, "matchrv.com")).status, a).toBe(200);
    }
    for (const type of ["travel-trailer", "fifth-wheel", "class-a", "class-c", "class-b", "truck-camper", "toy-hauler", "popup-camper"]) {
      expect((await hit(`/images/site/lot/${type}.webp`, "matchrv.com")).status, type).toBe(200);
    }
  });

  it("CONSUMER_HOME=app 302s straight to /app/, keeping the query string", async () => {
    process.env.CONSUMER_HOME = "app";
    try {
      const res = await hit("/?utm_source=test", "matchrv.com");
      expect(res.status).toBe(302);
      expect(res.location).toBe("/app/?utm_source=test");
    } finally {
      delete process.env.CONSUMER_HOME;
    }
  });

  it("leaves the dealer homepage alone", async () => {
    const res = await hit("/", "dealer.matchrv.com");
    expect(res.status).toBe(200);
    expect(res.body).not.toContain('src="/app/_expo');
    expect(res.body).not.toContain("Unlock the New Way");
  });

  it("serves both native Luxury storefronts even when the apex redirects to the buyer app", async () => {
    const previous = process.env.CONSUMER_HOME;
    process.env.CONSUMER_HOME = "app";
    try {
      const combined = await hit("/?utm_source=test", "luxury.matchrv.com");
      expect(combined.status).toBe(200);
      expect(combined.body).toContain('<link rel="canonical" href="https://luxury.matchrv.com/">');
      expect(combined.body).toContain('href="/?make=Tiffin"');
      expect(combined.body).toContain('href="/?make=Newmar"');
      expect(combined.body).not.toContain("Unlock the New Way");

      const newmar = await hit("/", "newmar.matchrv.com");
      expect(newmar.status).toBe(200);
      expect(newmar.body).toContain('<link rel="canonical" href="https://newmar.matchrv.com/">');
      expect(newmar.body).toContain('href="/?make=Newmar"');
      expect(newmar.body).not.toContain('href="/?make=Tiffin"');
      expect(newmar.body).not.toContain("Unlock the New Way");

      const compatibility = await hit("/luxury", "matchrv.com");
      expect(compatibility.status).toBe(200);
      expect(compatibility.body).toContain('<link rel="canonical" href="https://luxury.matchrv.com/">');
      expect(compatibility.body).toContain('href="/luxury?make=Tiffin"');
      const apex = await hit("/", "matchrv.com");
      expect(apex.status).toBe(302);
      expect(apex.location).toBe("/app/");
    } finally {
      if (previous === undefined) delete process.env.CONSUMER_HOME;
      else process.env.CONSUMER_HOME = previous;
    }
  });

  it("reads the mode; CONSUMER_HOME=site turns the new home off", () => {
    expect(consumerHomeMode({})).toBe("gateway");
    expect(consumerHomeMode({ CONSUMER_HOME: "app" })).toBe("app");
    expect(consumerHomeMode({ CONSUMER_HOME: "site" })).toBe("site");
    expect(consumerHomeIsApp({})).toBe(true);
    expect(consumerHomeIsApp({ CONSUMER_HOME: "site" })).toBe(false);
  });
});

describe("legacy buyer-app account routes", () => {
  it("302s /app/account, /app/saved and /app/inquiries to the main-site Clerk pages", async () => {
    const cases: Array<[string, string]> = [
      ["/app/account", "/sign-in"],
      ["/app/account/", "/sign-in"],
      ["/app/saved", "/saved"],
      ["/app/saved/", "/saved"],
      ["/app/inquiries", "/messages"],
      ["/app/inquiries/", "/messages"],
      ["/app/saved?utm_source=bookmark", "/saved?utm_source=bookmark"],
    ];
    for (const [path, location] of cases) {
      const res = await hit(path, "matchrv.com");
      expect(res.status, path).toBe(302);
      expect(res.location, path).toBe(location);
    }
  });

  it("leaves other /app routes on the buyer app", async () => {
    for (const path of ["/app/", "/app/ask", "/app/pulse", "/app/compare"]) {
      const res = await hit(path, "matchrv.com");
      expect(res.status, path).toBe(200);
      expect(res.body, path).toContain('src="/app/_expo/static/js/web/');
    }
  });
});