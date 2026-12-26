/**
 * Visitor privacy choice for analytics (opt-out model, honoring Global Privacy Control).
 *
 * Tracking is on by default for U.S. visitors and off when:
 *   - the browser sends the Global Privacy Control signal (navigator.globalPrivacyControl), or
 *   - the visitor opted out on matchrv.com (localStorage "mrv_privacy_optout" = "1").
 *
 * The same storage key is read by the inline script in index.html (before Google
 * Analytics and Clarity load), the homepage (api-server/home/index.html) and /app,
 * which are all on the same origin.
 */
export const OPT_OUT_KEY = "mrv_privacy_optout";
export const BANNER_SEEN_KEY = "mrv_privacy_notice_seen";

declare global {
  interface Window {
    __mrvTrackingOff?: boolean;
  }
  interface Navigator {
    globalPrivacyControl?: boolean;
  }
}

export function gpcOn(): boolean {
  try {
    return typeof navigator !== "undefined" && navigator.globalPrivacyControl === true;
  } catch {
    return false;
  }
}

export function optedOut(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

export const BOT_UA_PATTERN = /Googlebot|Bingbot|DuckDuckBot|Applebot|GPTBot|OAI-SearchBot|ClaudeBot|PerplexityBot|AhrefsBot|SemrushBot|Bytespider|YandexBot|Baiduspider|facebookexternalhit|Slackbot|Twitterbot|LinkedInBot|HeadlessChrome|Playwright|Puppeteer|Lighthouse|Chrome-Lighthouse/i;

export function isLikelyBotTraffic(ua?: string, webdriver?: boolean): boolean {
  try {
    const isWebdriver = webdriver ?? (typeof navigator !== "undefined" && navigator.webdriver === true);
    if (isWebdriver) return true;
    const userAgent = ua ?? (typeof navigator !== "undefined" ? (navigator.userAgent ?? "") : "");
    return BOT_UA_PATTERN.test(userAgent);
  } catch {
    return false;
  }
}

/** True when analytics may run on this page view. False on the server (prerender) or for bots/crawlers. */
export function trackingAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (window.__mrvTrackingOff === true) return false;
  if (isLikelyBotTraffic()) return false;
  return !gpcOn() && !optedOut();
}

/**
 * Save the visitor's choice. Opting out reloads the page so scripts that already
 * loaded (Google Analytics, Clarity, PostHog) stop for this visit too.
 */
export function setOptOut(out: boolean, reload = true): void {
  try {
    if (out) localStorage.setItem(OPT_OUT_KEY, "1");
    else localStorage.removeItem(OPT_OUT_KEY);
    localStorage.setItem(BANNER_SEEN_KEY, "1");
  } catch {
    /* storage blocked: nothing to save */
  }
  if (reload && typeof window !== "undefined") window.location.reload();
}

export function noticeSeen(): boolean {
  try {
    return localStorage.getItem(BANNER_SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

export function markNoticeSeen(): void {
  try {
    localStorage.setItem(BANNER_SEEN_KEY, "1");
  } catch {
    /* ignore */
  }
}
