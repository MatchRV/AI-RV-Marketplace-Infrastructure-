import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changeOpsRoute, dealerRoute, type DealerInquiry } from "../src/services/dealer-inquiries";

let dir: string;
const id = "example.test:west";
const inquiry = {
  status: "queued_for_matchrv", dryRun: false,
  preview: { dealer: { id }, shopper: { name: "Buyer", email: "buyer@example.test" } },
} as DealerInquiry;
const input = { action: "approve_route", dealerId: id, dealerApproved: true, expected: null, email: "sales@example.test" };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ops-routes-"));
  vi.stubEnv("INQUIRIES_PATH", join(dir, "dealer-inquiries.json"));
  vi.stubEnv("INQUIRY_DRY_RUN", "0");
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

it("saves only the exact dealer, rejects stale edits and leaves the queue alone", () => {
  const snapshot = structuredClone(inquiry);
  expect(changeOpsRoute(inquiry, input)).toBeNull();
  expect(dealerRoute(id)).toBe(input.email);
  expect(dealerRoute("example.test:east")).toBeNull();
  expect(changeOpsRoute(inquiry, { ...input, email: "other@example.test" })).toBe("route_changed");
  expect(dealerRoute(id)).toBe(input.email);
  expect(inquiry).toEqual(snapshot);
  expect(changeOpsRoute(inquiry, { action: "remove_route", dealerId: id, expected: input.email })).toBeNull();
  expect(dealerRoute(id)).toBeNull();
});

it("requires approval, a single recipient and a real inquiry", () => {
  for (const patch of [{ dealerApproved: false }, { dealerId: "other" }, { email: "buyer@example.test" },
    { email: "a@example.test,b@example.test" }, { email: "a@example.test\r\nBcc: b@example.test" }]) {
    expect(changeOpsRoute(inquiry, { ...input, ...patch })).toBeTruthy();
  }
  expect(changeOpsRoute({ ...inquiry, test: true }, input)).toBe("unavailable");
  expect(changeOpsRoute({ ...inquiry, dryRun: true }, input)).toBe("unavailable");
  expect(dealerRoute(id)).toBeNull();
});

it("fails closed without overwriting an unreadable registry", () => {
  writeFileSync(join(dir, "ops-approved-dealer-routes.json"), "{");
  expect(dealerRoute(id)).toBeNull();
  expect(changeOpsRoute(inquiry, input)).toBe("route_storage_error");
});
