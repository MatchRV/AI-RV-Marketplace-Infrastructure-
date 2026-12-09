/**
 * RV Arrival Alerts: durable file-backed watchlist + inventory matcher + email/SMS notifier.
 *
 * Works in no-DB production mode (DISABLE_DB=1), persisted atomically under
 * ARRIVAL_ALERTS_PATH or <MATCHRV_DATA_DIR>/arrival-alerts.json (mode 0600, .bak backup).
 *
 * Triggered automatically on every inventory snapshot swap (services/snapshot-reload.ts)
 * and on demand via loopback-only POST /internal/run-arrival-alerts.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import nodemailer from "nodemailer";
import twilio from "twilio";
import type { CanonicalUnit, InventoryIndex } from "@workspace/agent-core";
import { getInventory } from "./agent-inventory";
import { readJsonWithBackup, writeFileAtomic } from "./atomic-file";
import { dataDirAcceptsWrites, DataDirFrozenError, isDataDirFrozen } from "./data-dir-freeze";

export const ARRIVAL_ALERT_SCHEMA_VERSION = 1;
const MAX_NOTIFIED_IDS_PER_ALERT = 200;
const MAX_MATCHES_PER_EMAIL = 8;

export interface ArrivalAlertSubscription {
  id: string;
  unsubscribeToken: string;
  query: string;
  location: string | null;
  maxPriceUsd: number | null;
  email: string;
  phone: string | null;
  active: boolean;
  createdAt: string;
  lastCheckedAt: string | null;
  lastNotifiedAt: string | null;
  notifiedUnitIds: string[];
}

export interface ArrivalAlertMatchSummary {
  unitId: string;
  title: string;
  priceUsd: number | null;
  dealerName: string;
  dealerLocation: string;
  url: string;
}

export interface ArrivalNotificationResult {
  delivered: boolean;
  channel: "email" | "email+sms" | "dry_run" | "unconfigured";
  reason?: string;
}

export type ArrivalNotificationSender = (
  sub: ArrivalAlertSubscription,
  matches: ArrivalAlertMatchSummary[],
) => Promise<ArrivalNotificationResult>;

export interface ArrivalMatcherSummary {
  checked: number;
  matched: number;
  notified: number;
  dryRun: number;
  skipped: number;
  errors: number;
}

interface ArrivalAlertStoreFile {
  schemaVersion: number;
  subscriptions: ArrivalAlertSubscription[];
}

function defaultDataDir(): string {
  return process.env.MATCHRV_DATA_DIR?.trim() || process.env.DATA_DIR?.trim() || resolve(process.cwd(), ".matchrv-data");
}

export function arrivalAlertsPath(): string {
  const override = process.env.ARRIVAL_ALERTS_PATH?.trim();
  return override || resolve(defaultDataDir(), "arrival-alerts.json");
}

function publicBaseUrl(): string {
  const configured = process.env.PUBLIC_BASE_URL?.trim();
  return (configured || "https://matchrv.com").replace(/\/+$/, "");
}

function isDryRunEnabled(): boolean {
  return process.env.INQUIRY_DRY_RUN === "1" || process.env.ARRIVAL_ALERTS_DRY_RUN === "1";
}

function isStoreFile(v: unknown): v is ArrivalAlertStoreFile {
  return (
    typeof v === "object" &&
    v !== null &&
    Array.isArray((v as { subscriptions?: unknown }).subscriptions)
  );
}

function loadStore(filePath = arrivalAlertsPath()): ArrivalAlertSubscription[] {
  const res = readJsonWithBackup<ArrivalAlertStoreFile>(filePath, isStoreFile);
  return res.value ? res.value.subscriptions : [];
}

function saveStore(subscriptions: ArrivalAlertSubscription[], filePath = arrivalAlertsPath()): void {
  if (isDataDirFrozen() || !dataDirAcceptsWrites()) {
    throw new DataDirFrozenError();
  }
  const payload: ArrivalAlertStoreFile = {
    schemaVersion: ARRIVAL_ALERT_SCHEMA_VERSION,
    subscriptions,
  };
  writeFileAtomic(filePath, JSON.stringify(payload, null, 2), { backup: true });
}

export function tokenizeQuery(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

function unitSearchableText(unit: CanonicalUnit): { spaced: string; compact: string } {
  const parts = [
    unit.title,
    String(unit.year || ""),
    unit.make,
    unit.model,
    unit.trim ?? "",
    unit.floorplanCode ?? "",
    unit.rvType.replace(/_/g, " "),
  ];
  const spaced = parts.join(" ").toLowerCase();
  const compact = spaced.replace(/[^a-z0-9]/g, "");
  return { spaced, compact };
}

function unitMatchesLocation(unit: CanonicalUnit, location: string | null): boolean {
  if (!location || !location.trim()) return true;
  const locTokens = tokenizeQuery(location);
  if (locTokens.length === 0) return true;
  const dealerText = [unit.dealer?.city ?? "", unit.dealer?.state ?? "", unit.dealer?.name ?? ""]
    .join(" ")
    .toLowerCase();
  return locTokens.every((t) => dealerText.includes(t));
}

function unitToMatchSummary(unit: CanonicalUnit): ArrivalAlertMatchSummary {
  const dealerLocation = [unit.dealer?.city, unit.dealer?.state].filter(Boolean).join(", ");
  return {
    unitId: unit.id,
    title: unit.title || `${unit.year} ${unit.make} ${unit.model}`.trim(),
    priceUsd: typeof unit.priceUsd?.value === "number" ? unit.priceUsd.value : null,
    dealerName: unit.dealer?.name || "Authorized RV Dealer",
    dealerLocation,
    url: `${publicBaseUrl()}/app/rv/${encodeURIComponent(unit.id)}`,
  };
}

/**
 * Matches active/available units in the inventory index against an alert subscription.
 * Handles both spaced ("open road") and concatenated ("openroad") model tokens.
 */
export function matchUnitsForAlert(
  inv: Pick<InventoryIndex, "units">,
  alert: Pick<ArrivalAlertSubscription, "query" | "location" | "maxPriceUsd">,
): ArrivalAlertMatchSummary[] {
  const tokens = tokenizeQuery(alert.query);
  if (tokens.length === 0) return [];
  const compactQuery = tokens.join("");

  const hits: CanonicalUnit[] = [];
  for (const unit of inv.units) {
    if (unit.status === "sold" || unit.status === "removed") continue;
    const price = unit.priceUsd?.value;
    if (alert.maxPriceUsd != null && typeof price === "number" && price > alert.maxPriceUsd) continue;
    if (!unitMatchesLocation(unit, alert.location)) continue;

    const hay = unitSearchableText(unit);
    const allTokensMatch = tokens.every((tok) => hay.spaced.includes(tok) || hay.compact.includes(tok));
    if (!allTokensMatch && !hay.compact.includes(compactQuery)) continue;

    hits.push(unit);
  }

  hits.sort((a, b) => {
    const ya = a.year || 0;
    const yb = b.year || 0;
    if (yb !== ya) return yb - ya;
    const pa = typeof a.priceUsd?.value === "number" ? a.priceUsd.value : Number.MAX_SAFE_INTEGER;
    const pb = typeof b.priceUsd?.value === "number" ? b.priceUsd.value : Number.MAX_SAFE_INTEGER;
    return pa - pb;
  });

  return hits.slice(0, MAX_MATCHES_PER_EMAIL).map(unitToMatchSummary);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function defaultSendArrivalNotification(
  sub: ArrivalAlertSubscription,
  matches: ArrivalAlertMatchSummary[],
): Promise<ArrivalNotificationResult> {
  if (isDryRunEnabled()) {
    console.log(`[arrival-alerts] dry-run notification for ${sub.id} (${sub.query}): ${matches.length} new match(es)`);
    return { delivered: true, channel: "dry_run" };
  }

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (!gmailUser || !gmailPass) {
    console.warn(`[arrival-alerts] GMAIL_USER / GMAIL_APP_PASSWORD not set; skipping send for ${sub.id}`);
    return { delivered: false, channel: "unconfigured", reason: "email_not_configured" };
  }

  const unsubUrl = `${publicBaseUrl()}/api/arrival-alerts/unsubscribe/${encodeURIComponent(sub.id)}?token=${encodeURIComponent(sub.unsubscribeToken)}`;
  const subject = `MatchRV Alert: ${sub.query} just hit the site!`;

  const textLines = [
    `Good news! ${matches.length} new RV listing${matches.length === 1 ? "" : "s"} matching "${sub.query}" just appeared on MatchRV:`,
    "",
    ...matches.map((m) => {
      const price = m.priceUsd ? `$${Math.round(m.priceUsd).toLocaleString()}` : "Price on request";
      const loc = m.dealerLocation ? ` (${m.dealerLocation})` : "";
      return `- ${m.title} — ${price} — ${m.dealerName}${loc}\n  ${m.url}`;
    }),
    "",
    `Stop receiving alerts for "${sub.query}": ${unsubUrl}`,
  ];

  const htmlItems = matches
    .map((m) => {
      const price = m.priceUsd ? `$${Math.round(m.priceUsd).toLocaleString()}` : "Price on request";
      const loc = m.dealerLocation ? ` · ${escapeHtml(m.dealerLocation)}` : "";
      return `<li style="margin-bottom:12px;"><strong><a href="${escapeHtml(m.url)}">${escapeHtml(m.title)}</a></strong><br/>${escapeHtml(price)} · ${escapeHtml(m.dealerName)}${loc}</li>`;
    })
    .join("");

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0A1823;">
      <h2 style="margin-bottom:8px;">Your RV just hit MatchRV</h2>
      <p>We found <strong>${matches.length}</strong> new listing${matches.length === 1 ? "" : "s"} matching <strong>${escapeHtml(sub.query)}</strong>:</p>
      <ul style="padding-left:18px;">${htmlItems}</ul>
      <p style="font-size:12px;color:#4A5A66;margin-top:24px;">
        Don't want alerts for this RV anymore? <a href="${escapeHtml(unsubUrl)}">Unsubscribe with one click</a>.
      </p>
    </div>
  `.trim();

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    auth: { user: gmailUser, pass: gmailPass },
  });

  await transporter.sendMail({
    from: `"MatchRV Alerts" <${gmailUser}>`,
    to: sub.email,
    subject,
    text: textLines.join("\n"),
    html,
  });

  let smsSent = false;
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();
  if (sub.phone && twilioSid && twilioToken && twilioFrom) {
    try {
      const client = twilio(twilioSid, twilioToken);
      const first = matches[0];
      const smsBody = `MatchRV Alert: "${sub.query}" just hit the site! ${first.title} ${first.url} (Unsub: ${unsubUrl})`;
      await client.messages.create({ to: sub.phone, from: twilioFrom, body: smsBody });
      smsSent = true;
    } catch (err) {
      console.warn(`[arrival-alerts] SMS failed for ${sub.id}:`, (err as Error).message);
    }
  }

  return { delivered: true, channel: smsSent ? "email+sms" : "email" };
}

export interface CreateArrivalAlertInput {
  query: string;
  email: string;
  location?: string | null;
  maxPriceUsd?: number | null;
  phone?: string | null;
}

export function createArrivalAlertSubscription(
  input: CreateArrivalAlertInput,
  opts: { filePath?: string; inventory?: Pick<InventoryIndex, "units"> | null; now?: () => Date } = {},
): { subscription: ArrivalAlertSubscription; liveMatches: ArrivalAlertMatchSummary[] } {
  const filePath = opts.filePath ?? arrivalAlertsPath();
  const nowIso = (opts.now ? opts.now() : new Date()).toISOString();
  const inv = opts.inventory === undefined ? getInventory() : opts.inventory;

  const normalizedQuery = input.query.trim().slice(0, 160);
  const normalizedEmail = input.email.trim().toLowerCase().slice(0, 160);
  const normalizedLocation = input.location?.trim() ? input.location.trim().slice(0, 80) : null;
  const normalizedPhone = input.phone?.trim() ? input.phone.trim().slice(0, 40) : null;
  const normalizedMaxPrice =
    typeof input.maxPriceUsd === "number" && Number.isFinite(input.maxPriceUsd) && input.maxPriceUsd > 0
      ? Math.round(input.maxPriceUsd)
      : null;

  const liveMatches = inv
    ? matchUnitsForAlert(inv, {
        query: normalizedQuery,
        location: normalizedLocation,
        maxPriceUsd: normalizedMaxPrice,
      })
    : [];

  const existing = loadStore(filePath);
  const subscription: ArrivalAlertSubscription = {
    id: `aa_${randomBytes(8).toString("hex")}`,
    unsubscribeToken: randomBytes(16).toString("hex"),
    query: normalizedQuery,
    location: normalizedLocation,
    maxPriceUsd: normalizedMaxPrice,
    email: normalizedEmail,
    phone: normalizedPhone,
    active: true,
    createdAt: nowIso,
    lastCheckedAt: nowIso,
    lastNotifiedAt: null,
    notifiedUnitIds: liveMatches.map((m) => m.unitId).slice(0, MAX_NOTIFIED_IDS_PER_ALERT),
  };

  saveStore([subscription, ...existing], filePath);
  return { subscription, liveMatches };
}

export function unsubscribeArrivalAlert(
  id: string,
  token: string,
  opts: { filePath?: string } = {},
): boolean {
  if (!id || !token) return false;
  const filePath = opts.filePath ?? arrivalAlertsPath();
  const subs = loadStore(filePath);
  const target = subs.find((s) => s.id === id);
  if (!target) return false;

  const a = Buffer.from(target.unsubscribeToken);
  const b = Buffer.from(token);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;

  if (!target.active) return true;
  target.active = false;
  saveStore(subs, filePath);
  return true;
}

/**
 * Scans all active RV arrival alert subscriptions against the current inventory snapshot
 * and notifies customers for any newly arrived units they have not yet been alerted about.
 */
export async function runArrivalAlertMatcher(
  opts: {
    filePath?: string;
    inventory?: Pick<InventoryIndex, "units"> | null;
    sender?: ArrivalNotificationSender;
    now?: () => Date;
  } = {},
): Promise<ArrivalMatcherSummary> {
  const summary: ArrivalMatcherSummary = {
    checked: 0,
    matched: 0,
    notified: 0,
    dryRun: 0,
    skipped: 0,
    errors: 0,
  };

  const filePath = opts.filePath ?? arrivalAlertsPath();
  const inv = opts.inventory === undefined ? getInventory() : opts.inventory;
  if (!inv) return summary;

  const subs = loadStore(filePath);
  if (subs.length === 0) return summary;

  const sender = opts.sender ?? defaultSendArrivalNotification;
  const nowIso = (opts.now ? opts.now() : new Date()).toISOString();
  let dirty = false;

  for (const sub of subs) {
    if (!sub.active) continue;
    summary.checked++;
    sub.lastCheckedAt = nowIso;
    dirty = true;

    const allMatches = matchUnitsForAlert(inv, sub);
    const seen = new Set(sub.notifiedUnitIds);
    const newMatches = allMatches.filter((m) => !seen.has(m.unitId));
    if (newMatches.length === 0) continue;

    summary.matched++;
    try {
      const result = await sender(sub, newMatches);
      if (result.delivered) {
        if (result.channel === "dry_run") summary.dryRun++;
        else summary.notified++;
        sub.lastNotifiedAt = nowIso;
        sub.notifiedUnitIds = Array.from(
          new Set([...sub.notifiedUnitIds, ...newMatches.map((m) => m.unitId)]),
        ).slice(-MAX_NOTIFIED_IDS_PER_ALERT);
      } else {
        summary.skipped++;
      }
    } catch (err) {
      summary.errors++;
      console.error(`[arrival-alerts] failed to notify ${sub.id}:`, (err as Error).message);
    }
  }

  if (dirty) {
    try {
      saveStore(subs, filePath);
    } catch (err) {
      console.error("[arrival-alerts] failed to save matcher state:", (err as Error).message);
    }
  }

  return summary;
}
