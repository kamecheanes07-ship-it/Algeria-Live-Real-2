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
  return canvasTexture(256, 256, (g) => {
    const S = 256;
    g.fillStyle = wall;
    g.fillRect(0, 0, S, S);
    grain(g, S, S, 0.05, variant * 17 + wall.length);
    // Weathering above and below the opening: rain streaks and dirt.
    for (let i = 0; i < 4; i++) {
      const x = rnd(i * 3.7 + variant) * S;
      const grad = g.createLinearGradient(0, 0, 0, S);
      grad.addColorStop(0, "rgba(96,90,78,0.0)");
      grad.addColorStop(0.55, "rgba(96,90,78,0.10)");
      grad.addColorStop(1, "rgba(96,90,78,0.0)");
      g.fillStyle = grad;
      g.fillRect(x, 0, 3 + rnd(i * 5.1) * 7, S);
    }

    // The opening: 52 % of the bay, tall enough for a real window.
    const x0 = 60, w = 136, y0 = 12, h = 224;
    // Reveal: a dark inset shadow, deepest at the top where the lintel shades it.
    g.fillStyle = "rgba(0,0,0,0.30)";
    g.fillRect(x0 - 3, y0 - 3, w + 6, h + 6);

    if (variant === 1) {
      // Closed rolled-steel shutter: galvanised ribs with rust at the joints.
      const grad = g.createLinearGradient(0, y0, 0, y0 + h);
      grad.addColorStop(0, "#9aa1a6");
      grad.addColorStop(0.5, "#7d848a");
      grad.addColorStop(1, "#6b7278");
      g.fillStyle = grad;
      g.fillRect(x0, y0, w, h);
      for (let y = y0 + 4; y < y0 + h - 2; y += 8) {
        g.fillStyle = "rgba(255,255,255,0.22)";
        g.fillRect(x0 + 2, y, w - 4, 2);
        g.fillStyle = "rgba(0,0,0,0.20)";
        g.fillRect(x0 + 2, y + 5, w - 4, 2);
      }
      for (let i = 0; i < 12; i++) {
        g.fillStyle = `rgba(${120 + rnd(i) * 40},${70 + rnd(i + 3) * 30},40,${0.10 + rnd(i + 6) * 0.12})`;
        g.fillRect(x0 + rnd(i * 2.3) * w, y0 + rnd(i * 4.1) * h, 3 + rnd(i) * 8, 2 + rnd(i + 1) * 5);
      }
      // Shutter box at the top and the guide rails down the sides.
      g.fillStyle = "#5d6469";
      g.fillRect(x0 - 5, y0 - 6, w + 10, 10);
      g.fillRect(x0 - 5, y0, 5, h);
      g.fillRect(x0 + w, y0, 5, h);
    } else {
      // Glazing: sky at the top, a bright horizon band, dark interior below.
      const grad = g.createLinearGradient(0, y0, 0, y0 + h);
      if (variant === 2) {
        grad.addColorStop(0, "#7fa3b8");
        grad.addColorStop(0.42, "#5a7d92");
        grad.addColorStop(0.62, "#2b3d47");
        grad.addColorStop(1, "#161f25");
      } else {
        grad.addColorStop(0, "#5d7f95");
        grad.addColorStop(0.45, "#3b5464");
        grad.addColorStop(0.7, "#1d2a32");
        grad.addColorStop(1, "#121a1f");
      }
      g.fillStyle = grad;
      g.fillRect(x0, y0, w, h);
      // Reflection of the building opposite: a bright diagonal band.
      g.fillStyle = "rgba(226,238,244,0.16)";
      g.beginPath();
      g.moveTo(x0 + 6, y0 + h);
      g.lineTo(x0 + w * 0.58, y0);
      g.lineTo(x0 + w * 0.78, y0);
      g.lineTo(x0 + w * 0.26, y0 + h);
      g.closePath();
      g.fill();
      if (variant === 2) {
        // A roller shutter half down, with the glass showing beneath.
        const drop = Math.round(h * 0.34);
        const sh = g.createLinearGradient(0, y0, 0, y0 + drop);
        sh.addColorStop(0, "#a7aeb2");
        sh.addColorStop(1, "#83898e");
        g.fillStyle = sh;
        g.fillRect(x0, y0, w, drop);
        for (let y = y0 + 3; y < y0 + drop; y += 7) {
          g.fillStyle = "rgba(0,0,0,0.18)";
          g.fillRect(x0 + 2, y, w - 4, 2);
        }
        g.fillStyle = "rgba(0,0,0,0.35)";
        g.fillRect(x0, y0 + drop, w, 3);
      }
      // Aluminium frame: outer profile, mullion cross, opening light.
      g.strokeStyle = "#e8e6de";
      g.lineWidth = 7;
      g.strokeRect(x0, y0, w, h);
      g.strokeStyle = "rgba(0,0,0,0.22)";
      g.lineWidth = 1.5;
      g.strokeRect(x0 + 4, y0 + 4, w - 8, h - 8);
      g.strokeStyle = "#dedbd2";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(x0 + w / 2, y0); g.lineTo(x0 + w / 2, y0 + h);
      g.moveTo(x0, y0 + h * 0.44); g.lineTo(x0 + w, y0 + h * 0.44);
      g.stroke();
      if (variant === 2) {
        // Curtain pulled to one side, as most windows in Algeria have.
        g.fillStyle = "rgba(246,240,226,0.88)";
        g.fillRect(x0 + w * 0.6, y0 + h * 0.06, w * 0.34, h * 0.82);
        g.fillStyle = "rgba(0,0,0,0.10)";
        for (let y = y0 + h * 0.08; y < y0 + h * 0.86; y += 9) g.fillRect(x0 + w * 0.6, y, w * 0.34, 3);
      }
    }

    // Stone sill: lit top edge, shadow underneath, dark stain below that.
    g.fillStyle = "#f2efe6";
    g.fillRect(x0 - 8, y0 + h + 1, w + 16, 5);
    g.fillStyle = "rgba(0,0,0,0.16)";
    g.fillRect(x0 - 8, y0 + h + 6, w + 16, 2);
    const stain = g.createLinearGradient(0, y0 + h + 8, 0, S);
    stain.addColorStop(0, "rgba(80,74,64,0.22)");
    stain.addColorStop(1, "rgba(80,74,64,0)");
    g.fillStyle = stain;
    g.fillRect(x0 - 6, y0 + h + 8, w + 12, S - (y0 + h + 8));
  });
}

/** Plaster render: grain, damp streaks, hairline cracks and a dirty base. */
export function plasterTexture(wall: string, seed: number): THREE.Texture {
  return canvasTexture(256, 256, (g) => {
    const S = 256;
    g.fillStyle = wall;
    g.fillRect(0, 0, S, S);
    grain(g, S, S, 0.05, seed);
    // Broad tonal variation: no real wall is one flat colour.
    for (let i = 0; i < 5; i++) {
      const x = rnd(seed + i * 2.9) * S, y = rnd(seed + i * 5.3) * S, r = 40 + rnd(seed + i) * 90;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(${rnd(seed + i) < 0.5 ? "255,255,255" : "90,84,72"},0.06)`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Rain streaks running down from the roofline.
    for (let i = 0; i < 5; i++) {
      const x = rnd(seed + i * 11) * S;
      const grad = g.createLinearGradient(0, 0, 0, S);
      grad.addColorStop(0, "rgba(92,86,74,0.14)");
      grad.addColorStop(0.7, "rgba(92,86,74,0.05)");
      grad.addColorStop(1, "rgba(92,86,74,0.12)");
      g.fillStyle = grad;
      g.fillRect(x, 0, 3 + rnd(seed + i * 3) * 8, S);
    }
    // Hairline cracks.
    g.strokeStyle = "rgba(70,64,54,0.22)";
    g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      let x = rnd(seed + i * 7) * S, y = rnd(seed + i * 13) * S;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rnd(seed + i * 17 + k) - 0.5) * 26;
        y += 8 + rnd(seed + i * 19 + k) * 16;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // Damp rising from the ground.
    const damp = g.createLinearGradient(0, S, 0, S - 70);
    damp.addColorStop(0, "rgba(84,78,66,0.28)");
    damp.addColorStop(1, "rgba(84,78,66,0)");
    g.fillStyle = damp;
    g.fillRect(0, S - 70, S, 70);
    // A bright arris at the very top, where the light hits.
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(0, 0, S, 2);
  });
}

/** Ground floor: shopfront glass, roller shutter, door, sign band and a step. */
export function shopfrontTexture(wall: string, accent: string): THREE.Texture {
  return canvasTexture(256, 256, (g) => {
    const S = 256;
    g.fillStyle = wall;
    g.fillRect(0, 0, S, S);
    grain(g, S, S, 0.045, 7);
    // Sign fascia.
    g.fillStyle = accent;
    g.fillRect(0, 0, S, 30);
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fillRect(0, 28, S, 3);
    // Abstract signage blocks (no invented brand, no font dependency).
    for (let i = 0; i < 5; i++) {
      const x = 24 + i * 44;
      g.fillStyle = "rgba(255,255,255,0.82)";
      g.fillRect(x, 9, 14, 3);
      g.fillRect(x, 15, 22, 3);
      g.fillRect(x + 6, 21, 10, 2);
    }
    // Glazing with a deep reveal and aluminium mullions.
    const y0 = 40, h = 178;
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.fillRect(6, y0 - 4, S - 12, h + 8);
    const grad = g.createLinearGradient(0, y0, 0, y0 + h);
    grad.addColorStop(0, "#4a626e");
    grad.addColorStop(0.55, "#2c3c46");
    grad.addColorStop(1, "#1a242a");
    g.fillStyle = grad;
    g.fillRect(12, y0, S - 24, h);
    // Interior: a lit counter and shelves, so the shop is not a black hole.
    g.fillStyle = "rgba(240,214,160,0.35)";
    g.fillRect(20, y0 + h * 0.55, S - 40, 26);
    g.fillStyle = "rgba(210,200,180,0.28)";
    for (let y = y0 + 30; y < y0 + h * 0.5; y += 22) g.fillRect(24, y, S - 48, 8);
    g.fillStyle = "rgba(232,240,244,0.18)";
    g.beginPath();
    g.moveTo(16, y0 + h);
    g.lineTo(S * 0.55, y0);
    g.lineTo(S * 0.72, y0);
    g.lineTo(S * 0.34, y0 + h);
    g.closePath();
    g.fill();
    g.strokeStyle = "#cfcbbf";
    g.lineWidth = 6;
    g.strokeRect(12, y0, S - 24, h);
    for (const x of [72, 132, 192]) {
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x, y0 + h);
      g.stroke();
    }
    // Recessed door with a handle and the step below it.
    g.fillStyle = "#2a3238";
    g.fillRect(176, y0 + h * 0.36, 48, h * 0.64);
    g.strokeStyle = "#9aa1a5";
    g.lineWidth = 3;
    g.strokeRect(176, y0 + h * 0.36, 48, h * 0.64);
    g.fillStyle = "#d8d2c2";
    g.fillRect(214, y0 + h * 0.66, 3, 10);
    g.fillStyle = "#8d8779";
    g.fillRect(0, 234, S, 22);
    g.fillStyle = "rgba(0,0,0,0.30)";
    g.fillRect(0, 234, S, 4);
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
  /**
   * Vertical quad between two plan points at one height band, with default UVs.
   * Used for window reveals: with it, windows are real holes in the wall instead
   * of a painted band, which is what makes a façade read as built rather than
   * textured. Optional so simple sinks (tests) keep working.
   */
  quad?(mat: THREE.Material, ax: number, az: number, bx: number, bz: number, y0: number, y1: number): void;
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
  opts: { balconies: boolean; roofs: boolean; openings?: boolean; reveals?: boolean },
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
  // Window materials: the two variants are glazing and roller shutter, mixed
  // per bay so a wall is not one repeated pane.
  const winMat = style.windows[wall.seed % 2];
  const winAlt = style.windows[(wall.seed + 1) % 2];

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
  } else if (opts.openings !== false && sink.quad && yGF - yG > 2.9) {
    // Inhabited ground floor: a plinth, then doors and windows on the same bay
    // rhythm as the floors above. A blank 3 m band at eye level is the single
    // biggest reason a block reads as a barracks instead of a building.
    const mw = yG + 0.24;
    const bays = Math.max(1, Math.round(len / 3.2));
    const bw = len / bays;
    const doorW = 1.2, winW = Math.min(1.5, Math.max(0.9, bw * 0.5));
    const sill = yG + 1.0, head = Math.min(yGF - 0.12, yG + 2.32);
    const isDoor = Array.from({ length: bays }, (_, b) => (wall.seed + b * 5) % 3 === 0);
    const wOf = (b: number) => (isDoor[b] ? doorW : winW);
    const endOf = (b: number) => (b + 0.5) * bw + wOf(b) / 2;
    panel(style.plinth, 0, len, yG, mw, 0.035, 0, len / 2.4);
    // Everything above the openings is solid wall along the whole frontage.
    panel(style.plaster, 0, len, head, yGF, 0, 0, len / 2.5);
    for (let b = 0; b < bays; b++) {
      const c = (b + 0.5) * bw, w = wOf(b), t0 = c - w / 2, t1 = c + w / 2;
      const prev = b === 0 ? 0 : endOf(b - 1);
      if (t0 - prev > 0.02) panel(style.plaster, prev, t0, mw, head, 0, 0, (t0 - prev) / 2.5);
      if (isDoor[b]) {
        panel(style.door, t0, t1, mw, head, -0.1, 0, 1);
        panel(style.trim, t0 - 0.1, t1 + 0.1, head, head + 0.14, 0.07, 0, 1);
      } else {
        panel(style.plaster, t0, t1, mw, sill, 0, 0, w / 2.5);
        panel((wall.seed + b) % 4 === 0 ? winAlt : winMat, t0, t1, sill, head, -0.12, 0.22, 0.78);
        panel(style.trim, t0 - 0.08, t1 + 0.08, sill - 0.07, sill, 0.05, 0, 1);
      }
    }
    const tail = endOf(bays - 1);
    if (len - tail > 0.02) panel(style.plaster, tail, len, mw, head, 0, 0, (len - tail) / 2.5);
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
  for (let i = 0; i < floors; i++) {
    const y0 = yGF + i * fh;
    const winY0 = y0 + fh * 0.3;
    const winY1 = y0 + fh * 0.86;
    // Spandrel below and above the openings: solid wall at the wall plane.
    panel(style.plaster, 0, len, y0, winY0, 0, 0, len / 2.5);
    panel(style.plaster, 0, len, winY1, y0 + fh, 0, 0, len / 2.5);
    if (opts.openings !== false && sink.quad) {
      // Real openings: a recessed glazing pane per bay with plaster piers between,
      // and (on higher detail) two return reveals so the sun catches the depth.
      const bays = Math.max(1, Math.round(len / 3.2));
      const bw = len / bays;
      const ww = Math.min(1.42, Math.max(0.8, bw * 0.5));
      const rev = 0.16;
      const u0 = 0.22, u1 = 0.78; // the glazed part of the bay texture
      for (let b = 0; b < bays; b++) {
        const c = (b + 0.5) * bw, t0 = c - ww / 2, t1 = c + ww / 2;
        const pierStart = b === 0 ? 0 : (b - 1) * bw + bw / 2 + ww / 2;
        if (t0 - pierStart > 0.02) panel(style.plaster, pierStart, t0, winY0, winY1, 0, 0, (t0 - pierStart) / 2.5);
        // The pane sits 16 cm back, so the reveal is genuinely in shadow.
        panel(((wall.seed + b * 7 + i * 3) % 5 === 0) ? winAlt : winMat, t0, t1, winY0, winY1, -rev, u0, u1, 0.04, 0.96);
        if (opts.reveals) {
          sink.quad(style.trim, px(t0, 0), pz(t0, 0), px(t0, -rev), pz(t0, -rev), winY0, winY1);
          sink.quad(style.trim, px(t1, -rev), pz(t1, -rev), px(t1, 0), pz(t1, 0), winY0, winY1);
        }
        // Per-window sill, sticking out 10 cm.
        panel(style.trim, t0 - 0.08, t1 + 0.08, winY0 - 0.07, winY0, 0.1, 0, 1);
      }
      const lastEnd = (bays - 1) * bw + bw / 2 + ww / 2;
      if (len - lastEnd > 0.02) panel(style.plaster, lastEnd, len, winY0, winY1, 0, 0, (len - lastEnd) / 2.5);
    } else {
      // Fallback for a sink without quads: the older painted band.
      panel(winMat, 0, len, winY0, winY1, -0.14, 0, len / 3.2);
      panel(style.trim, 0, len, winY0 - 0.07, winY0, 0.09, 0, len / 1.8);
    }
    if (opts.balconies && wall.street && i > 0 && fh > 2.6 && ((wall.seed >> i) & 3) === 0) {
      const bays = Math.max(1, Math.floor(len / 3.2));
      const bay = (wall.seed + i * 3) % bays;
      const c = (bay + 0.5) * (len / bays);
      if (c > 1.1 && c < len - 1.1) {
        const rot = Math.atan2(wall.outX, wall.outZ);
        sink.balcony(new THREE.Matrix4().makeRotationY(rot).setPosition(px(c, 0.12), winY0, pz(c, 0.12)));
      }
    }

    // String course at every floor line: a thin proud band that breaks the flat
    // wall and gives the eye a floor rhythm.
    panel(style.trim, 0, len, y0 + fh - 0.09, y0 + fh, 0.055, 0, len / 2);
  }

  // Vertical pilasters every six bays, running from the ground floor to the
  // cornice — the articulation that makes a long block read as architecture.
  const pilasterStep = 3.2 * 6;
  for (let t = pilasterStep; t < len - 0.6; t += pilasterStep) {
    panel(style.trim, t - 0.17, t + 0.17, yGF - 0.1, yT - 0.36, 0.075, 0, 1);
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

/**
 * Contact shading: how much a wall panel's tint is darkened by its height above
 * the foot of the building. 0.82 at the ground, 1.0 seven metres up — this is
 * what stops walls reading as boxes floating on the pavement.
 */
export function contactShade(y: number, base: number, reach = 7, floor = 0.82): number {
  if (reach <= 0) return 1;
  const t = Math.max(0, Math.min(1, (y - base) / reach));
  return floor + (1 - floor) * t;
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
