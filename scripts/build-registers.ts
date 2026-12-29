/**
 * Generate the machine-readable registers from the data actually in the repo:
 *   LANDMARK_REGISTER.csv  — real landmarks that exist as OSM points inside baked regions
 *   VEHICLE_REGISTER.csv   — every vehicle spec, with an honest acquisition status
 *
 * Run: npx tsx scripts/build-registers.ts
 * Anything not derived from shipped data is marked "not acquired"/"unverified"
 * rather than filled with guesses.
 */
import fs from "node:fs";
import path from "node:path";
import { VEHICLES } from "../src/game/sim/vehicleSpecs";

const REGION_DIR = "public/data/regions";
const M_PER_DEG = 111320;

const csvCell = (v: string | number | boolean | undefined | null) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: (string | number | boolean | undefined | null)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

const LANDMARK_TAGS = /historic|tourism|place_of_worship|city_gate|monument|castle|museum|attraction|viewpoint|archaeological/;

interface RegionFile {
  id: string; name: string; lat: number; lon: number;
  pois?: { x: number; z: number; t: string; n?: string }[];
}

const files = fs.readdirSync(REGION_DIR).filter((f) => f.endsWith(".json") && f !== "index.json");
const rows: (string | number)[][] = [
  ["id", "name", "city", "region_id", "lat", "lon", "osm_kind", "in_engine_geometry", "model", "source", "coord_accuracy", "license", "status", "notes"],
];

let n = 0;
for (const file of files) {
  const region = JSON.parse(fs.readFileSync(path.join(REGION_DIR, file), "utf8")) as RegionFile;
  const cos = Math.cos((region.lat * Math.PI) / 180);
  for (const poi of region.pois ?? []) {
    if (!poi.n || !LANDMARK_TAGS.test(poi.t)) continue;
    const lat = region.lat - poi.z / M_PER_DEG;
    const lon = region.lon + poi.x / (M_PER_DEG * cos);
    n++;
    rows.push([
      `LM-${String(n).padStart(3, "0")}`,
      poi.n,
      region.name,
      region.id,
      lat.toFixed(5),
      lon.toFixed(5),
      poi.t,
      "yes — the mapped footprint is extruded at its sourced height; the building itself is generic",
      "none (no bespoke landmark mesh)",
      "OpenStreetMap node (baked into this region's JSON)",
      "≈±20 m (projection of the OSM node into the region grid)",
      "ODbL 1.0 — © OpenStreetMap contributors",
      "present as mapped massing",
      "Recognisable by position and footprint only; no dedicated façade, signage or interior",
    ]);
  }
}
/**
 * Landmarks the directive asks for that are *not* in the engine yet. Coordinates
 * here are approximate references, not surveyed and not taken from a licensed
 * dataset — hence the "unverified" accuracy column and "not acquired" status.
 */
const PROPOSED: [string, string, string, number, number, string][] = [
  ["Djamaa el Djazaïr", "Algiers", "mosque", 36.7125, 3.1590, "Africa's largest mosque; minaret and prayer hall massing"],
  ["Maqam Echahid", "Algiers", "monument", 36.7153, 3.1070, "Martyrs' Memorial: three concrete palm fronds"],
  ["Casbah of Algiers", "Algiers", "historic district", 36.7840, 3.0607, "UNESCO medina: dense Ottoman fabric, stepped lanes"],
  ["Ketchaoua Mosque", "Algiers", "mosque", 36.7852, 3.0600, "Twin-minaret Ottoman mosque at the Casbah foot"],
  ["Notre-Dame d'Afrique", "Algiers", "basilica", 36.8025, 3.0437, "Basilica on the cliff over the bay"],
  ["Timgad (Thamugadi)", "Batna", "archaeological site", 35.4842, 6.4686, "Roman grid colony, Arch of Trajan, theatre"],
  ["Djemila (Cuicul)", "Sétif", "archaeological site", 36.3208, 5.7358, "UNESCO Roman town, Severan temple"],
  ["Tipaza Roman ruins", "Tipaza", "archaeological site", 36.5939, 2.4465, "Punic/Roman town facing the sea"],
  ["Al Qal'a of Beni Hammad", "M'Sila", "archaeological site", 35.8136, 4.7933, "Hammadid capital, minaret ruin"],
  ["M'Zab Valley", "Ghardaïa", "historic district", 32.4900, 3.6700, "Pentapolis ksour, terraced, palm groves"],
  ["Sidi M'Cid Bridge", "Constantine", "bridge", 36.3675, 6.6125, "1912 suspension bridge over the Rhumel gorge"],
  ["Palais Ahmed Bey", "Constantine", "palace", 36.3625, 6.6150, "Bey's palace with porticoed courtyards"],
  ["Mansourah Mosque", "Tlemcen", "mosque", 34.8700, -1.3200, "Marinid ruin with its square minaret"],
  ["Santa Cruz Fort", "Oran", "fort", 35.7100, -0.6650, "Ottoman/Spanish fort over the bay"],
  ["Basilica of St Augustine", "Annaba", "basilica", 36.8850, 7.7460, "Hippo-era landmark on the hill"],
  ["Tassili n'Ajjer", "Tamanrasset", "rock art / landscape", 25.5000, 9.0000, "Neolithic paintings, sandstone pillars"],
  ["Medracen", "Batna", "monument", 35.7060, 6.4700, "Numidian royal tumulus, 18 m high"],
];
for (const [name, city, kind, lat, lon, note] of PROPOSED) {
  n++;
  rows.push([
    `LM-${String(n).padStart(3, "0")}`,
    name,
    city,
    "",
    lat.toFixed(5),
    lon.toFixed(5),
    kind,
    "no",
    "not acquired",
    "public reference (unverified in-engine)",
    "unverified ≈±0.01° (~1 km) — to be replaced by OSM/ASAL coordinates",
    "n/a until acquired",
    "not acquired",
    `${note}. Needs a licensed or self-built model, an interior/exterior licence review, and a facade/window plan before it can ship.`,
  ]);
}
fs.writeFileSync("LANDMARK_REGISTER.csv", csv(rows));

const vehicles: (string | number | boolean)[][] = [
  ["id", "make", "model", "year", "class", "body", "mass_kg", "length_m", "wheelbase_m", "tyre", "drive", "peak_torque_nm", "gears", "tow_kg", "price_dzd", "exterior", "interior", "wheels_separate", "status", "provenance", "license"],
];
for (const v of VEHICLES) {
  vehicles.push([
    v.id, v.make, v.modelName, v.year, v.classLabel, v.body,
    v.mass, v.length, v.wheelbase, v.tyre, v.drive, v.peakTorque,
    (v.gears as number[]).length, v.towCapacity, v.price,
    "procedural, built from published dimensions",
    "none — no modelled or scanned cabin",
    "yes — four independent wheel bodies",
    "exterior-only (legally clean)",
    "manufacturer spec sheet figures for the Algerian-market version; body geometry generated in-house",
    "code and generated geometry: MIT (this repo). No manufacturer artwork, badge or scan.",
  ]);
}
fs.writeFileSync("VEHICLE_REGISTER.csv", csv(vehicles));

// ---------------------------------------------------------------- asset manifest
const manifest: (string | number)[][] = [["path", "kind", "bytes", "generator", "source", "license", "attribution_in_file", "notes"]];
const addFile = (p: string, kind: string, gen: string, src: string, lic: string, attr: string, notes = "") => {
  if (!fs.existsSync(p)) return;
  manifest.push([p, kind, fs.statSync(p).size, gen, src, lic, attr, notes]);
};
for (const f of fs.readdirSync("public/data").sort()) {
  const p = `public/data/${f}`;
  if (fs.statSync(p).isDirectory()) continue;
  if (f === "algeria.json") addFile(p, "national outline + 48 wilayas + 51 towns", "scripts/build-national-base.mjs", "Natural Earth 1:10m", "public domain", "yes", "road layer deliberately empty");
  else if (f === "places.json") addFile(p, "searchable place list", "curated + scripts/build-national-base.mjs", "curated + Natural Earth", "MIT + public domain", "no", "97 entries");
  else addFile(p, "data file", "unknown (pre-dates this audit)", "?", "?", "?", "needs provenance review");
}
for (const f of fs.readdirSync(REGION_DIR).sort()) {
  const p = `${REGION_DIR}/${f}`;
  if (!f.endsWith(".json")) continue;
  if (f === "index.json") addFile(p, "region index", "scripts/import-pbf.ts", "derived from baked regions", "ODbL 1.0", "n/a", "menu listing");
  else addFile(p, "baked region (roads, footprints, areas, POIs, DEM)", "scripts/build-regions.ts or scripts/import-pbf.ts", "OpenStreetMap + Terrarium DEM", "ODbL 1.0", "yes");
}
addFile("public/sw.js", "service worker", "hand-written", "—", "MIT", "n/a", "cache aow-v2");
addFile("public/icon.svg", "app icon", "hand-written", "—", "MIT", "n/a");
for (const f of fs.readdirSync("src/game/render").sort()) {
  if (f.endsWith(".ts")) addFile(`src/game/render/${f}`, "renderer source", "hand-written", "—", "MIT", "n/a", "generates geometry at runtime");
}
for (const f of [
  "src/lib/geo/pbf.ts", "src/lib/geo/build.ts", "src/lib/geo/simplify.ts",
  "scripts/import-pbf.ts", "scripts/fetch-osm.mjs", "scripts/build-national-base.mjs",
  "scripts/build-registers.ts", "tests/pbfFixture.ts", "tests/pbf.test.ts",
]) addFile(f, "source / generator", "hand-written", "—", "MIT", "n/a");
fs.writeFileSync("ASSET_MANIFEST.csv", csv(manifest));

console.log(`ASSET_MANIFEST.csv: ${manifest.length - 1} files`);
console.log(`LANDMARK_REGISTER.csv: ${n} landmarks (from ${files.length} baked regions)`);
console.log(`VEHICLE_REGISTER.csv: ${VEHICLES.length} vehicles`);
