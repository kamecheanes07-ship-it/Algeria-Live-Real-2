// Rigged character / animal instances plus small procedural animals (cat, pigeon, chicken).
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { tryModel } from "../assets";
import { buildAnimal, buildCharacter, type ProceduralActor } from "./characterModel";

const heights = new Map<string, { h: number; min: number }>();

export class Actor {
  readonly root = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private current = "";
  private procedural: ProceduralActor | null = null;

  static async create(path: string, height: number, opts: { colors?: Record<string, number>; shadow?: boolean } = {}) {
    const gltf = await tryModel(path);
    if (!gltf) {
      // No downloaded pack: build and animate the character in code.
      const a = new Actor();
      a.procedural = path.startsWith("animals/")
        ? buildAnimal(path.split("/").pop() ?? "Cow", height, { shadow: opts.shadow })
        : buildCharacter(path, height, { shadow: opts.shadow });
      a.root.add(a.procedural.root);
      a.play("Idle");
      return a;
    }
    const scene = cloneSkinned(gltf.scene) as THREE.Group;
    let info = heights.get(path);
    if (!info) {
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3(), tmp = new THREE.Box3();
      scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (m.isSkinnedMesh) { m.skeleton.update(); m.computeBoundingBox(); tmp.copy(m.boundingBox!).applyMatrix4(m.matrixWorld); box.union(tmp); }
      });
      if (box.isEmpty()) box.setFromObject(scene);
      info = { h: Math.max(0.01, box.max.y - box.min.y), min: box.min.y };
      heights.set(path, info);
    }
    const a = new Actor();
    const k = height / info.h;
    scene.scale.multiplyScalar(k);
    scene.position.y = -info.min * k;
    a.root.add(scene);
    const tone = [0xd9a77f, 0xc68e66, 0xb07a55, 0xe3b893, 0x94603f][Math.floor(Math.random() * 5)];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = !!opts.shadow;
      m.frustumCulled = false;
      const recolor = (mat: THREE.MeshStandardMaterial) => {
        const c = mat.clone();
        c.metalness = 0;
        c.roughness = 0.85;
        // The source pack ships near-black skin; assign a natural tone per character.
        const col = opts.colors?.[mat.name] ?? (mat.name === "Skin" ? tone : undefined);
        if (col !== undefined) c.color.set(col);
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map((x) => recolor(x as THREE.MeshStandardMaterial)) : recolor(m.material as THREE.MeshStandardMaterial);
    });
    mergeBody(scene);
    a.mixer = new THREE.AnimationMixer(scene);
    for (const clip of gltf.animations) a.actions.set(clip.name.split("|").pop()!, a.mixer.clipAction(clip));
    a.play("Idle");
    a.mixer.update(Math.random() * 2);
    return a;
  }

  play(name: string, timeScale = 1) {
    if (this.procedural) {
      // Map the clip names used by the game onto the procedural animation set.
      this.procedural.play(name === "SitDown" ? "Sit" : name, timeScale);
      this.current = name;
      return;
    }
    const next = this.actions.get(name);
    if (!next) return;
    next.timeScale = timeScale;
    if (this.current === name) return;
    const prev = this.actions.get(this.current);
    next.reset().fadeIn(0.22).play();
    if (name === "SitDown") { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; }
    prev?.fadeOut(0.22);
    this.current = name;
  }
  has(name: string) { return this.procedural ? true : this.actions.has(name); }
  /** Normalised walk cycle position, used to synchronise footsteps. */
  phase() {
    if (this.procedural) return this.procedural.phase();
    const a = this.actions.get(this.current);
    return a ? (a.time / a.getClip().duration) % 1 : 0;
  }
  update(dt: number) {
    if (this.procedural) { this.procedural.update(dt); return; }
    this.mixer?.update(dt);
  }
}

/** Collapse the per-material skinned primitives into one vertex-coloured mesh (1 draw call per character). */
function mergeBody(scene: THREE.Object3D) {
  const parts: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh); });
  if (parts.length < 2 || parts.some((p) => p.parent !== parts[0].parent || Array.isArray(p.material))) return;
  if (parts.some((p) => !p.geometry.attributes.skinIndex || !p.geometry.attributes.skinWeight || p.skeleton !== parts[0].skeleton)) return;
  for (const p of parts) if (!p.geometry.attributes.normal) p.geometry.computeVertexNormals();
  const geos = parts.map((p) => {
    const src = p.geometry, g = new THREE.BufferGeometry(), count = src.attributes.position.count;
    for (const key of ["position", "normal", "skinIndex", "skinWeight"]) {
      const a = src.getAttribute(key);
      const out = key === "skinIndex" ? new Uint16Array(count * a.itemSize) : new Float32Array(count * a.itemSize);
      for (let i = 0; i < count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(key, new THREE.BufferAttribute(out, a.itemSize));
    }
    g.setIndex(src.index ? Array.from(src.index.array) : [...Array(count).keys()]);
    const col = (p.material as THREE.MeshStandardMaterial).color, colors = new Float32Array(count * 3);
    const own = src.getAttribute("color");
    for (let i = 0; i < count; i++) colors.set([col.r * (own?.getX(i) ?? 1), col.g * (own?.getY(i) ?? 1), col.b * (own?.getZ(i) ?? 1)], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  });
  const merged = mergeGeometries(geos);
  if (!merged) return;
  const first = parts[0];
  const mesh = new THREE.SkinnedMesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
  mesh.position.copy(first.position); mesh.quaternion.copy(first.quaternion); mesh.scale.copy(first.scale);
  mesh.castShadow = first.castShadow;
  mesh.frustumCulled = false;
  first.parent!.add(mesh);
  mesh.bind(first.skeleton, first.bindMatrix);
  for (const p of parts) p.parent!.remove(p);
}

const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
function part(g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}
export function proceduralAnimal(kind: "cat" | "pigeon" | "chicken"): THREE.Group {
  const g = new THREE.Group();
  if (kind === "cat") {
    const m = mat([0x2b2b2b, 0xd9862e, 0x9a958c, 0xf0ece2][Math.floor(Math.random() * 4)]);
    part(g, new THREE.CapsuleGeometry(0.1, 0.24, 3, 8).rotateX(Math.PI / 2), m, 0, 0.2, 0);
    part(g, new THREE.SphereGeometry(0.09, 8, 6), m, 0, 0.31, 0.23);
    for (const s of [-1, 1]) part(g, new THREE.ConeGeometry(0.035, 0.07, 4), m, s * 0.05, 0.41, 0.23);
    for (const s of [-1, 1]) for (const z of [-0.14, 0.14]) part(g, new THREE.CylinderGeometry(0.025, 0.025, 0.16, 5), m, s * 0.06, 0.08, z);
    part(g, new THREE.CylinderGeometry(0.02, 0.025, 0.3, 5), m, 0, 0.36, -0.24).rotation.x = -0.6;
  } else {
    const body = mat(kind === "pigeon" ? 0x7d848f : 0xf1ece0);
    part(g, new THREE.SphereGeometry(0.11, 8, 6).scale(0.8, 0.85, 1.3), body, 0, 0.14, 0);
    part(g, new THREE.SphereGeometry(0.055, 8, 6), mat(kind === "pigeon" ? 0x556070 : 0xf1ece0), 0, 0.26, 0.12);
    part(g, new THREE.ConeGeometry(0.018, 0.05, 4).rotateX(Math.PI / 2), mat(0xd8a33a), 0, 0.26, 0.19);
    if (kind === "chicken") part(g, new THREE.BoxGeometry(0.02, 0.04, 0.05), mat(0xc62a1f), 0, 0.32, 0.12);
    for (const s of [-1, 1]) {
      part(g, new THREE.CylinderGeometry(0.008, 0.008, 0.08, 4), mat(0xd8736a), s * 0.035, 0.04, 0);
      const wing = part(g, new THREE.BoxGeometry(0.2, 0.012, 0.13), body, s * 0.1, 0.17, -0.02);
      wing.name = s > 0 ? "wingL" : "wingR";
      wing.visible = false;
    }
  }
  return g;
}
