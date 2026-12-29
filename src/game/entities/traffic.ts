import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { VehicleView } from "../render/vehicleView";
import { RoadGraph, idm, type Edge } from "../sim/roadGraph";
import { VEHICLES, vehicleById, type VehicleSpec } from "../sim/vehicleSpecs";
import type { Terrain } from "../sim/terrain";
import type { WorldRender } from "../render/world";

const COLORS = [0xf2f2f0, 0xc7cbd1, 0x20242b, 0x9b1c1c, 0x1d4e89, 0x6b6f76, 0xe0d5b8, 0x2f6f4f];

export interface Obstacle { x: number; z: number; speed: number; r: number }

export class TrafficCar {
  edge!: Edge;
  d = 0;
  speed = 0;
  x = 0; z = 0; y = 0; yaw = 0;
  stopTimer = 0;
  private blocked = 0;
  private creep = 0;
  private hornCooldown = 0;
  private stopCooldown = 20 + Math.random() * 60;
  private spin = 0;
  private offroad = 0;
  chasing = false;
  hit = 0;
  lights: THREE.Mesh[] = [];
  // Driver personality: desired speed factor, time headway, patience.
  readonly eager = 0.8 + Math.random() * 0.4;
  readonly headway = 0.8 + Math.random() * 1.2;
  readonly patience = 2 + Math.random() * 6;

  constructor(readonly view: VehicleView, readonly body: RAPIER.RigidBody, readonly spec: VehicleSpec, readonly police: boolean) {
    if (police) {
      for (const [i, c] of [0x2255ff, 0xff2222].entries()) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.14, 0.3), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0 }));
        l.position.set(i ? -0.3 : 0.3, 1.62 - spec.cgHeight, 0);
        view.root.add(l);
        this.lights.push(l);
      }
    }
  }

  place(e: Edge, d: number) { this.edge = e; this.d = d; this.speed = 0; this.offroad = 0; }

  update(dt: number, graph: RoadGraph, terrain: Terrain, world: WorldRender, t: number, obstacles: Obstacle[], target: { x: number; z: number; speed: number } | null, wet: number, horn: (c: TrafficCar) => void) {
    const e = this.edge;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let v0 = ({ highway: 25, primary: 14, secondary: 12, residential: 7.5, service: 5, track: 5, path: 3, steps: 2 } as const)[e.road.c] * this.eager;
    v0 *= 1 - wet * 0.2;
    if (this.chasing) v0 = 24;
    let gap = 999, leadV = v0, cause: Obstacle | null = null;
    for (const o of obstacles) {
      const dx = o.x - this.x, dz = o.z - this.z;
      const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      if (along > 0.5 && along < 35 && side < 1.1 + o.r * 0.6) {
        const g = along - this.spec.length / 2 - o.r;
        if (g < gap) { gap = g; leadV = o.speed; cause = o; }
      }
    }
    // Signals near the end of the current edge.
    if (!this.chasing) {
      for (const s of world.signals) {
        const along = (s.x - this.x) * fx + (s.z - this.z) * fz;
        if (along > 3 && along < 28 && Math.hypot(s.x - this.x, s.z - this.z) < 30 && world.signalState(s, this.yaw, t) > 0 && along - 4 < gap) { gap = along - 4; leadV = 0; cause = null; }
      }
      // Slow for sharp turns at the end of the edge.
      if (e.len - this.d < 14) v0 = Math.min(v0, e.road.round ? 7 : 9);
      for (const b of terrain.bumps) { const along = (b.x - this.x) * fx + (b.z - this.z) * fz; if (along > 0 && along < 14 && Math.hypot(b.x - this.x, b.z - this.z) < 14) v0 = Math.min(v0, 3.5); }
    }
    // Passenger pick-up / shop stop on residential streets.
    this.stopCooldown -= dt;
    if (!this.chasing && this.stopCooldown < 0 && e.road.c === "residential" && this.d > 4 && this.d < e.len - 8) { this.stopTimer = 3 + Math.random() * 4; this.stopCooldown = 45 + Math.random() * 80; }
    this.stopTimer -= dt;
    if (this.stopTimer > 0) v0 = 0.01;

    if (this.creep > 0) { this.creep -= dt; if (cause && gap > 1) gap = 999; }
    let acc = idm(this.speed, v0, gap, leadV, this.headway, this.chasing ? 5 : 2.2);
    if (this.hit > 0) { this.hit -= dt; acc = -8; }
    this.speed = Math.max(0, this.speed + Math.max(-9, acc) * dt);
    if (gap < 1) this.speed = 0;

    if (this.speed < 0.4 && gap < 6) this.blocked += dt; else this.blocked = 0;
    this.hornCooldown -= dt;
    if (this.blocked > this.patience && this.hornCooldown < 0) { horn(this); this.hornCooldown = 6; }
    if (this.blocked > this.patience + 6 && cause && cause.r > 1.5) this.creep = 2.5; // break gridlock between cars

    // Position along the lane.
    this.d += this.speed * dt;
    while (this.d > this.edge.len) {
      const nx = graph.next(this.edge, this.chasing && target ? target : undefined);
      if (!nx) { this.d = this.edge.len; this.speed = 0; break; }
      this.d -= this.edge.len;
      this.edge = nx;
    }
    const c = this.edge;
    const off = graph.laneOffset(c) + (this.stopTimer > 0 ? Math.min(1, c.road.w / 6) : 0);
    let tx = c.a.x + c.dx * this.d - c.dz * off, tz = c.a.z + c.dz * this.d + c.dx * off;
    let tyaw = Math.atan2(c.dx, c.dz);
    // Close pursuit leaves the lane graph to approach the target directly.
    if (this.chasing && target) {
      const dist = Math.hypot(target.x - this.x, target.z - this.z);
      if (dist < 30 || this.offroad > 0) {
        this.offroad = dist < 45 ? 1 : 0;
        tyaw = Math.atan2(target.x - this.x, target.z - this.z);
        const sp = dist > 7 ? Math.min(20, target.speed + 5) : target.speed * 0.8;
        this.speed += THREE.MathUtils.clamp(sp - this.speed, -10 * dt, 5 * dt);
        tx = this.x + Math.sin(tyaw) * this.speed * dt; tz = this.z + Math.cos(tyaw) * this.speed * dt;
        this.x = tx; this.z = tz;
      }
    }
    if (!this.offroad) {
      // Ease into position so corners and lane changes are not teleports.
      const k = Math.min(1, dt * 6);
      if (Math.hypot(tx - this.x, tz - this.z) > 12) { this.x = tx; this.z = tz; this.yaw = tyaw; }
      this.x += (tx - this.x) * k; this.z += (tz - this.z) * k;
    }
    let dy = tyaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 5);
    this.y = terrain.height(this.x, this.z, false);

    const half = this.spec.wheelbase / 2;
    const hf = terrain.height(this.x + fx * half, this.z + fz * half, false), hb = terrain.height(this.x - fx * half, this.z - fz * half, false);
    const pitch = -Math.atan2(hf - hb, this.spec.wheelbase);
    this.view.root.position.set(this.x, this.y + this.spec.cgHeight, this.z);
    this.view.root.rotation.set(pitch, this.yaw, 0, "YXZ");
    this.spin += (this.speed * dt) / this.spec.wheelRadius;
    this.view.animate(null, THREE.MathUtils.clamp(-dy, -0.5, 0.5), this.spin);
    this.body.setNextKinematicTranslation({ x: this.x, y: this.y + 0.85, z: this.z });
    this.body.setNextKinematicRotation({ x: 0, y: Math.sin(this.yaw / 2), z: 0, w: Math.cos(this.yaw / 2) });
    this.lights.forEach((l, i) => ((l.material as THREE.MeshStandardMaterial).emissiveIntensity = this.chasing && Math.floor(t * 5) % 2 === i ? 4 : 0));
  }
}

export class Traffic {
  cars: TrafficCar[] = [];
  private pending = 0;
  private alive = true;

  constructor(private R: typeof RAPIER, private world: RAPIER.World, private scene: THREE.Scene, private graph: RoadGraph, private shadows: boolean) {}

  async spawn(px: number, pz: number, police = false, min = 30, max = 220) {
    const e = this.graph.randomEdgeNear(this.graph.drive, px, pz, min, max);
    if (!e) return null;
    this.pending++;
    // Realistic fleet mix: mostly Algerian-market hatchbacks and taxis, few large vans.
    const civil = VEHICLES.filter((v) => !["hilux", "sprinter", "daily", "doblò", "h1"].includes(v.id));
    let spec = police ? vehicleById("symbol") : civil[Math.floor(Math.random() * civil.length)];
    let color: number | null = police ? 0x1c3f94 : COLORS[Math.floor(Math.random() * COLORS.length)];
    if (!police && Math.random() < 0.14) { spec = vehicleById("symbol"); color = 0xf7f3d9; }
    const view = await VehicleView.create(spec, color, { detail: 0, shadows: this.shadows });
    this.pending--;
    if (!this.alive) return null;
    const body = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(e.a.x, -50, e.a.z));
    this.world.createCollider(this.R.ColliderDesc.cuboid(spec.width / 2, 0.55, spec.length / 2), body);
    const car = new TrafficCar(view, body, spec, police);
    car.place(e, Math.random() * e.len);
    car.x = e.a.x + e.dx * car.d; car.z = e.a.z + e.dz * car.d; car.yaw = Math.atan2(e.dx, e.dz);
    this.scene.add(view.root);
    this.cars.push(car);
    return car;
  }

  remove(c: TrafficCar) {
    this.scene.remove(c.view.root);
    this.world.removeRigidBody(c.body);
    this.cars.splice(this.cars.indexOf(c), 1);
  }

  /** Keep the desired population around the player. */
  maintain(want: number, px: number, pz: number) {
    const civil = this.cars.filter((c) => !c.police);
    if (civil.length + this.pending < want) void this.spawn(px, pz);
    for (const c of civil) if (Math.hypot(c.x - px, c.z - pz) > 300 || (civil.length > want && Math.hypot(c.x - px, c.z - pz) > 80)) this.remove(c);
  }
  destroy() { this.alive = false; for (const c of [...this.cars]) this.remove(c); }
}
