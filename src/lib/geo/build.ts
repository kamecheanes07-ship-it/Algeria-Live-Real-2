// Server/CLI only: build a playable Region from OpenStreetMap (Overpass) + Terrarium elevation tiles.
// The query asks for everything a street is made of: carriageways and their lanes,
// sidewalks, crossings, lamps, trees, walls, barriers, land use, buildings with roof
// shapes and the real names of shops and amenities. Geometry is kept in metres
// relative to the tile centre, at the precision OSM itself has (centimetres).
import { PNG } from "pngjs";
import type { Area, Building, Crossing, Lamp, Poi, Region, Road, RoadClass, Stop, SurfaceId, TreePoint, Wall } from "./types";

const OVERPASS = [
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];
const UA = "algeria-open-world/0.2 (educational game)";

export interface OsmEl {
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
        signal: AbortSignal.timeout(60000),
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

export async function elevation(lat: number, lon: number, half: number, step: number) {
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
  pedestrian: "path", steps: "steps", cycleway: "path",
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

function speed(tags: Record<string, string>): number | undefined {
  const v = tags.maxspeed;
  if (!v) return undefined;
  if (/walk/i.test(v)) return 5;
  const mph = /mph/i.test(v);
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.round(mph ? n * 1.609 : n);
}

/** Sidewalk width from OSM tags; undefined when there is no footway. */
function sidewalk(tags: Record<string, string>, c: RoadClass): number | undefined {
  const both = tags["sidewalk:both"] ?? tags.sidewalk;
  if (both === "no" || both === "none") return undefined;
  if (both === "left" || both === "right" || both === "yes" || both === "separate") return 1.8;
  const w = parseFloat(tags["sidewalk:width"] ?? tags["sidewalk:both:width"] ?? "");
  if (w > 0) return Math.min(6, w);
  // Unmapped footway: town streets wider than a lane almost always have one.
  if (c === "primary" || c === "secondary") return 2.4;
  if (c === "residential") return 1.6;
  return undefined;
}

function roofShape(v: string | undefined): Building["roof"] {
  switch (v) {
    case "gabled": case "gable": return "gabled";
    case "hipped": case "half-hipped": return "hipped";
    case "pyramidal": return "pyramidal";
    case "dome": case "onion": return "dome";
    case "flat": return "flat";
    default: return undefined;
  }
}

function treeKind(tags: Record<string, string>): TreePoint["k"] {
  const s = `${tags.species ?? ""} ${tags.genus ?? ""} ${tags.taxon ?? ""} ${tags["species:fr"] ?? ""}`.toLowerCase();
  if (/palm|phoenix|dactylifera|palmier/.test(s)) return "palm";
  if (/pin|cedr|abies|pinus|cypress|cupressus/.test(s)) return "pine";
  if (/olea|olive|olivier/.test(s)) return "olive";
  return "tree";
}

function wallKind(tags: Record<string, string>): Wall["k"] | null {
  const b = tags.barrier ?? "";
  if (b === "hedge") return "hedge";
  if (b === "fence" || b === "railing" || b === "iron_fence" || b === "chain_link") return "fence";
  if (b === "guard_rail" || b === "jersey_barrier" || b === "cycle_barrier" || b === "bollard" || b === "kerb") return "barrier";
  if (b === "retaining_wall" || b === "city_wall" || b === "wall" || b === "dry_stone" || tags.man_made === "wall") return "wall";
  return null;
}

const WALL_HEIGHT: Record<Wall["k"], number> = { wall: 2.1, fence: 1.6, hedge: 1.4, barrier: 0.9 };

export interface RegionSpec { id: string; name: string; lat: number; lon: number; half: number; climate: Region["climate"]; detail?: "standard" | "high" }

export async function buildRegion(spec: RegionSpec): Promise<Region> {
  const { lat, lon, half } = spec;
  const cos = Math.cos((lat * Math.PI) / 180);
  const dLat = half / M_PER_DEG, dLon = half / (M_PER_DEG * cos);
  const bbox = `${(lat - dLat).toFixed(6)},${(lon - dLon).toFixed(6)},${(lat + dLat).toFixed(6)},${(lon + dLon).toFixed(6)}`;
  const q = `[out:json][timeout:90][bbox:${bbox}];(
    way[highway];
    way[building];
    way[building:part];
    way[barrier];
    way[man_made=wall];
    way[natural~"water|wood|sand|beach|scrub|tree_row|heath"];
    way[landuse~"forest|grass|farmland|orchard|vineyard|meadow|cemetery|residential|industrial|retail|military|quarry"];
    way[leisure~"park|pitch|garden|playground|sports_centre"];
    way[waterway~"river|stream|canal|drain"];
    way[railway~"rail|light_rail|tram|subway"];
    way[amenity~"parking|school|hospital|marketplace|fuel|place_of_worship|university"];
    way[tourism];
    way[historic];
    node[highway~"traffic_signals|crossing|street_lamp|bus_stop|give_way|stop|mini_roundabout|speed_camera|turning_circle"];
    node[natural=tree];
    node[barrier];
    node[shop];
    node[amenity];
    node[tourism];
    node[historic];
  );
  out tags geom;`;
  const data = overpass(q).catch(async (e) => {
    console.warn((e as Error).message);
    return osmApi([lat - dLat, lon - dLon, lat + dLat, lon + dLon]);
  });
  const step = spec.detail === "high" ? 5 : 10;
  const [els, dem] = await Promise.all([data, elevation(lat, lon, half, step)]);

  return assembleRegion(els, spec, dem);
}

/**
 * Turn raw OSM elements into a Region. Shared by the Overpass builder (live) and the
 * PBF importer (national / offline), so both produce exactly the same schema.
 */
export function assembleRegion(els: OsmEl[], spec: RegionSpec, dem: Region["dem"]): Region {
  const { lat, lon, half } = spec;
  const cos = Math.cos((lat * Math.PI) / 180);
  const xz = (la: number, lo: number): [number, number] => [
    Math.round((lo - lon) * M_PER_DEG * cos * 10) / 10,
    Math.round(-(la - lat) * M_PER_DEG * 10) / 10,
  ];
  const inside = (x: number, z: number) => Math.abs(x) <= half && Math.abs(z) <= half;
  const roads: Road[] = [], buildings: Building[] = [], areas: Area[] = [], pois: Poi[] = [], signals: number[][] = [];
  const trees: TreePoint[] = [], walls: Wall[] = [], lamps: Lamp[] = [], crossings: Crossing[] = [], stops: Stop[] = [];
  const crossingNodes: { x: number; z: number }[] = [];

  for (const e of els) {
    const t = e.tags ?? {};
    const name = t["name:fr"] ?? t["name:en"] ?? t.name ?? "";
    if (e.type === "node") {
      const [x, z] = xz(e.lat!, e.lon!);
      if (!inside(x, z)) continue;
      const hw = t.highway;
      if (hw === "traffic_signals") signals.push([x, z]);
      else if (hw === "crossing") crossingNodes.push({ x, z });
      else if (hw === "street_lamp") lamps.push({ x, z });
      else if (hw === "bus_stop" || hw === "tram_stop") stops.push({ x, z, ...(name ? { n: name } : {}) });
      else if (t.natural === "tree") trees.push({ x, z, k: treeKind(t) });
      else if (wallKind(t)) walls.push({ p: [x - 1.6, z, x + 1.6, z], h: WALL_HEIGHT[wallKind(t)!], k: wallKind(t)! });
      else {
        const kind = t.shop ? "shop:" + t.shop : t.amenity ?? t.tourism ?? t.historic;
        if (kind) pois.push({ x, z, t: kind, n: name });
      }
      continue;
    }
    if (!e.geometry || e.geometry.length < 2) continue;
    const pts = e.geometry.map((g) => xz(g.lat, g.lon));
    if (t.building && !t["building:part"]) {
      if (pts.length < 4) continue;
      const ring = pts.slice(0, -1);
      const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
      if (!inside(cx, cz)) continue;
      const lv = parseFloat(t["building:levels"] ?? ""), ht = parseFloat(t.height ?? "");
      const est = !(lv > 0 || ht > 0);
      // Missing height data is estimated deterministically and flagged with hEst.
      const h = ht > 0 ? ht : lv > 0 ? lv * 3.1 : 6.2 + (Math.abs(Math.round(cx * 7 + cz * 13)) % 4) * 3.1 * (spec.climate === "desert" ? 0.3 : 1);
      const roof = roofShape(t["roof:shape"]);
      const shop = t.shop ?? t.amenity;
      buildings.push({
        p: ring.flat(), h: Math.round(Math.min(h, 80) * 10) / 10, hEst: est,
        k: t.amenity ?? (t.shop ? "shop" : t.building), ...(name ? { n: name } : {}),
        ...(roof ? { roof } : {}), ...(shop ? { shop } : {}),
      });
      if (t.tourism || t.historic) pois.push({ x: cx, z: cz, t: t.tourism ?? t.historic, n: name });
    } else if (t.highway) {
      const c = CLASS[t.highway];
      if (!c || t.tunnel === "yes" || t.area === "yes") continue;
      // Clip the polyline to the region.
      let run: number[] = [];
      const flush = () => {
        if (run.length >= 4) {
          const lanes = parseInt(t.lanes ?? "", 10);
          const one = t.oneway === "yes" || t.junction === "roundabout" || t.highway === "motorway";
          const max = speed(t);
          const sw = sidewalk(t, c);
          roads.push({
            c, n: name, pts: run, one,
            w: lanes > 0 ? Math.max(3.5, Math.min(16, lanes * 3.2)) : WIDTH[c],
            s: surfaceFor(c, t),
            ...(t.junction === "roundabout" ? { round: true } : {}),
            ...(t.bridge ? { bridge: true } : {}),
            ...(lanes > 0 ? { lanes } : {}),
            ...(max ? { max } : {}),
            ...(sw ? { sw } : {}),
            ...(t.lit === "yes" ? { lit: true } : {}),
          });
        }
        run = [];
      };
      for (const [x, z] of pts) {
        if (inside(x, z)) run.push(x, z);
        else flush();
      }
      flush();
    } else if (wallKind(t)) {
      const k = wallKind(t)!;
      const h = parseFloat(t.height ?? "");
      const hh = h > 0 ? Math.min(6, h) : WALL_HEIGHT[k];
      let run: number[] = [];
      const flush = () => {
        if (run.length >= 4) walls.push({ p: run, h: hh, k });
        run = [];
      };
      for (const [x, z] of pts) (inside(x, z) ? run.push(x, z) : flush());
      flush();
    } else if (t.natural === "tree_row") {
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
        const len = Math.hypot(bx - ax, bz - az);
        for (let d = 0; d < len; d += 9) {
          const x = ax + ((bx - ax) / len) * d, z = az + ((bz - az) / len) * d;
          if (inside(x, z)) trees.push({ x, z, k: treeKind(t) });
        }
      }
    } else {
      const type: Area["t"] | null =
        t.natural === "water" || t.waterway ? "water" : t.natural === "wood" || t.landuse === "forest" || t.natural === "scrub" || t.natural === "heath" ? "wood"
        : t.natural === "sand" || t.natural === "beach" ? "sand" : t.landuse === "farmland" || t.landuse === "orchard" || t.landuse === "vineyard" ? "farm"
        : t.leisure === "pitch" ? "pitch" : t.leisure || t.landuse === "grass" || t.landuse === "meadow" || t.landuse === "cemetery" ? "park" : null;
      if (type && pts.length >= 4) areas.push({ t: type, p: pts.slice(0, -1).flat() });
      else if ((t.tourism || t.historic) && inside(...pts[0])) pois.push({ x: pts[0][0], z: pts[0][1], t: t.tourism ?? t.historic, n: name });
    }
  }

  // Crossings: orient each zebra across the nearest carriageway.
  for (const c of crossingNodes) {
    let best: Road | null = null, bd = Infinity, ba = 0;
    for (const r of roads) {
      for (let i = 0; i + 3 < r.pts.length; i += 2) {
        const [ax, az, bx, bz] = r.pts.slice(i, i + 4);
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.5) continue;
        const t = Math.max(0, Math.min(1, ((c.x - ax) * (bx - ax) + (c.z - az) * (bz - az)) / (len * len)));
        const d = Math.hypot(c.x - (ax + (bx - ax) * t), c.z - (az + (bz - az) * t));
        if (d < bd) { bd = d; best = r; ba = Math.atan2(bx - ax, bz - az); }
      }
    }
    if (best && bd < best.w / 2 + 3) crossings.push({ x: c.x, z: c.z, a: ba, w: best.w });
  }

  if (roads.length === 0) throw new Error("No mapped roads here; pick a town or village.");
  const limits = { trees: 6000, walls: 4000, lamps: 4000, crossings: 2000 };
  return {
    ...spec, dem, roads, buildings, areas, pois, signals,
    trees: trees.slice(0, limits.trees), walls: walls.slice(0, limits.walls),
    lamps: lamps.slice(0, limits.lamps), crossings: crossings.slice(0, limits.crossings), stops,
    attribution: "© OpenStreetMap contributors (ODbL) · Elevation: Terrarium tiles (SRTM and others) via AWS Open Data",
  };
}
