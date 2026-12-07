import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { request, type Server } from "node:http";
import app, { consumerHomeIsApp } from "../src/app";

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

describe("matchrv.com/ opens the shopper app", () => {
  it("302s the consumer homepage straight to /app/, keeping the query string", async () => {
    const res = await hit("/?utm_source=test", "matchrv.com");
    expect(res.status).toBe(302);
    expect(res.location).toBe("/app/?utm_source=test");
    expect((await hit("/", "www.matchrv.com")).status).toBe(302);
  });

  it("leaves the dealer homepage alone", async () => {
    const res = await hit("/", "dealer.matchrv.com");
    expect(res.status).toBe(200);
    expect(res.body).not.toContain('src="/app/_expo');
  });

  it("CONSUMER_HOME=site turns it off", () => {
    expect(consumerHomeIsApp({})).toBe(true);
    expect(consumerHomeIsApp({ CONSUMER_HOME: "site" })).toBe(false);
  });
});