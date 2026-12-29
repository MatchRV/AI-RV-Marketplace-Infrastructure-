import { reviewDiscoveryPhotos } from "./services/swipe-deck";
import { spawn } from "child_process";
import { resolve } from "path";
import { existsSync } from "fs";
import { DB_MODE, ensureDbReady } from "@workspace/db";
import { ensureSavedListingSchema } from "./services/account-store";
import { isAnthropicConfigured } from "@workspace/integrations-anthropic-ai";
import app from "./app";
import { autoImportIfEmpty } from "./lib/auto-import";
import { seedEmbeddedFromSnapshot } from "./lib/seed-embedded";
import { shouldStartEnrichmentCron, startEnrichmentCron } from "./services/listing-enrichment";
import { startInquirySafetySweep } from "./services/inquiry-safety";
import { installDataDirShutdownHandlers } from "./services/data-dir-freeze";
import { signingSecretSource } from "./services/dealer-inquiries";
import { startStorageMonitor } from "./services/storage-monitor";
import { startRetentionSweep } from "./services/retention";
import { warmInventory } from "./services/agent-inventory";
import { installSnapshotReloadSignal, warmSnapshotCaches } from "./services/snapshot-reload";
import { syncScraperDataToDB, writeScrapeStatus, readScrapeStatus } from "./lib/sync-from-scraper";

// Default the port in development so `pnpm dev` works on a fresh clone.
const rawPort = process.env["PORT"] ?? (process.env.NODE_ENV !== "production" ? "8080" : undefined);

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);
if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const SCRAPER_ROOT = resolve(import.meta.dirname, "../../../MatchRV-scraper");
const SIX_HOURS = 6 * 60 * 60 * 1000;

async function runScheduledScrape() {
  if (!existsSync(SCRAPER_ROOT)) return;

  const status = await readScrapeStatus();
  if (status.is_scraping) {
    console.log("[cron] Scraper already running — skipping scheduled run");
    return;
  }

  console.log("[cron] Starting scheduled scrape...");
  await writeScrapeStatus({
    is_scraping: true,
    scrape_started_at: new Date().toISOString(),
    scrape_completed_at: null,
    scrape_error: null,
  });

  const child = spawn("node", ["scraper/scheduled-run.js"], {
    cwd: SCRAPER_ROOT,
    env: { ...process.env, HEADLESS: "true" },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout?.on("data", (chunk: Buffer) => process.stdout.write(`[scraper] ${chunk}`));
  child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(`[scraper] ${chunk}`));

  child.on("close", async (code) => {
    await writeScrapeStatus({
      is_scraping: false,
      scrape_completed_at: new Date().toISOString(),
      scrape_pid: null,
      scrape_error: code !== 0 ? `Exited with code ${code}` : null,
    });

    if (code === 0) {
      console.log("[cron] Scrape complete — syncing to DB");
      try {
        const result = await syncScraperDataToDB();
        await writeScrapeStatus({
          last_sync_at: new Date().toISOString(),
          last_sync_inserted: result.inserted,
          last_sync_updated: result.updated,
          last_sync_skipped: result.skipped,
          dealer_counts: result.dealer_counts,
        });
        console.log(`[cron] Sync complete: +${result.inserted} new, ~${result.updated} updated`);
      } catch (err) {
        console.error("[cron] DB sync failed:", err);
      }
    }
  });

  child.unref();
}

function startScraperCron() {
  if (!existsSync(SCRAPER_ROOT)) {
    console.log("[cron] MatchRV-scraper not found — scrape cron disabled");
    return;
  }
  console.log("[cron] Scrape scheduler active — will run every 6 hours");
  setInterval(runScheduledScrape, SIX_HOURS);
}

// Last line of defence: a stray rejected promise (e.g. from a timer) is
// logged instead of exiting the process. Node 22 exits with code 1 on an
// unhandled rejection by default, which Render reports as a crash/restart.
process.on("unhandledRejection", (reason) => {
  console.error("[process] unhandled promise rejection (process kept alive):", reason);
});

// Flush debounced data-dir saves on a clean stop. SIGKILL cannot run this.
installDataDirShutdownHandlers();
// SIGHUP re-reads the inventory snapshot in-process (no restart). See services/snapshot-reload.ts.
installSnapshotReloadSignal();

async function start() {
  if (DB_MODE === "none") {
    // No database (DISABLE_DB=1): the WebMCP agent layer serves entirely from
    // the in-memory snapshot, so /shop and all ten tools work. The classic
    // marketplace pages, which read the database, answer 503 instead.
    console.log(
      "[startup] running without a database (DISABLE_DB=1) — agent tools serve " +
        "from the inventory snapshot; classic marketplace pages are disabled",
    );
  } else {
    await ensureDbReady();
    await ensureSavedListingSchema();
    if (DB_MODE === "embedded") {
      // Zero-service mode: seed the embedded DB from the committed snapshot.
      await seedEmbeddedFromSnapshot();
    } else {
      await autoImportIfEmpty();
    }
  }

  // Preload MCP inventory before accepting traffic (avoids 60–120s first-search cold start).
  try {
    warmInventory();
  } catch (err) {
    console.warn("[startup] inventory warm failed (agent tools will lazy-load):", err);
  }

  app.listen(port, () => {
    console.log(`Server listening on port ${port} (db: ${DB_MODE})`);
    const anthropicConfigured = isAnthropicConfigured();
    if (shouldStartEnrichmentCron(DB_MODE, anthropicConfigured)) {
      startEnrichmentCron();
    } else if (!anthropicConfigured) {
      console.log("[startup] Anthropic integration not configured — AI chat/enrichment disabled; WebMCP agent tools unaffected");
    } else {
      console.log("[startup] enrichment cron disabled (no database, DISABLE_DB=1); WebMCP agent tools unaffected");
    }
    if (DB_MODE === "postgres" && existsSync(resolve(SCRAPER_ROOT, "scraper/scheduled-run.js"))) {
      startScraperCron();
    } else {
      console.log("[startup] scraper cron disabled (embedded db or scraper script not present)");
    }
    // Per-snapshot caches (listings, counts, screened MCP corpus, slugs), then unit-page
    // index decisions and shopping hubs in slices, after listen so sitemap, hub and
    // listing requests don't pay for them cold. Logs "[seo] N indexable unit pages, M shopping hubs".
    void warmSnapshotCaches()
      .catch((err) => console.warn("[seo] warm failed (pages compute lazily):", err));
    if (process.env.NODE_ENV === "production" && port === 10000) {
      setTimeout(() => void reviewDiscoveryPhotos().catch(() => console.warn("[inventory] discovery photo review incomplete")), 30_000).unref();
    }
    // Resolve the inquiry signing secret now (logged by source, never by value) and watch the private data files.
    try {
      signingSecretSource();
    } catch (err) {
      console.warn("[inquiries] signing secret check failed:", err instanceof Error ? err.name : "error");
    }
    startStorageMonitor();
    if (!startRetentionSweep()) {
      console.log("[retention] sweep off (set FORM_LEAD_RETENTION_DAYS and LEAD_PII_RETENTION_DAYS to match the Privacy Policy).");
    }
    if (!startInquirySafetySweep()) {
      console.log("[inquiry-safety] sweep off (set INQUIRY_SAFETY_SWEEP=1 to check queued leads every 10 minutes). No extra service is started.");
    }
  });
}

start();
