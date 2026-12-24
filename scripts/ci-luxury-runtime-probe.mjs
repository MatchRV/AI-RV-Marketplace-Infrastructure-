// Only inside a network-none container, against a synthetic local server.
// Never accepts a remote origin or a production environment.
import { spawn } from "node:child_process";
import { get } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const limit = Number(process.argv[2]);
assert([1800, 3200].includes(limit));
assert.equal(process.env.MATCHRV_CAPACITY_SMOKE, "1");
assert.equal(process.env.INVENTORY_SNAPSHOT_PATH, "/work/fixture/synthetic.snapshot.json.gz");
assert(!existsSync("/work/lib/agent-core/data"));
assert(!existsSync("/work/.git"));
assert(!existsSync("/etc/matchrv"));
assert.equal(process.env.DISABLE_DB, "1");
assert.equal(process.env.INQUIRY_DRY_RUN, "1");
let warm = false;
const options = limit === 3200 ? ["--max-old-space-size=2304"] : [];
const child = spawn(process.execPath, [...options, "artifacts/api-server/dist/index.cjs"], {
  cwd: "/work", env: process.env, stdio: ["ignore", "pipe", "pipe"],
});
let exited;
child.once("exit", (code, signal) => { exited = { code, signal }; });
let logTail = "";
for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => {
  // Runtime fixture is fictional; retain only bounded logs in memory.
  const msg = chunk.toString();
  logTail = (logTail + msg).slice(-16000);
  if (/\[seo\] \d+ indexable unit pages, \d+ shopping hubs/.test(logTail)) warm = true;
});
const deadline = Date.now() + 240_000;
let maxRssKiB = 0;
const sample = setInterval(() => {
  try {
    const status = readFileSync("/proc/" + child.pid + "/status", "utf8");
    const rss = Number(status.match(/^VmHWM:\s+(\d+)/m)?.[1] ?? 0);
    maxRssKiB = Math.max(maxRssKiB, rss);
  } catch {}
}, 100);
const readNum = path => { try { return Number(readFileSync(path, "utf8").trim()); } catch { return null; } };
const alive = () => {
  assert(!exited, "Child exited: " + JSON.stringify(exited));
  assert(Date.now() < deadline, "Capacity smoke deadline exceeded");
};
function request(host, path) {
  alive();
  return new Promise((resolve, reject) => {
    const req = get({ hostname: "127.0.0.1", port: 10002, path, headers: { Host: host }, timeout: 30_000 }, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", c => { body += c; if (body.length > 5_000_000) req.destroy(new Error("Response cap")); });
      res.on("end", () => resolve({ status: res.statusCode, body, location: res.headers.location }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("HTTP probe timeout")));
    req.on("error", reject);
  });
}
async function check(host, path, expected = 200) {
  const r = await request(host, path);
  assert.equal(r.status, expected, host + path);
  console.log("PASS " + host + path + " (" + expected + ")");
  return r;
}
try {
  // Probe startup readiness, then allow the background cache warm to finish.
  for (;;) {
    alive();
    try {
      const r = await request("matchrv.com", "/api/listings?limit=1");
      if (r.status === 200 && JSON.parse(r.body).total > 0) break;
    } catch (err) { if (exited) throw err; }
    await sleep(500);
  }
  while (!warm) { alive(); await sleep(250); }
  for (const [host, path] of [
    ["matchrv.com", "/"], ["matchrv.com", "/inventory-summary.json"],
    ["matchrv.com", "/app/"], ["matchrv.com", "/app/pulse"],
    ["matchrv.com", "/api/pulse"], ["matchrv.com", "/api/market-pulse/health"],
    ["matchrv.com", "/sitemap.xml"], ["dealer.matchrv.com", "/"],
    ["tiffin.matchrv.com", "/"], ["tiffin.matchrv.com", "/compare/tiffin-vs-newmar"],
    ["luxury.matchrv.com", "/"], ["luxury.matchrv.com", "/loki"], ["luxury.matchrv.com", "/sitemap.xml"],
    ["luxury.matchrv.com", "/api/luxury/catalog/summary"],
    ["newmar.matchrv.com", "/"], ["newmar.matchrv.com", "/sitemap.xml"],
  ]) {
    const r = await check(host, path);
    if (path === "/" && /^(luxury|newmar)\./.test(host)) {
      assert(r.body.includes('href="https://' + host + '/"'));
      assert(r.body.includes("motorhomes for sale"));
      if (host === "luxury.matchrv.com") {
        for (const name of ["Marathon Coach", "LOKI Coach", "Cornerstone", "Foretravel"]) assert(r.body.includes(name));
      } else {
        assert(!r.body.includes("Marathon Coach"));
      }
    }
    if (path === "/inventory-summary.json") assert(JSON.parse(r.body).count > 0);
    if (path === "/api/luxury/catalog/summary") assert(JSON.parse(r.body).total > 0);
  }
  for (const make of ["Tiffin", "Newmar", "Foretravel", "Tiffin,Newmar", "Tiffin,Newmar,Foretravel"]) {
    const q = "/api/swipe/catalog?make=" + encodeURIComponent(make) + "&motorhomes=1&limit=25";
    const r = await check("luxury.matchrv.com", q);
    const j = JSON.parse(r.body);
    assert(j.total > 0 && j.items.length > 0);
    assert(j.items.every(i => make.split(",").includes(i.make) && i.rvType === "class_a"));
  }
  const bypass = await check("luxury.matchrv.com", "/api/swipe/catalog?make=Winnebago&limit=5");
  assert.equal(JSON.parse(bypass.body).total, 0);
  alive();
  console.log("CAPACITY_PASS " + limit + "m maxRssKiB=" + maxRssKiB + " cgroupPeakBytes=" + readNum("/sys/fs/cgroup/memory.peak"));
} catch (err) {
  console.error("CAPACITY_FAIL " + limit + "m maxRssKiB=" + maxRssKiB + " cgroupPeakBytes=" + readNum("/sys/fs/cgroup/memory.peak"));
  console.error(String(err));
  console.error(logTail);
  process.exitCode = 1;
} finally {
  clearInterval(sample);
  if (!exited) {
    child.kill("SIGTERM");
    for (let i = 0; i < 30 && !exited; i++) await sleep(100);
    if (!exited) child.kill("SIGKILL");
  }
}
