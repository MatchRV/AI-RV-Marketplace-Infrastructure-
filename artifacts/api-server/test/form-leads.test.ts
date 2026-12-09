import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import formLeadsRouter from "../src/routes/form-leads";
import leadPages, { __resetLeadPageLimits } from "../src/routes/lead-pages";
import { formLeadRetentionDays, listFormLeads, purgeFormLeads, saveFormLead } from "../src/services/form-leads";

const dir = mkdtempSync(join(tmpdir(), "form-leads-"));
const file = join(dir, "site-form-leads.jsonl");
const TOKEN = "t".repeat(32);
let server: Server;
let base = "";

beforeAll(async () => {
  process.env.FORM_LEADS_PATH = file;
  delete process.env.NTFY_TOPIC; delete process.env.NTFY_URL; // never page anyone from tests
  const app = express();
  app.use(express.json());
  app.use("/api", formLeadsRouter);
  app.use(leadPages);
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); delete process.env.FORM_LEADS_PATH; delete process.env.LEADS_DASHBOARD_TOKEN; });
beforeEach(() => __resetLeadPageLimits());

const post = (path: string, body: unknown) =>
  fetch(`${base}/api${path}`, { method: "POST", headers: { "Content-Type": "application/json", Referer: "https://dealer.matchrv.com/contact" }, body: JSON.stringify(body) });

describe("website lead forms without a database", () => {
  it("saves a contact form and answers like the database handler", async () => {
    const res = await post("/contact", { name: "Pat Shopper", email: "pat@example.com", subject: "Demo", message: "Call me about LotAI" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const [lead] = listFormLeads();
    expect(lead).toMatchObject({ kind: "contact", name: "Pat Shopper", email: "pat@example.com", message: "Call me about LotAI", page: "dealer.matchrv.com/contact", details: { subject: "Demo" } });
    // The file holds contact details, so it is private to the service user.
    if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  it("keeps the same required fields", async () => {
    expect((await post("/contact", { name: "x", email: "x@example.com" })).status).toBe(400);
    expect((await post("/sell", { name: "x", email: "x@example.com" })).status).toBe(400);
    expect((await post("/price-alerts", { email: "nope" })).status).toBe(400);
    expect((await post("/match-report/lead", { email: "nope" })).status).toBe(400);
  });

  it("saves contact-a-dealer, pricing, sell, price alert and Match Report leads", async () => {
    const lead = await post("/leads", { contactName: "Sam", contactEmail: "sam@example.com", contactPhone: "253-555-0100", leadSource: "personal_shopper_inquiry", listingSnapshot: { title: "2024 Grand Design Imagine 2600RB", price: 41999 }, conversation: ["not stored"] });
    expect(lead.status).toBe(200);
    expect((await lead.json()).leadId).toMatch(/^fl_/);
    expect((await post("/sell", { name: "Lee", email: "lee@example.com", year: 2019, make: "Jayco", model: "Eagle", type: "fifth_wheel", condition: "used", askingPrice: 52000 })).status).toBe(200);
    expect((await post("/price-alerts", { email: "Alert@Example.com", listingId: "vin:ABC123", placement: "before_dealer_site" })).status).toBe(200);
    const mr = await post("/match-report/lead", { email: "quiz@example.com", reportId: "r1", quiz: { rvType: "travel_trailer", budgetMax: 40000 }, source: "match_quiz" });
    expect(mr.status).toBe(200);
    expect((await mr.json()).id).toMatch(/^fl_/);

    const all = listFormLeads();
    const byKind = Object.fromEntries(all.map((l) => [l.kind, l]));
    expect(byKind.buyer_lead).toMatchObject({ source: "personal_shopper_inquiry", phone: "253-555-0100" });
    expect(byKind.buyer_lead.details.conversation).toBeUndefined();
    expect(byKind.sell).toMatchObject({ name: "Lee", details: { make: "Jayco", askingPrice: 52000 } });
    expect(byKind.price_alert).toMatchObject({ email: "alert@example.com", source: "before_dealer_site" });
    expect(byKind.match_report).toMatchObject({ email: "quiz@example.com", source: "match_quiz", details: { quiz: { rvType: "travel_trailer" } } });
    expect(readFileSync(file, "utf8").trim().split("\n").length).toBe(all.length);
  });

  it("rejects a badly formatted email on contact and sell", async () => {
    const c = await post("/contact", { name: "Pat", email: "pat at example", subject: "s", message: "m" });
    expect(c.status).toBe(400);
    expect(await c.json()).toEqual({ error: "Please enter a valid email address." });
    const s = await post("/sell", { name: "Lee", email: "lee@", year: 2019, make: "Jayco", model: "Eagle", type: "fifth_wheel", condition: "used", askingPrice: 52000 });
    expect(s.status).toBe(400);
    expect(await s.json()).toEqual({ error: "Please enter a valid email address." });
  });

  it("keeps a lead that filled the hidden anti-spam field, flagged and without an alert", async () => {
    const before = listFormLeads().length;
    const res = await post("/contact", { name: "Bot", email: "bot@example.com", subject: "s", message: "buy now", mrv_hp: "http://spam.example" });
    expect(res.status).toBe(200);
    const all = listFormLeads();
    expect(all.length).toBe(before + 1);
    const flagged = all.find((l) => l.email === "bot@example.com");
    expect(flagged?.details.spam_check).toBe("honeypot");
    expect(flagged?.details.mrv_hp).toBeUndefined();
    // A normal lead is not flagged, and the empty hidden field is not stored.
    await post("/contact", { name: "Real", email: "real@example.com", subject: "s", message: "hi", mrv_hp: "" });
    const real = listFormLeads().find((l) => l.email === "real@example.com");
    expect(real?.details.spam_check).toBeUndefined();
    expect(real?.details.mrv_hp).toBeUndefined();
  });

  it("retention purge is off by default and removes only leads older than the period", () => {
    const count = listFormLeads(10_000).length;
    expect(formLeadRetentionDays({})).toBeNull();
    expect(formLeadRetentionDays({ FORM_LEAD_RETENTION_DAYS: "730" })).toBe(730);
    expect(purgeFormLeads({ days: null })).toBe(0);
    saveFormLead({ kind: "contact", source: null, host: null, page: null, name: "Old", email: "old@example.com", phone: null, message: "x", details: {} }, new Date(Date.now() - 800 * 86_400_000));
    expect(listFormLeads(10_000).length).toBe(count + 1);
    expect(purgeFormLeads({ days: 730 })).toBe(1);
    const left = listFormLeads(10_000);
    expect(left.length).toBe(count);
    expect(left.some((l) => l.email === "old@example.com")).toBe(false);
  });

  it("limits floods from one address", async () => {
    let last = 200;
    for (let i = 0; i < 45; i++) last = (await post("/price-alerts", { email: `f${i}@example.com` })).status;
    expect(last).toBe(429);
  });
});

describe("owner page for form leads", () => {
  it("is hidden without a dashboard token and needs sign-in with one", async () => {
    delete process.env.LEADS_DASHBOARD_TOKEN;
    expect((await fetch(`${base}/ops/leads-dashboard/forms`)).status).toBe(404);
    process.env.LEADS_DASHBOARD_TOKEN = TOKEN;
    expect((await fetch(`${base}/ops/leads-dashboard/forms`)).status).toBe(401);
    const ok = await fetch(`${base}/ops/leads-dashboard/forms`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const html = await ok.text();
    expect(html).toContain("pat@example.com");
    expect(html).toContain("Match Report email");
    expect(html).toContain("RV: 2024 Grand Design Imagine 2600RB");
  });

  it("escapes what shoppers typed", async () => {
    await post("/contact", { name: "<script>x</script>", email: "e@example.com", subject: "s", message: "<b>hi</b>" });
    const html = await (await fetch(`${base}/ops/leads-dashboard/forms`, { headers: { Authorization: `Bearer ${TOKEN}` } })).text();
    expect(html).not.toContain("<script>x</script>");
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;");
  });
});
