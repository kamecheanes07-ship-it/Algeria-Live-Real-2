// Build the national overview map from Natural Earth 1:10m (public domain).
//
//   node scripts/build-national-base.mjs --dir /path/to/natural-earth-vector/geojson
//
// Emits public/data/algeria.json: national outline, all admin-1 wilayas as
// simplified rings, populated places with real populations, and keeps whatever
// road network the file already had (Natural Earth's 1:10m roads only cover the
// Americas, so Algerian roads come from OSM instead — see GEOGRAPHIC_COVERAGE.md).
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : fallback;
};
const dir = arg("dir", process.env.NE_GEOJSON_DIR ?? "");
const tol = Number(arg("tol", "0.006"));
const out = arg("out", "public/data/algeria.json");
if (!dir || !fs.existsSync(dir)) {
  console.error("Pass --dir <natural-earth-vector>/geojson (repo: github.com/nvkelso/natural-earth-vector)");
  process.exit(1);
}

const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));

/** Ramer–Douglas–Peucker on [lon, lat] ring, closed rings handled. */
function simplify(points, tolerance) {
  if (points.length < 5) return points;
  const closed = Math.abs(points[0][0] - points[points.length - 1][0]) < 1e-9 && Math.abs(points[0][1] - points[points.length - 1][1]) < 1e-9;
  const pts = closed ? points.slice(0, -1) : points;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const sqTol = tolerance * tolerance;
  const sqSegDist = (p, a, b) => {
    let x = a[0], y = a[1], dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
    }
    return (p[0] - x) ** 2 + (p[1] - y) ** 2;
  };
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxD = 0, index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(pts[i], pts[first], pts[last]);
      if (d > maxD) { maxD = d; index = i; }
    }
    if (maxD > sqTol && index > 0) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  const res = pts.filter((_, i) => keep[i]);
  if (closed) res.push(res[0]);
  return res;
}

const round = (v) => Math.round(v * 1e5) / 1e5;
const rings = (geometry) =>
  geometry.type === "Polygon" ? geometry.coordinates : geometry.type === "MultiPolygon" ? geometry.coordinates.flat() : [];

const countries = read("ne_10m_admin_0_countries.geojson");
const dz = countries.features.find((f) => f.properties.ADM0_A3 === "DZA" || f.properties.ISO_A3 === "DZA");
if (!dz) throw new Error("Algeria not found in admin-0");
const outline = rings(dz.geometry).map((r) => simplify(r, tol).map(([lon, lat]) => [round(lon), round(lat)]));

const adm1 = read("ne_10m_admin_1_states_provinces.geojson");
const provinces = adm1.features
  .filter((f) => f.properties.adm0_a3 === "DZA" || f.properties.ISO_A2 === "DZ")
  .map((f) => ({
    n: f.properties.name,
    nq: f.properties.name_ar ?? null,
    code: f.properties.iso_3166_2 ?? null,
    rings: rings(f.geometry).map((r) => simplify(r, tol).map(([lon, lat]) => [round(lon), round(lat)])),
  }))
  .sort((a, b) => a.n.localeCompare(b.n));

const places = read("ne_10m_populated_places.geojson").features
  .filter((f) => f.properties.ADM0_A3 === "DZA")
  .map((f) => ({
    n: f.properties.NAME,
    lat: round(f.properties.LATITUDE),
    lon: round(f.properties.LONGITUDE),
    pop: f.properties.POP_MAX ?? 0,
    adm1: f.properties.ADM1NAME ?? null,
    capital: f.properties.ADM0CAP === 1 || f.properties.FEATURECLA === "Admin-0 capital",
  }))
  .sort((a, b) => b.pop - a.pop);

// The previous file carried 377 road polylines of unknown provenance (some were
// in France), so they are deliberately dropped: the national road skeleton is
// baked from a real OSM extract instead (`npm run import:pbf -- --roads`).
const previous = { roads: [] };

// Merge the Natural Earth cities into the searchable place list so the menu can
// jump to every real town, not just the 71 curated districts.
const placesFile = arg("places", "public/data/places.json");
let curated = [];
try { curated = JSON.parse(fs.readFileSync(placesFile, "utf8")); } catch { curated = []; }
const known = new Set(curated.map((p) => p.n.toLowerCase()));
const added = places
  .filter((p) => !known.has(p.n.toLowerCase()))
  .map((p) => ({ n: p.n, w: `${p.adm1 ?? "Algeria"} · Natural Earth`, kind: "city", lat: p.lat, lon: p.lon, pop: p.pop }));
if (added.length) {
  fs.writeFileSync(placesFile, JSON.stringify([...curated, ...added], null, 1), "utf8");
  console.log(`places: ${curated.length} curated + ${added.length} towns from Natural Earth -> ${curated.length + added.length}`);
}

const data = {
  attribution: "© Natural Earth 1:10m (public domain): national outline, wilaya boundaries, populated places. Streets © OpenStreetMap contributors (ODbL).",
  source: "https://www.naturalearthdata.com/ · https://github.com/nvkelso/natural-earth-vector (geojson/)",
  generated: new Date().toISOString().slice(0, 10),
  simplification: tol,
  bounds: [-8.7, 18.9, 12.0, 37.4],
  outline,
  provinces,
  places,
  roads: previous.roads ?? [],
};
fs.writeFileSync(out, JSON.stringify(data), "utf8");
const pts = (list) => list.reduce((s, r) => s + r.length, 0);
console.log(
  `${out}: ${outline.length} outline ring(s) ${pts(outline)} pts, ${provinces.length} provinces ${pts(provinces.flatMap((p) => p.rings))} pts, ` +
    `${places.length} places, ${data.roads.length} road lines, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`,
);
