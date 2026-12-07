#!/usr/bin/env node
/**
 * Export RV Market Pulse history from BigQuery to a gzipped JSON file.
 *
 *   node scripts/pulse/export-pulse-history.mjs --out pulse-history.json.gz [--upload]
 *
 * Read-only against BigQuery (scripts/pulse/pulse-history.sql). With --upload
 * it also writes gs://$PULSE_BUCKET/exports/pulse/pulse-history.json.gz and a
 * manifest next to it, the same bucket and prefix the VM already pulls the
 * inventory snapshot from.
 *
 * Auth: GOOGLE_ACCESS_TOKEN when set (local runs: `gcloud auth print-access-token`),
 * otherwise the metadata server (Cloud Run job / GCE service account).
 *
 * Env: PULSE_PROJECT (default main-business-514122), PULSE_DATASET (inventory),
 *      PULSE_BUCKET (main-business-514122-inventory), PULSE_LOCATION (us-west1).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const PROJECT = process.env.PULSE_PROJECT || "main-business-514122";
const DATASET = process.env.PULSE_DATASET || "inventory";
const BUCKET = process.env.PULSE_BUCKET || "main-business-514122-inventory";
const LOCATION = process.env.PULSE_LOCATION || "us-west1";
const OBJECT = "exports/pulse/pulse-history.json.gz";
const MANIFEST = "exports/pulse/pulse-history.manifest.json";
const MIN_UNITS = Number(process.env.PULSE_MIN_UNITS || 50000);

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const out = outIdx >= 0 ? args[outIdx + 1] : "pulse-history.json.gz";
const upload = args.includes("--upload");

async function token() {
  if (process.env.GOOGLE_ACCESS_TOKEN) return process.env.GOOGLE_ACCESS_TOKEN.trim();
  const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {
    headers: { "Metadata-Flavor": "Google" },
  });
  if (!r.ok) throw new Error(`metadata token ${r.status}`);
  return (await r.json()).access_token;
}

async function bq(path, tok, init = {}) {
  const r = await fetch(`https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${tok}`, "content-type": "application/json", ...(init.headers || {}) },
  });
  const body = await r.json();
  if (!r.ok) throw new Error(`BigQuery ${r.status}: ${JSON.stringify(body.error?.message ?? body)}`);
  return body;
}

function cell(v) {
  return v == null ? null : v.v;
}

function parseRow(f) {
  // id, first, last, pts[{d,p}], relists, soldLabel
  const pts = (cell(f[3]) || []).map((x) => {
    const s = x.v.f;
    return [s[0].v, Number(s[1].v)];
  });
  return {
    id: cell(f[0]),
    first: cell(f[1]),
    last: cell(f[2]),
    pts,
    relists: Number(cell(f[4]) || 0),
    sold: cell(f[5]) === "true",
  };
}

async function main() {
  const tok = await token();
  const sql = readFileSync(join(here, "pulse-history.sql"), "utf8");
  const job = await bq("/jobs", tok, {
    method: "POST",
    body: JSON.stringify({
      configuration: {
        query: { query: sql, useLegacySql: false, defaultDataset: { projectId: PROJECT, datasetId: DATASET } },
        labels: { purpose: "market-pulse-export" },
      },
      jobReference: { projectId: PROJECT, location: LOCATION },
    }),
  });
  const jobId = job.jobReference.jobId;
  const units = {};
  let pageToken;
  let done = false;
  let rows = 0;
  while (!done || pageToken) {
    const q = new URLSearchParams({ location: LOCATION, maxResults: "20000", timeoutMs: "60000" });
    if (pageToken) q.set("pageToken", pageToken);
    const res = await bq(`/queries/${jobId}?${q}`, tok);
    if (!res.jobComplete) continue;
    done = true;
    for (const r of res.rows || []) {
      const u = parseRow(r.f);
      units[u.id] = { f: u.first, l: u.last, p: u.pts, ...(u.relists ? { r: u.relists } : {}), ...(u.sold ? { s: 1 } : {}) };
      rows++;
    }
    pageToken = res.pageToken;
  }
  if (rows < MIN_UNITS) throw new Error(`refusing to export ${rows} units (< ${MIN_UNITS})`);

  const payload = {
    schemaVersion: 1,
    builtAt: new Date().toISOString(),
    trackingSince: Object.values(units).reduce((m, u) => (u.f < m ? u.f : m), "9999-12-31"),
    source: "BigQuery inventory.unit_facts (priceUsd, dealer_listing) + inventory.unit_events",
    units,
  };
  const gz = gzipSync(Buffer.from(JSON.stringify(payload)));
  writeFileSync(out, gz);
  const manifest = {
    sha256: createHash("sha256").update(gz).digest("hex"),
    units: rows,
    bytes: gz.length,
    builtAt: payload.builtAt,
    trackingSince: payload.trackingSince,
  };
  console.log(JSON.stringify(manifest));

  if (upload) {
    for (const [name, data, type] of [
      [OBJECT, gz, "application/gzip"],
      [MANIFEST, Buffer.from(JSON.stringify(manifest)), "application/json"],
    ]) {
      const r = await fetch(
        `https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(name)}`,
        { method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": type }, body: data },
      );
      if (!r.ok) throw new Error(`upload ${name}: ${r.status} ${await r.text()}`);
    }
    console.log(`uploaded gs://${BUCKET}/${OBJECT}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
