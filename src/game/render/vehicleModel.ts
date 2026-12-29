// Procedural vehicle bodies built from the real dimensions in vehicleSpecs.ts.
// No manufacturer artwork: silhouettes, glazing, lamps and trim are generated,
// but every length, wheelbase, track and wheel size is the real car's.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BodyStyle, VehicleSpec } from "../sim/vehicleSpecs";

export interface WheelView {
  holder: THREE.Group;
  steer: THREE.Group;
  spin: THREE.Group;
  front: boolean;
  left: boolean;
}

/** Merge every mesh inside a group into one mesh per material, in group-local space. */
function mergeGroupLocal(group: THREE.Group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const doomed: THREE.Mesh[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let g = m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (g.index) g = g.toNonIndexed();
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (!g.getAttribute("uv")) {
      const n = g.getAttribute("position").count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(key)) g.deleteAttribute(key);
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
    let list = groups.get(mat);
    if (!list) groups.set(mat, (list = []));
    list.push(g);
    doomed.push(m);
  });
  for (const m of doomed) m.parent?.remove(m);
  for (const [mat, list] of groups) {
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    group.add(mesh);
  }
}

export interface ProceduralVehicle {
  root: THREE.Group;
  wheels: WheelView[];
  paint: THREE.MeshStandardMaterial[];
  lamps: { m: THREE.MeshStandardMaterial; rear: boolean }[];
  steering: { node: THREE.Object3D; q: THREE.Quaternion; axis: THREE.Vector3 } | null;
  driverEye: THREE.Vector3;
  /** Height of the roof above the centre of mass, used by the cockpit camera. */
  roofAboveCoM: number;
}

interface Style {
  clearance: number;   // underside of the body, m
  belt: number;        // beltline above the centre of mass, m
  roof: number;        // roof above the centre of mass, m
  glassRear: number;   // glazing rear edge, fraction of half length
  glassFront: number;  // glazing front edge
  roofRear: number;    // roof panel extent (fraction of half length)
  roofFront: number;
  bootDrop: number;    // boot/bonnet below the beltline, m
  tallBox: boolean;    // van / truck body
  boxRear?: number;    // fraction of half length where the cargo box starts
  bed?: boolean;       // pickup bed
  rails?: boolean;     // roof rails
}

const STYLE: Record<BodyStyle, Style> = {
  hatch:      { clearance: 0.22, belt: 0.36, roof: 0.88, glassRear: -0.72, glassFront: 0.20, roofRear: -0.60, roofFront: 0.02, bootDrop: 0.04, tallBox: false },
  stepway:    { clearance: 0.30, belt: 0.44, roof: 0.96, glassRear: -0.72, glassFront: 0.20, roofRear: -0.58, roofFront: 0.00, bootDrop: 0.05, tallBox: false, rails: true },
  sedan:      { clearance: 0.22, belt: 0.38, roof: 0.86, glassRear: -0.40, glassFront: 0.30, roofRear: -0.20, roofFront: 0.04, bootDrop: 0.10, tallBox: false },
  suv:        { clearance: 0.32, belt: 0.48, roof: 1.00, glassRear: -0.66, glassFront: 0.24, roofRear: -0.52, roofFront: 0.00, bootDrop: 0.04, tallBox: false, rails: true },
  crossover:  { clearance: 0.30, belt: 0.46, roof: 0.96, glassRear: -0.62, glassFront: 0.24, roofRear: -0.48, roofFront: 0.02, bootDrop: 0.06, tallBox: false, rails: true },
  pickup:     { clearance: 0.32, belt: 0.50, roof: 0.98, glassRear: 0.00, glassFront: 0.34, roofRear: 0.06, roofFront: 0.20, bootDrop: 0.02, tallBox: false, bed: true },
  van:        { clearance: 0.24, belt: 0.50, roof: 1.36, glassRear: 0.10, glassFront: 0.40, roofRear: 0.22, roofFront: 0.48, bootDrop: 0.02, tallBox: true, boxRear: -0.98 },
  minivan:    { clearance: 0.26, belt: 0.52, roof: 1.16, glassRear: -0.75, glassFront: 0.34, roofRear: -0.60, roofFront: 0.10, bootDrop: 0.03, tallBox: true, boxRear: -0.96 },
  bigVan:     { clearance: 0.26, belt: 0.55, roof: 1.66, glassRear: 0.22, glassFront: 0.48, roofRear: 0.34, roofFront: 0.56, bootDrop: 0.02, tallBox: true, boxRear: -0.98 },
  lightTruck: { clearance: 0.28, belt: 0.58, roof: 1.60, glassRear: 0.16, glassFront: 0.46, roofRear: 0.30, roofFront: 0.52, bootDrop: 0.02, tallBox: true, boxRear: -0.96 },
};

const MAT = {
  plastic: () => new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.72, metalness: 0.06 }),
  chrome: () => new THREE.MeshStandardMaterial({ color: 0xcdd2d6, roughness: 0.22, metalness: 0.95 }),
  rubber: () => new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }),
  rim: () => new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.34, metalness: 0.9 }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x1b2733, roughness: 0.06, metalness: 0.5, transparent: true, opacity: 0.72, envMapIntensity: 1.4, clearcoat: 1, depthWrite: false }),
  plate: () => {
    const map = plateTexture();
    return new THREE.MeshStandardMaterial({ ...(map ? { map } : {}), color: 0xf4f4ee, roughness: 0.55 });
  },
  interior: () => new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.86 }),
};

function plateTexture(): THREE.CanvasTexture | null {
  // Node (unit tests) has no canvas; the plate falls back to a plain colour.
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512; c.height = 112;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f4ee"; g.fillRect(0, 0, 512, 112);
  g.strokeStyle = "#1b1b1b"; g.lineWidth = 8; g.strokeRect(4, 4, 504, 104);
  g.fillStyle = "#141414"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "bold 62px monospace";
  const serial = String(1000 + Math.floor(Math.random() * 89999));
  const kind = String(100 + Math.floor(Math.random() * 199));
  const wilaya = ["16", "31", "25", "05", "09", "06", "13", "23", "19", "15"][Math.floor(Math.random() * 10)];
  g.fillText(`${serial} · ${kind} · ${wilaya}`, 236, 60);
  g.font = "bold 40px sans-serif"; g.fillText("DZ", 460, 58);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Side-view profile as a THREE.Shape in (‑z, y) space, extruded across the width. */
function extrudeProfile(pts: [number, number][], width: number, bevel: number) {
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.2, width - bevel * 2), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
    bevelSegments: 2, curveSegments: 10, steps: 1,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-(width - bevel * 2) / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function addHole(shape: THREE.Shape, z: number, y: number, r: number) {
  const h = new THREE.Path();
  h.absarc(-z, y, r, 0, Math.PI * 2, true);
  shape.holes.push(h);
}

function extrudeWithArches(pts: [number, number][], width: number, bevel: number, holes: { z: number; y: number; r: number }[]) {
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  for (const h of holes) addHole(shape, h.z, h.y, h.r);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.2, width - bevel * 2), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
    bevelSegments: 2, curveSegments: 10, steps: 1,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-(width - bevel * 2) / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Collapse the many little parts into one mesh per material (wheels stay separate
 * because they spin). This keeps a full car at ~8 draw calls, which matters when
 * a dozen traffic cars are on screen.
 */
function mergeStatic(root: THREE.Group, skip: Set<THREE.Object3D>) {
  root.updateMatrixWorld(true);
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const doomed: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (skip.has(p)) return;
    let g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    // Merging needs identical attribute sets.
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (!g.getAttribute("uv")) {
      const n = g.getAttribute("position").count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(key)) g.deleteAttribute(key);
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
    let list = groups.get(mat);
    if (!list) groups.set(mat, (list = []));
    list.push(g);
    doomed.push(m);
  });
  for (const m of doomed) m.parent?.remove(m);
  for (const [mat, list] of groups) {
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = mat.transparent !== true;
    mesh.receiveShadow = false;
    if (mat.transparent) mesh.renderOrder = 2;
    root.add(mesh);
  }
}

export function buildVehicle(spec: VehicleSpec, color: number | null, opts: { detail: number; shadows: boolean }): ProceduralVehicle {
  const S = STYLE[spec.body] ?? STYLE.hatch;
  const root = new THREE.Group();
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: color ?? spec.colors[0], metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06,
  });
  const paint = [paintMat];
  const glassMat = MAT.glass(), plastic = MAT.plastic(), chrome = MAT.chrome(), rubber = MAT.rubber();
  const lamps: { m: THREE.MeshStandardMaterial; rear: boolean }[] = [];
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xfff0c8, emissiveIntensity: 0, roughness: 0.2, metalness: 0.3 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8c1410, emissive: 0xff1a10, emissiveIntensity: 0, roughness: 0.3 });
  const reverseMat = new THREE.MeshStandardMaterial({ color: 0xd9d9d9, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4 });
  lamps.push({ m: headMat, rear: false }, { m: tailMat, rear: true }, { m: reverseMat, rear: true });

  const L = spec.length, W = spec.width, R = spec.wheelRadius, cg = spec.cgHeight;
  const halfL = L / 2;
  // Root space has its origin at the centre of mass, so figures that describe
  // heights above the road are converted once here.
  const beltY = S.belt, roofY = S.roof;
  const frontZ = halfL - 0.02, rearZ = -halfL + 0.02;
  const clearance = S.clearance - cg;
  const wheelsZ = [spec.wheelbase / 2, -spec.wheelbase / 2];
  const archR = R + 0.075;

  // ---- lower body: side silhouette with wheel-arch cut-outs ----
  const boot = S.bootDrop;
  const beltAt = (z: number) => {
    // Nose and tail fall away a little from the beltline.
    const f = Math.min(1, Math.abs(z) / halfL);
    return beltY - (f > 0.72 ? (f - 0.72) * 2.6 * (boot + 0.06) : 0);
  };
  const body: [number, number][] = [
    [-rearZ, clearance],
    [-rearZ, beltAt(rearZ) - 0.02],
    [-rearZ + L * 0.04, beltAt(rearZ - L * 0.04)],
    [rearZ - L * 0.04, beltAt(rearZ - L * 0.04)],
    [rearZ, beltAt(frontZ) - 0.04],
    [rearZ, clearance],
  ];
  void body;
  const profile: [number, number][] = [
    [-rearZ, clearance],
    [-rearZ, beltAt(rearZ)],
    [halfL * 0.62, beltAt(halfL * 0.62)],
    [frontZ - 0.06, beltAt(frontZ - 0.06)],
    [frontZ, beltAt(frontZ) - 0.05],
    [frontZ, clearance],
  ];
  const hullGeo = extrudeWithArches(profile, W - 0.02, 0.075, wheelsZ.map((z) => ({ z, y: R, r: archR })));
  const hull = new THREE.Mesh(hullGeo, paintMat);
  hull.castShadow = opts.shadows; hull.receiveShadow = false;
  root.add(hull);

  // Rocker panels / sill covers keep the body from looking hollow at the arches.
  for (const side of [-1, 1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, spec.wheelbase + 1.5), plastic);
    sill.position.set(side * (W / 2 - 0.05), clearance + 0.02, (frontZ + rearZ) * 0.05);
    root.add(sill);
  }

  // ---- greenhouse: glass box with a painted roof ----
  if (!S.tallBox || spec.body === "minivan") {
    const gz0 = S.glassRear * halfL, gz1 = S.glassFront * halfL;
    const rz0 = S.roofRear * halfL, rz1 = S.roofFront * halfL;
    const glassProfile: [number, number][] = [
      [-gz0, beltY - 0.04],
      [-rz0, roofY - 0.03],
      [-rz1, roofY - 0.03],
      [-gz1, beltY - 0.04],
    ];
    const glassGeo = extrudeProfile(glassProfile, W - 0.30, 0.05);
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.renderOrder = 2;
    root.add(glass);
    // Roof panel and pillars in body colour.
    const roofLen = Math.abs(rz1 - rz0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.26, 0.06, roofLen), paintMat);
    roof.position.set(0, roofY - 0.015, (rz0 + rz1) / 2);
    roof.castShadow = opts.shadows;
    root.add(roof);
    const pillar = (z: number, angle: number, len: number, x: number) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.055, len, 0.075), paintMat);
      p.position.set(x, (beltY + roofY) / 2 + 0.02, z);
      p.rotation.x = angle;
      root.add(p);
    };
    for (const side of [-1, 1]) {
      const x = side * (W / 2 - 0.16);
      pillar((gz0 + rz0) / 2, Math.atan2(rz0 - gz0, roofY - beltY), Math.hypot(rz0 - gz0, roofY - beltY) * 0.98, x);
      pillar((gz1 + rz1) / 2, -Math.atan2(gz1 - rz1, roofY - beltY), Math.hypot(gz1 - rz1, roofY - beltY) * 0.98, x);
      // B-pillar for four-door bodies.
      if (S.glassFront - S.glassRear > 0.7) {
        const bz = (gz0 + gz1) / 2 + 0.05;
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, roofY - beltY, 0.09), plastic);
        b.position.set(x, (beltY + roofY) / 2, bz);
        root.add(b);
      }
    }
    // Side mirrors on the front doors.
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.05), plastic);
      stalk.position.set(side * (W / 2 + 0.02), beltY + 0.06, gz1 - 0.1);
      root.add(stalk);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.12, 0.17), paintMat);
      cap.position.set(side * (W / 2 + 0.09), beltY + 0.09, gz1 - 0.14);
      cap.rotation.y = side * 0.16;
      root.add(cap);
    }
  }

  // ---- box bodies (vans, minibuses, trucks) ----
  if (S.tallBox) {
    const boxRear = (S.boxRear ?? -0.9) * halfL;
    const boxLen = Math.abs(frontZ - 0.4 - boxRear);
    const boxH = roofY - beltY + 0.05;
    const box = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, boxH, boxLen), paintMat);
    box.position.set(0, beltY + boxH / 2 - 0.02, (boxRear + frontZ - 0.4) / 2);
    box.castShadow = opts.shadows;
    root.add(box);
    // Rear doors and panel seams.
    if (opts.detail > 0) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, boxH - 0.2, 0.03), plastic);
      seam.position.set(0, beltY + boxH / 2, boxRear - 0.01);
      root.add(seam);
      const split = new THREE.Mesh(new THREE.BoxGeometry(0.035, boxH - 0.25, 0.05), paintMat);
      split.position.set(0, beltY + boxH / 2, boxRear - 0.03);
      root.add(split);
      // Side panel seam where the sliding door ends.
      for (const side of [-1, 1]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, boxH - 0.3, 0.02), plastic);
        s.position.set(side * (W / 2 - 0.02), beltY + boxH / 2, boxRear + boxLen * 0.55);
        root.add(s);
      }
      const window = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 0.55, 0.03), glassMat);
      window.position.set(0, beltY + 0.55, boxRear + 0.02);
      root.add(window);
    }
    // Cab windscreen and door windows for cab-over trucks.
    if (spec.body === "lightTruck" || spec.body === "bigVan") {
      const ws = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.72, 0.04), glassMat);
      ws.position.set(0, beltY + 0.4, frontZ - 0.1);
      ws.rotation.x = -0.14;
      root.add(ws);
      for (const side of [-1, 1]) {
        const dw = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 0.95), glassMat);
        dw.position.set(side * (W / 2 - 0.06), beltY + 0.35, frontZ - 1.15);
        root.add(dw);
      }
    }
  }

  // ---- pickup bed ----
  if (S.bed) {
    const bedRear = rearZ + 0.12;
    const bedFront = -(halfL * 0.02);
    const railY = cg + 0.48;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 0.08, bedFront - bedRear), plastic);
    floor.position.set(0, railY - 0.24, (bedRear + bedFront) / 2);
    root.add(floor);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, bedFront - bedRear), paintMat);
      wall.position.set(side * (W / 2 - 0.06), railY - 0.02, (bedRear + bedFront) / 2);
      wall.castShadow = opts.shadows;
      root.add(wall);
    }
    const gate = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.46, 0.07), paintMat);
    gate.position.set(0, railY - 0.02, bedRear);
    root.add(gate);
    const head = new THREE.Mesh(new THREE.BoxGeometry(W - 0.12, 0.5, 0.06), paintMat);
    head.position.set(0, railY, bedFront - 0.03);
    root.add(head);
    // Load bed ribs.
    if (opts.detail > 0) for (let z = bedRear + 0.25; z < bedFront - 0.2; z += 0.34) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.035, 0.06), plastic);
      rib.position.set(0, railY - 0.2, z);
      root.add(rib);
    }
  }

  // ---- lamps, grille, bumpers, plates ----
  const lampY = beltY - 0.16;
  const halfW = W / 2;
  for (const side of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38 * W / 1.8, 0.15, 0.07), headMat);
    head.position.set(side * (halfW - 0.36), lampY, frontZ - 0.01);
    head.rotation.y = side * 0.12;
    root.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.05), tailMat);
    tail.position.set(side * (halfW - 0.28), lampY, rearZ + 0.01);
    root.add(tail);
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.05), reverseMat);
    rev.position.set(side * (halfW - 0.55), lampY - 0.06, rearZ + 0.01);
    root.add(rev);
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.52, 0.18, 0.06), plastic);
  grille.position.set(0, lampY + 0.02, frontZ);
  root.add(grille);
  if (opts.detail > 0) {
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.02), chrome);
      bar.position.set(i * 0.09, lampY + 0.02, frontZ + 0.035);
      root.add(bar);
    }
  }
  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(W - 0.08, 0.26, 0.2), spec.body === "suv" || spec.body === "pickup" || spec.body === "crossover" ? plastic : paintMat);
  bumperF.position.set(0, clearance + 0.16, frontZ - 0.03);
  bumperF.castShadow = opts.shadows;
  root.add(bumperF);
  const bumperR = bumperF.clone();
  bumperR.position.set(0, clearance + 0.16, rearZ + 0.03);
  root.add(bumperR);
  const plateMat = MAT.plate();
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.115), plateMat);
  front.position.set(0, clearance + 0.2, frontZ + 0.075);
  front.rotation.y = Math.PI;
  root.add(front);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.115), plateMat);
  back.position.set(0, clearance + 0.22, rearZ - 0.075);
  root.add(back);

  // Door handles and seams.
  if (opts.detail > 0) {
    for (const side of [-1, 1]) for (const z of [frontZ - 1.1, -0.05]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.16), chrome);
      h.position.set(side * (halfW - 0.015), beltY - 0.16, z);
      root.add(h);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, beltY - clearance - 0.16, 0.02), plastic);
      seam.position.set(side * (halfW - 0.02), (beltY + clearance) / 2, z + 0.5);
      root.add(seam);
    }
  }

  // Wheels with real tyre sizes. Shared materials keep each wheel to three draws.
  const rimMat = MAT.rim(), discMat = new THREE.MeshStandardMaterial({ color: 0x6c6f73, metalness: 0.8, roughness: 0.5 });
  const wheels: WheelView[] = [];
  const offsets: [boolean, boolean][] = [[true, true], [true, false], [false, true], [false, false]];
  for (const [front, left] of offsets) {
    const holder = new THREE.Group();
    holder.position.set((left ? 1 : -1) * spec.track / 2, R - cg, (front ? 1 : -1) * spec.wheelbase / 2);
    const steer = new THREE.Group();
    const spin = new THREE.Group();
    steer.add(spin);
    holder.add(steer);
    root.add(holder);
    const tyreW = spec.body === "pickup" || spec.body === "bigVan" || spec.body === "lightTruck" ? 0.26 : 0.215;
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(R, R, tyreW, opts.detail > 0 ? 22 : 14), rubber);
    tyre.rotation.z = Math.PI / 2;
    tyre.castShadow = opts.shadows;
    spin.add(tyre);
    const sidewall = new THREE.Mesh(new THREE.TorusGeometry(R - 0.045, 0.035, 6, opts.detail > 0 ? 20 : 12), rubber);
    sidewall.rotation.y = Math.PI / 2;
    spin.add(sidewall);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.63, R * 0.63, tyreW * 0.72, opts.detail > 0 ? 18 : 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    spin.add(rim);
    if (opts.detail > 0) {
      for (let i = 0; i < 5; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, R * 1.05, 0.05), rimMat);
        spoke.rotation.x = (i / 5) * Math.PI * 2;
        spoke.position.x = left ? tyreW * 0.4 : -tyreW * 0.4;
        spin.add(spoke);
      }
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.52, R * 0.52, 0.022, 12), discMat);
      disc.rotation.z = Math.PI / 2;
      spin.add(disc);
    }
    mergeGroupLocal(spin);
    wheels.push({ holder, steer, spin, front, left });
  }

  // Wheel-arch trims and mud flaps.
  for (const z of wheelsZ) for (const side of [-1, 1]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(archR + 0.015, 0.028, 5, 14, Math.PI), plastic);
    arch.rotation.y = Math.PI / 2;
    arch.position.set(side * (halfW - 0.02), R - cg, z);
    root.add(arch);
    if (opts.detail > 0 && !S.tallBox) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.28), rubber);
      flap.position.set(side * (halfW - 0.06), clearance - 0.02, z - R - 0.1);
      root.add(flap);
    }
  }

  // Roof rails for the raised bodies.
  if (S.rails) for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, Math.abs(frontZ - rearZ) * 0.5), chrome);
    rail.position.set(side * (halfW - 0.22), roofY + 0.05, (S.roofRear + S.roofFront) * halfL / 2 + 0.1);
    root.add(rail);
  }

  // Tow hitch: the ball is where the trailer coupling connects (same maths as TrailerSim).
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), chrome);
  ball.position.set(0, spec.hitchHeight - cg, rearZ - 0.08);
  root.add(ball);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.28), plastic);
  bar.position.set(0, spec.hitchHeight - cg, rearZ + 0.02);
  root.add(bar);

  // Exhaust and a small antenna.
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8), chrome);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(-halfW + 0.3, clearance - 0.02, rearZ - 0.02);
  root.add(pipe);
  if (opts.detail > 0) {
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 5), plastic);
    antenna.position.set(0, roofY + 0.2, S.roofRear * halfL + 0.05);
    antenna.rotation.x = 0.22;
    root.add(antenna);
  }

  // Steering wheel reference for cockpit animation.
  const eye = new THREE.Vector3(0.36, roofY - 0.32, 0.1 - spec.wheelbase / 2 * 0.05);
  const steeringNode = new THREE.Object3D();
  steeringNode.position.copy(eye).add(new THREE.Vector3(0, -0.3, 0.5));
  root.add(steeringNode);

  mergeStatic(root, new Set(wheels.map((w) => w.holder)));

  return { root, wheels, paint, lamps, steering: { node: steeringNode, q: new THREE.Quaternion(), axis: new THREE.Vector3(0, 0, -1) }, driverEye: eye, roofAboveCoM: roofY };
}

/** Procedural trailer body; origin at its centre of mass like the car. */
export function buildTrailer(
  spec: { kind: string; length: number; width: number; height: number; wheelRadius: number; track: number; hitchHeight: number; colour: number; axles: number },
  coM: number,
  halfLength: number,
  opts: { detail: number; shadows: boolean },
) {
  const root = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: spec.colour, roughness: 0.55, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.85 });
  const glass = MAT.glass();
  const W = spec.width, R = spec.wheelRadius, h = spec.height;
  const deck = R + 0.06 - coM;
  const len = spec.length;

  // Chassis rails and drawbar.
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, len + 0.5), metal);
    rail.position.set(side * W * 0.3, deck - 0.08, -0.1);
    root.add(rail);
  }
  const drawbar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.1), metal);
  drawbar.position.set(0, spec.hitchHeight - coM - 0.02, len / 2 + 0.45);
  root.add(drawbar);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), metal);
  ball.position.set(0, spec.hitchHeight - coM, halfLength);
  root.add(ball);

  const wheels: { spin: THREE.Group; holder: THREE.Group }[] = [];
  const axleZ = spec.axles === 2 ? [-halfLength * 0.45, -halfLength * 0.72] : [-halfLength * 0.55];
  for (const z of axleZ) for (const side of [-1, 1]) {
    const holder = new THREE.Group();
    holder.position.set(side * spec.track / 2, R - coM, z);
    const spin = new THREE.Group();
    holder.add(spin);
    root.add(holder);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.19, 16), MAT.rubber());
    tyre.rotation.z = Math.PI / 2;
    spin.add(tyre);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.6, R * 0.6, 0.15, 12), metal);
    rim.rotation.z = Math.PI / 2;
    spin.add(rim);
    mergeGroupLocal(spin);
    wheels.push({ spin, holder });
  }

  if (spec.kind === "flatbed") {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(W, 0.07, len), dark);
    bed.position.set(0, deck, 0);
    root.add(bed);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, len), metal);
      rail.position.set(side * (W / 2 - 0.03), deck + 0.17, 0);
      root.add(rail);
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, 0.05), metal);
    tail.position.set(0, deck + 0.17, -len / 2 + 0.03);
    root.add(tail);
  } else if (spec.kind === "box" || spec.kind === "livestock") {
    const boxH = h;
    const box = new THREE.Mesh(new THREE.BoxGeometry(W, boxH, len), paint);
    box.position.set(0, deck + boxH / 2, 0);
    box.castShadow = opts.shadows;
    root.add(box);
    // Rear doors.
    const door = new THREE.Mesh(new THREE.BoxGeometry(W - 0.12, boxH - 0.16, 0.04), paint);
    door.position.set(0, deck + boxH / 2, -len / 2 - 0.02);
    root.add(door);
    const split = new THREE.Mesh(new THREE.BoxGeometry(0.03, boxH - 0.2, 0.05), dark);
    split.position.set(0, deck + boxH / 2, -len / 2 - 0.04);
    root.add(split);
    if (opts.detail > 0) {
      for (const x of [-W / 4, W / 4]) {
        const latch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.04), metal);
        latch.position.set(x, deck + boxH * 0.45, -len / 2 - 0.05);
        root.add(latch);
      }
      for (const side of [-1, 1]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, len * 0.8), new THREE.MeshStandardMaterial({ color: spec.kind === "livestock" ? 0x8a1c1c : 0x2f5f8a, roughness: 0.6 }));
        stripe.position.set(side * (W / 2 + 0.005), deck + boxH * 0.55, 0);
        root.add(stripe);
      }
    }
  } else if (spec.kind === "caravan") {
    const body = new THREE.Mesh(new THREE.BoxGeometry(W, h, len), paint);
    body.position.set(0, deck + h / 2 - 0.05, 0);
    body.castShadow = opts.shadows;
    root.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.09, len - 0.1), new THREE.MeshStandardMaterial({ color: 0xdedad0, roughness: 0.7 }));
    roof.position.set(0, deck + h + 0.02, 0);
    root.add(roof);
    for (const side of [-1, 1]) for (const z of [-len * 0.25, len * 0.15]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.8), glass);
      win.position.set(side * (W / 2 + 0.005), deck + h * 0.62, z);
      root.add(win);
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.04, h * 0.7, 0.62), glass);
    door.position.set(W / 2 + 0.008, deck + h * 0.42, len * 0.3);
    root.add(door);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(W * 1.15, 0.03, len * 0.55), new THREE.MeshStandardMaterial({ color: 0x2f6f4f, roughness: 0.85, side: THREE.DoubleSide }));
    awning.position.set(0, deck + h + 0.12, 0.1);
    awning.rotation.z = 0.12;
    root.add(awning);
  } else if (spec.kind === "boat") {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(W, 0.07, len), dark);
    bed.position.set(0, deck - 0.02, 0);
    root.add(bed);
    // Hull: a half-ellipsoid with the bow towards the drawbar.
    const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.3, metalness: 0.2 }));
    hull.scale.set(W * 0.46, 0.6, len * 0.46);
    hull.position.set(0, deck + 0.35, -0.1);
    root.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.09, len * 0.75), new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.4 }));
    stripe.position.set(0, deck + 0.55, -0.1);
    root.add(stripe);
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.45, 0.3), dark);
    motor.position.set(0, deck + 0.5, -len * 0.42);
    root.add(motor);
  } else if (spec.kind === "tipper") {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(W, 0.7, len), paint);
    bed.position.set(0, deck + 0.36, 0);
    bed.castShadow = opts.shadows;
    root.add(bed);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.05, len - 0.05), dark);
    floor.position.set(0, deck + 0.7, 0);
    root.add(floor);
    if (opts.detail > 0) for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.6, 0.06), metal);
      rib.position.set(side * (W / 2), deck + 0.36, -len * 0.3);
      root.add(rib);
    }
  } else if (spec.kind === "carTransporter") {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(W, 0.08, len), dark);
    bed.position.set(0, deck, 0);
    root.add(bed);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, len), metal);
      rail.position.set(side * (W / 2 - 0.02), deck + 0.08, 0);
      root.add(rail);
    }
    for (const side of [-1, 1]) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 1.5), metal);
      ramp.position.set(side * 0.55, deck - 0.35, -len / 2 - 0.6);
      ramp.rotation.x = -0.42;
      root.add(ramp);
    }
  }

  // Coupling, jockey wheel, lights, plate.
  // The jockey wheel reaches the ground: an unhitched trailer stands on it.
  const jockeyZ = len / 2 + 0.3;
  const jockeyR = Math.min(0.11, spec.hitchHeight * 0.55);
  const postLen = Math.max(0.12, deck - jockeyR + 0.08);
  const jockey = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, postLen, 8), metal);
  jockey.position.set(0, jockeyR + postLen / 2 - coM, jockeyZ);
  root.add(jockey);
  const jockeyWheel = new THREE.Mesh(new THREE.CylinderGeometry(jockeyR, jockeyR, 0.055, 10), MAT.rubber());
  jockeyWheel.rotation.z = Math.PI / 2;
  jockeyWheel.position.set(0, jockeyR - coM, jockeyZ);
  root.add(jockeyWheel);
  const jockeyArm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.24), metal);
  jockeyArm.position.set(0, spec.hitchHeight - coM - 0.03, jockeyZ + 0.1);
  root.add(jockeyArm);
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x9b1712, emissive: 0xff1a10, emissiveIntensity: 0 });
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.04), lightMat);
    l.position.set(side * (W / 2 - 0.16), deck + 0.1, -len / 2 - 0.06);
    root.add(l);
    const tri = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 3), new THREE.MeshStandardMaterial({ color: 0xd85a1e, emissive: 0x501a00, emissiveIntensity: 0.2 }));
    tri.position.set(side * (W / 2 - 0.05), deck + 0.05, -len / 2 - 0.03);
    tri.rotation.z = Math.PI / 2;
    root.add(tri);
  }
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.11), MAT.plate());
  plate.position.set(0, deck + 0.1, -len / 2 - 0.09);
  root.add(plate);

  mergeStatic(root, new Set(wheels.map((w) => w.holder)));
  return { root, wheels, lamp: lightMat };
}
