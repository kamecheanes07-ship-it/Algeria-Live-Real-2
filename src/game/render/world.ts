// Chunk-streamed rendering of a Region: terrain, roads, buildings, vegetation, street furniture.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Region, Road, SurfaceId, Building, TreePoint, Wall as MapWall } from "@/lib/geo/types";
import { Terrain, ROAD_LIFT, hash2, pointInPoly } from "../sim/terrain";
import { assetsAvailable, assetsPresent, texture, tryModel } from "../assets";
import { bakedProp } from "./props";
import { canvasTexture } from "./canvasTex";
import {
  awningGeometry, balconyGeometries, buildingSeed, contactShade, emitFacade, facesStreet, plasterTexture,
  shopfrontTexture, signGeometry, windowStripTexture, type FacadeStyle, type FacadeSink,
} from "./facade";
import type { Settings } from "../settings";
import { groundTextures } from "./groundTex";
import { lanePaint, stopBars, nearestSeg } from "./roadPaint";

export const CHUNK = 200;
export const shared = { uWet: { value: 0 }, uTime: { value: 0 }, uWind: { value: 0 }, uSnow: { value: 0 } };

/** Adds puddles, wet darkening, gloss and snow cover to a ground material. */
function weatherable(m: THREE.MeshStandardMaterial, puddles: boolean) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWet: shared.uWet, uSnow: shared.uSnow });
    s.vertexShader = "varying vec3 vW;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vW=(modelMatrix*vec4(position,1.0)).xyz;");
    s.fragmentShader = "uniform float uWet; uniform float uSnow; varying vec3 vW;\nfloat pud(vec2 p){return sin(p.x*.53+sin(p.y*.31)*2.)*sin(p.y*.47+sin(p.x*.23)*2.);}\n" +
      s.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
          float puddle = ${puddles ? "smoothstep(.45,.75,pud(vW.xz))*smoothstep(.4,.9,uWet)" : "0.0"};
          diffuseColor.rgb *= 1.0 - 0.42*uWet - 0.2*puddle;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82,.85,.9), uSnow*.85);`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, .22, uWet*.8);
          roughnessFactor = mix(roughnessFactor, .03, puddle);`);
  };
  m.customProgramCacheKey = () => "wx" + puddles;
  return m;
}

function swaying(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: shared.uTime, uWind: shared.uWind });
    s.vertexShader = "uniform float uTime; uniform float uWind;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      float ph = instanceMatrix[3].x*.7 + instanceMatrix[3].z*.4;
      float bend = max(position.y-1.0,0.0)*.004*uWind;
      transformed.x += bend*(1.0+sin(uTime*2.3+ph)); transformed.z += bend*sin(uTime*1.7+ph)*.6;`);
  };
  return m;
}

/** Procedural facade: one window bay (u) by one floor (v). */
function facade(wall: string, shutter: string, balcony: boolean, shop: boolean) {
  return canvasTexture(256, 256, (g) => {
    g.fillStyle = wall; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},0.04)`; g.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 9, 3); }
    if (shop) {
      g.fillStyle = "#2a2f36"; g.fillRect(22, 70, 212, 186);
      g.fillStyle = "#6d8fa6"; g.fillRect(34, 92, 188, 150);
      g.fillStyle = shutter; g.fillRect(16, 48, 224, 36);
      g.fillStyle = "#fff"; for (let x = 20; x < 236; x += 36) g.fillRect(x, 74, 18, 10);
      return;
    }
    g.fillStyle = "#e9e4da"; g.fillRect(74, 50, 108, 158);
    g.fillStyle = "#243240"; g.fillRect(86, 62, 84, 138);
    g.fillStyle = shutter;
    g.fillRect(44, 56, 34, 148); g.fillRect(178, 56, 34, 148);
    g.strokeStyle = "rgba(0,0,0,.3)";
    for (let y = 62; y < 200; y += 10) { g.beginPath(); g.moveTo(46, y); g.lineTo(76, y); g.moveTo(180, y); g.lineTo(210, y); g.stroke(); }
    g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(0, 246, 256, 10);
    if (balcony) {
      g.fillStyle = "#cfc8bb"; g.fillRect(40, 204, 176, 14);
      g.strokeStyle = "#2b2b2b"; g.lineWidth = 3;
      for (let x = 44; x <= 214; x += 13) { g.beginPath(); g.moveTo(x, 160); g.lineTo(x, 204); g.stroke(); }
      g.beginPath(); g.moveTo(40, 160); g.lineTo(216, 160); g.stroke();
    }
  });
}

interface Style {
  wall: THREE.MeshStandardMaterial[];
  roof: THREE.MeshStandardMaterial;
  facade: FacadeStyle;
}

function palmGeometry() {
  const trunk = new THREE.CylinderGeometry(0.13, 0.22, 5, 6).translate(0, 2.5, 0);
  paint(trunk, 0x7a5c3e);
  const parts: THREE.BufferGeometry[] = [trunk];
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.PlaneGeometry(0.75, 3, 1, 4).translate(0, 1.5, 0);
    const p = leaf.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const t = p.getY(v) / 3;
      p.setX(v, p.getX(v) * (1 - t * 0.85));
      p.setXYZ(v, p.getX(v), t * 1.2 - t * t * 1.6, t * 2.8);
    }
    leaf.rotateY((i / 9) * Math.PI * 2).translate(0, 5, 0);
    leaf.computeVertexNormals();
    paint(leaf, i % 2 ? 0x3f6b2a : 0x4d7d31);
    parts.push(leaf);
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
}
function treeGeometry(pine: boolean) {
  const trunk = new THREE.CylinderGeometry(0.14, 0.24, 2.4, 6).translate(0, 1.2, 0);
  paint(trunk, 0x6b4f36);
  const parts: THREE.BufferGeometry[] = [trunk];
  const blobs = pine ? 3 : 4;
  for (let i = 0; i < blobs; i++) {
    const g = pine ? new THREE.ConeGeometry(1.8 - i * 0.45, 2, 6).translate(0, 2.6 + i * 1.1, 0)
      : new THREE.IcosahedronGeometry(1.3, 0).translate(Math.sin(i * 2.4) * 0.8, 3 + (i % 2) * 0.6, Math.cos(i * 2.4) * 0.8);
    paint(g, pine ? 0x2f5a33 : i % 2 ? 0x5b7d3c : 0x6a8743);
    parts.push(g);
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
}
export function paint(g: THREE.BufferGeometry, color: number) {
  const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}

class Quads {
  pos: number[] = []; uv: number[] = []; idx: number[] = []; col: number[] = [];
  /** Optional vertex colour; facades use it so one material paints every palette. */
  tint: THREE.Color | null = null;
  vert(x: number, y: number, z: number, u: number, v: number) {
    this.pos.push(x, y, z); this.uv.push(u, v);
    if (this.tint) this.col.push(this.tint.r, this.tint.g, this.tint.b);
    return this.pos.length / 3 - 1;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length) {
      if (this.col.length !== this.pos.length) throw new Error("Quads: mixed vertex colours in one batch");
      g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    }
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

export interface Signal { x: number; z: number; phase: number; lamps: THREE.Mesh[]; axis: number }

export class WorldRender {
  readonly group = new THREE.Group();
  readonly signals: Signal[] = [];
  readonly lampPositions: THREE.Vector3[] = [];
  private chunks = new Map<string, THREE.Group>();
  private roadBuckets = new Map<string, { road: Road; ax: number; az: number; bx: number; bz: number; ri: number }[]>();
  private bldBuckets = new Map<string, Building[]>();
  private mats: Partial<Record<SurfaceId, THREE.MeshStandardMaterial>> = {};
  private styles: Style;
  private shopMat: THREE.MeshStandardMaterial[];
  private trees: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }[];
  private line: THREE.MeshStandardMaterial;
  private kerbMat: THREE.MeshStandardMaterial;
  private bulkheadMat: THREE.MeshStandardMaterial;
  private dark: THREE.MeshStandardMaterial;
  private white: THREE.MeshStandardMaterial;
  private tank: THREE.MeshStandardMaterial;
  private dish = new THREE.SphereGeometry(0.55, 8, 4, 0, Math.PI * 2, 0, 0.9);
  private lampGeo: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  private airGeo: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  private furnitureGeo: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  private bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffd58a, emissiveIntensity: 0 });
  water: THREE.Mesh | null = null;
  private lampLights: THREE.PointLight[] = [];
  private wallMats: Record<MapWall["k"], THREE.MeshStandardMaterial>;
  private tints: THREE.Color[] = [];
  private balconies = balconyGeometries();
  private awningGeo = awningGeometry();
  private signGeo = signGeometry();
  private awningMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide });
  private signMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide });

  constructor(readonly region: Region, readonly terrain: Terrain, private settings: Settings) {
    const aniso = settings.anisotropy;
    const tex = (n: string, rep = 1) => {
      if (settings.textures === 0 || !assetsPresent) return null;
      const t = texture(n + "_diff", true, rep);
      t.anisotropy = aniso;
      return t;
    };
    const nor = (n: string, rep = 1) => (settings.textures === 2 && assetsPresent ? texture(n + "_nor", false, rep) : null);
    const rough = (n: string, rep = 1) => (settings.textures === 2 && assetsPresent ? texture(n + "_rough", false, rep) : null);
    // Procedural ground textures: the game ships no asset pack, so without these
    // every road, pavement and verge was a flat colour (the "roads look fake"
    // complaint). They cost nothing to download and are shared across regions.
    const gtx = groundTextures();
    const proc = (n: string): THREE.Texture | null => {
      if (settings.textures === 0) return null;
      const key = n === "pavement" ? "paving" : n;
      return gtx[key] ?? null;
    };
    const ground = (n: string, color: number, puddles: boolean, offset = 0, fallback = color) => {
      const p = proc(n);
      const m = p
        ? new THREE.MeshStandardMaterial({ map: p, bumpMap: p, bumpScale: 0.02, roughness: 0.92 })
        : new THREE.MeshStandardMaterial({ map: tex(n), normalMap: nor(n), roughnessMap: rough(n), roughness: 0.95, color: fallback });
      m.userData.ground = n === "pavement" ? "paving" : n;
      m.userData.baseColor = fallback;
      if (offset) { m.polygonOffset = true; m.polygonOffsetFactor = -offset; m.polygonOffsetUnits = -offset; }
      return weatherable(m, puddles && settings.wetRoads);
    };
    this.mats = {
      asphalt: ground("asphalt", 0xb8b8b8, true, 2, 0x4a4a4d), asphaltRough: ground("asphalt_rough", 0xbdbab4, true, 1, 0x55524e),
      asphaltDamaged: ground("asphalt_rough", 0x8f8a82, true, 2, 0x4c4843), concrete: ground("concrete", 0xc4bfb4, true, 0, 0x8d8a83),
      paving: ground("pavement", 0xd4ccbc, true, 0, 0x9a9488), shoulder: ground("gravel", 0xbfae92, false, 0, 0x978a74),
      gravel: ground("gravel", 0xcfc6b4, false, 1, 0x9b9486), dirt: ground("dirt", 0xc9ad8c, true, 1, 0x8a6e50),
      sand: ground("sand", 0xf2d9ae, false, 0, 0xd2b584), grass: ground("grass", 0x9fb37a, false, 0, 0x6d8149),
      mud: ground("mud", 0x9a7f66, true, 1, 0x5d4a3a), water: ground("sand", 0x7d8c8a, false, 0, 0x55706f),
    };
    const fm = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.85, side: THREE.DoubleSide });
    const c = region.climate;
    const palette: [string, string, boolean][] =
      c === "desert"
        // M'Zab / Saharan towns: lime-washed white, pale ochre, sand, and the
        // occasional red-earth house — not one colour for a whole town.
        ? [["#e8d9bd", "#7a5a3a", false], ["#f0e7d2", "#5c7a80", false], ["#d9b68d", "#6d4b2e", false],
           ["#cf9f74", "#5c3f28", false], ["#e4c9a4", "#7d6a4a", false], ["#f5efe0", "#8a6a44", true]]
      : c === "mountain"
        ? [["#d8d0c2", "#5a3a2a", false], ["#b9ab98", "#33503c", false], ["#e8e2d4", "#7a2f25", false], ["#c9bfae", "#2f4a6b", false]]
      : [["#f1eee6", "#2f6da3", true], ["#e9e4d8", "#3a7d6b", true], ["#dcc79f", "#6e4a34", false], ["#f4f1ea", "#4f86b5", false],
         ["#d8b39a", "#41546b", true], ["#efe4cf", "#8a5a2f", false], ["#e2e6e2", "#33506b", false]];
    this.tints = palette.map(([w]) => new THREE.Color(w));
    const roofTex = tex(c === "mountain" ? "rooftile" : "concrete", 0.25);
    // One set of facade materials for the whole world: the palette colour is
    // carried per vertex, so a chunk needs 7 draw calls for every building in it.
    const facadeStyle: FacadeStyle = {
      plaster: new THREE.MeshStandardMaterial({ map: plasterTexture("#ffffff", 21), roughness: 0.93, vertexColors: true, side: THREE.DoubleSide }),
      windows: [
        new THREE.MeshStandardMaterial({ map: windowStripTexture("#ffffff", "#d8d4c8", 0), roughness: 0.45, metalness: 0.1, vertexColors: true, side: THREE.DoubleSide }),
        new THREE.MeshStandardMaterial({ map: windowStripTexture("#ffffff", "#ffffff", 1), roughness: 0.7, vertexColors: true, side: THREE.DoubleSide }),
      ],
      shop: new THREE.MeshStandardMaterial({ map: shopfrontTexture("#ffffff", "#2f4a5c"), roughness: 0.32, metalness: 0.2, vertexColors: true, side: THREE.DoubleSide }),
      trim: new THREE.MeshStandardMaterial({ color: 0xf1ede3, roughness: 0.82, side: THREE.DoubleSide }),
      plinth: new THREE.MeshStandardMaterial({ color: 0x8b8375, roughness: 0.96, side: THREE.DoubleSide }),
      door: new THREE.MeshStandardMaterial({ color: 0x3a2c24, roughness: 0.7, side: THREE.DoubleSide }),
    };
    // Average colour of each façade texture, multiplied per vertex tint at draw
    // time. Only the offline previewer needs it; the GPU samples the real map.
    facadeStyle.plaster.userData.avgColor = [0.93, 0.92, 0.89];
    facadeStyle.windows[0].userData.avgColor = [0.31, 0.36, 0.40];
    facadeStyle.windows[1].userData.avgColor = [0.62, 0.64, 0.64];
    facadeStyle.shop.userData.avgColor = [0.27, 0.31, 0.34];
    this.styles = {
      wall: palette.map(([w, s, b]) => fm(facade(w, s, b, false))),
      facade: facadeStyle,
      roof: new THREE.MeshStandardMaterial({ map: roofTex, color: c === "desert" ? 0xe4d8bf : c === "mountain" ? 0x9a9285 : 0xb9b2a6, roughness: 0.9, side: THREE.DoubleSide }),
    };
    this.shopMat = [["#e8e2d4", "#b3372f"], ["#ddd6c8", "#1f6e54"], ["#efe9dd", "#23508c"]].map(([w, s]) => fm(facade(w, s, false, true)));
    const vegMat = () => swaying(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    this.trees = [{ geo: palmGeometry(), mat: vegMat() }, { geo: treeGeometry(false), mat: vegMat() }, { geo: treeGeometry(true), mat: vegMat() }];
    this.kerbMat = new THREE.MeshStandardMaterial({ map: settings.textures ? gtx.kerb : null, color: settings.textures ? 0xffffff : 0xb9b3a5, roughness: 0.9 });
    this.bulkheadMat = new THREE.MeshStandardMaterial({ color: 0xcfc7b7, roughness: 0.95 });
    // Paint sits 2.2 cm proud of the asphalt with a strong polygon offset so it
    // never z-fights: faded, flickering markings read as "the roads are blurry".
    this.line = weatherable(new THREE.MeshStandardMaterial({ color: 0xf6f4ec, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10 }), false);
    this.dark = new THREE.MeshStandardMaterial({ color: 0x17161a, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    this.white = new THREE.MeshStandardMaterial({ color: 0xdedcd5, roughness: 0.6, side: THREE.DoubleSide });
    this.tank = new THREE.MeshStandardMaterial({ color: 0x35546e, roughness: 0.7 });
    this.wallMats = {
      wall: new THREE.MeshStandardMaterial({ color: 0xcfc6b6, roughness: 0.92 }),
      fence: new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.6, metalness: 0.5 }),
      hedge: new THREE.MeshStandardMaterial({ color: 0x3f6b2a, roughness: 0.95, side: THREE.DoubleSide }),
      barrier: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.45, metalness: 0.7 }),
    };
    this.bucket();
    this.buildSea();
    this.buildSignals();
    // A small pool of real lights follows the nearest street lamps (constant count avoids shader recompiles).
    if (settings.worldDetail > 0) for (let i = 0; i < (settings.worldDetail > 1 ? 6 : 3); i++) {
      const l = new THREE.PointLight(0xffc877, 0, 22, 1.6);
      this.lampLights.push(l);
      this.group.add(l);
    }
  }

  async load() {
    await assetsAvailable();
    const grab = async (name: string) => {
      const g = await tryModel("props/" + name);
      if (!g) return bakedProp(name);
      const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        // Bake node transforms so the geometry can be instanced (dequantise first).
        const geo = m.geometry.clone();
        for (const k of ["position", "normal", "tangent"]) {
          const a = geo.getAttribute(k);
          if (!a) continue;
          const f = new Float32Array(a.count * a.itemSize);
          for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
          geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
        }
        geo.applyMatrix4(m.matrixWorld);
        out.push({ geo, mat: m.material as THREE.Material });
      });
      return out;
    };
    if (this.settings.worldDetail > 0) [this.lampGeo, this.airGeo, this.furnitureGeo] = await Promise.all([grab("street_lamp"), grab("aircon"), grab("table_set")]);
  }

  private key(x: number, z: number) { return Math.floor(x / CHUNK) + "," + Math.floor(z / CHUNK); }

  /** True when a point is inside a mapped building footprint (3×3 chunks around it). */
  private occupied(x: number, z: number): boolean {
    const [cx, cz] = this.key(x, z).split(",").map(Number);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const b of this.bldBuckets.get(`${cx + dx},${cz + dz}`) ?? []) if (pointInPoly(x, z, b.p)) return true;
    }
    return false;
  }

  private bucket() {
    this.region.roads.forEach((road, ri) => {
      for (let i = 0; i + 3 < road.pts.length; i += 2) {
        const [ax, az, bx, bz] = road.pts.slice(i, i + 4);
        const k = this.key((ax + bx) / 2, (az + bz) / 2);
        if (!this.roadBuckets.has(k)) this.roadBuckets.set(k, []);
        this.roadBuckets.get(k)!.push({ road, ax, az, bx, bz, ri });
        // Street lamps along main roads (only when OSM has none for this area).
        if (!this.region.lamps?.length && (road.c === "primary" || road.c === "secondary")) {
          const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
          for (let d = 8; d < len; d += 34) {
            const x = ax + dx * d - dz * (road.w / 2 + 0.9), z = az + dz * d + dx * (road.w / 2 + 0.9);
            if (!this.terrain.roadAt(x, z, 0)) this.lampPositions.push(new THREE.Vector3(x, this.terrain.base(x, z), z));
          }
        }
      }
    });
    if (this.region.lamps?.length) {
      for (const l of this.region.lamps) this.lampPositions.push(new THREE.Vector3(l.x, this.terrain.base(l.x, l.z), l.z));
    }
    for (const b of this.region.buildings) {
      const k = this.key(b.p[0], b.p[1]);
      if (!this.bldBuckets.has(k)) this.bldBuckets.set(k, []);
      this.bldBuckets.get(k)!.push(b);
    }
  }

  private buildSea() {
    if (this.region.climate !== "coast" || this.region.dem.base !== 0) return;
    const geo = new THREE.PlaneGeometry(6000, 6000, this.settings.water ? 100 : 1, this.settings.water ? 100 : 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x1d6a88, roughness: this.settings.water ? 0.12 : 0.6, metalness: 0.2, normalMap: this.settings.water && assetsPresent ? texture("snow_nor", false, 260) : null, normalScale: new THREE.Vector2(0.6, 0.6) });
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = 0.15;
    this.group.add(this.water);
  }

  private buildSignals() {
    let pts = this.region.signals.slice(0, 24);
    if (pts.length < 4) {
      // Few mapped signals: add them at a few primary junctions (gameplay addition).
      const seen = new Map<string, number>();
      for (const r of this.region.roads) if (r.c === "primary" || r.c === "secondary")
        for (const i of [0, r.pts.length - 2]) { const k = r.pts[i] + "," + r.pts[i + 1]; seen.set(k, (seen.get(k) ?? 0) + 1); }
      pts = [...pts, ...[...seen].filter(([, n]) => n >= 2).slice(0, 8).map(([k]) => k.split(",").map(Number))];
    }
    const pole = new THREE.CylinderGeometry(0.07, 0.09, 3.6, 6), head = new THREE.BoxGeometry(0.34, 0.95, 0.3), lamp = new THREE.SphereGeometry(0.11, 8, 6);
    const metal = new THREE.MeshStandardMaterial({ color: 0x2c3033, metalness: 0.6, roughness: 0.5 });
    for (const [x, z] of pts) {
      const r = this.terrain.roadAt(x, z, 4);
      if (!r) continue;
      const dx = (r.seg.bx - r.seg.ax) / r.seg.len, dz = (r.seg.bz - r.seg.az) / r.seg.len;
      const px = x - dz * (r.road.w / 2 + 0.6), pz = z + dx * (r.road.w / 2 + 0.6), y = this.terrain.base(px, pz);
      const g = new THREE.Group();
      g.position.set(px, y, pz);
      g.rotation.y = Math.atan2(dx, dz);
      const p = new THREE.Mesh(pole, metal); p.position.y = 1.8;
      const h = new THREE.Mesh(head, metal); h.position.y = 3.6;
      g.add(p, h);
      const lamps = [0xff2a1a, 0xffb300, 0x21e05a].map((c, i) => {
        const m = new THREE.Mesh(lamp, new THREE.MeshStandardMaterial({ color: 0x222222, emissive: c, emissiveIntensity: 0 }));
        m.position.set(0, 3.9 - i * 0.29, -0.16);
        g.add(m);
        return m;
      });
      this.group.add(g);
      this.signals.push({ x, z, phase: hash2(x, z) * 20, lamps, axis: Math.atan2(dx, dz) });
    }
  }

  /** 0 = green, 1 = amber, 2 = red for traffic travelling with heading a. */
  signalState(s: Signal, heading: number, t: number) {
    const cross = Math.abs(Math.sin(heading - s.axis)) > 0.7;
    const c = (t + s.phase + (cross ? 14 : 0)) % 28;
    return c < 11 ? 0 : c < 14 ? 1 : 2;
  }

  private buildChunk(k: string): THREE.Group {
    const [cx, cz] = k.split(",").map(Number);
    const g = new THREE.Group();
    const T = this.terrain, S = this.settings, half = this.region.half;
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const quads = new Map<THREE.Material, Quads>();
    const q = (m: THREE.Material) => { let v = quads.get(m); if (!v) quads.set(m, (v = new Quads())); return v; };

    // Terrain: cells grouped by ground surface.
    const step = S.terrainDetail ? 5 : 10;
    for (let x = x0; x < x0 + CHUNK; x += step)
      for (let z = z0; z < z0 + CHUNK; z += step) {
        if (x < -half || z < -half || x >= half || z >= half) continue;
        let s: SurfaceId = T.surface(x + step / 2, z + step / 2);
        const near = T.roadAt(x + step / 2, z + step / 2);
        // Cells under the carriageway are tarmac (so no pale fringe bleeds past the
        // road edge); the strip beside it is pavement, then the natural surface.
        // The carriageway itself is a road strip laid on top; the terrain under
        // and beside it stays pavement/sand/grass so a 10 m cell cannot stick out
        // past the road edge as a dark sawtooth.
        if (near) s = this.region.climate === "desert" ? "sand" : this.region.climate === "mountain" ? "grass" : "paving";
        // A Saharan town has no grass; remap whatever the land-cover guess said.
        if (this.region.climate === "desert" && (s === "grass" || s === "mud")) s = "sand";
        const m = q(this.mats[s]!);
        // Per-cell UV phase: 10 m cells sharing one 4 m tile would otherwise
        // repeat on an obvious grid.
        const ju = hash2(x, z) * 3.7, jv = hash2(z + 11, x + 7) * 3.7;
        const a = m.vert(x, T.base(x, z), z, x / 4 + ju, z / 4 + jv), b = m.vert(x + step, T.base(x + step, z), z, (x + step) / 4 + ju, z / 4 + jv);
        const c = m.vert(x + step, T.base(x + step, z + step), z + step, (x + step) / 4 + ju, (z + step) / 4 + jv), d = m.vert(x, T.base(x, z + step), z + step, x / 4 + ju, (z + step) / 4 + jv);
        m.idx.push(a, c, b, a, d, c);
      }

    // Roads as draped strips.
    const strip = (mat: THREE.Material, ax: number, az: number, bx: number, bz: number, off: number, width: number, lift: number, across: number, ext: number) => {
      const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
      const n = Math.max(1, Math.ceil((len + ext * 2) / 2.5));
      const m = q(mat), base = m.pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const d = -ext + ((len + ext * 2) * i) / n;
        for (let j = 0; j <= across; j++) {
          const o = off + width * (j / across - 0.5);
          const x = ax + dx * d - dz * o, z = az + dz * d + dx * o;
          m.vert(x, T.base(x, z) + lift, z, (width * j) / across / 4, d / 4);
        }
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < across; j++) {
          const a = base + i * (across + 1) + j, b = a + across + 1;
          m.idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
    };
    const lift: Record<Road["c"], number> = { highway: ROAD_LIFT + 0.02, primary: ROAD_LIFT + 0.015, secondary: ROAD_LIFT + 0.01, residential: ROAD_LIFT, service: ROAD_LIFT - 0.01, track: ROAD_LIFT - 0.02, path: ROAD_LIFT - 0.03, steps: ROAD_LIFT - 0.03 };
    // A vertical ribbon along a line, used for kerb faces and mapped walls.
    const ribbon = (mat: THREE.Material, ax: number, az: number, bx: number, bz: number, off: number, height: number, baseLift: number, uScale = 4) => {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.2) return;
      const dx = (bx - ax) / len, dz = (bz - az) / len, n = Math.max(1, Math.ceil(len / 2.5));
      const m = q(mat), base = m.pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const d = (len * i) / n;
        const x = ax + dx * d - dz * off, z = az + dz * d + dx * off, y = T.base(x, z) + baseLift;
        m.vert(x, y, z, d / uScale, 0);
        m.vert(x, y + height, z, d / uScale, height / uScale);
      }
      for (let i = 0; i < n; i++) {
        const a = base + i * 2;
        m.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    };
    const urban = this.region.climate !== "desert" && this.region.climate !== "mountain";
    for (const s of this.roadBuckets.get(k) ?? []) {
      const r = s.road, ext = Math.min(1.2, r.w / 5);
      strip(this.mats[r.s]!, s.ax, s.az, s.bx, s.bz, 0, r.w, lift[r.c], r.w > 5 ? 4 : 2, ext);
      // Sidewalks: mapped width when OSM has it, a sensible urban default otherwise.
      const sw = r.sw ?? (urban && (r.c === "primary" || r.c === "secondary") ? 2.2 : urban && r.c === "residential" ? 1.6 : 0);
      if (sw > 0) for (const side of [-1, 1]) {
        const off = side * (r.w / 2 + sw / 2);
        const edge = side * r.w / 2;
        // Gutter channel, raised kerb stone, then the pavement itself.
        strip(this.mats.concrete!, s.ax, s.az, s.bx, s.bz, edge - side * 0.17, 0.34, lift[r.c] + 0.004, 1, 0);
        strip(this.mats.paving!, s.ax, s.az, s.bx, s.bz, off, sw, lift[r.c] + 0.16, 1, 0);
        ribbon(this.kerbMat, s.ax, s.az, s.bx, s.bz, edge, 0.16, lift[r.c] - 0.01, 2.5);
        strip(this.kerbMat, s.ax, s.az, s.bx, s.bz, edge + side * 0.1, 0.2, lift[r.c] + 0.168, 1, 0);
      }
      // Lane markings from the pure paint planner (axis, edges, lane dividers).
      if (S.worldDetail > 0) {
        const y = lift[r.c] + 0.022;
        for (const b of lanePaint(s.ax, s.az, s.bx, s.bz, r)) strip(this.line, b.ax, b.az, b.bx, b.bz, 0, b.w, y, 1, 0);
      }
    }
    // Zebra crossings from mapped highway=crossing nodes.
    for (const c of this.region.crossings ?? []) {
      if (this.key(c.x, c.z) !== k) continue;
      const dx = Math.sin(c.a), dz = Math.cos(c.a), px = -dz, pz = dx;
      const bars = Math.max(4, Math.round(c.w / 1.0));
      for (let i = 0; i < bars; i++) {
        const o = -c.w / 2 + (i + 0.5) * (c.w / bars);
        const cx = c.x + px * o, cz = c.z + pz * o;
        strip(this.line, cx - dx * 1.6, cz - dz * 1.6, cx + dx * 1.6, cz + dz * 1.6, 0, Math.min(0.55, (c.w / bars) * 0.6), ROAD_LIFT + 0.016, 1, 0);
      }
    }
    // Stop bars at traffic signals: full-carriageway paint on each approach.
    for (const [sx, sz] of this.region.signals) {
      if (this.key(sx, sz) !== k) continue;
      const near = nearestSeg(sx, sz, T.segs, 14);
      if (!near) continue;
      const road = this.region.roads[near.seg.r];
      if (!road || road.s !== "asphalt") continue;
      for (const b of stopBars(sx, sz, near.seg, road.w)) strip(this.line, b.ax, b.az, b.bx, b.bz, 0, b.w, lift[road.c] + 0.024, 1, 0);
    }
    // Mapped walls, fences and hedges.
    const wallLists: Record<MapWall["k"], THREE.Matrix4[]> = { wall: [], fence: [], hedge: [], barrier: [] };
    for (const w of this.region.walls ?? []) {
      const p = w.p;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
        if (this.key((ax + bx) / 2, (az + bz) / 2) !== k) continue;
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.4) continue;
        const y = T.base((ax + bx) / 2, (az + bz) / 2);
        const m = new THREE.Matrix4().makeRotationY(Math.atan2(bx - ax, bz - az))
          .multiply(new THREE.Matrix4().makeScale(w.k === "hedge" ? 0.9 : w.k === "fence" ? 0.09 : 0.24, w.h, len));
        m.setPosition((ax + bx) / 2, y + w.h / 2, (az + bz) / 2);
        wallLists[w.k].push(m);
      }
    }
    // Speed bumps and potholes are batched into the chunk meshes (one draw call per material).
    for (const b of T.bumps) if (this.key(b.x, b.z) === k)
      for (let i = -Math.floor(b.half); i < b.half; i++) {
        const m = q(i % 2 ? this.line : this.dark), y = T.base(b.x, b.z) + ROAD_LIFT + 0.02;
        const at = (across: number, along: number, h: number) => m.vert(b.x - b.dz * across + b.dx * along, y + h, b.z + b.dx * across + b.dz * along, across, along);
        const v = [at(i, -0.42, 0), at(i + 1, -0.42, 0), at(i, 0, 0.07), at(i + 1, 0, 0.07), at(i, 0.42, 0), at(i + 1, 0.42, 0)];
        m.idx.push(v[0], v[1], v[2], v[1], v[3], v[2], v[2], v[3], v[4], v[3], v[5], v[4]);
      }
    for (const p of T.potholes) if (this.key(p.x, p.z) === k) {
      const m = q(this.dark), y = T.base(p.x, p.z) + ROAD_LIFT + 0.03, c = m.vert(p.x, y, p.z, 0, 0);
      for (let i = 0; i <= 9; i++) m.vert(p.x + Math.cos(i * 0.698) * p.r, y, p.z - Math.sin(i * 0.698) * p.r, 0, 1);
      for (let i = 0; i < 9; i++) m.idx.push(c, c + 1 + i, c + 2 + i);
    }

    // Buildings.
    const airs: THREE.Matrix4[] = [], tanks: THREE.Matrix4[] = [], dishes: THREE.Matrix4[] = [], tables: THREE.Matrix4[] = [], bulkheads: THREE.Matrix4[] = [];
    const balconyM: THREE.Matrix4[] = [], awningM: THREE.Matrix4[] = [], signM: THREE.Matrix4[] = [];
    const awningC: THREE.Color[] = [], signC: THREE.Color[] = [];
    const M = new THREE.Matrix4();
    // Facade pieces land in the same batched geometry as the walls; balconies,
    // awnings and signs are instanced.
    const tinted = new Set<THREE.Material>([this.styles.facade.plaster, ...this.styles.facade.windows, this.styles.facade.shop]);
    const facadeTint = new THREE.Color();
    const panelTint = new THREE.Color();
    /** Foot of the wall being emitted: paint is darkened near it (contact shading). */
    let facadeBase = 0;
    const sink: FacadeSink = {
      panel: (mat, ax, az, bx, bz, y0, y1, u0, u1, v0, v1, flip) => {
        const m = q(mat);
        if (tinted.has(mat)) {
          // Contact shading: 18 % darker where the wall meets the ground,
          // fading out 7 m up. Cheap, and it kills the "floating box" look.
          m.tint = panelTint.copy(facadeTint).multiplyScalar(contactShade(y0, facadeBase));
        } else m.tint = null;
        const a = m.vert(ax, y0, az, u0, v0), b2 = m.vert(bx, y0, bz, u1, v0);
        const c2 = m.vert(bx, y1, bz, u1, v1), d2 = m.vert(ax, y1, az, u0, v1);
        if (flip) m.idx.push(a, c2, b2, a, d2, c2);
        else m.idx.push(a, b2, c2, a, c2, d2);
      },
      quad: (mat, ax, az, bx, bz, y0, y1) => {
        const m = q(mat);
        m.tint = tinted.has(mat) ? panelTint.copy(facadeTint).multiplyScalar(contactShade(y0, facadeBase)) : null;
        const a = m.vert(ax, y0, az, 0, 0), b2 = m.vert(bx, y0, bz, 1, 0);
        const c2 = m.vert(bx, y1, bz, 1, 1), d2 = m.vert(ax, y1, az, 0, 1);
        m.idx.push(a, b2, c2, a, c2, d2);
      },
      cap: (mat, pts, y, uScale) => {
        const m = q(mat);
        const v = pts.map(([x, z]) => m.vert(x, y, z, x / uScale, z / uScale));
        m.idx.push(v[0], v[2], v[1], v[0], v[3], v[2]);
      },
      balcony: (mm) => { if (balconyM.length < 70) balconyM.push(mm); },
      awning: (mm, col) => { if (awningM.length < 60) { awningM.push(mm); awningC.push(new THREE.Color(col)); } },
      sign: (mm, col) => { if (signM.length < 60) { signM.push(mm); signC.push(new THREE.Color(col)); } },
    };
    for (const b of this.bldBuckets.get(k) ?? []) {
      const p = b.p, n = p.length / 2;
      let lo = Infinity, hi = -Infinity, area = 0;
      for (let i = 0; i < n; i++) {
        const h = T.base(p[i * 2], p[i * 2 + 1]);
        lo = Math.min(lo, h); hi = Math.max(hi, h);
        const j = (i + 1) % n;
        area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
      }
      const seed = Math.abs(Math.round(p[0] * 13 + p[1] * 7));
      const pi = buildingSeed(p) % this.styles.wall.length;
      const wall = this.styles.wall[pi];
      const fstyle = this.styles.facade;
      const top = (lo + hi) / 2 + b.h;
      const shop = (b.k === "shop" || b.k === "cafe" || b.k === "restaurant" || b.k === "retail" || b.k === "commercial" || (seed % 5 === 0 && this.region.climate === "coast"));
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.3) continue;
        const out = area > 0 ? 1 : -1;
        const nx = ((bz - az) / len) * out, nz = (-(bx - ax) / len) * out;
        // A wall gets a shopfront and balconies when it looks at a street *or* at
        // open space (a square, a courtyard gap) — not when it abuts a neighbour.
        const midX = (ax + bx) / 2, midZ = (az + bz) / 2;
        const front = facesStreet((x, z, r) => T.roadAt(x, z, r), ax, az, bx, bz, nx, nz)
          || !this.occupied(midX + nx * 1.8, midZ + nz * 1.8);
        if (S.buildingDetail >= 2) {
          // Real facade: recessed windows, sills, cornice, parapet, balconies.
          facadeTint.copy(this.tints[pi]).multiplyScalar(0.9 + ((buildingSeed(p) + i * 5) % 15) * 0.014);
          facadeBase = lo - 0.6;
          emitFacade(sink, {
            ax, az, bx, bz, outX: nx, outZ: nz,
            yBase: lo - 0.6, yTop: top, flip: area <= 0,
            seed: buildingSeed(p) + i * 17,
            shop: shop && b.h > 4 && front,
            street: front,
          }, fstyle, {
            balconies: S.worldDetail > 0,
            roofs: true,
            // Real window openings from Medium up, but only on walls that are
            // actually seen (street or open space); courtyard walls keep the
            // cheap painted band. Return reveals only on High+.
            openings: S.buildingDetail >= 2 && S.worldDetail >= 1 && front,
            reveals: S.worldDetail >= 2 && front,
          });
        } else {
          const bays = S.buildingDetail ? Math.max(1, Math.round(len / 3.2)) : 1;
          const floors = S.buildingDetail ? Math.max(1, Math.round((top - hi) / 3.1)) : 1;
          const band = (mat: THREE.Material, y0: number, y1: number, v1: number, u: number) => {
            const m = q(mat);
            const a = m.vert(ax, y0, az, 0, 0), c = m.vert(bx, y0, bz, u, 0), d = m.vert(bx, y1, bz, u, v1), e = m.vert(ax, y1, az, 0, v1);
            if (area > 0) m.idx.push(a, c, d, a, d, e);
            else m.idx.push(a, d, c, a, e, d);
          };
          const gf = hi + 3.2;
          if (shop && S.buildingDetail && b.h > 4) {
            band(this.shopMat[seed % 3], lo - 0.6, gf, 1, Math.max(1, Math.round(len / 4)));
            band(wall, gf, top, Math.max(1, floors - 1), bays);
          } else band(wall, lo - 0.6, top, floors, bays);
        }
        if (S.worldDetail > 1 && len > 4 && (seed + i) % 11 === 0 && this.airGeo.length) {
          M.makeRotationY(Math.atan2(nx, nz)).setPosition((ax + bx) / 2 + nx * 0.2 + ((bx - ax) / len) * 0.9, hi + 4.3, (az + bz) / 2 + nz * 0.2 + ((bz - az) / len) * 0.9);
          airs.push(M.clone());
        }
        if (shop && S.worldDetail > 1 && len > 6 && i === 0 && seed % 4 === 0) {
          const tx = (ax + bx) / 2 + nx * 1.3, tz = (az + bz) / 2 + nz * 1.3;
          if (!T.roadAt(tx, tz, 0.5)) tables.push(new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).setPosition(tx, T.base(tx, tz), tz));
        }
      }
      // Flat roof plus parapet cap.
      const contour: THREE.Vector2[] = [];
      for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
      const tris = THREE.ShapeUtils.triangulateShape(contour, []);
      const m = q(this.styles.roof), start = m.pos.length / 3;
      for (const v of contour) m.vert(v.x, top - 0.25, v.y, v.x / 4, v.y / 4);
      for (const t of tris) m.idx.push(start + t[0], start + t[2], start + t[1]);
      if (S.buildingDetail > 1) {
        const rx = contour.reduce((s, v) => s + v.x, 0) / n, rz = contour.reduce((s, v) => s + v.y, 0) / n;
        if (pointInPoly(rx, rz, p)) {
          if (seed % 3 === 0) tanks.push(new THREE.Matrix4().makeTranslation(rx + 1, top + 0.3, rz));
          // Stair bulkhead: the small roof house almost every Algerian block has.
          if (seed % 3 === 1 && b.h > 6) bulkheads.push(new THREE.Matrix4().makeRotationY(hash2(rx, rz) * 6.3).setPosition(rx - 0.8, top + 1.05, rz + 0.6));
          if (seed % 2 === 0) dishes.push(new THREE.Matrix4().makeRotationX(2.2).setPosition(rx - 1.2, top + 0.5, rz + 0.5));
        }
      }
    }
    for (const [mat, v] of quads) {
      const mesh = new THREE.Mesh(v.geometry(), mat);
      mesh.receiveShadow = true;
      mesh.castShadow = (mat as THREE.MeshStandardMaterial).side === THREE.DoubleSide;
      g.add(mesh);
    }

    const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], shadow = true) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((mm, i) => m.setMatrixAt(i, mm));
      m.castShadow = shadow;
      m.computeBoundingSphere();
      if (this.trees.some((t) => t.mat === mat)) m.castShadow = S.shadows > 1;
      g.add(m);
    };
    instanced(new THREE.CylinderGeometry(0.6, 0.6, 1.1, 8), this.tank, tanks);
    instanced(new THREE.BoxGeometry(2.6, 1.5, 2.2).translate(0, 0.75, 0), this.bulkheadMat, bulkheads);
    instanced(this.dish, this.white, dishes, false);
    // Balcony slabs and railings, shop awnings and signboards.
    if (balconyM.length) {
      instanced(this.balconies.slab, this.white, balconyM);
      instanced(this.balconies.rail, this.wallMats.fence, balconyM, false);
    }
    const colored = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], cols: THREE.Color[]) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((mm, i) => { m.setMatrixAt(i, mm); m.setColorAt(i, cols[i]); });
      m.instanceColor!.needsUpdate = true;
      m.computeBoundingSphere();
      g.add(m);
    };
    colored(this.awningGeo, this.awningMat, awningM, awningC);
    colored(this.signGeo, this.signMat, signM, signC);
    for (const a of this.airGeo) instanced(a.geo, a.mat, airs, false);
    for (const a of this.furnitureGeo) instanced(a.geo, a.mat, tables);
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    for (const kind of ["wall", "fence", "hedge", "barrier"] as const) instanced(unitBox, this.wallMats[kind], wallLists[kind]);
    const lamps = this.lampPositions.filter((p) => this.key(p.x, p.z) === k);
    for (const a of this.lampGeo) instanced(a.geo, a.mat, lamps.map((p) => new THREE.Matrix4().makeRotationY(hash2(p.x, p.z) * 6.3).setPosition(p.x, p.y, p.z)));
    if (this.lampGeo.length) instanced(new THREE.SphereGeometry(0.16, 6, 4), this.bulbMat, lamps.map((p) => new THREE.Matrix4().makeTranslation(p.x, p.y + 3.62, p.z)), false);

    // Vegetation: deterministic scatter, denser in parks and woods.
    const lists: THREE.Matrix4[][] = [[], [], []];
    const tries = Math.round(260 * S.vegetation);
    const cl = this.region.climate;
    for (let i = 0; i < tries; i++) {
      const x = x0 + hash2(cx * 7 + i, cz) * CHUNK, z = z0 + hash2(cz * 11 + i, cx + 5) * CHUNK;
      if (Math.abs(x) > half || Math.abs(z) > half || T.roadAt(x, z, 2)) continue;
      const s = T.surface(x, z);
      if (s === "water") continue;
      const green = s === "grass" || s === "dirt";
      const chance = green ? (cl === "mountain" ? 1 : 0.8) : cl === "desert" ? 0.07 : 0.22;
      if (hash2(i, cx + cz * 3) > chance) continue;
      if ((this.bldBuckets.get(this.key(x, z)) ?? []).some((b) => pointInPoly(x, z, b.p))) continue;
      const kind = cl === "desert" ? 0 : cl === "mountain" ? 2 : hash2(i, cz) < 0.35 ? 0 : hash2(i, cz) < 0.75 ? 1 : 2;
      const sc = 0.7 + hash2(z, x) * 0.6;
      lists[kind].push(new THREE.Matrix4().makeRotationY(hash2(x, z) * 6.3).scale(new THREE.Vector3(sc, sc, sc)).setPosition(x, T.base(x, z) - 0.1, z));
    }
    // Mapped trees (OSM natural=tree) replace random scatter near real street trees.
    const realTrees = (this.region.trees ?? []).filter((t) => this.key(t.x, t.z) === k);
    const kindIndex = (t: TreePoint) => (t.k === "palm" ? 0 : t.k === "pine" ? 2 : 1);
    for (const t of realTrees) {
      const sc = 0.85 + hash2(t.x, t.z) * 0.5;
      lists[kindIndex(t)].push(new THREE.Matrix4().makeRotationY(hash2(t.z, t.x) * 6.3).scale(new THREE.Vector3(sc, sc, sc)).setPosition(t.x, T.base(t.x, t.z) - 0.1, t.z));
    }
    lists.forEach((l, i) => instanced(this.trees[i].geo, this.trees[i].mat, l));
    return g;
  }

  /** Stream chunks around the camera: builds at most `budget` per call. */
  update(x: number, z: number, t: number, night: number, budget = 1) {
    const view = this.settings.viewDistance;
    const wanted: { k: string; d: number }[] = [];
    const half = this.region.half;
    for (let cx = Math.floor(-half / CHUNK); cx <= Math.floor(half / CHUNK); cx++)
      for (let cz = Math.floor(-half / CHUNK); cz <= Math.floor(half / CHUNK); cz++) {
        const d = Math.hypot(Math.max(0, Math.abs((cx + 0.5) * CHUNK - x) - CHUNK / 2), Math.max(0, Math.abs((cz + 0.5) * CHUNK - z) - CHUNK / 2));
        const k = cx + "," + cz;
        if (d < view) { if (!this.chunks.has(k)) wanted.push({ k, d }); else this.chunks.get(k)!.visible = true; }
        else if (this.chunks.has(k)) {
          const c = this.chunks.get(k)!;
          c.visible = false;
          if (d > view * 1.4 + CHUNK) { this.dispose(c); this.group.remove(c); this.chunks.delete(k); }
        }
      }
    wanted.sort((a, b) => a.d - b.d);
    for (const w of wanted.slice(0, budget)) {
      const c = this.buildChunk(w.k);
      this.chunks.set(w.k, c);
      this.group.add(c);
    }
    for (const s of this.signals) {
      const st = this.signalState(s, s.axis, t);
      s.lamps.forEach((l, i) => ((l.material as THREE.MeshStandardMaterial).emissiveIntensity = (st === 2 && i === 0) || (st === 1 && i === 1) || (st === 0 && i === 2) ? 2.5 : 0));
    }
    this.bulbMat.emissiveIntensity = night * 3;
    if (this.lampLights.length) {
      const near = night > 0.05 ? this.lampPositions.filter((p) => Math.abs(p.x - x) < 60 && Math.abs(p.z - z) < 60).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)) : [];
      this.lampLights.forEach((l, i) => { l.intensity = near[i] ? night * 45 : 0; if (near[i]) l.position.set(near[i].x, near[i].y + 3.5, near[i].z); });
    }
    if (this.water && this.settings.water) {
      // The normal map is only present with the optional asset pack.
      const n = (this.water.material as THREE.MeshStandardMaterial).normalMap;
      if (n) n.offset.set(t * 0.012, t * 0.008);
    }
    return wanted.length;
  }

  get loadedChunks() { return this.chunks.size; }

  private dispose(o: THREE.Object3D) {
    o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) m.geometry.dispose(); if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); });
  }
  destroy() { for (const c of this.chunks.values()) this.dispose(c); this.chunks.clear(); }
}
