import { afterEach, describe, expect, it, vi } from "vitest";
import { isLikelyBotTraffic } from "@/lib/privacy-choice";

const posthogMock = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
  reset: vi.fn(),
  logger: { info: vi.fn() },
}));

vi.mock("posthog-js", () => ({ default: posthogMock }));

async function loadPosthog() {
  vi.resetModules();
  return import("@/lib/posthog");
}

describe("posthog init guard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    posthogMock.init.mockClear();
    posthogMock.capture.mockClear();
    posthogMock.identify.mockClear();
    posthogMock.reset.mockClear();
    posthogMock.logger.info.mockClear();
  });

  it("does not call posthog during prerender when the key and host are set", async () => {
    vi.stubEnv("SSR", "true");
    vi.stubEnv("VITE_POSTHOG_KEY", "phc_dummy");
    vi.stubEnv("VITE_POSTHOG_HOST", "https://us.i.posthog.com");

    const loaded = await loadPosthog();

    expect(posthogMock.init).not.toHaveBeenCalled();
    expect(posthogMock.capture).not.toHaveBeenCalled();
    expect(posthogMock.identify).not.toHaveBeenCalled();
    expect(posthogMock.reset).not.toHaveBeenCalled();
    expect(loaded.posthog).toBe(posthogMock);
    expect(loaded.posthogLogger).toBe(posthogMock.logger);
  });

  it("does not call posthog during prerender even if a window global exists", async () => {
    vi.stubEnv("SSR", "true");
    vi.stubGlobal("window", globalThis);
    vi.stubEnv("VITE_POSTHOG_KEY", "phc_dummy");
    vi.stubEnv("VITE_POSTHOG_HOST", "https://us.i.posthog.com");

    await loadPosthog();

    expect(posthogMock.init).not.toHaveBeenCalled();
    expect(posthogMock.capture).not.toHaveBeenCalled();
  });

  it("initializes in the browser and keeps identify and capture on the same client", async () => {
    vi.stubEnv("SSR", "");
    vi.stubGlobal("window", globalThis);
    vi.stubEnv("VITE_POSTHOG_KEY", "phc_dummy");
    vi.stubEnv("VITE_POSTHOG_HOST", "https://us.i.posthog.com");
    vi.stubEnv("MODE", "production");

    const loaded = await loadPosthog();

    expect(posthogMock.init).toHaveBeenCalledTimes(1);
    expect(posthogMock.init).toHaveBeenCalledWith("phc_dummy", expect.objectContaining({
      api_host: "https://us.i.posthog.com",
      capture_exceptions: {
        capture_unhandled_errors: true,
        capture_unhandled_rejections: true,
        capture_console_errors: false,
      },
      logs: {
        serviceName: "rv-marketplace-web",
        environment: "production",
      },
      loaded: expect.any(Function),
    }));
    loaded.posthog.identify("user_1", { email: "dealer@example.com" });
    loaded.posthog.capture("$pageview");
    expect(posthogMock.identify).toHaveBeenCalledWith("user_1", { email: "dealer@example.com" });
    expect(posthogMock.capture).toHaveBeenCalledWith("$pageview");
    expect(loaded.posthogLogger).toBe(posthogMock.logger);
  });

  it.each([
    ["luxury.matchrv.com","/factory-order"],
    ["luxury.matchrv.com","/loki"],
    ["luxury.matchrv.com","/prevost"],
    ["luxury.matchrv.com","/tiffin-diesel"],
    ["luxury.matchrv.com","/luxury-guides/prevost-conversion-comparison"],
    ["newmar.matchrv.com","/"],
    ["matchrv.com","/luxury-registry"],
  ])("disables replay, autocapture and exception payloads for %s%s", async (hostname,pathname) => {
    vi.stubEnv("SSR", "");
    vi.stubGlobal("window", { location:{hostname,pathname} });
    vi.stubEnv("VITE_POSTHOG_KEY", "phc_dummy");
    vi.stubEnv("VITE_POSTHOG_HOST", "https://us.i.posthog.com");
    await loadPosthog();
    expect(posthogMock.init).toHaveBeenCalledWith("phc_dummy",expect.objectContaining({
      disable_session_recording:true, autocapture:false,capture_exceptions:false,
    }));
  });

  it("does not initialize in the browser when the key or host is empty", async () => {
    vi.stubEnv("SSR", "");
    vi.stubGlobal("window", globalThis);
    vi.stubEnv("VITE_POSTHOG_KEY", "");
    vi.stubEnv("VITE_POSTHOG_HOST", "");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await loadPosthog();

    expect(posthogMock.init).not.toHaveBeenCalled();
    expect(error.mock.calls.flat().join("\n")).toContain("VITE_POSTHOG_KEY");
    expect(error.mock.calls.flat().join("\n")).toContain("VITE_POSTHOG_HOST");
  });

  it.each([
    ["Googlebot", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", false],
    ["GPTBot", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.0", false],
    ["ClaudeBot", "Mozilla/5.0 compatible; ClaudeBot/1.0; +claudebot@anthropic.com", false],
    ["HeadlessChrome", "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0.0.0 Safari/537.36", false],
    ["webdriver", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36", true],
  ])("flags %s traffic as bot traffic", (_label, ua, webdriver) => {
    expect(isLikelyBotTraffic(ua, webdriver)).toBe(true);
  });

  it.each([
    ["mobile Safari", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"],
    ["desktop Chrome", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"],
  ])("allows %s human traffic", (_label, ua) => {
    expect(isLikelyBotTraffic(ua, false)).toBe(false);
  });

  it.each([
    ["Googlebot/2.1", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", false],
    ["GPTBot/1.0", "Mozilla/5.0 compatible; GPTBot/1.0", false],
    ["webdriver true", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0.0.0 Safari/537.36", true],
  ])("does not initialize PostHog for %s", async (_label, userAgent, webdriver) => {
    vi.stubEnv("SSR", "");
    vi.stubGlobal("window", { location: { hostname: "luxury.matchrv.com", pathname: "/" } });
    vi.stubGlobal("navigator", { userAgent, webdriver });
    vi.stubEnv("VITE_POSTHOG_KEY", "phc_dummy");
    vi.stubEnv("VITE_POSTHOG_HOST", "https://us.i.posthog.com");

    await loadPosthog();

    expect(posthogMock.init).not.toHaveBeenCalled();
  });
});
