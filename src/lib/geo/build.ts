// Server/CLI only: build a playable Region from OpenStreetMap (Overpass) + Terrarium elevation tiles.
import { PNG } from "pngjs";
import type { Area, Building, Poi, Region, Road, RoadClass, SurfaceId } from "./types";

const OVERPASS = [
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];
const UA = "algeria-open-world/0.1 (educational game)";

interface OsmEl {
  type: "node" | "way";
  lat?: number;
  lon?: number;
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}

/** Fallback when every Overpass mirror refuses: the OSM editing API (small areas only, used sparingly and cached). */
async function osmApi(bbox: [number, number, number, number]): Promise<OsmEl[]> {
  const [s, w, n, e] = bbox;
  const r = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error("OpenStreetMap API " + r.status);
  const j = (await r.json()) as { elements: (OsmEl & { id: number; nodes?: number[] })[] };
  const nodes = new Map<number, { lat: number; lon: number }>();
  for (const el of j.elements) if (el.type === "node") nodes.set(el.id, { lat: el.lat!, lon: el.lon! });
  return j.elements
    .filter((el) => (el.type === "node" && el.tags) || (el.type === "way" && el.tags))
    .map((el) => (el.type === "way" ? { ...el, geometry: el.nodes!.map((id) => nodes.get(id)!).filter(Boolean) } : el));
}

async function overpass(query: string): Promise<OsmEl[]> {
  const errors: string[] = [];
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": UA },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(25000),
      });
      if (!r.ok) { errors.push(`${new URL(url).host}: ${r.status}`); continue; }
      const j = (await r.json()) as { elements: OsmEl[] };
      return j.elements;
    } catch (e) {
      errors.push(`${new URL(url).host}: ${(e as Error).message}`);
    }
  }
  throw new Error("Overpass unavailable (" + errors.join("; ") + ")");
}

const M_PER_DEG = 111320;

async function elevation(lat: number, lon: number, half: number, step: number) {
  const zoom = 14;
  const cache = new Map<string, Promise<PNG>>();
  const tile = (x: number, y: number) => {
    const k = `${x}/${y}`;
    let p = cache.get(k);
    if (!p) {
      p = fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${k}.png`, { signal: AbortSignal.timeout(30000) })
        .then(async (r) => {
          if (!r.ok) throw new Error("DEM tile " + r.status);
          return PNG.sync.read(Buffer.from(await r.arrayBuffer()));
        });
      cache.set(k, p);
    }
    return p;
  };
  const sample = async (la: number, lo: number) => {
    const scale = 2 ** zoom;
    const fx = ((lo + 180) / 360) * scale;
    const rad = (la * Math.PI) / 180;
    const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale;
    const tx = Math.floor(fx), ty = Math.floor(fy);
    const png = await tile(tx, ty);
    const px = Math.min(255, Math.floor((fx - tx) * 256));
    const py = Math.min(255, Math.floor((fy - ty) * 256));
    const i = (py * png.width + px) * 4;
    return png.data[i] * 256 + png.data[i + 1] + png.data[i + 2] / 256 - 32768;
  };
  const n = Math.round((half * 2) / step) + 1;
  const h = new Array<number>(n * n);
  const cos = Math.cos((lat * Math.PI) / 180);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -half + i * step, z = -half + j * step;
      h[j * n + i] = await sample(lat - z / M_PER_DEG, lon + x / (M_PER_DEG * cos));
    }
  }
  // Smooth SRTM noise (urban DEMs include rooftops).
  for (let pass = 0; pass < 4; pass++) {
    const src = h.slice();
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let s = 0, c = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const a = i + di, b = j + dj;
            if (a >= 0 && b >= 0 && a < n && b < n) { s += src[b * n + a]; c++; }
          }
        h[j * n + i] = s / c;
      }
  }
  let min = Infinity;
  for (const v of h) min = Math.min(min, v);
  const base = min < 2 ? 0 : Math.floor(min);
  return { n, step, base, h: h.map((v) => Math.round(Math.max(-3, v - base) * 10)) };
}

const CLASS: Record<string, RoadClass> = {
  motorway: "highway", motorway_link: "highway", trunk: "highway", trunk_link: "highway",
  primary: "primary", primary_link: "primary", secondary: "secondary", secondary_link: "secondary",
  tertiary: "secondary", tertiary_link: "secondary", residential: "residential", unclassified: "residential",
  living_street: "residential", service: "service", track: "track", path: "path", footway: "path",
  pedestrian: "path", steps: "steps",
};
const WIDTH: Record<RoadClass, number> = { highway: 11, primary: 10, secondary: 8.5, residential: 6.5, service: 4.5, track: 3.5, path: 2.2, steps: 2.2 };
const SURF: Record<string, SurfaceId> = {
  asphalt: "asphalt", concrete: "concrete", "concrete:plates": "concrete", paving_stones: "paving", sett: "paving",
  cobblestone: "paving", unhewn_cobblestone: "paving", paved: "asphalt", gravel: "gravel", fine_gravel: "gravel",
  compacted: "gravel", pebblestone: "gravel", unpaved: "dirt", dirt: "dirt", ground: "dirt", earth: "dirt", sand: "sand", mud: "mud",
};

function surfaceFor(c: RoadClass, tags: Record<string, string>): SurfaceId {
  if (tags.surface && SURF[tags.surface]) {
    if (SURF[tags.surface] === "asphalt" && /bad|very_bad|horrible/.test(tags.smoothness ?? "")) return "asphaltDamaged";
    return SURF[tags.surface];
  }
  if (c === "track") return "dirt";
  if (c === "path" || c === "steps") return "paving";
  if (c === "service") return "asphaltRough";
  return "asphalt";
}

export interface RegionSpec { id: string; name: string; lat: number; lon: number; half: number; climate: Region["climate"] }

export async function buildRegion(spec: RegionSpec): Promise<Region> {
  const { lat, lon, half } = spec;
  const cos = Math.cos((lat * Math.PI) / 180);
  const dLat = half / M_PER_DEG, dLon = half / (M_PER_DEG * cos);
  const bbox = `${(lat - dLat).toFixed(6)},${(lon - dLon).toFixed(6)},${(lat + dLat).toFixed(6)},${(lon + dLon).toFixed(6)}`;
  const q = `[out:json][timeout:40][bbox:${bbox}];(way[highway];way[building];way[natural~"water|wood|sand|beach|scrub"];way[landuse~"forest|grass|farmland|orchard|meadow|cemetery"];way[leisure~"park|pitch|garden"];node[highway=traffic_signals];node[shop];node[amenity];node[tourism];node[historic];way[tourism];way[historic];);out tags geom;`;
  const data = overpass(q).catch(async (e) => {
    console.warn((e as Error).message);
    return osmApi([lat - dLat, lon - dLon, lat + dLat, lon + dLon]);
  });
  const [els, dem] = await Promise.all([data, elevation(lat, lon, half, 10)]);

  const xz = (la: number, lo: number): [number, number] => [
    Math.round((lo - lon) * M_PER_DEG * cos * 10) / 10,
    Math.round(-(la - lat) * M_PER_DEG * 10) / 10,
  ];
  const inside = (x: number, z: number) => Math.abs(x) <= half && Math.abs(z) <= half;
  const roads: Road[] = [], buildings: Building[] = [], areas: Area[] = [], pois: Poi[] = [], signals: number[][] = [];

  for (const e of els) {
    const t = e.tags ?? {};
    const name = t["name:fr"] ?? t["name:en"] ?? t.name ?? "";
    if (e.type === "node") {
      const [x, z] = xz(e.lat!, e.lon!);
      if (!inside(x, z)) continue;
      if (t.highway === "traffic_signals") signals.push([x, z]);
      else {
        const kind = t.shop ? "shop:" + t.shop : t.amenity ?? t.tourism ?? t.historic;
        if (kind) pois.push({ x, z, t: kind, n: name });
      }
      continue;
    }
    if (!e.geometry || e.geometry.length < 2) continue;
    const pts = e.geometry.map((g) => xz(g.lat, g.lon));
    if (t.building) {
      if (pts.length < 4) continue;
      const ring = pts.slice(0, -1);
      const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
      if (!inside(cx, cz)) continue;
      const lv = parseFloat(t["building:levels"] ?? ""), ht = parseFloat(t.height ?? "");
      const est = !(lv > 0 || ht > 0);
      // Missing height data is estimated deterministically and flagged with hEst.
      const h = ht > 0 ? ht : lv > 0 ? lv * 3.1 : 6.2 + (Math.abs(Math.round(cx * 7 + cz * 13)) % 4) * 3.1 * (spec.climate === "desert" ? 0.3 : 1);
      buildings.push({ p: ring.flat(), h: Math.round(Math.min(h, 80) * 10) / 10, hEst: est, k: t.amenity ?? (t.shop ? "shop" : t.building), ...(name ? { n: name } : {}) });
      if (t.tourism || t.historic) pois.push({ x: cx, z: cz, t: t.tourism ?? t.historic, n: name });
    } else if (t.highway) {
      const c = CLASS[t.highway];
      if (!c || t.tunnel === "yes" || t.area === "yes") continue;
      // Clip polyline to the region.
      let run: number[] = [];
      const flush = () => {
        if (run.length >= 4) {
          const lanes = parseInt(t.lanes ?? "", 10);
          const one = t.oneway === "yes" || t.junction === "roundabout" || t.highway === "motorway";
          const flat = one && t.oneway === "-1" ? run : run;
          roads.push({ c, n: name, pts: flat, one, w: lanes > 0 ? Math.max(3.5, Math.min(16, lanes * 3.2)) : WIDTH[c], s: surfaceFor(c, t), ...(t.junction === "roundabout" ? { round: true } : {}), ...(t.bridge ? { bridge: true } : {}) });
        }
        run = [];
      };
      for (const [x, z] of pts) {
        if (inside(x, z)) run.push(x, z);
        else flush();
      }
      flush();
    } else {
      const type: Area["t"] | null =
        t.natural === "water" ? "water" : t.natural === "wood" || t.landuse === "forest" || t.natural === "scrub" ? "wood"
        : t.natural === "sand" || t.natural === "beach" ? "sand" : t.landuse === "farmland" || t.landuse === "orchard" ? "farm"
        : t.leisure === "pitch" ? "pitch" : t.leisure || t.landuse === "grass" || t.landuse === "meadow" || t.landuse === "cemetery" ? "park" : null;
      if (type && pts.length >= 4) areas.push({ t: type, p: pts.slice(0, -1).flat() });
      else if ((t.tourism || t.historic) && inside(...pts[0])) pois.push({ x: pts[0][0], z: pts[0][1], t: t.tourism ?? t.historic, n: name });
    }
  }
  if (roads.length === 0) throw new Error("No mapped roads here; pick a town or village.");
  return {
    ...spec, dem, roads, buildings, areas, pois, signals,
    attribution: "© OpenStreetMap contributors (ODbL) · Elevation: Terrarium tiles (SRTM and others) via AWS Open Data",
  };
}
