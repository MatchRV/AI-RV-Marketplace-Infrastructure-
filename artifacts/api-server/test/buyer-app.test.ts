import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import app from "../src/app";

let server: Server;
let base = "";

beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("buyer app at /app", () => {
  it("serves the exported phone app shell for /app and its client routes, kept out of search", async () => {
    for (const path of ["/app", "/app/", "/app/ask", "/app/rv/vin%3AABC123"]) {
      const res = await fetch(`${base}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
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
