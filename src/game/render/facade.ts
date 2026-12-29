// Real facades instead of textured boxes.
//
// A wall is emitted floor by floor: a proud plaster band, a recessed window
// strip (14 cm deep, so sunlight catches the reveal), sills, a ground floor
// with a plinth, shop glass or a doorway, a cornice and a parapet ring around
// the roof — plus true 3D balconies with railings and shop awnings/signs that
// the chunk renderer instances.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasTexture, grain, rnd } from "./canvasTex";

/** Texture tile: one window bay, 3.2 m wide and one window strip tall. */
export function windowStripTexture(wall: string, shutter: string, variant: 0 | 1 | 2): THREE.Texture {
  return canvasTexture(128, 128, (g) => {
    g.fillStyle = wall;
    g.fillRect(0, 0, 128, 128);
    grain(g, 128, 128, 0.05, variant * 17 + wall.length);
    // Window opening: 44 % of the bay, full height of the strip.
    const x0 = 36, w = 56, y0 = 6, h = 112;
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);          // reveal shadow
    if (variant === 1) {
      // Closed shutters.
      g.fillStyle = shutter;
      g.fillRect(x0, y0, w, h);
      g.fillStyle = "rgba(0,0,0,0.18)";
      for (let y = y0 + 6; y < y0 + h - 4; y += 7) g.fillRect(x0 + 3, y, w - 6, 2);
      g.fillStyle = "rgba(255,255,255,0.16)";
      g.fillRect(x0 + w / 2 - 1, y0, 2, h);
    } else {
      // Glass with frame, mullion and a sky reflection.
      const grad = g.createLinearGradient(0, y0, 0, y0 + h);
      grad.addColorStop(0, variant === 2 ? "#4d6472" : "#2b3a44");
      grad.addColorStop(0.55, variant === 2 ? "#33454f" : "#1b262e");
      grad.addColorStop(1, variant === 2 ? "#22303a" : "#131b21");
      g.fillStyle = grad;
      g.fillRect(x0, y0, w, h);
      g.fillStyle = "rgba(200,225,235,0.20)";
      g.beginPath();
      g.moveTo(x0 + 4, y0 + h);
      g.lineTo(x0 + w * 0.55, y0);
      g.lineTo(x0 + w * 0.8, y0);
      g.lineTo(x0 + w * 0.3, y0 + h);
      g.closePath();
      g.fill();
      g.strokeStyle = "#f5f3ec";
      g.lineWidth = 3;
      g.strokeRect(x0, y0, w, h);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x0 + w / 2, y0);
      g.lineTo(x0 + w / 2, y0 + h);
      g.moveTo(x0, y0 + h * 0.45);
      g.lineTo(x0 + w, y0 + h * 0.45);
      g.stroke();
      if (variant === 2) {
        // A curtain pulled to one side.
        g.fillStyle = "rgba(240,232,215,0.75)";
        g.fillRect(x0 + w * 0.62, y0 + 3, w * 0.36, h - 6);
      }
    }
    // Sill and its shadow.
    g.fillStyle = "rgba(0,0,0,0.20)";
    g.fillRect(x0 - 4, y0 + h, w + 8, 3);
    g.fillStyle = "#efece2";
    g.fillRect(x0 - 4, y0 + h - 1, w + 8, 2);
  });
}

/** Plaster render: fine grain, streaks and a damp stain near the bottom. */
export function plasterTexture(wall: string, seed: number): THREE.Texture {
  return canvasTexture(128, 128, (g) => {
    g.fillStyle = wall;
    g.fillRect(0, 0, 128, 128);
    grain(g, 128, 128, 0.055, seed);
    for (let i = 0; i < 3; i++) {
      const x = rnd(seed + i * 5) * 128;
      g.fillStyle = "rgba(120,110,95,0.06)";
      g.fillRect(x, 0, 4 + rnd(seed + i) * 10, 128);
    }
    const damp = g.createLinearGradient(0, 128, 0, 92);
    damp.addColorStop(0, "rgba(92,86,72,0.22)");
    damp.addColorStop(1, "rgba(92,86,72,0)");
    g.fillStyle = damp;
    g.fillRect(0, 92, 128, 36);
    g.fillStyle = "rgba(255,255,255,0.10)";
    g.fillRect(0, 0, 128, 2);
  });
}

/** Ground floor: aluminium shopfront with a door, mullions and an awning band. */
export function shopfrontTexture(wall: string, accent: string): THREE.Texture {
  return canvasTexture(128, 128, (g) => {
    g.fillStyle = wall;
    g.fillRect(0, 0, 128, 128);
    grain(g, 128, 128, 0.045, 7);
    g.fillStyle = accent;
    g.fillRect(0, 0, 128, 16);
    const grad = g.createLinearGradient(0, 18, 0, 128);
    grad.addColorStop(0, "#41525c");
    grad.addColorStop(1, "#20292f");
    g.fillStyle = grad;
    g.fillRect(6, 20, 116, 104);
    g.strokeStyle = "#cfcbbe";
    g.lineWidth = 3;
    g.strokeRect(6, 20, 116, 104);
    for (const x of [44, 82]) {
      g.beginPath();
      g.moveTo(x, 20);
      g.lineTo(x, 124);
      g.stroke();
    }
    g.fillStyle = "rgba(230,235,238,0.16)";
    g.beginPath();
    g.moveTo(10, 124);
    g.lineTo(52, 20);
    g.lineTo(70, 20);
    g.lineTo(30, 124);
    g.closePath();
    g.fill();
    g.fillStyle = "#2a3238";
    g.fillRect(88, 60, 26, 64);        // door
    g.fillStyle = "#c8c4b8";
    g.fillRect(108, 88, 3, 8);         // handle
  });
}

/** A water tank, an AC unit and a satellite dish are already instanced; these are the new pieces. */
export function balconyGeometries() {
  const slab = new THREE.BoxGeometry(1.7, 0.12, 0.92).translate(0, -0.06, 0.46);
  const parts: THREE.BufferGeometry[] = [];
  const bar = (x: number, y: number, w: number, h: number) =>
    parts.push(new THREE.BoxGeometry(w, h, 0.035).translate(x, y, 0.9));
  bar(0, 1.02, 1.7, 0.05);
  bar(0, 0.28, 1.7, 0.04);
  for (let i = -3; i <= 3; i++) bar(i * 0.26, 0.65, 0.028, 0.78);
  for (const s of [-1, 1]) parts.push(new THREE.BoxGeometry(0.035, 0.78, 0.9).translate(s * 0.84, 0.65, 0.45));
  const rail = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  return { slab, rail };
}

/** Sloped fabric awning: 1 m wide, 1.15 m deep, hinged at the wall. */
export function awningGeometry() {
  const g = new THREE.BoxGeometry(1, 0.05, 1.15);
  g.rotateX(-0.34);
  g.translate(0, 0, 0.55);
  return g;
}

/** A shop signboard: 1 × 1 × 0.09, scaled per instance. */
export function signGeometry() {
  return new THREE.BoxGeometry(1, 1, 0.09).translate(0, 0, 0.06);
}

export interface FacadeWall {
  ax: number; az: number; bx: number; bz: number;
  /** Outward unit normal (points away from the building). */
  outX: number; outZ: number;
  yBase: number; yTop: number;
  /** Walked clockwise in plan, so quads need the opposite winding. */
  flip: boolean;
  seed: number;
  shop: boolean;
  /** Wall faces a street: balconies, awnings and signs belong here. */
  street: boolean;
}

export interface FacadeStyle {
  plaster: THREE.Material;
  /** Two window strips (open glass / shutters); picked by the building seed. */
  windows: [THREE.Material, THREE.Material];
  shop: THREE.Material;
  trim: THREE.Material;
  plinth: THREE.Material;
  door: THREE.Material;
}

export interface FacadeSink {
  /** Vertical quad; coordinates are already offset, y in metres. */
  panel(mat: THREE.Material, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, u0: number, u1: number, v0: number, v1: number, flip: boolean): void;
  /** Horizontal quad from 4 plan points at one height. */
  cap(mat: THREE.Material, pts: [number, number][], y: number, uScale: number): void;
  balcony(m: THREE.Matrix4): void;
  awning(m: THREE.Matrix4, color: THREE.ColorRepresentation): void;
  sign(m: THREE.Matrix4, color: THREE.ColorRepresentation): void;
}

const AWNING_COLORS = [0xb5372c, 0x2f6b4f, 0x2a5a8c, 0xcf9b32, 0x7a3f7a];

export function emitFacade(
  sink: FacadeSink,
  wall: FacadeWall,
  style: FacadeStyle,
  opts: { balconies: boolean; roofs: boolean },
) {
  const len = Math.hypot(wall.bx - wall.ax, wall.bz - wall.az);
  if (len < 0.4) return;
  const dx = (wall.bx - wall.ax) / len, dz = (wall.bz - wall.az) / len;
  const flip = wall.flip;
  // A point t metres along the wall, pushed d metres out of the wall plane
  // (negative d goes into the building).
  const px = (t: number, d = 0) => wall.ax + dx * t + wall.outX * d;
  const pz = (t: number, d = 0) => wall.az + dz * t + wall.outZ * d;
  const panel = (mat: THREE.Material, t0: number, t1: number, y0: number, y1: number, d: number, u0: number, u1: number, v0 = 0, v1 = 1) =>
    sink.panel(mat, px(t0, d), pz(t0, d), px(t1, d), pz(t1, d), y0, y1, u0, u1, v0, v1, flip);

  const yG = wall.yBase;
  const yT = wall.yTop;
  const gfH = Math.min(3.6, Math.max(3.0, (yT - yG) * 0.4));
  const yGF = Math.max(yG + 1.2, Math.min(yG + gfH, yT - 2.2));

  // Plinth, ground floor and (for shops) the shopfront with its sign band.
  panel(style.plinth, 0, len, yG, yG + 0.62, 0.045, 0, len / 2.4);
  if (wall.shop) {
    panel(style.shop, 0, len, yG + 0.62, yGF - 0.55, -0.13, 0, len / 3.6);
    // Sign band above the glass.
    panel(style.trim, 0, len, yGF - 0.55, yGF, 0.1, 0, len / 2);
    if (opts.balconies && wall.street && len > 4.2) {
      const w = Math.min(3.4, len * 0.7), c = len / 2;
      const rot = Math.atan2(wall.outX, wall.outZ);
      const col = AWNING_COLORS[wall.seed % AWNING_COLORS.length];
      sink.awning(
        new THREE.Matrix4().makeRotationY(rot).scale(new THREE.Vector3(w, 1, 1))
          .setPosition(px(c, 0.06), yGF - 0.58, pz(c, 0.06)),
        col,
      );
      sink.sign(
        new THREE.Matrix4().makeRotationY(rot).scale(new THREE.Vector3(Math.min(3.6, len * 0.6), 0.52, 1))
          .setPosition(px(c, 0.12), yGF + 0.28, pz(c, 0.12)),
        col,
      );
    }
  } else {
    panel(style.plaster, 0, len, yG + 0.62, yGF, 0, 0, len / 2.5);
    // A doorway in the middle of the ground floor.
    if (len > 3.4) {
      const c = len / 2;
      panel(style.door, c - 0.62, c + 0.62, yG + 0.05, yG + 2.18, -0.09, 0, 1);
      panel(style.trim, c - 0.78, c + 0.78, yG + 2.18, yG + 2.34, 0.09, 0, 1);
    }
  }

  // Upper floors: proud spandrels and lintels around a recessed window strip.
  const floors = Math.max(1, Math.round((yT - yGF) / 3.0));
  const fh = (yT - yGF) / floors;
  const winMat = style.windows[wall.seed % 2];
  for (let i = 0; i < floors; i++) {
    const y0 = yGF + i * fh;
    const winY0 = y0 + fh * 0.3;
    const winY1 = y0 + fh * 0.86;
    panel(style.plaster, 0, len, y0, winY0, 0, 0, len / 2.5);
    panel(winMat, 0, len, winY0, winY1, -0.14, 0, len / 3.2);
    panel(style.plaster, 0, len, winY1, y0 + fh, 0, 0, len / 2.5);
    // Sill sticks out under the window.
    panel(style.trim, 0, len, winY0 - 0.07, winY0, 0.09, 0, len / 1.8);
    if (opts.balconies && wall.street && i > 0 && fh > 2.6 && ((wall.seed >> i) & 3) === 0) {
      const bays = Math.max(1, Math.floor(len / 3.2));
      const bay = (wall.seed + i * 3) % bays;
      const c = (bay + 0.5) * (len / bays);
      if (c > 1.1 && c < len - 1.1) {
        const rot = Math.atan2(wall.outX, wall.outZ);
        sink.balcony(new THREE.Matrix4().makeRotationY(rot).setPosition(px(c, 0.12), winY0, pz(c, 0.12)));
      }
    }
  }

  // Cornice and the parapet ring that gives Algerian roofs their silhouette.
  panel(style.trim, 0, len, yT - 0.36, yT, 0.2, 0, len / 2);
  if (opts.roofs) {
    const pTop = yT + 0.78;
    panel(style.plaster, 0, len, yT, pTop, 0, 0, len / 2.5);
    panel(style.plaster, 0, len, yT - 0.26, pTop, -0.26, 0, len / 2.5);
    const cap: [number, number][] = [
      [px(0, 0), pz(0, 0)],
      [px(0, -0.26), pz(0, -0.26)],
      [px(len, -0.26), pz(len, -0.26)],
      [px(len, 0), pz(len, 0)],
    ];
    sink.cap(style.trim, flip ? cap.reverse() : cap, pTop, 2);
  }
}

/** Deterministic per-building variation so neighbours never look cloned. */
export function buildingSeed(p: number[]): number {
  return Math.abs(Math.round(p[0] * 13 + p[1] * 7)) % 997;
}

/** True when the middle of a wall looks at a street rather than a courtyard. */
export function facesStreet(
  roadAt: (x: number, z: number, r?: number) => unknown,
  ax: number, az: number, bx: number, bz: number, outX: number, outZ: number,
): boolean {
  const mx = (ax + bx) / 2 + outX * 2.4, mz = (az + bz) / 2 + outZ * 2.4;
  return !!roadAt(mx, mz, 0.5);
}

/** rnd is re-exported so callers can vary facades without importing canvasTex. */
export { rnd };
