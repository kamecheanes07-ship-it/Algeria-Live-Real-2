/**
 * Offline preview renderer.
 *
 * There is no browser (and no GPU) in this environment, so this script takes the
 * *real* chunk geometry the game builds — same WorldRender, same buildChunk — and
 * rasterises it on the CPU with a z-buffer, writing a PNG.
 *
 * What it proves: building massing, floors, recessed windows, balconies, parapets,
 * kerbs, pavements, lane markings and zebra crossings are where the code says
 * they are.
 * What it does NOT prove: the GPU pipeline (textures, PBR, shadows, AA) or the
 * frame rate. Textures are approximated by material base colour + a procedural
 * asphalt speckle, because there is no 2D canvas here to sample from.
 *
 *   npx tsx scripts/render-preview.ts [region] [out.png]
 */
import fs from "node:fs";
import * as THREE from "three";
import { PNG } from "pngjs";
import { Terrain } from "../src/game/sim/terrain";
import { WorldRender } from "../src/game/render/world";
import { PRESETS } from "../src/game/settings";
import { GROUND_AVG } from "../src/game/render/groundTex";
import type { Region } from "../src/lib/geo/types";

const region = process.argv[2] ?? "algiers";
const out = process.argv[3] ?? `docs/preview-${region}.png`;
const W = 1280, H = 720;

interface Tri { v: number[][]; c: [number, number, number]; /** ground key, for the surface speckle */ g?: string }

/** Everything visible in a chunk, flattened to coloured triangles in world space. */
function collect(world: WorldRender): { tris: Tri[]; meshes: number } {
  const tris: Tri[] = [];
  let meshes = 0;
  world.group.updateMatrixWorld(true);
  world.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    meshes++;
    const g = m.geometry;
    const pos = g.getAttribute("position");
    if (!pos) return;
    const idx = g.getIndex();
    const col = g.getAttribute("color");
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const groundKey = mat.userData?.ground as string | undefined;
    const avg = groundKey ? GROUND_AVG[groundKey] : (mat.userData?.avgColor as [number, number, number] | undefined);
    const base = avg ? new THREE.Color(avg[0], avg[1], avg[2]) : mat.color ?? new THREE.Color(0x888888);
    const inst = (m as THREE.InstancedMesh).count && (m as THREE.InstancedMesh).instanceMatrix ? (m as THREE.InstancedMesh) : null;
    const count = inst ? inst.count : 1;
    const tmpM = new THREE.Matrix4();
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      if (inst) { inst.getMatrixAt(i, tmpM); tmpM.premultiply(m.matrixWorld); }
      else tmpM.copy(m.matrixWorld);
      const ic = inst?.instanceColor ? new THREE.Color().fromArray(inst.instanceColor.array, i * 3) : null;
      const n = idx ? idx.count : pos.count;
      for (let t = 0; t < n; t += 3) {
        const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
        const vs: number[][] = [];
        let r = 0, gg = 0, bb = 0;
        for (const k of [a, b, c]) {
          v.fromBufferAttribute(pos, k).applyMatrix4(tmpM);
          vs.push([v.x, v.y, v.z]);
          // Texture colour (approximated) is modulated by the vertex tint, exactly
          // as the GPU does with map × vertexColors.
          if (col) { r += base.r * col.getX(k); gg += base.g * col.getY(k); bb += base.b * col.getZ(k); }
          else { r += base.r; gg += base.g; bb += base.b; }
        }
        r /= 3; gg /= 3; bb /= 3;
        if (ic) { r *= ic.r; gg *= ic.g; bb *= ic.b; }
        tris.push({ v: vs, c: [r, gg, bb], ...(groundKey ? { g: groundKey } : {}) });
      }
    }
  });
  return { tris, meshes };
}

function render(tris: Tri[], camPos: number[], target: number[], label: string): PNG {
  const png = new PNG({ width: W, height: H });
  const depth = new Float32Array(W * H).fill(Infinity);
  const col = new Float32Array(W * H * 3);
  const sky = (x: number, y: number): [number, number, number] => {
    const t = y / H;
    return [0.42 + 0.35 * (1 - t), 0.60 + 0.28 * (1 - t), 0.78 + 0.20 * (1 - t)];
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = sky(x, y), i = (y * W + x) * 3;
    col[i] = c[0]; col[i + 1] = c[1]; col[i + 2] = c[2];
  }

  const eye = new THREE.Vector3(...camPos);
  const at = new THREE.Vector3(...target);
  // Camera world matrix (position + orientation), then inverted for world → view.
  const camWorld = new THREE.Matrix4().lookAt(eye, at, new THREE.Vector3(0, 1, 0));
  camWorld.setPosition(eye);
  const viewInv = new THREE.Matrix4().copy(camWorld).invert();
  const f = 0.9 * H; // focal length in pixels (≈60° vertical field of view)
  const light = new THREE.Vector3(0.45, 0.82, 0.35).normalize();
  const tmp = new THREE.Vector3();

  const project = (p: number[]) => {
    tmp.set(p[0], p[1], p[2]).applyMatrix4(viewInv);
    const z = -tmp.z;                     // forward is -Z in view space
    if (z < 0.15) return null;
    return [W / 2 + (f * tmp.x) / z, H / 2 - (f * tmp.y) / z, z];
  };

  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (const t of tris) {
    const p = t.v.map(project);
    if (!p[0] || !p[1] || !p[2]) continue;
    e1.set(t.v[1][0] - t.v[0][0], t.v[1][1] - t.v[0][1], t.v[1][2] - t.v[0][2]);
    e2.set(t.v[2][0] - t.v[0][0], t.v[2][1] - t.v[0][1], t.v[2][2] - t.v[0][2]);
    nrm.crossVectors(e1, e2).normalize();
    // Two-sided shading, so back faces of walls are not black holes.
    let lam = Math.abs(nrm.dot(light));
    lam = 0.42 + 0.58 * lam;
    // Sky bounce on up-facing surfaces, ground bounce on down-facing ones.
    const up = Math.max(0, nrm.y);
    const r = t.c[0] * lam * (0.92 + 0.08 * up);
    const g2 = t.c[1] * lam * (0.92 + 0.08 * up);
    const b = t.c[2] * lam * (0.98 + 0.02 * up);
    const [x0, y0, z0] = p[0], [x1, y1, z1] = p[1], [x2, y2, z2] = p[2];
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
        const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * z0 + w1 * z1 + w2 * z2;
        const i = y * W + x;
        if (z >= depth[i]) continue;
        depth[i] = z;
        // Distance fog so the far chunk edge does not look like a wall of boxes.
        const fog = Math.min(0.55, Math.max(0, (z - 60) / 320));
        // Surface texture, approximated: the real game samples a canvas texture,
        // which cannot exist under Node. This speckle shows where grain would be.
        let grain = 0;
        if (t.g) {
          const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
          grain = (h - Math.floor(h) - 0.5) * (t.g.startsWith("asphalt") ? 0.10 : 0.07);
        }
        const ii = i * 3;
        col[ii] = (r + grain) * (1 - fog) + 0.72 * fog;
        col[ii + 1] = (g2 + grain) * (1 - fog) + 0.80 * fog;
        col[ii + 2] = (b + grain) * (1 - fog) + 0.88 * fog;
      }
    }
  }
  for (let i = 0; i < W * H; i++) {
    png.data[i * 4] = Math.min(255, Math.max(0, col[i * 3] * 255));
    png.data[i * 4 + 1] = Math.min(255, Math.max(0, col[i * 3 + 1] * 255));
    png.data[i * 4 + 2] = Math.min(255, Math.max(0, col[i * 3 + 2] * 255));
    png.data[i * 4 + 3] = 255;
  }
  drawLabel(png, label);
  return png;
}

/** 5×7 bitmap font, enough for a caption bar. */
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "11110", "10001", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "11110", "10000", "10000", "10000", "11111"],
  F: ["11111", "10000", "11110", "10000", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ",": ["00000", "00000", "00000", "00000", "01100", "01100", "01000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
};

function drawLabel(png: PNG, text: string) {
  const scale = 2, pad = 8, glyphH = 7 * scale + 4;
  const width = Math.min(png.width - pad * 2, text.length * 6 * scale + pad * 2);
  for (let y = 0; y < glyphH + pad; y++) for (let x = 0; x < width; x++) {
    const i = ((png.height - glyphH - pad + y) * png.width + pad + x) * 4;
    png.data[i] = 12; png.data[i + 1] = 16; png.data[i + 2] = 20;
  }
  let cx = pad * 2;
  for (const ch of text.toUpperCase()) {
    const g = FONT[ch] ?? FONT[" "];
    for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) {
      if (g[row][col] !== "1") continue;
      for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
        const y = png.height - glyphH + row * scale + sy + 2, x = cx + col * scale + sx;
        if (x < 0 || x >= png.width || y < 0 || y >= png.height) continue;
        const i = (y * png.width + x) * 4;
        png.data[i] = 240; png.data[i + 1] = 238; png.data[i + 2] = 226;
      }
    }
    cx += 6 * scale;
  }
}

async function main() {
  const data = JSON.parse(fs.readFileSync(`public/data/regions/${region}.json`, "utf8")) as Region;
  const terrain = new Terrain(data);
  const world = new WorldRender(data, terrain, PRESETS.high);
  await world.load();
  world.update(0, 0, 0.6, 1, 6);
  console.log(`chunks loaded: ${world.loadedChunks}`);
  const { tris, meshes } = collect(world);
  console.log(`meshes ${meshes}, triangles ${tris.length}`);

  // Camera heights are relative to the real terrain under each viewpoint:
  // Algiers sits ~31 m above sea level, so absolute numbers would bury the camera.
  const g = (x: number, z: number) => terrain.height(x, z);
  // A viewpoint that is data-driven, not a guessed offset: find a wall that
  // faces a road near the middle of the tile and stand across the street from it.
  // Fixed offsets land in empty ground in most regions and show nothing useful.
  const frontage = (): { mid: [number, number]; n: [number, number]; h: number } | null => {
    let best: { mid: [number, number]; n: [number, number]; h: number; score: number } | null = null;
    for (const b of data.buildings) {
      const p = b.p;
      if (!p || p.length < 6) continue;
      let cx = 0, cz = 0;
      for (let i = 0; i + 1 < p.length; i += 2) { cx += p[i]!; cz += p[i + 1]!; }
      cx /= p.length / 2; cz /= p.length / 2;
      if (Math.hypot(cx, cz) > 260) continue;
      const h = Math.min(b.h, 26);
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i]!, az = p[i + 1]!, bx = p[i + 2]!, bz = p[i + 3]!;
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 7 || len > 45) continue;
        let nx = bz - az, nz = -(bx - ax);
        const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        // Point the normal away from the footprint centre: that is the street side.
        if ((mx + nx - cx) ** 2 + (mz + nz - cz) ** 2 < (mx - nx - cx) ** 2 + (mz - nz - cz) ** 2) { nx = -nx; nz = -nz; }
        const rx = mx + nx * 4, rz = mz + nz * 4;
        if (!terrain.roadAt(rx, rz, 4.5)) continue;      // must front a carriageway
        if (terrain.roadAt(mx + nx * 1.2, mz + nz * 1.2, 0.6)) continue; // wall should not be in the road
        const score = h * len - Math.hypot(mx, mz) * 0.05;
        if (!best || score > best.score) best = { mid: [mx, mz], n: [nx, nz], h, score };
      }
    }
    return best ? { mid: best.mid, n: best.n, h: best.h } : null;
  };
  const f = frontage();
  const facadeView = f
    ? {
        // Stand back far enough to see the whole wall: ~1.7 × its height, and
        // swing 25 % off-axis so the frame is not a dead-on elevation drawing.
        pos: [f.mid[0] + f.n[0] * Math.min(30, Math.max(10, f.h * 1.7)) - f.n[1] * f.h * 0.5,
              g(f.mid[0], f.mid[1]) + f.h * 0.62,
              f.mid[1] + f.n[1] * Math.min(30, Math.max(10, f.h * 1.7)) + f.n[0] * f.h * 0.5],
        at: [f.mid[0] - f.n[0] * 2, g(f.mid[0], f.mid[1]) + f.h * 0.52, f.mid[1] - f.n[1] * 2],
        label: `${region} facade  windows  shopfront`,
      }
    : { pos: [12, g(12, 14) + 5.5, 14], at: [-6, g(-6, -6) + 7.5, -6], label: `${region} facade` };
  // Street level: stand on the carriageway in front of that wall, at eye height,
  // and look along the street so the facade recedes instead of filling the frame.
  const streetView = (() => {
    if (!f) return { pos: [0, g(0, 26) + 1.7, 26], at: [0, g(0, -30) + 2.6, -30], label: `${region} street level 1.7 m` };
    let t: [number, number] = [-f.n[1], f.n[0]];
    const [mx, mz] = f.mid;
    const px = mx + f.n[0] * 6, pz = mz + f.n[1] * 6;
    if (!terrain.roadAt(px + t[0] * 30, pz + t[1] * 30, 6)) t = [-t[0], -t[1]];
    return {
      pos: [px, g(px, pz) + 1.7, pz],
      at: [px + t[0] * 34 - f.n[0] * 2, g(px, pz) + 3.4, pz + t[1] * 34 - f.n[1] * 2],
      label: `${region} street level 1.7 m`,
    };
  })();
  console.log(`facade viewpoint: ${f ? `${f.mid[0].toFixed(0)},${f.mid[1].toFixed(0)} facing ${f.n.map((v) => v.toFixed(2)).join(",")}` : "fallback"}`);
  const views: { pos: number[]; at: number[]; label: string }[] = [
    streetView,
    facadeView,
    // Aerial: look at the dense fabric, not at the middle of the tile, which in
    // a sparse region is empty ground.
    f
      ? { pos: [f.mid[0] + f.n[0] * 130 - f.n[1] * 55, g(f.mid[0], f.mid[1]) + 68, f.mid[1] + f.n[1] * 130 + f.n[0] * 55],
          at: [f.mid[0] + f.n[0] * 12, g(f.mid[0], f.mid[1]) + 3, f.mid[1] + f.n[1] * 12],
          label: `${region} aerial  kerbs  markings` }
      : { pos: [-30, g(-30, 30) + 26, 34], at: [4, g(4, -12), -12], label: `${region} aerial  kerbs  markings` },
  ];
  fs.mkdirSync("docs", { recursive: true });
  const base = out.replace(/\.png$/, "");
  views.forEach((v, i) => {
    const file = i === 0 ? out : `${base}-${i + 1}.png`;
    fs.writeFileSync(file, PNG.sync.write(render(tris, v.pos, v.at, v.label)));
    console.log(`wrote ${file}`);
  });
  world.destroy();
}

void main();
