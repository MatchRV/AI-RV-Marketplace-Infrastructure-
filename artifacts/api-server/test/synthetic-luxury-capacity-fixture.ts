// Test-only, generated data. Never copy this snapshot into a deployed release.
import { createWriteStream } from "node:fs";
import { once } from "node:events";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { syntheticLuxurySnapshot } from "./synthetic-luxury-fixture";

const count = 132_525;
const dealers = 1_605;
const targetBytes = 4_400;
const builtAt = new Date().toISOString();
const { snapshot: seed } = syntheticLuxurySnapshot();
const out = process.argv[2];
if (process.env.MATCHRV_CAPACITY_SMOKE !== "1" || out !== "/work/fixture/synthetic.snapshot.json.gz") {
  throw new Error("Generator is only for the isolated capacity harness");
}
async function run() {
  const gzip = createGzip({ level: 1 });
  const finished = pipeline(gzip, createWriteStream(out, { flags: "wx", mode: 0o600 }));
  let plainBytes = 0;
  async function write(s: string) {
    plainBytes += Buffer.byteLength(s);
    if (!gzip.write(s)) await once(gzip, "drain");
  }
  await write(JSON.stringify({
    schemaVersion: 1, builtAt, datasetNote: "SYNTHETIC CAPACITY TEST — no real listings",
    stats: { rawRecords: count, units: count, dealers, rejections: {} },
  }).slice(0, -1) + ',"units":[');
  for (let i = 0; i < count; i++) {
    const u = structuredClone(seed.units[i % seed.units.length]);
    const dealer = i % dealers;
    const domain = "fictional-" + dealer + ".invalid";
    const serial = "SYNTH-" + i;
    // Preserve the small fixture's statuses and mislabeled/sold/stale/price/photo
    // controls; vary identifiers and model/description strings to avoid interning
    // the entire corpus into nine identical objects.
    u.id = "stk:" + domain + ":fixture:" + serial;
    u.stockNumber = serial;
    u.dealer = { ...u.dealer, id: domain + ":fixture", name: "Fictional Dealer " + dealer,
      website: "https://" + domain, city: "Fixture City " + (dealer % 97), state: ["WA","OR","CA","TX","FL","AZ","CO","NV"][dealer % 8],
      lat: null, lng: null };
    u.provenance = { ...u.provenance, dealerDomain: domain, firstSeenAt: builtAt,
      lastSeenAt: seed.units[i % seed.units.length].stockNumber === "SYNTH-STALE" ? new Date(Date.parse(builtAt) - 90 * 864e5).toISOString() : builtAt,
      listingUrl: "https://" + domain + "/fictional/" + serial };
    u.year = seed.units[i % seed.units.length].stockNumber === "SYNTH-BAD_ESSEX" ? 2027 : 2021 + (i % 5);
    u.model += " Variant " + (i % 301);
    u.title = u.year + " " + u.make + " " + u.model;
    if (seed.units[i % seed.units.length].stockNumber === "SYNTH-TRANSIT_IMG") {
      u.images = ["https://images.invalid/unit-in-transit_eutjhq.png"];
    } else if (u.images.length) {
      u.images = [0,1,2,3,4,5].map(n => "https://images.invalid/exterior/" + serial + "-" + n + ".jpg");
    }
    u.description = "Fictional coach record " + serial + " — synthetic placeholder, not an advertised product.";
    const bytesWithoutPadding = Buffer.byteLength(JSON.stringify(u));
    u.description += " " + "x".repeat(Math.max(0, targetBytes - bytesWithoutPadding));
    await write((i ? "," : "") + JSON.stringify(u));
  }
  await write("]}");
  gzip.end();
  await finished;
  console.log(JSON.stringify({ fixtureUnits: count, fixtureDealers: dealers, uncompressedBytes: plainBytes, fictional: true }));
}
run().catch(err => { console.error(err); process.exitCode = 1; });
