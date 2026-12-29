// Road paint: lane markings and junction stop bars, computed in metres and
// turned into thin draped quads by the chunk renderer.
//
// Kept as pure functions so the layout can be asserted in Node without a GPU:
// where the centre line goes, how wide it is, how long the dashes are, where a
// stop bar sits relative to a traffic signal.
import type { Road } from "@/lib/geo/types";

/** Algerian road-marking dimensions, metres. */
export const MARK = {
  centre: 0.15,   // axis line
  double: 0.12,   // each line of a double axis
  lane: 0.12,     // lane divider
  edge: 0.12,     // edge line
  dash: 4,        // dash length on main roads
  gap: 6,         // gap between dashes
  resDash: 3,     // shorter dashes on residential streets
  resGap: 7,
  stop: 0.4,      // stop bar thickness
  stopSetback: 3.2, // stop bar distance from the signal
} as const;

export interface PaintBar {
  /** Endpoints of the stripe centre line, in region metres. */
  ax: number; az: number; bx: number; bz: number;
  /** Stripe width across, metres. */
  w: number;
}

type Kind = Road["c"];
const PAINTED: Kind[] = ["highway", "primary", "secondary", "residential"];

/** True when this road carries paint at all. */
export function isPainted(road: Road): boolean {
  if (!PAINTED.includes(road.c)) return false;
  if (road.s !== "asphalt") return false;
  if (road.round) return false;
  return true;
}

/**
 * Every stripe for one road segment: axis line (solid double on wide arterials,
 * dashed otherwise), edge lines, and lane dividers. Offsets are perpendicular
 * to the segment.
 */
export function lanePaint(ax: number, az: number, bx: number, bz: number, road: Road): PaintBar[] {
  const bars: PaintBar[] = [];
  if (!isPainted(road)) return bars;
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 1) return bars;
  const dx = (bx - ax) / len, dz = (bz - az) / len;
  const nx = -dz, nz = dx;               // unit normal
  const at = (off: number, from: number, to: number, w: number): PaintBar => ({
    ax: ax + dx * from + nx * off, az: az + dz * from + nz * off,
    bx: ax + dx * to + nx * off, bz: az + dz * to + nz * off,
    w,
  });
  const lanes = road.lanes ?? (road.c === "highway" ? 4 : road.c === "primary" ? 2 : 0);
  const arterial = road.c === "highway" || road.c === "primary" || road.c === "secondary";

  // Axis line.
  if (!road.one) {
    if (arterial && lanes >= 4) {
      // Two continuous lines with a 0.18 m gap: no overtaking on a 4-lane arterial.
      bars.push(at(-0.09 - MARK.double / 2, 0, len, MARK.double));
      bars.push(at(0.09 + MARK.double / 2, 0, len, MARK.double));
    } else if (arterial) {
      const dash = MARK.dash, gap = MARK.gap;
      for (let d = 0; d + dash < len; d += dash + gap) bars.push(at(0, d, d + dash, MARK.centre));
    } else if (lanes >= 2) {
      for (let d = 0; d + MARK.resDash < len; d += MARK.resDash + MARK.resGap) bars.push(at(0, d, d + MARK.resDash, MARK.centre));
    }
  }

  // Edge lines, inset from the kerb by 0.3 m.
  if (arterial || lanes >= 2) {
    const off = road.w / 2 - 0.3;
    if (off > 0.6) {
      bars.push(at(-off, 0, len, MARK.edge));
      bars.push(at(off, 0, len, MARK.edge));
    }
  }

  // Lane dividers.
  const perDir = Math.floor(lanes / 2);
  if (road.one && lanes >= 2) {
    // One-way: every lane boundary across the full carriageway.
    for (let k = 1; k < lanes; k++) {
      const off = (k / lanes - 0.5) * road.w;
      for (let d = 1; d + 3 < len; d += 8) bars.push(at(off, d, d + 3, MARK.lane));
    }
  } else if (arterial && perDir >= 2) {
    for (let k = 1; k < perDir; k++) {
      const off = (road.w / 2) * (k / perDir);
      for (const side of [-1, 1]) for (let d = 1; d + 3 < len; d += 8) bars.push(at(side * off, d, d + 3, MARK.lane));
    }
  }
  return bars;
}

/** Closest segment of the whole region to a point, within `maxDist` metres. */
export function nearestSeg<T extends { ax: number; az: number; bx: number; bz: number }>(
  x: number, z: number, segs: T[], maxDist = 14,
): { seg: T; t: number; dist: number } | null {
  let best: { seg: T; t: number; dist: number } | null = null;
  for (const seg of segs) {
    const vx = seg.bx - seg.ax, vz = seg.bz - seg.az;
    const l2 = vx * vx + vz * vz;
    if (l2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - seg.ax) * vx + (z - seg.az) * vz) / l2));
    const px = seg.ax + vx * t, pz = seg.az + vz * t;
    const dist = Math.hypot(x - px, z - pz);
    if (dist <= maxDist && (!best || dist < best.dist)) best = { seg, t, dist };
  }
  return best;
}

/**
 * Stop bars for a traffic signal: a full-carriageway bar on each approach, set
 * back from the signal. Returns one bar per approach that fits inside the segment.
 */
export function stopBars(sigX: number, sigZ: number, seg: { ax: number; az: number; bx: number; bz: number; len: number }, roadWidth: number): PaintBar[] {
  const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
  if (len < 3) return [];
  const dx = (seg.bx - seg.ax) / len, dz = (seg.bz - seg.az) / len;
  const nx = -dz, nz = dx;
  const out: PaintBar[] = [];
  const half = Math.max(0.6, roadWidth / 2 - 0.4);
  for (const s of [-1, 1]) {
    const from = MARK.stopSetback;
    const along = s < 0 ? from : len - from;
    if (s < 0 && len < MARK.stopSetback * 2) continue;
    if (s > 0 && len < MARK.stopSetback * 2) continue;
    const cx = seg.ax + dx * along, cz = seg.az + dz * along;
    if (Math.hypot(cx - sigX, cz - sigZ) > Math.max(18, len)) continue;
    out.push({ ax: cx - nx * half, az: cz - nz * half, bx: cx + nx * half, bz: cz + nz * half, w: MARK.stop });
  }
  return out;
}
