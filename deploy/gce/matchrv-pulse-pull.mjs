#!/usr/local/bin/node
/**
 * Pull the RV Market Pulse history export onto the VM.
 *
 * gs://main-business-514122-inventory/exports/pulse/pulse-history.json.gz (+ manifest), read with the
 * VM's service account (inv-vm-reader: storage.objectViewer on exports/, metadata-server token, no key).
 * Validates sha256 and unit count against the manifest, refuses a >10% drop versus the file being
 * served, then swaps /var/data/pulse/pulse-history.json.gz atomically. The app re-reads the file when
 * its mtime changes (checked at most once a minute); no restart.
 */
import { createHash } from "node:crypto";
import { chownSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";

const BUCKET = "main-business-514122-inventory";
const OBJ = "exports/pulse/pulse-history.json.gz";
const MAN = "exports/pulse/pulse-history.manifest.json";
const DIR = "/var/data/pulse";
const DEST = `${DIR}/pulse-history.json.gz`;
const STATE = `${DIR}/current.manifest.json`;
const MIN_UNITS = Number(process.env.PULSE_MIN_UNITS || 50000);
const MAX_DROP = 0.1;

const log = (m) => console.log(`[pulse-pull] ${m}`);

async function token() {
  const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {
    headers: { "Metadata-Flavor": "Google" },
  });
  if (!r.ok) throw new Error(`metadata token ${r.status}`);
  return (await r.json()).access_token;
}

async function get(name, tok) {
  const r = await fetch(`https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${encodeURIComponent(name)}?alt=media`, {
    headers: { authorization: `Bearer ${tok}` },
  });
  if (!r.ok) throw new Error(`GET ${name}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function main() {
  mkdirSync(DIR, { recursive: true });
  const tok = await token();
  const m = JSON.parse((await get(MAN, tok)).toString("utf8"));
  const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : null;
  if (state && state.sha256 === m.sha256 && existsSync(DEST)) {
    log(`unchanged (${m.units} units, built ${m.builtAt})`);
    return;
  }
  if (m.units < MIN_UNITS) throw new Error(`manifest has ${m.units} units (< ${MIN_UNITS})`);
  if (state && m.units < state.units * (1 - MAX_DROP)) throw new Error(`drop guard: ${m.units} vs serving ${state.units}`);

  const gz = await get(OBJ, tok);
  const sha = createHash("sha256").update(gz).digest("hex");
  if (sha !== m.sha256) throw new Error(`sha256 mismatch: ${sha} != ${m.sha256}`);
  const parsed = JSON.parse(gunzipSync(gz).toString("utf8"));
  const units = Object.keys(parsed.units || {}).length;
  if (units !== m.units) throw new Error(`unit count ${units} != manifest ${m.units}`);

  const uid = Number(execFileSync("id", ["-u", "matchrv"]).toString().trim());
  const gid = Number(execFileSync("id", ["-g", "matchrv"]).toString().trim());
  writeFileSync(`${DEST}.tmp`, gz, { mode: 0o640 });
  chownSync(`${DEST}.tmp`, uid, gid);
  if (existsSync(DEST)) renameSync(DEST, `${DEST}.prev`);
  renameSync(`${DEST}.tmp`, DEST);
  writeFileSync(STATE, JSON.stringify({ sha256: m.sha256, units, builtAt: m.builtAt, trackingSince: m.trackingSince, loadedAt: new Date().toISOString() }));
  log(`installed ${units} units (built ${m.builtAt}); the app picks it up within a minute`);
}

main().catch((e) => {
  console.error(`[pulse-pull] ${e.message}; keeping the current file`);
  process.exit(1);
});
