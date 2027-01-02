/**
 * 390px shop flow: search -> grid and swipe -> listing details -> dealer inquiry form.
 * Does not submit an inquiry.
 *
 *   pnpm --filter @workspace/scripts run e2e-mobile-shop
 */
import { chromium, type Page } from "playwright";
import { copyFileSync } from "node:fs";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const SHOTS = process.env.E2E_SHOTS ?? "/opt/cursor/artifacts/mobile-390";
mkdirSync(SHOTS, { recursive: true });

async function shot(page: Page, name: string, fullPage = false) {
  const tmp = resolve("/tmp/mobile-390", name);
  mkdirSync("/tmp/mobile-390", { recursive: true });
  await page.screenshot({ path: tmp, fullPage });
  try { copyFileSync(tmp, resolve(SHOTS, name)); } catch { /* artifact mount can fail the close after a good write */ }
}

async function dismissCookies(page: Page) {
  const ok = page.getByRole("button", { name: "OK", exact: true });
  if (await ok.count()) await ok.tap();
}

async function openOnFirstTap(page: Page, tap: () => Promise<void>, label: string, notes: string[]) {
  await tap();
  try {
    await page.locator("[role=dialog]").waitFor({ timeout: 4000 });
    notes.push(`${label} opened details on the first tap`);
  } catch {
    await tap();
    await page.locator("[role=dialog]").waitFor({ timeout: 8000 });
    notes.push(`${label} needed a second tap`);
  }
}

async function main() {
  const chrome = [process.env.PW_CHROMIUM, "/usr/local/bin/chrome", "/opt/google/chrome/chrome", "/opt/pw-browsers/chromium"].find((path) => path && existsSync(path));
  const browser = await chromium.launch(chrome ? { executablePath: chrome } : {});
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const notes: string[] = [];

  await page.goto(`${BASE}/shop?view=grid`, { waitUntil: "networkidle" });
  await dismissCookies(page);
  await page.locator("#shop-search").fill("travel trailer");
  await page.getByRole("button", { name: "Search" }).tap();
  await page.locator("[data-testid=shop-grid-card]").first().waitFor({ timeout: 30000 });
  await shot(page, "01-search-grid.png", true);
  await shot(page, "01-search-grid-viewport.png");

  const card = page.locator("[data-testid=shop-grid-card]").first();
  const before = page.url();
  await openOnFirstTap(page, () => card.locator("button").first().tap(), "grid card", notes);
  if (page.url() !== before && !page.url().includes("/shop")) notes.push(`grid tap navigated away to ${page.url()}`);
  await shot(page, "02-grid-details.png", true);
  await shot(page, "02-grid-details-viewport.png");

  const ask = page.getByTestId("check-availability");
  if (await ask.count()) {
    await ask.tap();
    const form = page.locator("form[aria-label='Check availability']");
    await form.waitFor({ timeout: 8000 });
    await form.scrollIntoViewIfNeeded();
    notes.push("grid details reached the dealer inquiry form");
  } else {
    notes.push("grid details did not show the dealer inquiry button");
  }
  await shot(page, "03-grid-inquiry.png", true);

  await page.goto(`${BASE}/shop?view=swipe`, { waitUntil: "networkidle" });
  await dismissCookies(page);
  const swipe = page.getByTestId("swipe-card");
  await swipe.waitFor({ timeout: 30000 });
  await shot(page, "04-swipe.png", true);
  await openOnFirstTap(page, () => swipe.tap(), "swipe card", notes);
  await shot(page, "05-swipe-details.png", true);
  await page.getByTestId("check-availability").tap();
  const swipeForm = page.locator("form[aria-label='Check availability']");
  await swipeForm.waitFor({ timeout: 8000 });
  await swipeForm.scrollIntoViewIfNeeded();
  notes.push("swipe details reached the dealer inquiry form");
  await shot(page, "06-swipe-inquiry.png", true);

  await page.goto(`${BASE}/shop?view=grid`, { waitUntil: "networkidle" });
  await dismissCookies(page);
  const full = page.getByTestId("card-full-page").first();
  await full.tap();
  await page.waitForURL(/\/listing\//, { timeout: 15000 });
  await page.locator("h1").first().waitFor({ timeout: 20000 });
  await shot(page, "07-listing-detail.png", true);
  await page.locator("[data-listing-cta] button").first().tap();
  const form = page.locator("[role=dialog]#contact-dealer-form");
  await form.waitFor({ timeout: 10000 });
  await form.scrollIntoViewIfNeeded();
  notes.push("full listing reached the dealer inquiry form");
  await shot(page, "08-listing-inquiry.png", true);

  await page.goto(`${BASE}/shop?view=grid`, { waitUntil: "networkidle" });
  await dismissCookies(page);
  await page.getByRole("button", { name: "Filters" }).tap();
  await page.getByRole("form", { name: "Filter inventory" }).waitFor({ timeout: 8000 });
  await shot(page, "09-discover-filters.png", true);
  await shot(page, "09-discover-filters-viewport.png");
  const typeSelect = page.locator("form[aria-label='Filter inventory'] select").first();
  if (await typeSelect.count()) {
    const options = await typeSelect.locator("option").allTextContents();
    const travel = options.find((label) => /travel trailer/i.test(label));
    if (travel) await typeSelect.selectOption({ label: travel });
  }
  const apply = page.getByRole("button", { name: "Show results" });
  if (await apply.count()) await apply.tap();
  else await page.getByRole("button", { name: "Apply filters" }).tap();
  await page.locator("[data-testid=shop-grid-card]").first().waitFor({ timeout: 30000 });
  notes.push("Discover filters opened and returned grid results");
  await shot(page, "10-discover-filters-applied.png", true);
  await shot(page, "10-discover-filters-applied-viewport.png");

  await page.goto(`${BASE}/tow-fit`, { waitUntil: "networkidle" });
  await dismissCookies(page);
  await page.getByRole("heading", { name: "Tow Fit" }).waitFor({ timeout: 15000 });
  await page.locator("select").first().selectOption("Ford");
  await page.locator("select").nth(1).selectOption("2024");
  await page.getByLabel("Verified trailer rating (lb)").fill("10000");
  await page.getByLabel("Loaded trailer weight (lb)").fill("8000");
  await page.getByRole("status").waitFor({ timeout: 5000 });
  const towStatus = await page.getByRole("status").innerText();
  if (!/below the trailer rating/i.test(towStatus)) notes.push(`Tow Fit status was: ${towStatus}`);
  else notes.push("Tow Fit accepted truck and weight inputs");
  await shot(page, "11-tow-fit.png", true);

  await page.goto(`${BASE}/outfitter`, { waitUntil: "networkidle" });
  await dismissCookies(page);
  const askAi = page.getByPlaceholder(/Ask me anything about RVs|Type your answer/i);
  await askAi.waitFor({ timeout: 15000 });
  await askAi.fill("What is a travel trailer?");
  await page.locator("form").locator("button").last().tap();
  await page.waitForTimeout(5000);
  const askText = await page.locator("body").innerText();
  if (/Anthropic API key|ai_not_configured/i.test(askText)) {
    notes.push("Ask AI page worked, but this environment has no Anthropic API key so no model reply was generated");
  } else if (!/travel trailer/i.test(askText) || /something went wrong|failed to|took longer than expected/i.test(askText)) {
    notes.push("Ask AI did not return a usable reply");
  } else {
    notes.push("Ask AI accepted a question and showed a reply");
  }
  await shot(page, "12-ask-ai.png", true);

  console.log(notes.join("\n"));
  try { await browser.close(); } catch { /* the browser process can already be gone */ }
  if (notes.some((n) => /needed a second tap|did not show|navigated away|Tow Fit status was|did not return/.test(n))) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  if (err instanceof Error) console.error(err.stack);
  process.exit(1);
});
