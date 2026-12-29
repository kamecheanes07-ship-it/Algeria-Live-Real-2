// Ground queries shared by physics, AI and rendering. The rendered terrain uses the same triangulation.
import type { Area, Region, Road, SurfaceId } from "@/lib/geo/types";
import { SURFACES } from "./surfaces";

export const ROAD_LIFT = 0.12;
const CELL = 24;

export interface Seg { r: number; ax: number; az: number; bx: number; bz: number; len: number }
export interface Bump { x: number; z: number; dx: number; dz: number; half: number }
export interface Pothole { x: number; z: number; r: number; d: number }

export const hash2 = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz - 0.5;
}
export function pointInPoly(x: number, z: number, p: number[]) {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  }
  return c;
}

export class Terrain {
  readonly region: Region;
  readonly segs: Seg[] = [];
  readonly bumps: Bump[] = [];
  readonly potholes: Pothole[] = [];
  private grid = new Map<string, number[]>();
  private bumpGrid = new Map<string, Bump[]>();
  private holeGrid = new Map<string, Pothole[]>();
  private areas: (Area & { box: number[] })[];

  constructor(region: Region) {
    this.region = region;
    // Road *condition* (damage, speed bumps) is authored for gameplay; road geometry is from OSM.
    region.roads.forEach((road, ri) => {
      if (road.s === "asphalt" && (road.c === "residential" || road.c === "service") && hash2(ri, 3) < 0.18) road.s = "asphaltDamaged";
      for (let i = 0; i + 3 < road.pts.length; i += 2) {
        const [ax, az, bx, bz] = road.pts.slice(i, i + 4);
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.2) continue;
        const id = this.segs.push({ r: ri, ax, az, bx, bz, len }) - 1;
        const m = road.w / 2 + 3;
        for (let gx = Math.floor((Math.min(ax, bx) - m) / CELL); gx <= Math.floor((Math.max(ax, bx) + m) / CELL); gx++)
          for (let gz = Math.floor((Math.min(az, bz) - m) / CELL); gz <= Math.floor((Math.max(az, bz) + m) / CELL); gz++) {
            const k = gx + "," + gz;
            let c = this.grid.get(k);
            if (!c) this.grid.set(k, (c = []));
            c.push(id);
          }
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        if (road.c === "residential" && len > 45 && hash2(ri, i) < 0.3) {
          this.addCell(this.bumpGrid, { x: ax + dx * len * 0.5, z: az + dz * len * 0.5, dx, dz, half: road.w / 2 }, this.bumps);
        }
        if (road.s === "asphaltDamaged") {
          for (let d = 4; d < len; d += 11) {
            const off = (hash2(ri + d, i) - 0.5) * road.w * 0.7;
            this.addCell(this.holeGrid, { x: ax + dx * d - dz * off, z: az + dz * d + dx * off, r: 0.35 + hash2(d, ri) * 0.35, d: 0.03 + hash2(i, d) * 0.04 }, this.potholes);
          }
        }
      }
    });
    this.areas = region.areas.map((a) => {
      const xs = a.p.filter((_, i) => i % 2 === 0), zs = a.p.filter((_, i) => i % 2 === 1);
      return { ...a, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
    });
  }

  private addCell<T extends { x: number; z: number }>(g: Map<string, T[]>, v: T, list: T[]) {
    list.push(v);
    const gx = Math.floor(v.x / CELL), gz = Math.floor(v.z / CELL);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const k = gx + i + "," + (gz + j);
        let c = g.get(k);
        if (!c) g.set(k, (c = []));
        c.push(v);
      }
  }

  /** Raw terrain height (metres above region base). */
  base(x: number, z: number): number {
    const { dem, half } = this.region;
    const fx = Math.min(dem.n - 1.001, Math.max(0, (x + half) / dem.step));
    const fz = Math.min(dem.n - 1.001, Math.max(0, (z + half) / dem.step));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, n = dem.n;
    const h00 = dem.h[j * n + i], h10 = dem.h[j * n + i + 1], h01 = dem.h[(j + 1) * n + i], h11 = dem.h[(j + 1) * n + i + 1];
    const h = u > v ? h00 + u * (h10 - h00) + v * (h11 - h10) : h00 + v * (h01 - h00) + u * (h11 - h01);
    return h / 10;
  }

  /** Nearest road centreline, if within width/2 + margin. */
  roadAt(x: number, z: number, margin = 1.2): { road: Road; seg: Seg; dist: number } | null {
    const c = this.grid.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL));
    if (!c) return null;
    let best: { road: Road; seg: Seg; dist: number } | null = null, score = Infinity;
    for (const id of c) {
      const s = this.segs[id], road = this.region.roads[s.r];
      const t = Math.min(1, Math.max(0, ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / (s.len * s.len)));
      const d = Math.hypot(x - s.ax - (s.bx - s.ax) * t, z - s.az - (s.bz - s.az) * t);
      if (d - road.w / 2 < score && d < road.w / 2 + margin) { score = d - road.w / 2; best = { road, seg: s, dist: d }; }
    }
    return best;
  }

  private isSea(x: number, z: number) {
    return this.region.climate === "coast" && this.region.dem.base === 0 && this.base(x, z) <= 0.3;
  }

  surface(x: number, z: number, wetness = 0, snow = 0): SurfaceId {
    const r = this.roadAt(x, z);
    let s: SurfaceId;
    if (r) {
      if (r.dist <= r.road.w / 2) s = r.road.s;
      else s = r.road.c === "highway" || this.region.climate === "desert" || this.region.climate === "mountain" ? "shoulder" : "paving";
    } else if (this.isSea(x, z)) return "water";
    else {
      const a = this.areas.find((a) => x >= a.box[0] && z >= a.box[1] && x <= a.box[2] && z <= a.box[3] && pointInPoly(x, z, a.p));
      if (a) s = a.t === "sand" ? "sand" : a.t === "water" ? "water" : a.t === "park" ? "grass" : a.t === "pitch" ? "concrete" : "dirt";
      else s = this.region.climate === "desert" ? "sand" : this.region.climate === "mountain" ? "grass" : "concrete";
    }
    if (snow > 0.5 && s !== "water") return "snow";
    if (s === "dirt" && wetness > 0.55) return "mud";
    return s;
  }

  /** Drivable height including road lift, speed bumps, potholes and surface roughness. */
  height(x: number, z: number, detail = true): number {
    let h = this.base(x, z);
    const r = this.roadAt(x, z, 0);
    if (r) h += ROAD_LIFT;
    if (!detail) return h;
    const k = Math.floor(x / CELL) + "," + Math.floor(z / CELL);
    for (const b of this.bumpGrid.get(k) ?? []) {
      const along = (x - b.x) * b.dx + (z - b.z) * b.dz, across = -(x - b.x) * b.dz + (z - b.z) * b.dx;
      if (Math.abs(along) < 0.45 && Math.abs(across) < b.half) h += 0.07 * Math.cos((along / 0.45) * (Math.PI / 2));
    }
    for (const p of this.holeGrid.get(k) ?? []) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.r) h -= p.d * (1 - (d / p.r) ** 2);
    }
    const amp = SURFACES[r ? r.road.s : this.surface(x, z)].rough;
    if (amp) h += noise(x * 2.3, z * 2.3) * amp * 2;
    return h;
  }
}
