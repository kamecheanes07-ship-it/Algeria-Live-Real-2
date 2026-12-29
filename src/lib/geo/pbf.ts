/**
 * Offline OpenStreetMap reader: streams a .osm.pbf extract (Geofabrik, BBBike,
 * or your own osmium/ogr2ogr clipping) into the same `OsmEl[]` shape the
 * Overpass path produces, so `assembleRegion` renders identical geometry.
 *
 * Why this exists: the live Overpass path is rate-limited, fails on big areas
 * and cannot cover a country. A PBF on disk is the only way to get real
 * national streets/buildings without hammering a public API.
 *
 * Memory note: a single pass keeps node coordinates only for the requested
 * bounding box (city scale: tens of MB). For a whole country, iterate tiles —
 * see scripts/import-pbf.ts.
 */
import fs from "node:fs";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import parseOSM from "osm-pbf-parser";
import type { OsmEl } from "./build";

export type BBox = [west: number, south: number, east: number, north: number];

interface RawItem {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  refs?: number[];
  tags?: Record<string, string>;
}

export interface ReadStats {
  nodesSeen: number;
  nodesKept: number;
  waysSeen: number;
  waysKept: number;
  droppedWays: number;
  truncated: boolean;
}

/** Tags that can turn a way into game geometry. Everything else is ignored. */
const WAY_TAGS = [
  "highway", "building", "building:part", "barrier", "man_made", "natural", "landuse",
  "leisure", "waterway", "railway", "amenity", "tourism", "historic", "shop", "place",
];
const NODE_TAGS = ["highway", "natural", "barrier", "shop", "amenity", "tourism", "historic", "place", "man_made"];

const wanted = (tags: Record<string, string> | undefined, keys: string[]) => {
  if (!tags) return false;
  for (const k of keys) if (tags[k] !== undefined) return true;
  return false;
};

export interface ReadOptions {
  /** Keep only this area. Ways are kept when any of their nodes fall inside. */
  bbox: BBox;
  /** Hard ceiling on retained nodes; stops reading the file when hit. */
  maxNodes?: number;
  /** Called with a coarse percentage while the file streams. */
  onProgress?: (pct: number, stats: ReadStats) => void;
}

/**
 * Stream a PBF and return OSM elements clipped to `bbox`.
 *
 * PBF files are written nodes-first, so a single pass is enough: nodes inside the
 * box are cached (id → coords) and ways are resolved once the node index is
 * complete. Ways with no node inside the box are dropped.
 */
export async function readPbf(file: string, opts: ReadOptions): Promise<{ els: OsmEl[]; stats: ReadStats }> {
  const { bbox, maxNodes = 6_000_000 } = opts;
  const [w, s, e, n] = bbox;
  const inside = (lat: number, lon: number) => lat >= s && lat <= n && lon >= w && lon <= e;

  const nodes = new Map<number, [number, number]>();
  const nodeEls: OsmEl[] = [];
  const ways: { refs: number[]; tags: Record<string, string> }[] = [];
  const stats: ReadStats = { nodesSeen: 0, nodesKept: 0, waysSeen: 0, waysKept: 0, droppedWays: 0, truncated: false };

  const total = fs.statSync(file).size;
  let consumed = 0;
  let lastPct = -1;

  // Byte-mode counter that forwards every chunk (objectMode would swallow it).
  const sink = new Transform({
    transform(chunk, _enc, cb) {
      consumed += chunk.length;
      cb(null, chunk);
    },
  });

  const handler = new Transform({
    objectMode: true,
    transform(items: RawItem[], _enc, cb) {
      for (const it of items) {
        if (it.type === "node") {
          stats.nodesSeen++;
          const lat = it.lat, lon = it.lon;
          if (lat === undefined || lon === undefined || !inside(lat, lon)) continue;
          nodes.set(it.id, [lat, lon]);
          stats.nodesKept++;
          if (wanted(it.tags, NODE_TAGS)) nodeEls.push({ type: "node", lat, lon, tags: it.tags });
          if (stats.nodesKept >= maxNodes) { stats.truncated = true; break; }
        } else if (it.type === "way") {
          stats.waysSeen++;
          if (!it.refs?.length || !wanted(it.tags, WAY_TAGS)) continue;
          ways.push({ refs: it.refs, tags: it.tags! });
        }
      }
      const pct = Math.floor((consumed / total) * 100);
      if (pct !== lastPct) { lastPct = pct; opts.onProgress?.(pct, stats); }
      cb();
    },
  });

  await pipeline(fs.createReadStream(file, { highWaterMark: 1 << 22 }), sink, parseOSM(), handler);

  const out: OsmEl[] = [...nodeEls];
  for (const way of ways) {
    const geometry: { lat: number; lon: number }[] = [];
    for (const ref of way.refs) {
      const c = nodes.get(ref);
      if (c) geometry.push({ lat: c[0], lon: c[1] });
    }
    if (geometry.length < 2) { stats.droppedWays++; continue; }
    out.push({ type: "way", geometry, tags: way.tags });
    stats.waysKept++;
  }
  return { els: out, stats };
}

export interface PlaceNode {
  n: string;
  lat: number;
  lon: number;
  place: string;
  pop?: number;
  adm?: string;
  int?: string;
}

/**
 * Collect every tagged settlement in a PBF (place=city/town/village/hamlet/…).
 * This is the seed of the national place index: names, coordinates, populations
 * and the wilaya each one belongs to, straight from OSM.
 */
export async function readPlaces(file: string, onProgress?: (pct: number) => void): Promise<PlaceNode[]> {
  const total = fs.statSync(file).size;
  let consumed = 0;
  let lastPct = -1;
  const lists: Record<string, PlaceNode[]> = {};

  const sink = new Transform({
    transform(chunk, _enc, cb) { consumed += chunk.length; cb(null, chunk); },
  });

  const handler = new Transform({
    objectMode: true,
    transform(items: RawItem[], _enc, cb) {
      for (const it of items) {
        if (it.type !== "node" && it.type !== "relation") continue;
        const t = it.tags;
        if (!t?.place || !t.name) continue;
        if (!["city", "town", "village", "hamlet", "suburb", "quarter", "neighbourhood", "locality"].includes(t.place)) continue;
        let lat = it.lat, lon = it.lon;
        if (it.type === "relation") continue; // relation geometry needs a second pass; nodes cover the vast majority
        if (lat === undefined || lon === undefined) continue;
        const pop = Number(t.population);
        const entry: PlaceNode = {
          n: t["name:fr"] ?? t["name:en"] ?? t.name,
          lat: Math.round(lat * 1e5) / 1e5,
          lon: Math.round(lon * 1e5) / 1e5,
          place: t.place,
          ...(Number.isFinite(pop) && pop > 0 ? { pop } : {}),
          ...(t["addr:state"] ? { adm: t["addr:state"] } : {}),
          ...(t["name:int"] ? { int: t["name:int"] } : {}),
        };
        (lists[t.place] ??= []).push(entry);
      }
      const pct = Math.floor((consumed / total) * 100);
      if (pct !== lastPct) { lastPct = pct; onProgress?.(pct); }
      cb();
    },
  });

  await pipeline(fs.createReadStream(file, { highWaterMark: 1 << 22 }), sink, parseOSM(), handler);
  const order = ["city", "town", "village", "suburb", "quarter", "neighbourhood", "hamlet", "locality"];
  return order.flatMap((k) => (lists[k] ?? []).sort((a, b) => (b.pop ?? 0) - (a.pop ?? 0)));
}

export interface RoadLine { pts: [number, number][]; c: string; n?: string }

/**
 * Extract the national road skeleton: motorways down to secondary roads, as
 * lon/lat polylines. One pass, no node cache for buildings, so a whole-country
 * extract is fine even on a laptop.
 */
export async function readRoadSkeleton(
  file: string,
  opts: { classes?: string[]; onProgress?: (pct: number) => void } = {},
): Promise<RoadLine[]> {
  const classes = new Set(opts.classes ?? ["motorway", "trunk", "primary", "secondary"]);
  const total = fs.statSync(file).size;
  let consumed = 0, lastPct = -1;

  const nodes = new Map<number, [number, number]>();
  const ways: { refs: number[]; c: string; n?: string }[] = [];

  const sink = new Transform({
    transform(chunk, _enc, cb) { consumed += chunk.length; cb(null, chunk); },
  });

  const handler = new Transform({
    objectMode: true,
    transform(items: RawItem[], _enc, cb) {
      for (const it of items) {
        if (it.type === "node") {
          if (it.lat !== undefined && it.lon !== undefined) nodes.set(it.id, [it.lat, it.lon]);
        } else if (it.type === "way" && it.refs?.length) {
          const hw = it.tags?.highway;
          if (!hw || !classes.has(hw) || it.tags?.tunnel === "yes") continue;
          ways.push({ refs: it.refs, c: hw, ...(it.tags?.ref ? { n: it.tags.ref } : it.tags?.name ? { n: it.tags.name } : {}) });
        }
      }
      const pct = Math.floor((consumed / total) * 100);
      if (pct !== lastPct) { lastPct = pct; opts.onProgress?.(pct); }
      cb();
    },
  });

  await pipeline(fs.createReadStream(file, { highWaterMark: 1 << 22 }), sink, parseOSM(), handler);

  const out: RoadLine[] = [];
  for (const w of ways) {
    const pts: [number, number][] = [];
    for (const ref of w.refs) {
      const c = nodes.get(ref);
      if (c) pts.push([c[1], c[0]]); // lon, lat for map drawing
    }
    if (pts.length >= 2) out.push({ pts, c: w.c, ...(w.n ? { n: w.n } : {}) });
  }
  return out;
}

/** Square bbox around a centre, matching the game's `half` (metres) convention. */
export function bboxAround(lat: number, lon: number, halfMetres: number): BBox {
  const mPerDeg = 111320;
  const dLat = halfMetres / mPerDeg;
  const dLon = halfMetres / (mPerDeg * Math.cos((lat * Math.PI) / 180));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
}
