// UI-only test of the compiled bundle; every API response is fictional and
// all off-origin traffic is blocked. Does not start the MatchRV API server.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

const allowedLocal = process.env.LUXURY_BROWSER_CHECK_LOCAL === "1";
const allowedCi = process.env.GITHUB_ACTIONS === "true" && process.env.RUNNER_ENVIRONMENT === "github-hosted";
assert(allowedLocal || allowedCi, "Set LUXURY_BROWSER_CHECK_LOCAL=1 or run on github-hosted CI runner");

const root = fileURLToPath(new URL("../../artifacts/rv-marketplace/dist/public/", import.meta.url));
const out = resolve("luxury-ui-check");
await mkdir(out, { recursive: true });
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (pathname.startsWith("/api/")) {
      res.writeHead(500).end("Unmocked API");
      return;
    }
    let file = resolve(root, "." + pathname);
    assert(file === root.slice(0, -1) || file.startsWith(root));
    try {
      if (!(await stat(file)).isFile()) file = resolve(root, "index.html");
    } catch {
      if (extname(pathname)) {
        res.writeHead(404).end();
        return;
      }
      file = resolve(root, "index.html");
    }
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://luxury.localhost:" + server.address().port;
const browser = await chromium.launch({ headless: true, args: ["--disable-background-networking"] });
const received = [];
const photoFailures = [];
const catalogRequests = [];
const listing = {
  id: "lx_fictional",
  make: "Newmar",
  model: "King Aire",
  year: 2016,
  priceUsd: 700000,
  region: "West",
  reviewedAt: "2026-12-23T00:00:00.000Z",
  expiresAt: "2027-01-22T00:00:00.000Z",
};
// Valid 2x2 PNG bytes so offline image-fallback assertions verify real naturalWidth >= 2 with zero external traffic.
const VALID_IMG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGNgYPjPAAQAAskBAcT1hLAAAAAASUVORK5CYII=",
  "base64",
);
const VALID_IMG_DATA = "/__test-coach.png";
const BROKEN_IMG_URL = origin + "/does-not-exist-broken.jpg";
const mockCatalogItems = [
  {
    id: "card-fallback",
    year: 2024,
    make: "Newmar",
    model: "King Aire 4595",
    rvType: "class_a",
    priceUsd: 1150000,
    lengthFt: 45,
    city: "Bradenton",
    state: "FL",
    photo: BROKEN_IMG_URL,
    photos: [BROKEN_IMG_URL, origin + VALID_IMG_DATA],
    dealerKey: "mock-dealer",
    condition: "new",
    slideouts: 3,
  },
  {
    id: "card-por",
    year: 2025,
    make: "Emerald Luxury Coaches",
    model: "Prevost H3-45",
    rvType: "class_a",
    priceUsd: 0,
    priceOnRequest: true,
    priceRangeHint: { minUsd: 1449000, maxUsd: 2199000, count: 2, label: "$1,449,000–$2,199,000" },
    lengthFt: 45,
    city: "Murfreesboro",
    state: "TN",
    photo: origin + VALID_IMG_DATA,
    photos: [origin + VALID_IMG_DATA],
    dealerKey: "mock-emerald",
    condition: "used",
    slideouts: 4,
    conversionBuilder: "Emerald Luxury Coaches",
    chassisPlatform: "Prevost H3-45",
  },
  {
    id: "card-all-broken",
    year: 2023,
    make: "Tiffin",
    model: "Zephyr 45PZ",
    rvType: "class_a",
    priceUsd: 625000,
    city: "Red Bay",
    state: "AL",
    photo: BROKEN_IMG_URL,
    photos: [BROKEN_IMG_URL],
    dealerKey: "mock-dealer",
    condition: "used",
    slideouts: 4,
  },
];
let rejectFactory = true;

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, serviceWorkers: "block" });
  await context.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname === VALID_IMG_DATA) {
      return route.fulfill({ status: 200, contentType: "image/png", body: VALID_IMG_BYTES });
    }
    if (!u.pathname.startsWith("/api/")) return route.continue();
    const req = route.request();
    if (u.pathname === "/api/luxury/catalog/summary") {
      return route.fulfill({
        json: {
          total: 3,
          flagshipTotal: 3,
          prevostTotal: 1,
          completeGalleryTotal: 2,
          duplicatesCollapsed: 1,
          brands: [
            {
              make: "Newmar",
              total: 1,
              flagshipCount: 1,
              photo: origin + VALID_IMG_DATA,
              photos: [origin + VALID_IMG_DATA],
              title: "2024 Newmar King Aire",
              priceRange: { minUsd: 1150000, maxUsd: 1150000, count: 1, label: "Starting at $1,150,000" },
            },
          ],
          converters: [
            {
              make: "Emerald Luxury Coaches",
              total: 1,
              photo: origin + VALID_IMG_DATA,
              photos: [origin + VALID_IMG_DATA],
              title: "2025 Emerald Prevost H3-45",
              priceRange: { minUsd: 1449000, maxUsd: 2199000, count: 2, label: "$1,449,000–$2,199,000" },
            },
          ],
          slideCounts: { "2": 0, "3": 1, "4": 2 },
          hero: { photo: origin + VALID_IMG_DATA, photos: [origin + VALID_IMG_DATA], title: "2024 Newmar King Aire" },
          snapshotVersion: "fictional",
        },
      });
    }
    if (u.pathname === "/api/swipe/catalog") {
      catalogRequests.push(u.search);
      if (u.searchParams.get("make") === "LOKI Coach") {
        return route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 24, hasMore: false, nextOffset: null, snapshotVersion: "fictional" } });
      }
      const disclosedOnly = u.searchParams.get("price_disclosed") === "1";
      const items = disclosedOnly ? mockCatalogItems.filter((c) => !c.priceOnRequest) : mockCatalogItems;
      return route.fulfill({ json: { items, total: items.length, offset: 0, limit: 24, hasMore: false, nextOffset: null, snapshotVersion: "fictional" } });
    }
    if (u.pathname === "/api/luxury/photo-failure") {
      photoFailures.push(req.postDataJSON());
      return route.fulfill({ json: { recorded: true, quarantined: false } });
    }
    if (u.pathname === "/api/luxury/agent/concierge") {
      return route.fulfill({
        json: {
          intent: "compare_flagships",
          message: "Synthetic concierge comparison reply.",
          coaches: [],
          totalMatching: 0,
          comparison: [{ brand: "Newmar", chassisOrPlatform: "Spartan", flagshipModels: ["King Aire"], keyNotes: "Synthetic note." }],
          nextActions: [{ label: "Join Registry", href: "/luxury-registry" }],
          disclaimer: "Synthetic test response.",
        },
      });
    }
    if (u.pathname === "/api/contact" && req.method() === "POST") {
      received.push({ path: u.pathname, body: req.postDataJSON() });
      return route.fulfill({ json: { ok: true } });
    }
    if (u.pathname === "/api/luxury/collection") return route.fulfill({ json: { items: [listing] } });
    if (req.method() === "POST" && u.pathname.startsWith("/api/luxury/")) {
      const body = req.postDataJSON();
      received.push({ path: u.pathname, body });
      if (u.pathname.endsWith("/factory") && rejectFactory) {
        rejectFactory = false;
        return route.fulfill({ status: 503, json: { error: "Synthetic transient failure" } });
      }
      return route.fulfill({ json: { ok: true, id: "lx_fictional_receipt", ...(u.pathname.endsWith("/registry") ? { withdrawalCode: "a".repeat(48) } : {}) } });
    }
    return route.fulfill({ json: {} });
  });

  const page = await context.newPage();
  const fatal = [];
  page.on("pageerror", (error) => fatal.push(String(error)));
  const waitVisible = (loc) => loc.waitFor({ state: "visible", timeout: 15000 });
  const campaign = "?utm_source=youtube&utm_medium=video&utm_campaign=luxury_andrew_steele";
  await page.goto(origin + "/" + campaign);
  await waitVisible(page.getByRole("heading", { name: "A more personal way to buy or sell." }));
  assert.match(await page.getByRole("link", { name: "Plan a build" }).getAttribute("href"), /utm_campaign=luxury_andrew_steele/);

  // Priority 2: Grouped nav (Buy / Build / Sell / Tools + single primary CTA)
  await waitVisible(page.getByTestId("luxury-nav-buy"));
  await waitVisible(page.getByTestId("luxury-nav-sell"));
  await waitVisible(page.getByTestId("luxury-nav-tools"));
  await waitVisible(page.getByTestId("luxury-primary-cta"));
  await page.getByTestId("luxury-nav-buy").click();
  await waitVisible(page.getByRole("menuitem", { name: /Prevost Conversions/i }));
  await page.keyboard.press("Escape");

  // Priority 4: Shared LuxuryFilterFields labels, identical option lists, bidirectional URL sync & UTM preservation
  const readOptions = (loc) => loc.locator("option").evaluateAll((els) => els.map((e) => [e.value, e.textContent?.trim()]));
  const heroCondOpts = await readOptions(page.getByTestId("hero-filter-condition"));
  const catCondOpts = await readOptions(page.getByTestId("filter-condition"));
  assert.deepEqual(catCondOpts, heroCondOpts, "Hero and catalog condition options must be identical");
  assert.deepEqual(heroCondOpts.map(([, label]) => label), ["New & pre-owned", "New", "Pre-owned"]);
  assert.doesNotMatch(JSON.stringify(catCondOpts), /New & Used/i);

  const heroBrandOpts = await readOptions(page.getByTestId("hero-filter-brand"));
  const catBrandOpts = await readOptions(page.getByTestId("filter-brand"));
  assert.deepEqual(catBrandOpts, heroBrandOpts, "Hero and catalog brand options must be identical");
  assert.equal(await page.getByLabel("Brand or converter", { exact: true }).count(), 2, "Both hero and catalog must use 'Brand or converter' label");

  // Hero -> URL -> Catalog sync (preserving UTM campaign)
  await page.getByTestId("hero-filter-brand").selectOption("Newmar");
  await page.getByTestId("hero-filter-condition").selectOption("new");
  await page.getByTestId("luxury-hero-finder").getByRole("button", { name: /View coaches/i }).click();
  await page.waitForFunction(() => window.location.search.includes("make=Newmar") && window.location.search.includes("condition=new"));
  assert.match(new URL(page.url()).search, /utm_campaign=luxury_andrew_steele/, "Hero submit must preserve UTM params");
  assert.equal(await page.getByTestId("filter-brand").inputValue(), "Newmar");
  assert.equal(await page.getByTestId("filter-condition").inputValue(), "new");

  // Reset hero filter back to all (preserving UTM) before broken-photo verification
  await page.getByTestId("hero-filter-brand").selectOption("");
  await page.getByTestId("hero-filter-condition").selectOption("");
  await page.getByTestId("luxury-hero-finder").getByRole("button", { name: /View coaches/i }).click();
  await page.waitForFunction(() => !window.location.search.includes("make=Newmar"));
  assert.match(new URL(page.url()).search, /utm_campaign=luxury_andrew_steele/, "Resetting filters must preserve UTM params");

  // Verify budget dropdown parity inside expanded catalog filters
  await page.getByTestId("toggle-more-filters").click();
  const heroBudgetOpts = await readOptions(page.getByTestId("hero-filter-budget"));
  const catBudgetOpts = await readOptions(page.getByTestId("filter-budget"));
  assert.deepEqual(catBudgetOpts, heroBudgetOpts, "Hero and catalog budget options must be identical");
  await page.getByTestId("toggle-more-filters").click();

  // Verify broken-first-photo falls back and all-broken card disappears cleanly once scrolled into view (loading="lazy").
  await page.locator("#luxury-explorer").scrollIntoViewIfNeeded();
  await page.waitForSelector('[data-unit-id="card-fallback"]', { state: "visible", timeout: 15000 });
  await page.locator('[data-unit-id="card-fallback"]').scrollIntoViewIfNeeded();
  await page.waitForSelector('[data-unit-id="card-all-broken"]', { state: "detached", timeout: 15000 });
  assert(photoFailures.some((p) => p.unitId === "card-all-broken"), "Expected photo failure telemetry for broken card");
  const fallbackSrc = await page.locator('[data-unit-id="card-fallback"] img').getAttribute("src");
  assert.equal(fallbackSrc, origin + VALID_IMG_DATA, "Expected fallback to second valid exterior photo");

  // Priority 1 & 5: Clean titles, priceRangeHint, Request price modal, Price disclosed filter & priced_first sort
  const porCard = page.locator('[data-unit-id="card-por"]');
  await waitVisible(porCard);
  const porText = await porCard.innerText();
  assert.match(porText, /\$1,449,000–\$2,199,000/);
  assert.doesNotMatch(porText, /2024-PREVOST-H3-45-EMERA/);
  await porCard.getByTestId("card-request-price").click();
  const modal = page.getByTestId("price-request-modal");
  await waitVisible(modal);
  assert.equal(await modal.locator('[aria-invalid="true"]').count(), 0, "No premature aria-invalid in modal");
  await modal.locator("#pr-email").fill("price@example.test");
  await modal.locator('input[type="checkbox"]').check();
  await modal.getByRole("button", { name: /Request verified price/i }).click();
  await waitVisible(modal.getByText("Price request received"));
  await modal.getByRole("button", { name: "Return to catalog" }).click();

  await page.getByTestId("filter-sort").selectOption("priced_first");
  await page.getByTestId("filter-price-disclosed").click();
  await page.waitForFunction(() => !document.querySelector('[data-unit-id="card-por"]'), { timeout: 10000 });
  assert(catalogRequests.some((qs) => qs.includes("price_disclosed=1") && qs.includes("sort=priced_first")));
  // Catalog -> URL -> Hero sync + UTM preservation
  assert.match(new URL(page.url()).search, /utm_campaign=luxury_andrew_steele/, "Catalog filters must preserve UTM params");
  assert.equal(await page.getByTestId("hero-filter-price-disclosed").isChecked(), true, "Hero price-disclosed toggle must sync from catalog");

  // Priority 6: Trust signals ("What 'verified' means", Jonathan Kitchel, phone/SMS)
  await waitVisible(page.getByRole("heading", { name: /What “verified” means|What "verified" means/i }));
  await waitVisible(page.getByTestId("luxury-advisor-strip"));
  assert.match(await page.getByTestId("luxury-call-link").getAttribute("href"), /^tel:\+12533308317$/);
  assert.match(await page.getByTestId("luxury-text-link").getAttribute("href"), /^sms:\+12533308317$/);

  // Priority 7: 2-step Find My Coach form (zero premature aria-invalid, inline validation, optional ideal coach)
  const fmc = page.getByTestId("find-my-coach-form");
  await fmc.scrollIntoViewIfNeeded();
  assert.equal(await fmc.locator('[aria-invalid="true"]').count(), 0, "Must have zero aria-invalid before user input");
  await fmc.getByRole("button", { name: "Start my coach search" }).click();
  assert((await fmc.locator('[aria-invalid="true"]').count()) >= 2, "Expected inline validation errors on empty submit");
  await fmc.locator("#fmc-budget").selectOption("$600,000–$1 million");
  await fmc.locator("#fmc-email").fill("fmc@example.test");
  await fmc.locator('input[name="consent"]').check();
  await fmc.getByRole("button", { name: "Start my coach search" }).click();
  await waitVisible(page.getByRole("heading", { name: "Your coach search is underway." }));

  // Priority 8: JSON-LD FAQPage & ItemList on home
  const jsonLdTypes = await page.evaluate(() =>
    Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((el) => {
      try {
        return JSON.parse(el.textContent || "{}")["@type"];
      } catch {
        return null;
      }
    }),
  );
  assert(jsonLdTypes.includes("FAQPage"), "Expected FAQPage JSON-LD on Luxury home");
  assert(jsonLdTypes.includes("ItemList"), "Expected ItemList JSON-LD on Luxury home");

  await page.screenshot({ path: resolve(out, "home-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const notice = page.getByRole("region", { name: "Privacy notice" });
  await waitVisible(notice);
  assert.notEqual(await notice.evaluate((el) => getComputedStyle(el).position), "fixed");
  await page.screenshot({ path: resolve(out, "home-mobile-first-visit.png"), fullPage: true });
  await notice.getByRole("button", { name: "Opt out", exact: true }).click();
  await notice.waitFor({ state: "hidden", timeout: 15000 });
  await waitVisible(page.getByRole("heading", { name: "A more personal way to buy or sell." }));
  await page.screenshot({ path: resolve(out, "home-mobile.png"), fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "Mobile home horizontal overflow");

  // Verify mobile drawer works
  await page.getByTestId("luxury-mobile-menu-btn").click();
  await waitVisible(page.getByTestId("luxury-mobile-drawer"));
  await page.keyboard.press("Escape");

  // Test /loki dedicated storefront on mobile & desktop with slide filter tabs and empty state.
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(origin + "/loki" + campaign);
  await waitVisible(page.getByRole("heading", { name: /LOKI Coach/i }).first());
  for (const tabLabel of ["Double slide", "Triple slide", "Quad slide"]) {
    await page.getByRole("button", { name: new RegExp(tabLabel, "i") }).click();
  }
  await page.screenshot({ path: resolve(out, "loki-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "Mobile /loki horizontal overflow");
  await page.screenshot({ path: resolve(out, "loki-mobile.png"), fullPage: true });

  // Test new buyer guides & campaign landing pages
  for (const [routePath, headingRe] of [
    ["/luxury-guides", /Luxury Motorcoach Buyer Guides/i],
    ["/luxury-guides/prevost-conversion-comparison", /Prevost Conversion Comparison/i],
    ["/prevost", /Verified Prevost Conversions for Sale/i],
    ["/tiffin-diesel", /Tiffin Class A Diesel Pushers for Sale/i],
  ]) {
    await page.goto(origin + routePath + campaign);
    await waitVisible(page.getByRole("heading", { name: headingRe }).first());
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "Mobile overflow: " + routePath);
  }

  async function open(path, title) {
    await page.goto(origin + path + campaign);
    await waitVisible(page.getByRole("heading", { name: title, exact: true }));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "Mobile overflow: " + path);
    await page.screenshot({ path: resolve(out, path.slice(1) + ".png"), fullPage: true });
  }
  async function basic({ kind, brand = true, model = "", budget = true }) {
    const form = page.locator("form").filter({ has: page.getByLabel("Name", { exact: true }) });
    await form.getByLabel("Name", { exact: true }).fill("Synthetic Buyer");
    await form.getByLabel("Email", { exact: true }).fill("buyer@example.test");
    if (brand) await form.getByLabel("Coach brand / conversion builder").selectOption("Newmar");
    if (model) await form.getByLabel("Model or floorplan").fill(model);
    if (budget) await form.getByLabel(kind === "seller" ? "Asking price (USD)" : "Maximum budget (USD)").fill("700000");
    if (kind === "seller") {
      await form.getByLabel("Model / conversion year").fill("2016");
      await form.getByLabel("Region (no street address)").fill("West");
    }
    const consent = form.getByRole("checkbox");
    const before = received.length;
    await form.getByRole("button", { name: kind === "factory" ? "Request an order consultation" : kind === "seller" ? "Submit my application" : kind === "registry" ? "Request matching alerts" : "Request details", exact: true }).click();
    assert.equal(received.length, before, "No consent must not send");
    await consent.check();
    await form.getByRole("button", { name: kind === "factory" ? "Request an order consultation" : kind === "seller" ? "Submit my application" : kind === "registry" ? "Request matching alerts" : "Request details", exact: true }).click();
    if (kind === "factory") {
      await waitVisible(page.getByText("Synthetic transient failure", { exact: true }));
      await form.getByRole("button", { name: "Request an order consultation", exact: true }).click();
    }
    await waitVisible(page.getByRole("heading", { name: "Request received", exact: true }));
    const last = received.at(-1);
    assert.equal(last.path, "/api/luxury/requests/" + kind);
    assert.equal(last.body.consent, true);
    assert.equal(last.body.utm_campaign, "luxury_andrew_steele");
    if (kind === "collection-interest") assert.equal(last.body.listingId, listing.id);
  }
  await open("/factory-order", "Factory Order Concierge");
  await basic({ kind: "factory", model: "King Aire" });
  await open("/seller-application", "Sell your luxury coach");
  await basic({ kind: "seller", model: "King Aire" });
  await open("/private-collection", "The Private Collection");
  await page.getByRole("button", { name: "Request details", exact: true }).click();
  await basic({ kind: "collection-interest", brand: false, budget: false });
  await open("/luxury-registry", "The Luxury Registry");
  await basic({ kind: "registry", model: "King Aire" });
  await waitVisible(page.getByText("a".repeat(48), { exact: true }));
  await page.getByLabel("Enrollment reference").fill("lx_fictional_receipt");
  await page.getByLabel("Withdrawal code", { exact: true }).fill("a".repeat(48));
  await page.getByRole("button", { name: "Withdraw alerts", exact: true }).click();
  await waitVisible(page.getByText("Enrollment withdrawn.", { exact: true }));
  assert.equal(received.at(-1).path, "/api/luxury/registry/withdraw");
  assert.deepEqual(fatal, [], "Unexpected browser runtime error");
  console.log("PASS compiled desktop/mobile layout, grouped nav, unified filters, pricing transparency, trust strip, 2-step form, guides/campaigns, JSON-LD, /loki, and 4 consent-gated forms");
  await context.close();
  // The same ShopExplorer powers both branded and general inventory.
  const { checkDiscovery } = await import("./discovery-browser-check.mjs");
  await checkDiscovery(browser, "http://localhost:" + server.address().port, VALID_IMG_BYTES);
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
}
