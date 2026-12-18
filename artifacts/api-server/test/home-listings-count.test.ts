process.env.DISABLE_DB = "1";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { request, type Server } from "node:http";
import type { Express } from "express";

let app: Express;
let server: Server;

beforeAll(async () => {
  ({ default: app } = await import("../src/app"));
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

function hit(path: string, host: string): Promise<{ status: number; body: string }> {
  const port = (server.address() as AddressInfo).port;
  return new Promise((resolve, reject) => {
    const req = request({ hostname: "127.0.0.1", port, path, method: "GET", headers: { Host: host } }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("public site-wide RV count", () => {
  it("matches GET /api/listings total on the homepage and inventory summary", async () => {
    const listings = await hit("/api/listings?limit=1", "matchrv.com");
    expect(listings.status).toBe(200);
    const total = JSON.parse(listings.body).total as number;
    expect(total).toBeGreaterThan(0);
    const formatted = total.toLocaleString("en-US");

    const home = await hit("/", "matchrv.com");
    expect(home.status).toBe(200);
    expect(home.body).toContain(`data-live-count>${formatted} live dealer RVs<`);

    const summary = await hit("/inventory-summary.json", "matchrv.com");
    expect(summary.status).toBe(200);
    expect(JSON.parse(summary.body)).toEqual({ count: total });
  });
});
