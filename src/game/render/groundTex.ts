// Procedural ground materials — asphalt, paving, kerbs, gravel, sand, grass.
//
// Why this exists: the game ships no binary asset pack, so `texture()` returns
// null and every road used to be a flat grey quad. That is the single biggest
// reason the streets read as "not real". These textures are drawn at runtime on
// a 2D canvas (no download, no licence problem), tile every 4 m — exactly the
// scale the road UVs already use — and are cached for the whole session.
//
// A texture is seam-safe: elements that would cross the tile edge are also drawn
// on the opposite edge, so a road does not show a repeating grid.
import * as THREE from "three";
import { canvasTexture, rnd } from "./canvasTex";

const cache = new Map<string, THREE.Texture>();

/** 4 m of ground per tile at 256² ≈ 64 px per metre. */
export const GROUND_TILE_M = 4;

function tile(key: string, draw: (g: CanvasRenderingContext2D, S: number) => void, size = 256): THREE.Texture {
  let t = cache.get(key);
  if (!t) {
    t = canvasTexture(size, size, (g) => draw(g, size));
    // The headless stand-in texture skips the canvas path, so set tiling here
    // too: asphalt must repeat per 4 m in Node exactly as it does in a browser.
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    cache.set(key, t);
  }
  return t;
}

/** A rectangle that wraps around the tile edges, so the texture tiles seamlessly. */
function wrapRect(g: CanvasRenderingContext2D, S: number, x: number, y: number, w: number, h: number) {
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
    if (x + ox > S || y + oy > S || x + ox + w < 0 || y + oy + h < 0) continue;
    g.fillRect(x + ox, y + oy, w, h);
  }
}

/** Deterministic speckle field: aggregate for asphalt, grain for concrete. */
function speckle(g: CanvasRenderingContext2D, S: number, seed: number, count: number, dark: string, light: string, sizeMax = 3) {
  for (let i = 0; i < count; i++) {
    const x = rnd(seed + i * 1.7) * S;
    const y = rnd(seed + i * 3.1 + 91) * S;
    const s = 1 + rnd(seed + i * 5.3) * sizeMax;
    g.fillStyle = rnd(seed + i * 7.9) < 0.5 ? dark : light;
    wrapRect(g, S, x, y, s, s);
  }
}

/** Large-scale mottling: what stops a tiled road from looking like a flat colour. */
function mottle(g: CanvasRenderingContext2D, S: number, seed: number, color: string, alpha: number, count = 9) {
  for (let i = 0; i < count; i++) {
    const x = rnd(seed + i * 2.3) * S, y = rnd(seed + i * 4.7) * S;
    const r = S * (0.08 + rnd(seed + i * 6.1) * 0.22);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${color},${alpha})`);
    grad.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = grad;
    wrapRect(g, S, x - r, y - r, r * 2, r * 2);
  }
}

function crack(g: CanvasRenderingContext2D, seed: number, x: number, y: number, len: number, angle: number, width = 1) {
  g.strokeStyle = "rgba(20,20,22,0.5)";
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  let px = x, py = y, a = angle;
  for (let d = 0; d < len; d += 6) {
    a += (rnd(seed + d) - 0.5) * 0.8;
    px += Math.cos(a) * 6;
    py += Math.sin(a) * 6;
    g.lineTo(px, py);
  }
  g.stroke();
}

/** Asphalt not used. Returns a cached MeshStandardMaterial-friendly texture. */
export function asphaltTexture(variant: "smooth" | "rough" | "damaged" = "smooth"): THREE.Texture {
  return tile(`asphalt-${variant}`, (g, S) => {
    const base = variant === "rough" ? "#4a4844" : variant === "damaged" ? "#43423e" : "#3b3c40";
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);
    // Bitumen mottling: big soft patches, a touch lighter and darker.
    mottle(g, S, 11, "255,255,255", 0.05);
    mottle(g, S, 29, "0,0,0", 0.1);
    // Aggregate.
    speckle(g, S, 3, 2600, "rgba(0,0,0,0.28)", "rgba(255,255,255,0.16)", 2.2);
    speckle(g, S, 71, 700, "rgba(120,118,110,0.30)", "rgba(190,188,178,0.18)", 1.6);
    if (variant !== "smooth") {
      // Repair patches: darker, sharper edges, as on any resurfaced street.
      for (let i = 0; i < 3; i++) {
        const x = rnd(40 + i * 3.3) * S, y = rnd(60 + i * 5.7) * S;
        const w = S * (0.14 + rnd(80 + i) * 0.22), h = S * (0.1 + rnd(90 + i) * 0.18);
        g.fillStyle = "rgba(28,28,30,0.30)";
        wrapRect(g, S, x, y, w, h);
        g.strokeStyle = "rgba(15,15,16,0.45)";
        g.lineWidth = 1.5;
        g.strokeRect(x, y, w, h);
        speckle(g, S, 200 + i, 160, "rgba(0,0,0,0.25)", "rgba(210,208,200,0.12)", 1.4);
      }
      for (let i = 0; i < 4; i++) crack(g, 300 + i * 13, rnd(310 + i) * S, rnd(320 + i) * S, 40 + rnd(330 + i) * 90, rnd(340 + i) * 6.28, 1.1);
    }
    // A tar seam, the long dark line every old street has.
    g.strokeStyle = "rgba(18,18,20,0.55)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, S * 0.72);
    for (let x = 0; x <= S; x += 16) g.lineTo(x, S * 0.72 + Math.sin(x * 0.05) * 2.5);
    g.stroke();
  });
}

/** 0.5 m square pavement slabs, the standard Algerian trottoir. */
export function pavingTexture(): THREE.Texture {
  return tile("paving", (g, S) => {
    g.fillStyle = "#8f8a80";
    g.fillRect(0, 0, S, S);
    const n = 8, cell = S / n;
    for (let iy = 0; iy < n; iy++)
      for (let ix = 0; ix < n; ix++) {
        const t = rnd(ix * 31 + iy * 17);
        const shade = 168 + Math.round(t * 34);            // 168..202
        const warm = 6 + Math.round(rnd(ix + iy * 7) * 8);
        g.fillStyle = `rgb(${shade},${shade - 4},${shade - warm})`;
        g.fillRect(ix * cell + 1.5, iy * cell + 1.5, cell - 3, cell - 3);
        // Chamfered edge highlight + grime in the joint.
        g.fillStyle = "rgba(255,255,255,0.16)";
        g.fillRect(ix * cell + 1.5, iy * cell + 1.5, cell - 3, 1.5);
        g.fillStyle = "rgba(0,0,0,0.13)";
        g.fillRect(ix * cell + 1.5, iy * cell + cell - 3, cell - 3, 1.5);
      }
    speckle(g, S, 9, 900, "rgba(0,0,0,0.10)", "rgba(255,255,255,0.10)", 2);
    mottle(g, S, 41, "70,66,58", 0.10, 6);
    // Weeds and dirt in the joints.
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(${60 + rnd(i) * 30},${78 + rnd(i + 4) * 40},40,${0.10 + rnd(i + 9) * 0.12})`;
      wrapRect(g, S, rnd(i * 3.7) * S, rnd(i * 5.1) * S, 2 + rnd(i) * 4, 2 + rnd(i + 2) * 3);
    }
  });
}

/** Kerb stones: light cast concrete with 1 m joints and chipped edges. */
export function kerbTexture(): THREE.Texture {
  return tile("kerb", (g, S) => {
    g.fillStyle = "#b6b1a4";
    g.fillRect(0, 0, S, S);
    const n = 4, cell = S / n;
    for (let i = 0; i < n; i++) {
      const v = 178 + Math.round(rnd(i * 13) * 20);
      g.fillStyle = `rgb(${v},${v - 3},${v - 12})`;
      g.fillRect(i * cell + 2, 0, cell - 4, S);
      g.fillStyle = "rgba(0,0,0,0.30)";
      g.fillRect(i * cell, 0, 2, S);
      g.fillStyle = "rgba(255,255,255,0.20)";
      g.fillRect(i * cell + 2, 0, 2, S);
    }
    speckle(g, S, 5, 800, "rgba(0,0,0,0.12)", "rgba(255,255,255,0.14)", 2);
    mottle(g, S, 61, "60,56,48", 0.16, 7);   // road dirt thrown up by tyres
    g.fillStyle = "rgba(30,28,24,0.16)";
    g.fillRect(0, S - 22, S, 22);
  });
}

export function concreteTexture(): THREE.Texture {
  return tile("concrete", (g, S) => {
    g.fillStyle = "#9c968a";
    g.fillRect(0, 0, S, S);
    speckle(g, S, 13, 1500, "rgba(0,0,0,0.14)", "rgba(255,255,255,0.14)", 2.4);
    mottle(g, S, 23, "255,255,255", 0.07);
    mottle(g, S, 53, "0,0,0", 0.09);
    // Slab joints every 2 m.
    g.strokeStyle = "rgba(40,38,34,0.35)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, S / 2); g.lineTo(S, S / 2);
    g.moveTo(S / 2, 0); g.lineTo(S / 2, S);
    g.stroke();
    for (let i = 0; i < 3; i++) crack(g, 400 + i, rnd(410 + i) * S, rnd(420 + i) * S, 30 + rnd(430 + i) * 50, rnd(440 + i) * 6.28, 0.9);
  });
}

export function gravelTexture(): THREE.Texture {
  return tile("gravel", (g, S) => {
    g.fillStyle = "#8b8578";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 1800; i++) {
      const x = rnd(i * 1.9) * S, y = rnd(i * 3.3 + 17) * S, r = 0.8 + rnd(i * 5.7) * 2.4;
      const v = 110 + Math.round(rnd(i * 7.1) * 90);
      g.fillStyle = `rgba(${v},${v - 6},${v - 18},0.85)`;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.8, rnd(i) * 3.14, 0, 6.283);
      g.fill();
    }
    mottle(g, S, 77, "40,36,30", 0.16, 8);
  });
}

export function dirtTexture(): THREE.Texture {
  return tile("dirt", (g, S) => {
    g.fillStyle = "#6f5940";
    g.fillRect(0, 0, S, S);
    mottle(g, S, 7, "255,240,210", 0.09);
    mottle(g, S, 19, "30,22,14", 0.18);
    speckle(g, S, 31, 1400, "rgba(20,14,8,0.25)", "rgba(220,200,170,0.20)", 2.2);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(${90 + rnd(i) * 60},${80 + rnd(i + 3) * 50},${60 + rnd(i + 6) * 40},0.5)`;
      wrapRect(g, S, rnd(i * 2.7) * S, rnd(i * 4.1) * S, 1 + rnd(i) * 3, 1 + rnd(i + 1) * 2);
    }
  });
}

export function sandTexture(): THREE.Texture {
  return tile("sand", (g, S) => {
    g.fillStyle = "#d3b283";
    g.fillRect(0, 0, S, S);
    speckle(g, S, 43, 2400, "rgba(120,90,50,0.16)", "rgba(255,246,220,0.30)", 1.8);
    mottle(g, S, 59, "255,240,200", 0.10);
    mottle(g, S, 83, "150,110,60", 0.10);
    // Wind ripples.
    g.strokeStyle = "rgba(180,145,95,0.20)";
    g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      const y0 = (i / 7) * S;
      for (let x = 0; x <= S; x += 8) g.lineTo(x, y0 + Math.sin(x * 0.08 + i) * 3);
      g.stroke();
    }
  });
}

export function grassTexture(): THREE.Texture {
  return tile("grass", (g, S) => {
    g.fillStyle = "#4c6431";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 3200; i++) {
      const x = rnd(i * 1.3) * S, y = rnd(i * 2.9 + 5) * S;
      const h = 2 + rnd(i * 4.7) * 5;
      const v = rnd(i * 6.1);
      g.strokeStyle = `rgba(${60 + v * 60},${95 + v * 70},${38 + v * 40},0.75)`;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd(i * 8.3) - 0.5) * 2, y - h);
      g.stroke();
    }
    mottle(g, S, 97, "180,170,90", 0.10, 6);   // dry patches
    mottle(g, S, 103, "20,30,10", 0.14, 6);
  });
}

export function mudTexture(): THREE.Texture {
  return tile("mud", (g, S) => {
    g.fillStyle = "#4a3728";
    g.fillRect(0, 0, S, S);
    mottle(g, S, 13, "20,12,6", 0.28, 10);
    mottle(g, S, 17, "150,130,100", 0.12, 6);
    speckle(g, S, 21, 900, "rgba(10,6,2,0.35)", "rgba(190,170,140,0.16)", 2.6);
  });
}

/**
 * Approximate average colour of each texture, linear-ish sRGB. Used by the
 * offline preview renderer (which cannot sample a canvas) and handy for debug
 * overlays. These are averages of the same palettes the textures are drawn with.
 */
export const GROUND_AVG: Record<string, [number, number, number]> = {
  asphalt: [0.232, 0.236, 0.245],
  asphalt_rough: [0.28, 0.275, 0.26],
  asphalt_damaged: [0.26, 0.255, 0.245],
  concrete: [0.61, 0.59, 0.54],
  paving: [0.66, 0.64, 0.585],
  kerb: [0.71, 0.69, 0.63],
  gravel: [0.55, 0.53, 0.47],
  dirt: [0.44, 0.35, 0.25],
  sand: [0.83, 0.70, 0.51],
  grass: [0.30, 0.39, 0.20],
  mud: [0.29, 0.22, 0.16],
};

/** Every ground surface the renderer needs, built once and shared. */
export function groundTextures(): Record<string, THREE.Texture> {
  return {
    asphalt: asphaltTexture("smooth"),
    asphalt_rough: asphaltTexture("rough"),
    asphalt_damaged: asphaltTexture("damaged"),
    concrete: concreteTexture(),
    paving: pavingTexture(),
    kerb: kerbTexture(),
    gravel: gravelTexture(),
    dirt: dirtTexture(),
    sand: sandTexture(),
    grass: grassTexture(),
    mud: mudTexture(),
  };
}

/** Test/debug hook: how many distinct ground textures have been generated. */
export function groundTextureCount() {
  return cache.size;
}
