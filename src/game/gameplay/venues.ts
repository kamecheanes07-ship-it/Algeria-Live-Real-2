// Venue doors on real building footprints, and walkable interiors.
import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { assetsPresent, texture, tryModel } from "../assets";
import { createProp } from "../render/props";
import { Actor } from "../render/actors";
import { VehicleView } from "../render/vehicleView";
import { VEHICLES } from "../sim/vehicleSpecs";
import type { Terrain } from "../sim/terrain";
import { FURNITURE, VENUE_LABEL, type VenueType } from "./economy";
import type { Furniture } from "../save";

export interface Venue { key: string; type: VenueType; name: string; x: number; z: number; nx: number; nz: number; mapped: boolean }

const MATCH: Record<VenueType, RegExp> = {
  grocery: /shop:(supermarket|convenience|bakery|greengrocer|general)/, cafe: /^cafe$/, restaurant: /^(restaurant|fast_food)$/,
  clothing: /shop:(clothes|shoes|fashion)/, electronics: /shop:(electronics|mobile_phone|computer)/, furniture: /shop:(furniture|interior)/,
  dealership: /shop:car$/, garage: /shop:(car_repair|tyres)/, fuel: /^fuel$/, house: /^$/, apartment: /^$/,
};

/** Door positions: midpoint of a footprint edge that faces a road. Real OSM POIs are used when present. */
export function placeVenues(t: Terrain, spawn: { x: number; z: number }): Venue[] {
  const doors: { x: number; z: number; nx: number; nz: number; b: number }[] = [];
  t.region.buildings.forEach((b, bi) => {
    const p = b.p, n = p.length / 2;
    let area = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 2.5) continue;
      const s = area > 0 ? 1 : -1, nx = ((bz - az) / len) * s, nz = (-(bx - ax) / len) * s;
      const x = (ax + bx) / 2 + nx * 0.5, z = (az + bz) / 2 + nz * 0.5;
      const r = t.roadAt(x + nx * 5, z + nz * 5, 5);
      if (r && !t.roadAt(x, z, -0.5)) { doors.push({ x, z, nx, nz, b: bi }); break; }
    }
  });
  const out: Venue[] = [];
  const used = new Set<number>();
  const free = (d: (typeof doors)[number]) => !used.has(d.b) && !out.some((v) => Math.hypot(v.x - d.x, v.z - d.z) < 14);
  const types: VenueType[] = ["grocery", "cafe", "restaurant", "clothing", "electronics", "furniture", "dealership", "garage", "fuel", "house", "apartment", "grocery", "cafe", "fuel", "garage", "house", "apartment"];
  types.forEach((type, idx) => {
    const poi = t.region.pois.find((p) => MATCH[type].test(p.t) && doors.some((d) => free(d) && Math.hypot(d.x - p.x, d.z - p.z) < 30));
    const target = poi ?? { x: spawn.x + Math.cos(idx * 2.4) * (30 + idx * 11), z: spawn.z + Math.sin(idx * 2.4) * (30 + idx * 11) };
    let best: (typeof doors)[number] | null = null, bd = Infinity;
    for (const d of doors) { if (!free(d)) continue; const dist = Math.hypot(d.x - target.x, d.z - target.z); if (dist < bd) { bd = dist; best = d; } }
    if (!best) return;
    used.add(best.b);
    out.push({ key: `${t.region.id}:${type}:${best.b}`, type, name: (poi && poi.n) || VENUE_LABEL[type], x: best.x, z: best.z, nx: best.nx, nz: best.nz, mapped: !!poi });
  });
  return out;
}

export function venueMarker(v: Venue, y: number) {
  const g = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = 512; c.height = 96;
  const x = c.getContext("2d")!;
  x.fillStyle = v.type === "house" || v.type === "apartment" ? "#8a5a1f" : "#0f5d46"; x.fillRect(0, 0, 512, 96);
  x.fillStyle = "#fff"; x.font = "bold 40px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(v.name.slice(0, 24), 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(0, 2.75, 0.02);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.35, 0.1), new THREE.MeshStandardMaterial({ color: v.type === "house" || v.type === "apartment" ? 0x2f6da3 : 0x3b2a1c, roughness: 0.6 }));
  door.position.set(0, 1.17, -0.4);
  g.add(sign, door);
  if (v.type === "fuel") {
    for (const s of [-1.2, 1.2]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 0.35), new THREE.MeshStandardMaterial({ color: 0xc62a1f }));
      pump.position.set(s, 0.75, 0.6);
      g.add(pump);
    }
  }
  g.position.set(v.x, y, v.z);
  g.rotation.y = Math.atan2(v.nx, v.nz);
  return g;
}

export const INTERIOR_ORIGIN = { x: 5000, y: 0, z: 5000 };

export class Interior {
  readonly group = new THREE.Group();
  private colliders: RAPIER.Collider[] = [];
  private keeper: Actor | null = null;
  readonly half: { x: number; z: number };
  private placed: THREE.Object3D[] = [];

  constructor(private R: typeof RAPIER, private world: RAPIER.World, private scene: THREE.Scene, readonly venue: Venue) {
    const big = venue.type === "dealership" || venue.type === "garage";
    this.half = big ? { x: 9, z: 7 } : { x: 5, z: 4.5 };
    const O = INTERIOR_ORIGIN, { x: hx, z: hz } = this.half;
    this.group.position.set(O.x, O.y, O.z);
    const floorTex = assetsPresent ? texture(big ? "concrete_diff" : "pavement_diff", true, 4) : null;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.5 }));
    floor.receiveShadow = true;
    this.group.add(floor);
    const colors: Partial<Record<VenueType, number>> = { cafe: 0xd9c3a0, restaurant: 0xc98e6b, house: 0xe8e2d4, apartment: 0xdfe6ea, clothing: 0xd8cbe0, electronics: 0xbfd0e0, garage: 0x9aa0a6, dealership: 0xf0f0ee };
    const wall = new THREE.MeshStandardMaterial({ color: colors[venue.type] ?? 0xe6ddc8, ...(assetsPresent ? { map: texture("plaster_diff", true, 3) } : {}), roughness: 0.9 });
    for (const [w, d, x, z] of [[hx * 2, 0.3, 0, -hz], [hx * 2, 0.3, 0, hz], [0.3, hz * 2, -hx, 0], [0.3, hz * 2, hx, 0]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 3.4, d), wall);
      m.position.set(x, 1.7, z);
      this.group.add(m);
      this.solid(x, 1.7, z, w / 2, 1.7, d / 2);
    }
    const exit = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.08), new THREE.MeshStandardMaterial({ color: 0x14532d, emissive: 0x14532d, emissiveIntensity: 0.5 }));
    exit.position.set(0, 1.15, hz - 0.2);
    this.group.add(exit);
    const light = new THREE.PointLight(0xfff1d6, big ? 60 : 28, 30, 1.5);
    light.position.set(0, 3, 0);
    this.group.add(light);
    scene.add(this.group);
  }

  private solid(x: number, y: number, z: number, hx: number, hy: number, hz: number) {
    const O = INTERIOR_ORIGIN;
    this.colliders.push(this.world.createCollider(this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(O.x + x, O.y + y, O.z + z)));
  }

  private async prop(name: string, x: number, z: number, rot = 0, y = 0, block = true) {
    const gltf = await tryModel("props/" + name);
    const o = gltf ? gltf.scene.clone(true) : createProp(name);
    o.position.set(x, y, z);
    o.rotation.y = rot;
    o.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = true; });
    this.group.add(o);
    if (block && y === 0) {
      const s = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
      this.solid(x, s.y / 2, z, s.x / 2, s.y / 2, s.z / 2);
    }
    return o;
  }
  private box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, block = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    if (block) this.solid(x, y, z, w / 2, h / 2, d / 2);
  }

  async furnish(furniture: Furniture[]) {
    const { x: hx, z: hz } = this.half, t = this.venue.type;
    const home = t === "house" || t === "apartment";
    if (!home) {
      this.box(3, 1.05, 0.8, 0, 0.52, -hz + 1.6, 0x6b4a2f);
      await this.prop("register", 0.8, -hz + 1.6, 0, 1.05, false);
      this.keeper = await Actor.create("characters/" + (t === "restaurant" || t === "cafe" ? "Chef_Male" : t === "garage" ? "Worker_Male" : "Suit_Male"), 1.75);
      this.keeper.root.position.set(-0.4, 0, -hz + 0.8);
      this.group.add(this.keeper.root);
    }
    if (t === "grocery" || t === "electronics") {
      for (const s of [-1, 1]) for (const z of [-1.2, 1]) await this.prop("shelves", s * (hx - 0.5), z, s > 0 ? Math.PI : 0);
      if (t === "electronics") for (const x of [-2.6, 2.6]) { this.box(1.2, 0.8, 0.6, x, 0.4, 0.6, 0x333842); await this.prop("tv", x, 0.6, 0, 0.8, false); }
      else for (let i = 0; i < 6; i++) this.box(0.6, 0.45, 0.6, -2.4 + i * 0.95, 0.22, 2, [0xc9772f, 0x6f8f3a, 0xb23b2e][i % 3]);
    }
    if (t === "cafe" || t === "restaurant") for (const x of [-3, 3]) for (const z of [-0.6, 2]) await this.prop("table_set", x, z, x > 0 ? 1.57 : -1.57);
    if (t === "clothing") for (const x of [-3.5, 3.5]) { this.box(0.08, 1.5, 3, x, 0.75, 0.5, 0x888888); for (let i = 0; i < 9; i++) this.box(0.6, 0.85, 0.1, x, 1.0, -0.8 + i * 0.32, [0x1f4e79, 0x9b2c2c, 0xf4f4f0, 0x2e7d4f][i % 4], false); }
    if (t === "furniture") { await this.prop("sofa", -3, 1, 1.57); await this.prop("table_set", 3, 1); await this.prop("shelves", 4.5, -1.5, 3.14); await this.prop("chair", -1.6, 2.6); this.box(1.1, 0.5, 0.5, 2, 0.25, 3, 0x5a3d26); await this.prop("tv", 2, 3, 3.14, 0.5, false); }
    if (t === "garage" || t === "dealership") {
      const shown = t === "dealership" ? [VEHICLES[6], VEHICLES[2], VEHICLES[3]] : [VEHICLES[1]];
      for (let i = 0; i < shown.length; i++) {
        const v = await VehicleView.create(shown[i], null, { detail: 1, shadows: true });
        const x = t === "dealership" ? -5.5 + i * 5.5 : -4.5;
        v.root.position.set(x, shown[i].cgHeight, 0.5);
        v.root.rotation.y = 0.5;
        this.group.add(v.root);
        this.solid(x, 0.7, 0.5, 1.2, 0.7, 2);
      }
      if (t === "garage") { for (let i = 0; i < 4; i++) this.box(0.9, 0.9, 0.5, hx - 0.8, 0.45, -3 + i * 1.6, 0xb23b2e); this.box(2.6, 0.25, 4.6, 4, 0.12, 0.5, 0x55585e); }
    }
    if (home) {
      await this.setFurniture(furniture);
      const small = t === "apartment";
      this.box(small ? 1.6 : 2.2, 0.5, 2.1, -hx + 1.4, 0.25, -hz + 1.4, 0x7a3e3e);
    }
  }

  async setFurniture(list: Furniture[]) {
    for (const o of this.placed) this.group.remove(o);
    this.placed = [];
    for (const f of list.filter((f) => f.home === this.venue.key)) {
      const def = FURNITURE[f.item];
      if (def) this.placed.push(await this.prop(def.model, f.x, f.z, f.rot, 0, false));
    }
  }

  update(dt: number) { this.keeper?.update(dt); }

  destroy() {
    for (const c of this.colliders) this.world.removeCollider(c, false);
    this.scene.remove(this.group);
  }
}
