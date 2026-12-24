/**
 * Bounded, SSRF-safe Luxury photo validator (offline/background ONLY) and
 * bounded runtime client failure reporter.
 *
 * NEVER invoke `validateLuxuryPhoto` or `validateLuxuryCatalogPhotosBatch`
 * inside an HTTP request handler. Request paths read only cached verdicts
 * (`getCachedPhotoVerdicts`) and runtime client failure marks
 * (`getFailedLuxuryPhotoUrls`).
 */
import { lookup as dnsLookup } from "node:dns/promises";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import type { CanonicalUnit } from "@workspace/agent-core";
import {
  isRejectedLuxuryPhotoUrl,
  isSafePublicHttpsUrl,
  type LuxuryPhotoVerdict,
} from "../lib/luxury-photos";
import { decodeListingImage, looksLikeDiagram, statsFromImage } from "../lib/photo-look";
import { dataDirAcceptsWrites } from "./data-dir-freeze";

const MAX_CACHE_ENTRIES = 10_000;
const VALID_TTL_MS = 24 * 60 * 60 * 1000;
const INVALID_TTL_MS = 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 2_500_000;
const FETCH_TIMEOUT_MS = 4_000;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 200;

const CLIENT_FAILURE_MAX_URLS = 5_000;
const CLIENT_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const CLIENT_FAILURE_THRESHOLD = 2;

const verdictCache = new Map<string, { verdict: LuxuryPhotoVerdict; expiresAt: number }>();
const clientFailures = new Map<string, number[]>();

/** Returns true when an IPv4 or IPv6 address belongs to a private, loopback, link-local, CGNAT, or reserved range. */
export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }
  const version = isIP(normalized);
  if (version === 4) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (version === 6) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fe80:") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) return true; // link-local
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA
    if (normalized.startsWith("ff")) return true; // multicast
    if (normalized.startsWith("2001:db8:")) return true; // documentation
    return false;
  }
  return true;
}

/** Resolve hostname via DNS and verify every returned IP address is public and routable. */
export async function assertPublicHost(
  hostname: string,
  resolver: (host: string) => Promise<Array<{ address: string }>> = (h) => dnsLookup(h, { all: true }),
): Promise<boolean> {
  const host = hostname.trim().toLowerCase();
  if (!host || !host.includes(".") || isIP(host)) return false;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return false;
  }
  try {
    const records = await resolver(host);
    if (!records.length) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

function setCachedVerdict(url: string, verdict: LuxuryPhotoVerdict): void {
  const isValid = verdict.status.startsWith("valid_");
  const expiresAt = Date.now() + (isValid ? VALID_TTL_MS : INVALID_TTL_MS);
  if (verdictCache.size >= MAX_CACHE_ENTRIES && !verdictCache.has(url)) {
    const oldest = verdictCache.keys().next().value;
    if (oldest) verdictCache.delete(oldest);
  }
  verdictCache.set(url, { verdict, expiresAt });
}

function cacheFilePath(): string | null {
  const env = process.env.LUXURY_PHOTO_CACHE_PATH?.trim();
  return env || null;
}

export function loadLuxuryPhotoCacheFromDisk(): number {
  const file = cacheFilePath();
  if (!file || !existsSync(file)) return 0;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, { verdict: LuxuryPhotoVerdict; expiresAt: number }>;
    const now = Date.now();
    let loaded = 0;
    for (const [url, entry] of Object.entries(parsed)) {
      if (loaded >= MAX_CACHE_ENTRIES) break;
      if (entry?.verdict?.status && typeof entry.expiresAt === "number" && entry.expiresAt > now) {
        verdictCache.set(url, entry);
        loaded++;
      }
    }
    return loaded;
  } catch {
    return 0;
  }
}

export function saveLuxuryPhotoCacheToDisk(): boolean {
  const file = cacheFilePath();
  if (!file || !dataDirAcceptsWrites()) return false;
  try {
    const now = Date.now();
    const out: Record<string, { verdict: LuxuryPhotoVerdict; expiresAt: number }> = {};
    for (const [url, entry] of verdictCache) {
      if (entry.expiresAt > now) out[url] = entry;
    }
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${randomBytes(8).toString("hex")}.tmp`;
    writeFileSync(tmp, JSON.stringify(out), { mode: 0o600, flag: "wx" });
    renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

/** Snapshot of non-expired cached photo verdicts for request-time filtering (zero I/O). */
export function getCachedPhotoVerdicts(now = Date.now()): ReadonlyMap<string, LuxuryPhotoVerdict> {
  const out = new Map<string, LuxuryPhotoVerdict>();
  for (const [url, entry] of verdictCache) {
    if (entry.expiresAt > now) out.set(url, entry.verdict);
  }
  return out;
}

/** Clear caches (test helper). */
export function clearLuxuryPhotoValidatorCaches(): void {
  verdictCache.clear();
  clientFailures.clear();
}

/** Seed a verdict directly (used by offline scripts and unit tests). */
export function seedLuxuryPhotoVerdict(url: string, verdict: LuxuryPhotoVerdict): void {
  setCachedVerdict(url, verdict);
}

/**
 * Record a client-observed image load failure for a URL verified to belong to the unit.
 * Never accepts arbitrary third-party URLs to prevent cache poisoning.
 */
export function recordClientPhotoFailure(
  photoUrl: string,
  allowedUrls: readonly string[],
  now = Date.now(),
  threshold = CLIENT_FAILURE_THRESHOLD,
): { recorded: boolean; quarantined: boolean } {
  if (!photoUrl || !isSafePublicHttpsUrl(photoUrl)) return { recorded: false, quarantined: false };
  if (!allowedUrls.includes(photoUrl)) return { recorded: false, quarantined: false };

  const prev = (clientFailures.get(photoUrl) ?? []).filter((ts) => now - ts < CLIENT_FAILURE_WINDOW_MS);
  prev.push(now);
  if (clientFailures.size >= CLIENT_FAILURE_MAX_URLS && !clientFailures.has(photoUrl)) {
    const oldest = clientFailures.keys().next().value;
    if (oldest) clientFailures.delete(oldest);
  }
  clientFailures.set(photoUrl, prev);
  const quarantined = prev.length >= threshold;
  if (quarantined) {
    setCachedVerdict(photoUrl, {
      status: "invalid_broken",
      checkedAt: new Date(now).toISOString(),
      reason: "client_load_failures",
    });
  }
  return { recorded: true, quarantined };
}

/** URLs that hit the client failure threshold within the active window. */
export function getFailedLuxuryPhotoUrls(now = Date.now()): ReadonlySet<string> {
  const out = new Set<string>();
  for (const [url, timestamps] of clientFailures) {
    const active = timestamps.filter((ts) => now - ts < CLIENT_FAILURE_WINDOW_MS);
    if (active.length === 0) clientFailures.delete(url);
    else if (active.length >= CLIENT_FAILURE_THRESHOLD) out.add(url);
  }
  return out;
}

/**
 * Fetch and inspect one Luxury photo URL strictly outside the request path.
 * Protects against SSRF, unsafe redirects, oversized downloads, tiny thumbnails,
 * floorplans, and mostly-white placeholder/coming-soon graphics.
 */
export async function validateLuxuryPhoto(
  url: string,
  opts: {
    fetchImpl?: typeof fetch;
    dnsResolver?: (host: string) => Promise<Array<{ address: string }>>;
    now?: number;
  } = {},
): Promise<LuxuryPhotoVerdict> {
  const checkedAt = new Date(opts.now ?? Date.now()).toISOString();
  if (!isSafePublicHttpsUrl(url)) {
    const v: LuxuryPhotoVerdict = { status: "invalid_url", checkedAt, reason: "unsafe_url" };
    setCachedVerdict(url, v);
    return v;
  }
  if (isRejectedLuxuryPhotoUrl(url)) {
    const v: LuxuryPhotoVerdict = { status: "invalid_placeholder", checkedAt, reason: "rejected_url_pattern" };
    setCachedVerdict(url, v);
    return v;
  }
  const cached = verdictCache.get(url);
  if (cached && cached.expiresAt > (opts.now ?? Date.now())) return cached.verdict;

  const parsed = new URL(url);
  const hostOk = await assertPublicHost(parsed.hostname, opts.dnsResolver);
  if (!hostOk) {
    const v: LuxuryPhotoVerdict = { status: "invalid_url", checkedAt, reason: "non_public_host" };
    setCachedVerdict(url, v);
    return v;
  }

  const doFetch = opts.fetchImpl ?? fetch;
  try {
    const res = await doFetch(url, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: "image/jpeg,image/png,image/webp,image/avif;q=0.8" },
    });
    if (!res.ok) {
      await res.body?.cancel();
      const v: LuxuryPhotoVerdict = { status: "invalid_broken", checkedAt, reason: `http_${res.status}` };
      setCachedVerdict(url, v);
      return v;
    }
    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!/^image\/(jpeg|png|webp|avif)/i.test(contentType)) {
      await res.body?.cancel();
      const v: LuxuryPhotoVerdict = { status: "invalid_content_type", checkedAt, reason: "unexpected_content_type" };
      setCachedVerdict(url, v);
      return v;
    }
    const contentLength = Number(res.headers.get("content-length") ?? "0");
    if (contentLength > MAX_IMAGE_BYTES) {
      await res.body?.cancel();
      const v: LuxuryPhotoVerdict = { status: "invalid_broken", checkedAt, reason: "oversized_content_length" };
      setCachedVerdict(url, v);
      return v;
    }
    const reader = res.body?.getReader();
    let bytes: Uint8Array;
    if (reader) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) {
          await reader.cancel();
          const v: LuxuryPhotoVerdict = { status: "invalid_broken", checkedAt, reason: "oversized_body" };
          setCachedVerdict(url, v);
          return v;
        }
        chunks.push(value);
      }
      bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    } else {
      bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        const v: LuxuryPhotoVerdict = { status: "invalid_broken", checkedAt, reason: "oversized_body" };
        setCachedVerdict(url, v);
        return v;
      }
    }

    if (bytes.byteLength < 512) {
      const v: LuxuryPhotoVerdict = { status: "invalid_small", checkedAt, reason: "tiny_byte_length" };
      setCachedVerdict(url, v);
      return v;
    }

    const decoded = decodeListingImage(bytes);
    if (decoded) {
      const stats = statsFromImage(decoded);
      if (stats.width < MIN_WIDTH || stats.height < MIN_HEIGHT) {
        const v: LuxuryPhotoVerdict = {
          status: "invalid_small",
          checkedAt,
          width: stats.width,
          height: stats.height,
          reason: "dimensions_too_small",
        };
        setCachedVerdict(url, v);
        return v;
      }
      const aspect = stats.width / stats.height;
      if (aspect > 3.2 || aspect < 0.4) {
        const v: LuxuryPhotoVerdict = {
          status: "invalid_diagram",
          checkedAt,
          width: stats.width,
          height: stats.height,
          reason: "extreme_aspect_ratio",
        };
        setCachedVerdict(url, v);
        return v;
      }
      if (looksLikeDiagram(stats)) {
        const v: LuxuryPhotoVerdict = {
          status: "invalid_diagram",
          checkedAt,
          width: stats.width,
          height: stats.height,
          reason: "looks_like_diagram_or_floorplan",
        };
        setCachedVerdict(url, v);
        return v;
      }
      if (stats.whiteRatio >= 0.45 && stats.lowSatRatio >= 0.85) {
        const v: LuxuryPhotoVerdict = {
          status: "invalid_placeholder",
          checkedAt,
          width: stats.width,
          height: stats.height,
          reason: "mostly_white_graphic",
        };
        setCachedVerdict(url, v);
        return v;
      }
      const v: LuxuryPhotoVerdict = {
        status: "valid_photo",
        checkedAt,
        width: stats.width,
        height: stats.height,
      };
      setCachedVerdict(url, v);
      return v;
    }

    // WebP/AVIF are not decoded by the pure-JS JPEG/PNG decoder; rely on HTTP 200, safe host, content-type & byte size.
    const v: LuxuryPhotoVerdict = {
      status: /^image\/(webp|avif)/i.test(contentType) ? "valid_photo" : "invalid_broken",
      checkedAt,
      reason: /^image\/(webp|avif)/i.test(contentType) ? "header_verified_modern_format" : "undecodable_image",
    };
    setCachedVerdict(url, v);
    return v;
  } catch {
    const v: LuxuryPhotoVerdict = { status: "invalid_broken", checkedAt, reason: "fetch_error_or_redirect" };
    setCachedVerdict(url, v);
    return v;
  }
}

/** Bounded background batch validator for Luxury lead photo candidates. */
export async function validateLuxuryCatalogPhotosBatch(
  units: readonly CanonicalUnit[],
  opts: {
    concurrency?: number;
    maxUrls?: number;
    perUnitLimit?: number;
    fetchImpl?: typeof fetch;
    dnsResolver?: (host: string) => Promise<Array<{ address: string }>>;
  } = {},
): Promise<{ checked: number; valid: number; invalid: number }> {
  const concurrency = Math.max(1, Math.min(8, opts.concurrency ?? 4));
  const maxUrls = Math.max(1, Math.min(2000, opts.maxUrls ?? 250));
  const perUnitLimit = Math.max(1, Math.min(4, opts.perUnitLimit ?? 2));
  const queue: string[] = [];
  const seen = new Set<string>();
  for (const unit of units) {
    let added = 0;
    for (const url of unit.images ?? []) {
      if (added >= perUnitLimit || queue.length >= maxUrls) break;
      if (seen.has(url) || isRejectedLuxuryPhotoUrl(url)) continue;
      seen.add(url);
      queue.push(url);
      added++;
    }
    if (queue.length >= maxUrls) break;
  }
  let valid = 0;
  let invalid = 0;
  for (let i = 0; i < queue.length; i += concurrency) {
    const batch = queue.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map((url) => validateLuxuryPhoto(url, { fetchImpl: opts.fetchImpl, dnsResolver: opts.dnsResolver })),
    );
    for (const r of results) {
      if (r.status.startsWith("valid_")) valid++;
      else invalid++;
    }
  }
  return { checked: queue.length, valid, invalid };
}
