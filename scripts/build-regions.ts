// Prebake representative regions and the national index.
// Usage:
//   npx tsx scripts/build-regions.ts                    # the classic seven regions
//   npx tsx scripts/build-regions.ts --place Batna      # a real place from public/data/places.json
//   npx tsx scripts/build-regions.ts --place "Bab El Oued" --half 1000 --detail high
import fs from "node:fs";
import { buildRegion, type RegionSpec } from "../src/lib/geo/build";

const SPECS: RegionSpec[] = [
  { id: "algiers", name: "Alger Centre", lat: 36.7708, lon: 3.0578, half: 650, climate: "coast" },
  { id: "oran", name: "Oran — Front de Mer", lat: 35.7020, lon: -0.6470, half: 500, climate: "coast" },
  { id: "constantine", name: "Constantine", lat: 36.3660, lon: 6.6120, half: 500, climate: "inland" },
  { id: "tipaza", name: "Tipaza", lat: 36.5910, lon: 2.4475, half: 500, climate: "coast" },
  { id: "chrea", name: "Chréa (Atlas blidéen)", lat: 36.4265, lon: 2.8760, half: 600, climate: "mountain" },
  { id: "ghardaia", name: "Ghardaïa (M'zab)", lat: 32.4900, lon: 3.6750, half: 500, climate: "desert" },
  { id: "tamanrasset", name: "Tamanrasset", lat: 22.7855, lon: 5.5228, half: 500, climate: "desert" },
];

fs.mkdirSync("public/data/regions", { recursive: true });

async function national() {
  const base = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/";
  type F = { properties: Record<string, string | number>; geometry: { type: string; coordinates: never } };
  const get = async (f: string) => ((await (await fetch(base + f)).json()) as { features: F[] }).features;
  const countries = await get("ne_50m_admin_0_countries.geojson");
  const dz = countries.find((f) => f.properties.ADM0_A3 === "DZA")!;
  const polys = (dz.geometry.type === "Polygon" ? [dz.geometry.coordinates] : dz.geometry.coordinates) as number[][][][];
  const outline = polys.map((p) => p[0].map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]));
  const insideDz = (x: number, y: number) => outline.some((ring) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  });
  const places = (await get("ne_10m_populated_places_simple.geojson"))
    .filter((f) => f.properties.adm0_a3 === "DZA")
    .map((f) => ({ n: f.properties.name as string, lat: +(f.properties.latitude as number).toFixed(4), lon: +(f.properties.longitude as number).toFixed(4), pop: f.properties.pop_max as number }));
  const roads: number[][][] = [];
  for (const f of await get("ne_10m_roads.geojson")) {
    const lines = (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][];
    for (const l of lines) if (l.some(([x, y]) => insideDz(x, y))) roads.push(l.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]));
  }
  fs.writeFileSync("public/data/algeria.json", JSON.stringify({ outline, places, roads, attribution: "Natural Earth (public domain)" }));
  console.log("national: places", places.length, "roads", roads.length);
}

function args() {
  const a = process.argv.slice(2);
  const get = (k: string) => { const i = a.indexOf("--" + k); return i >= 0 ? a[i + 1] : undefined; };
  return { place: get("place"), half: Number(get("half") ?? 0) || undefined, detail: get("detail") as "standard" | "high" | undefined };
}

async function main() {
  const opts = args();
  if (opts.place) {
    const places = JSON.parse(fs.readFileSync("public/data/places.json", "utf8")) as { n: string; lat: number; lon: number; climate: RegionSpec["climate"] }[];
    const place = places.find((p) => p.n.toLowerCase() === opts.place!.toLowerCase());
    if (!place) { console.error("Unknown place. Options:", places.map((p) => p.n).join(", ")); process.exit(1); }
    const id = place.n.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const region = await buildRegion({ id, name: place.n, lat: place.lat, lon: place.lon, half: opts.half ?? 600, climate: place.climate, detail: opts.detail ?? "high" });
    fs.mkdirSync("public/data/regions", { recursive: true });
    fs.writeFileSync(`public/data/regions/${id}.json`, JSON.stringify(region));
    const indexFile = "public/data/regions/index.json";
    const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, "utf8")) as Record<string, unknown>[] : [];
    const next = [...index.filter((r) => r.id !== id), {
      id, name: place.n, lat: place.lat, lon: place.lon, climate: place.climate,
      roads: region.roads.length, buildings: region.buildings.length,
    }];
    fs.writeFileSync(indexFile, JSON.stringify(next));
    console.log(id, "roads", region.roads.length, "buildings", region.buildings.length,
      "trees", region.trees?.length ?? 0, "lamps", region.lamps?.length ?? 0,
      "crossings", region.crossings?.length ?? 0, "walls", region.walls?.length ?? 0,
      "kB", Math.round(fs.statSync(`public/data/regions/${id}.json`).size / 1024));
    return;
  }
  await national();
  const index = [];
  for (const s of SPECS) {
    const file = `public/data/regions/${s.id}.json`;
    try {
      if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(await buildRegion(s)));
      const r = JSON.parse(fs.readFileSync(file, "utf8"));
      index.push({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, climate: s.climate, roads: r.roads.length, buildings: r.buildings.length });
      console.log(s.id, "roads", r.roads.length, "buildings", r.buildings.length, "pois", r.pois.length, "areas", r.areas.length, "kB", Math.round(fs.statSync(file).size / 1024));
    } catch (e) {
      console.error(s.id, "FAILED", (e as Error).message);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  fs.writeFileSync("public/data/regions/index.json", JSON.stringify(index));
}
void main();
