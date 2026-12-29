/**
 * Import real streets and buildings from a local OpenStreetMap .osm.pbf extract.
 *
 * This is the offline/national path: no Overpass, no rate limits, no 403 tile
 * server. Grab an extract once (Geofabrik: africa/algeria-latest.osm.pbf), then
 * bake as many regions as you like from it.
 *
 *   # every settlement in the extract -> national place index
 *   npx tsx scripts/import-pbf.ts --file data/algeria-latest.osm.pbf --places
 *
 *   # one region around a coordinate
 *   npx tsx scripts/import-pbf.ts --file data/algeria-latest.osm.pbf \
 *     --around 36.7538,3.0588 --half 1500 --id algiers --name Algiers --climate coast --dem
 *
 *   # a list of towns (national pass)
 *   npx tsx scripts/import-pbf.ts --file data/osm/algeria-latest.osm.pbf --batch towns.json --dem
 *
 * towns.json: [{ "id": "oran", "name": "Oran", "lat": 35.6971, "lon": -0.6308, "half": 1200, "climate": "coast" }]
 */
import fs from "node:fs";
import path from "node:path";
import { assembleRegion, elevation, type RegionSpec } from "../src/lib/geo/build";
import { bboxAround, readPbf, readPlaces, readRoadSkeleton, type ReadStats } from "../src/lib/geo/pbf";
import { simplifyLine, type LonLat } from "../src/lib/geo/simplify";
import type { Region } from "../src/lib/geo/types";

const args = process.argv.slice(2);
const has = (f: string) => args.includes("--" + f);
/** Value after --flag, or the default. */
const arg = (f: string, d: string): string => {
  const i = args.indexOf("--" + f);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const fileArg = arg("file", "");
if (!fileArg || !fs.existsSync(fileArg)) {
  console.error("Usage: tsx scripts/import-pbf.ts --file <extract.osm.pbf> [--places | --around lat,lon --half m | --batch towns.json]");
  process.exit(1);
}
const file: string = fileArg;
const outDir = arg("out", "public/data/regions");
const step = Number(arg("step", "0"));
const attribution =
  "© OpenStreetMap contributors (ODbL) · imported offline from a local .osm.pbf extract" +
  (has("dem") ? " · Elevation: Terrarium tiles (SRTM and others) via AWS Open Data" : " · Elevation: flat (DEM not requested)");

const fmt = (n: number) => n.toLocaleString("en-US");

interface IndexEntry { id: string; name: string; lat: number; lon: number; climate: string; roads: number; buildings: number }

/** Keep public/data/regions/index.json in sync so the menu lists baked regions. */
function updateIndex(spec: RegionSpec, region: Region) {
  const file = path.join(outDir, "index.json");
  let list: IndexEntry[] = [];
  try { list = JSON.parse(fs.readFileSync(file, "utf8")) as IndexEntry[]; } catch { list = []; }
  const entry: IndexEntry = {
    id: spec.id, name: spec.name, lat: spec.lat, lon: spec.lon,
    climate: spec.climate, roads: region.roads.length, buildings: region.buildings.length,
  };
  const i = list.findIndex((r) => r.id === spec.id);
  if (i >= 0) list[i] = entry; else list.push(entry);
  list.sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(file, JSON.stringify(list));
}

function flatDem(half: number, s: number): Region["dem"] {
  const n = Math.round((half * 2) / s) + 1;
  return { n, step: s, base: 0, h: new Array<number>(n * n).fill(0) };
}

async function dem(spec: RegionSpec): Promise<Region["dem"]> {
  const s = step || (spec.detail === "high" ? 5 : 10);
  if (!has("dem")) return flatDem(spec.half, s);
  try {
    return await elevation(spec.lat, spec.lon, spec.half, s);
  } catch (e) {
    console.warn(`  ! DEM unavailable (${(e as Error).message}); using flat ground`);
    return flatDem(spec.half, s);
  }
}

async function one(spec: RegionSpec) {
  const t0 = Date.now();
  const box = bboxAround(spec.lat, spec.lon, spec.half * 1.06);
  const { els, stats } = await readPbf(file, {
    bbox: box,
    onProgress: (pct) => process.stdout.write(`\r  scanning ${pct}%`),
  });
  process.stdout.write("\r");
  const region = assembleRegion(els, spec, await dem(spec));
  region.attribution = attribution;
  const out = path.join(outDir, `${spec.id}.json`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(out, JSON.stringify(region));
  updateIndex(spec, region);
  const kb = (fs.statSync(out).size / 1024).toFixed(0);
  console.log(
    `${spec.id.padEnd(22)} roads ${String(region.roads.length).padStart(4)} · buildings ${String(region.buildings.length).padStart(5)} · ` +
      `areas ${String(region.areas.length).padStart(3)} · pois ${String(region.pois.length).padStart(4)} · ${kb} KB · ${((Date.now() - t0) / 1000).toFixed(1)}s ` +
      `(scanned ${fmt(stats.nodesSeen)} nodes)`,
  );
  return region;
}

async function main() {
  if (has("roads")) {
    console.log(`Extracting the national road skeleton from ${file} …`);
    const lines = await readRoadSkeleton(file, { onProgress: (pct) => process.stdout.write(`\r  scanning ${pct}%`) });
    const tol = Number(arg("tol", "0.002"));
    const out = arg("roads-out", "public/data/algeria-roads.json");
    const simplified = lines.map((l) => ({
      ...l,
      pts: simplifyLine(l.pts.map((p) => [p[0], p[1]] as LonLat), tol).map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]),
    }));
    const data = {
      attribution: "© OpenStreetMap contributors (ODbL) · motorway/trunk/primary/secondary skeleton",
      source: path.basename(file),
      generated: new Date().toISOString().slice(0, 10),
      toleranceDeg: tol,
      lines: simplified,
    };
    fs.writeFileSync(out, JSON.stringify(data));
    const pts = simplified.reduce((n, l) => n + l.pts.length, 0);
    const byClass = simplified.reduce<Record<string, number>>((m, l) => ((m[l.c] = (m[l.c] ?? 0) + 1), m), {});
    console.log(`${out}: ${simplified.length} lines, ${fmt(pts)} points ${JSON.stringify(byClass)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
    return;
  }

  if (has("places")) {
    console.log(`Reading settlements from ${file} …`);
    const places = await readPlaces(file, (pct) => process.stdout.write(`\r  scanning ${pct}%`));
    const out = arg("places-out", "public/data/national-places.json");
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(
      out,
      JSON.stringify({
        attribution: "© OpenStreetMap contributors (ODbL)",
        source: path.basename(file),
        generated: new Date().toISOString().slice(0, 10),
        count: places.length,
        places,
      }),
    );
    const byKind = places.reduce<Record<string, number>>((m, p) => ((m[p.place] = (m[p.place] ?? 0) + 1), m), {});
    console.log(`${out}: ${fmt(places.length)} settlements ${JSON.stringify(byKind)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
    console.log(`Largest: ${places.slice(0, 6).map((p) => `${p.n} (${p.pop ? fmt(p.pop) : "pop ?"})`).join(", ")}`);
    return;
  }

  const batch = arg("batch", "");
  if (batch) {
    const list = JSON.parse(fs.readFileSync(batch, "utf8")) as (RegionSpec & { half?: number })[];
    console.log(`Baking ${list.length} regions from ${path.basename(file)} …`);
    let ok = 0, failed = 0;
    for (const entry of list) {
      const spec: RegionSpec = {
        id: entry.id,
        name: entry.name,
        lat: entry.lat,
        lon: entry.lon,
        half: entry.half ?? 1200,
        climate: entry.climate ?? "inland",
        detail: entry.detail ?? "standard",
      };
      try {
        await one(spec);
        ok++;
      } catch (e) {
        failed++;
        console.warn(`${spec.id}: ${(e as Error).message}`);
      }
    }
    console.log(`Done: ${ok} regions written to ${outDir}, ${failed} failed.`);
    return;
  }

  const around = arg("around", "");
  if (!around) {
    console.error("Need --places, --around lat,lon or --batch file.json");
    process.exit(1);
  }
  const [lat, lon] = around.split(",").map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("--around expects lat,lon");
  const half = Number(arg("half", "1200"));
  const climate = arg("climate", "inland") as RegionSpec["climate"];
  await one({
    id: arg("id", `pbf-${lat.toFixed(4)}-${lon.toFixed(4)}`),
    name: arg("name", `Location ${lat.toFixed(3)}, ${lon.toFixed(3)}`),
    lat,
    lon,
    half,
    climate,
    detail: arg("detail", "standard") as RegionSpec["detail"],
  });
}

main().catch((e) => {
  console.error("Import failed:", (e as Error).message);
  process.exit(1);
});

// Keeps the ReadStats import meaningful for readers of this file.
export type { ReadStats };
