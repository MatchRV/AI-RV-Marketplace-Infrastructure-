/**
 * Responsible HTTP client for authorized/public converter inventory adapters.
 * Enforces host allowlisting, SSRF public-IP checks, robots.txt Disallow &
 * Crawl-delay directives, bounded retries, rate limiting, and size caps.
 */
import { isSafePublicHttpsUrl } from "../../lib/luxury-photos";
import { assertPublicHost } from "../luxury-photo-validator";

export const CONVERTER_USER_AGENT = "MatchRV-InventoryBot/1.0 (+https://luxury.matchrv.com)";
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RETRIES = 2;

export interface RobotsRules {
  disallow: string[];
  allow: string[];
  crawlDelayMs: number;
}

/** Parse robots.txt rules applicable to MatchRV-InventoryBot or `*`. */
export function parseRobotsTxt(text: string, agentToken = "matchrv-inventorybot"): RobotsRules {
  const lines = text.split(/\r?\n/);
  type Group = { agents: string[]; disallow: string[]; allow: string[]; crawlDelayMs: number };
  const groups: Group[] = [];
  let current: Group | null = null;
  let sawRule = false;

  for (const rawLine of lines) {
    const clean = rawLine.replace(/#.*$/, "").trim();
    if (!clean) continue;
    const colon = clean.indexOf(":");
    if (colon <= 0) continue;
    const key = clean.slice(0, colon).trim().toLowerCase();
    const val = clean.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!current || sawRule) {
        current = { agents: [], disallow: [], allow: [], crawlDelayMs: 0 };
        groups.push(current);
        sawRule = false;
      }
      current.agents.push(val.toLowerCase());
      continue;
    }
    if (!current) continue;
    sawRule = true;
    if (key === "disallow" && val) current.disallow.push(val);
    else if (key === "allow" && val) current.allow.push(val);
    else if (key === "crawl-delay") {
      const secs = Number(val);
      if (Number.isFinite(secs) && secs >= 0 && secs <= 60) {
        current.crawlDelayMs = Math.max(current.crawlDelayMs, Math.round(secs * 1000));
      }
    }
  }

  const specific = groups.filter((g) => g.agents.some((a) => agentToken.includes(a) && a !== "*"));
  const chosen = specific.length > 0 ? specific : groups.filter((g) => g.agents.includes("*"));
  return {
    disallow: chosen.flatMap((g) => g.disallow),
    allow: chosen.flatMap((g) => g.allow),
    crawlDelayMs: chosen.reduce((max, g) => Math.max(max, g.crawlDelayMs), 0),
  };
}

function robotsPatternMatches(pattern: string, pathWithQuery: string): boolean {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  const endAnchored = escaped.endsWith("\\$") ? `${escaped.slice(0, -2)}$` : escaped;
  return new RegExp(`^${endAnchored}`).test(pathWithQuery);
}

/** Longest-match robots.txt evaluation (allow wins on equal length). */
export function isPathAllowedByRobots(rules: RobotsRules, rawPath: string): boolean {
  const pathWithQuery = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  let bestAllow = -1;
  let bestDisallow = -1;
  for (const p of rules.allow) {
    if (robotsPatternMatches(p, pathWithQuery)) bestAllow = Math.max(bestAllow, p.length);
  }
  for (const p of rules.disallow) {
    if (robotsPatternMatches(p, pathWithQuery)) bestDisallow = Math.max(bestDisallow, p.length);
  }
  if (bestDisallow < 0) return true;
  return bestAllow >= bestDisallow;
}

export class ConverterHttpClient {
  private lastRequestAt = 0;

  constructor(
    private readonly allowedHosts: readonly string[],
    private readonly opts: {
      fetchImpl?: typeof fetch;
      dnsResolver?: (host: string) => Promise<Array<{ address: string }>>;
      minDelayMs?: number;
    } = {},
  ) {}

  private async pace(delayMs: number): Promise<void> {
    const min = Math.max(0, delayMs);
    if (min === 0) return;
    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < min) {
      await new Promise((r) => setTimeout(r, min - elapsed));
    }
    this.lastRequestAt = Date.now();
  }

  async fetchText(
    url: string,
    extraDelayMs = 0,
  ): Promise<{ ok: boolean; status: number; text: string; url: string }> {
    if (!isSafePublicHttpsUrl(url)) {
      throw new Error(`Refusing unsafe converter URL: ${url}`);
    }
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (!this.allowedHosts.some((h) => h.toLowerCase() === host)) {
      throw new Error(`Host not in converter allowlist: ${host}`);
    }
    const hostPublic = await assertPublicHost(host, this.opts.dnsResolver);
    if (!hostPublic) {
      throw new Error(`Converter host failed public-IP check: ${host}`);
    }

    const doFetch = this.opts.fetchImpl ?? fetch;
    const delay = Math.max(this.opts.minDelayMs ?? 1000, extraDelayMs);
    let lastErr: unknown;
    let currentUrl = url;
    let redirects = 0;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      await this.pace(attempt === 0 && redirects === 0 ? delay : delay + attempt * 750);
      try {
        const res = await doFetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          headers: {
            "User-Agent": CONVERTER_USER_AGENT,
            Accept: "text/html,text/plain;q=0.9,*/*;q=0.5",
          },
        });
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get("location");
          await res.body?.cancel();
          if (!location || redirects >= 2 || ![301, 302, 303, 307, 308].includes(res.status)) {
            return { ok: false, status: res.status, text: "", url: currentUrl };
          }
          let nextUrl: URL;
          try {
            nextUrl = new URL(location, currentUrl);
          } catch {
            return { ok: false, status: res.status, text: "", url: currentUrl };
          }
          if (!isSafePublicHttpsUrl(nextUrl.toString())) {
            return { ok: false, status: res.status, text: "", url: currentUrl };
          }
          const nextHost = nextUrl.hostname.toLowerCase();
          if (!this.allowedHosts.some((h) => h.toLowerCase() === nextHost)) {
            return { ok: false, status: res.status, text: "", url: currentUrl };
          }
          const nextPublic = await assertPublicHost(nextHost, this.opts.dnsResolver);
          if (!nextPublic) {
            return { ok: false, status: res.status, text: "", url: currentUrl };
          }
          currentUrl = nextUrl.toString();
          redirects++;
          attempt = -1; // reset retry budget for the new hop (bounded by redirects <= 2)
          continue;
        }
        if (res.status >= 500 && attempt < MAX_RETRIES) {
          await res.body?.cancel();
          continue;
        }
        if (!res.ok) {
          await res.body?.cancel();
          return { ok: false, status: res.status, text: "", url: currentUrl };
        }
        const reader = res.body?.getReader();
        let text = "";
        if (reader) {
          const chunks: Uint8Array[] = [];
          let total = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > MAX_BODY_BYTES) {
              await reader.cancel();
              throw new Error(`Converter response exceeded ${MAX_BODY_BYTES} bytes`);
            }
            chunks.push(value);
          }
          text = Buffer.concat(chunks).toString("utf8");
        } else {
          text = (await res.text()).slice(0, MAX_BODY_BYTES);
        }
        return { ok: true, status: res.status, text, url: currentUrl };
      } catch (err) {
        lastErr = err;
        if (attempt >= MAX_RETRIES) break;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error("Converter fetch failed");
  }
}
