// Directed lane graph from OSM polylines (right-hand traffic).
import type { Region, Road } from "@/lib/geo/types";

export interface Node { x: number; z: number; out: Edge[] }
export interface Edge { a: Node; b: Node; road: Road; len: number; dx: number; dz: number }

export class RoadGraph {
  readonly drive: Edge[] = [];
  readonly walk: Edge[] = [];

  constructor(region: Region) {
    const driveNodes = new Map<string, Node>(), walkNodes = new Map<string, Node>();
    const node = (m: Map<string, Node>, x: number, z: number) => {
      const k = `${Math.round(x * 2)},${Math.round(z * 2)}`;
      let n = m.get(k);
      if (!n) m.set(k, (n = { x, z, out: [] }));
      return n;
    };
    const link = (list: Edge[], a: Node, b: Node, road: Road) => {
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.3) return;
      const e: Edge = { a, b, road, len, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len };
      a.out.push(e);
      list.push(e);
    };
    for (const road of region.roads) {
      const drivable = !["path", "steps", "track"].includes(road.c);
      for (let i = 0; i + 3 < road.pts.length; i += 2) {
        const [ax, az, bx, bz] = road.pts.slice(i, i + 4);
        if (drivable) {
          const a = node(driveNodes, ax, az), b = node(driveNodes, bx, bz);
          link(this.drive, a, b, road);
          if (!road.one) link(this.drive, b, a, road);
        }
        if (road.c !== "highway") {
          const a = node(walkNodes, ax, az), b = node(walkNodes, bx, bz);
          link(this.walk, a, b, road);
          link(this.walk, b, a, road);
        }
      }
    }
  }

  laneOffset(e: Edge) { return e.road.one ? 0 : Math.min(e.road.w / 4, 2.2); }

  /** Pick the next edge; `toward` biases the choice (used by pursuit and missions). */
  next(e: Edge, toward?: { x: number; z: number }): Edge | null {
    let opts = e.b.out.filter((o) => o.b !== e.a);
    if (!opts.length) opts = e.b.out;
    if (!opts.length) return null;
    if (toward) return opts.reduce((best, o) => (Math.hypot(o.b.x - toward.x, o.b.z - toward.z) < Math.hypot(best.b.x - toward.x, best.b.z - toward.z) ? o : best));
    // Prefer continuing straight.
    const weights = opts.map((o) => 0.3 + Math.max(0, o.dx * e.dx + o.dz * e.dz));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < opts.length; i++) if ((r -= weights[i]) <= 0) return opts[i];
    return opts[0];
  }

  randomEdgeNear(list: Edge[], x: number, z: number, min: number, max: number): Edge | null {
    for (let i = 0; i < 60; i++) {
      const e = list[Math.floor(Math.random() * list.length)];
      if (!e) return null;
      const d = Math.hypot(e.a.x - x, e.a.z - z);
      if (d >= min && d <= max) return e;
    }
    return null;
  }

  /** Shortest path (Dijkstra) between the drivable nodes nearest two points; returns way-points. */
  route(fx: number, fz: number, tx: number, tz: number): { x: number; z: number }[] {
    const nearest = (x: number, z: number) => this.drive.reduce((b, e) => (Math.hypot(e.a.x - x, e.a.z - z) < Math.hypot(b.a.x - x, b.a.z - z) ? e : b)).a;
    const s = nearest(fx, fz), t = nearest(tx, tz);
    const dist = new Map<Node, number>([[s, 0]]), prev = new Map<Node, Node>();
    const open = new Set<Node>([s]);
    while (open.size) {
      let u: Node | null = null;
      for (const n of open) if (!u || dist.get(n)! < dist.get(u)!) u = n;
      open.delete(u!);
      if (u === t) break;
      for (const e of u!.out) {
        const d = dist.get(u!)! + e.len;
        if (d < (dist.get(e.b) ?? Infinity)) { dist.set(e.b, d); prev.set(e.b, u!); open.add(e.b); }
      }
    }
    const path: Node[] = [];
    for (let n: Node | undefined = t; n; n = prev.get(n)) path.unshift(n);
    return path.map((n) => ({ x: n.x, z: n.z }));
  }
}

/** Intelligent Driver Model acceleration. */
export function idm(v: number, v0: number, gap: number, leadV: number, headway: number, aMax: number) {
  const sStar = 2.5 + Math.max(0, v * headway + (v * (v - leadV)) / (2 * Math.sqrt(aMax * 3)));
  return aMax * (1 - (v / Math.max(0.1, v0)) ** 4 - (sStar / Math.max(0.5, gap)) ** 2);
}
