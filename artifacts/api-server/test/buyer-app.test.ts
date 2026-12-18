import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { request, type Server } from "node:http";
import app, { consumerHomeIsApp, consumerHomeMode, renderConsumerHome } from "../src/app";

// API-only CI runs before the marketplace build. Supply only the missing
// static shell, keeping the real host routing, headers and Express response.
// Use the built dealer page unchanged whenever dist is available.
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const isMissingShell = (p: unknown) => typeof p === "string" &&
    p.replaceAll("\\", "/").endsWith("/rv-marketplace/dist/public/index.html") && !fs.existsSync(p);
  return {
    ...fs,
    existsSync: (p: Parameters<typeof fs.existsSync>[0]) => isMissingShell(p) || fs.existsSync(p),
    readFileSync: (p: Parameters<typeof fs.readFileSync>[0], options?: Parameters<typeof fs.readFileSync>[1]) =>
      isMissingShell(p) ? "<html><head></head><body>Dealer shell fixture</body></html>" : fs.readFileSync(p, options),
  };
});

let server: Server;
let base = "";

beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("buyer app at /app", () => {
  it("serves the exported phone app shell for /app and its client routes; only the entry page is indexable", async () => {
    for (const path of ["/app", "/app/", "/app/ask", "/app/rv/vin%3AABC123"]) {
      const res = await fetch(`${base}${path}`);
      expect(res.status).toBe(200);
      const entry = path === "/app" || path === "/app/";
      expect(res.headers.get("x-robots-tag")).toBe(entry ? null : "noindex, nofollow");
      if (entry) expect(await res.clone().text()).toContain('<link rel="canonical" href="https://matchrv.com/app">');
      const html = await res.text();
      expect(html).toContain('<div id="root">');
      expect(html).toContain('src="/app/_expo/static/js/web/');
    }
  });

  it("serves the hashed bundles with a long cache", async () => {
    const html = await (await fetch(`${base}/app`)).text();
    const src = html.match(/src="(\/app\/_expo\/static\/js\/web\/entry-[^"]+\.js)"/)?.[1];
    expect(src).toBeTruthy();
    const res = await fetch(`${base}${src}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/javascript/);
    expect(res.headers.get("cache-control")).toMatch(/max-age=31536000/);
  });
});

function hit(path: string, host: string): Promise<{ status: number; location?: string; body: string }> {
  const port = (server.address() as AddressInfo).port;
  return new Promise((resolve, reject) => {
    const req = request({ hostname: "127.0.0.1", port, path, method: "GET", headers: { Host: host } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("matchrv.com/ home", () => {
  it("serves the gateway landing page by default, with Enter and Sign in leading into the app", async () => {
    const res = await hit("/", "matchrv.com");
    expect(res.status).toBe(200);
    expect(res.body).toContain("Find your next RV");
    expect(res.body).toContain('class="rv-search"');
    expect(res.body).toContain('name="zip"');
    expect(res.body).toContain('name="type"');
    expect(res.body).toContain(process.env.HOME_APP_FILTERS === "1" ? 'name="max"' : 'name="price_max"');
    expect(res.body).toContain('<link rel="canonical" href="https://matchrv.com/">');
    expect(res.body).toContain('href="/app/"');
    expect(res.body).toContain('href="/app/account">Sign in</a>');
    // Count is either the live /api/listings total or the generic wording — never a made-up figure.
    expect(res.body).toMatch(/data-live-count>(\d{1,3}(,\d{3})* )?live dealer RVs</);
    expect((await hit("/", "www.matchrv.com")).status).toBe(200);
  });

  it("renders the live count into the page", () => {
    expect(renderConsumerHome(156377)).toContain("data-live-count>156,377 live dealer RVs<");
    expect(renderConsumerHome(null)).toContain("data-live-count>live dealer RVs<");
  });

  it("serves the page's photo, logo and fonts", async () => {
    for (const a of ["hero-night.webp", "matchrv-logo-light.png", "bricolage-grotesque.ttf", "inter.ttf", "jetbrains-mono.ttf"]) {
      expect((await hit(`/home-assets/${a}`, "matchrv.com")).status, a).toBe(200);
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
    expect(res.body).not.toContain("Find your next RV");
  });

  it("reads the mode; CONSUMER_HOME=site turns the new home off", () => {
    expect(consumerHomeMode({})).toBe("gateway");
    expect(consumerHomeMode({ CONSUMER_HOME: "app" })).toBe("app");
    expect(consumerHomeMode({ CONSUMER_HOME: "site" })).toBe("site");
    expect(consumerHomeIsApp({})).toBe(true);
    expect(consumerHomeIsApp({ CONSUMER_HOME: "site" })).toBe(false);
  });
});