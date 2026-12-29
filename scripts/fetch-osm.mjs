#!/usr/bin/env node
/**
 * Fetch a real OpenStreetMap extract and verify it, with a disk-space budget
 * shown up front. Nothing is downloaded until you confirm with --yes.
 *
 *   node scripts/fetch-osm.mjs                      # shows the plan only
 *   node scripts/fetch-osm.mjs --yes                # Algeria (≈400 MB)
 *   node scripts/fetch-osm.mjs --url https://download.geofabrik.de/africa/morocco-latest.osm.pbf --yes
 *
 * Why a local extract: Overpass is rate-limited and the old raster tile server
 * rejects us (403), so real nationwide streets come from a PBF on your disk.
 * Source licence: OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0.
 * Geofabrik mirrors are free to download; keep the ODbL attribution in-game.
 *
 * NOTE: this sandbox cannot reach download.geofabrik.de (egress is limited to
 * npm/GitHub), so this script was written and reviewed here but must be run on
 * your own machine. It prints the exact byte counts it sees, so you can verify.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const args = process.argv.slice(2);
const flag = (f) => args.includes("--" + f);
const val = (f, d) => {
  const i = args.indexOf("--" + f);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const url = val("url", "https://download.geofabrik.de/africa/algeria-latest.osm.pbf");
const dir = val("dir", "data/osm");
const out = path.join(dir, path.basename(url));
const md5Url = `${url}.md5`;

const mb = (n) => `${(n / 1024 / 1024).toFixed(0)} MB`;

async function main() {
  console.log(`Source   ${url}`);
  console.log(`Licence  OpenStreetMap contributors, ODbL 1.0 — attribution stays in-game`);

  let size = 0;
  try {
    const head = await fetch(url, { method: "HEAD" });
    if (!head.ok) throw new Error(`HEAD ${head.status}`);
    size = Number(head.headers.get("content-length") ?? 0);
  } catch (e) {
    console.log(`\nCannot reach the mirror from here (${e.message}).`);
    console.log(`Run this on a machine with normal internet access.`);
    process.exit(2);
  }

  // Disk budget: the PBF, its temporary copy, plus baked region JSON.
  const bakedPerCity = 6 * 1024 * 1024; // ~6 MB per 2.4 km × 2.4 km region at standard detail
  const cities = Number(val("cities", "10"));
  const need = size * 1.1 + bakedPerCity * cities;
  let free = 0;
  try { const s = fs.statfsSync(dir.split("/")[0] || "."); free = s.bavail * s.bsize; } catch { free = 0; }

  console.log(`\nDownload ${mb(size)}   baked regions ${cities} × ~6 MB = ${mb(bakedPerCity * cities)}`);
  console.log(`Disk    ${mb(free)} free in ${path.resolve(dir)}`);
  if (free && free < need) {
    console.log(`\nNot enough space: need ${mb(need)}. Free up space or pass --cities <n> for fewer baked regions.`);
    process.exit(3);
  }
  if (!flag("yes")) {
    console.log(`\nPlan only. Re-run with --yes to download ${out}.`);
    return;
  }

  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${out}.part`;
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`GET ${res.status}`);
  const hash = crypto.createHash("md5");
  let done = 0, lastPct = -1;
  const tap = new Readable({
    read() {},
    destroy(err, cb) { cb(err); },
  });
  const source = Readable.fromWeb(res.body);
  const counter = async function* () {
    for await (const chunk of source) {
      done += chunk.length;
      hash.update(chunk);
      const pct = Math.floor((done / size) * 100);
      if (pct !== lastPct) { lastPct = pct; process.stdout.write(`\r  ${pct}%  ${mb(done)}`); }
      yield chunk;
    }
  };
  void tap;
  await pipeline(Readable.from(counter()), fs.createWriteStream(tmp));
  process.stdout.write("\n");

  const digest = hash.digest("hex");
  let expected = null;
  try {
    const r = await fetch(md5Url);
    if (r.ok) expected = (await r.text()).trim().split(/\s+/)[0];
  } catch { /* mirror may not serve md5 */ }

  if (expected) {
    if (expected !== digest) {
      fs.rmSync(tmp, { force: true });
      throw new Error(`MD5 mismatch: expected ${expected}, got ${digest} — download discarded`);
    }
    console.log(`MD5     ${digest} ✓ matches ${path.basename(md5Url)}`);
  } else {
    console.log(`MD5     ${digest} (mirror did not publish a checksum; kept)`);
  }
  fs.renameSync(tmp, out);
  const sizeNow = fs.statSync(out).size;
  console.log(`\nSaved   ${out} (${mb(sizeNow)})`);
  console.log(`\nNext    npx tsx scripts/import-pbf.ts --file ${out} --places`);
  console.log(`        npx tsx scripts/import-pbf.ts --file ${out} --around 36.7538,3.0588 --half 1500 --id algiers --name Algiers --climate coast --dem`);
}

main().catch((e) => {
  console.error(`\nFailed: ${e.message}`);
  process.exit(1);
});
