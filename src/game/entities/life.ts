// Pedestrians, families, social groups, children's play and animals, with distance-based simulation.
import * as THREE from "three";
import { Actor, proceduralAnimal } from "../render/actors";
import { tryModel } from "../assets";
import { createProp } from "../render/props";
import { RoadGraph, type Edge } from "../sim/roadGraph";
import { Terrain, pointInPoly } from "../sim/terrain";
import type { Settings } from "../settings";

export interface Threat { x: number; z: number; vx: number; vz: number; vehicle: boolean }

const SHIRTS = [0xf4f4f0, 0x1f4e79, 0x2e7d4f, 0x9b2c2c, 0x333842, 0xd9a441, 0x6d4c8c, 0x88a9c3];
const PANTS = [0x23272f, 0x3b4a6b, 0x5b5146, 0x1d1d1d, 0x7a6a53];
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const ADULTS = ["Casual_Male", "Casual_Female", "Casual2_Male", "Casual2_Female", "Casual3_Male", "Casual3_Female", "Suit_Male", "Worker_Male", "Casual_Bald"];

export type PersonKind = "adult" | "elderly" | "teen" | "child" | "family" | "social";

export class Person {
  x = 0; z = 0; yaw = 0;
  edge: Edge | null = null;
  d = 0;
  side = 1;
  speed = 1.3;
  leader: Person | null = null;
  home = new THREE.Vector2();
  alarmed = 0;
  constructor(readonly actor: Actor, readonly kind: PersonKind) {}
}

interface Animal {
  kind: string; obj: THREE.Object3D; actor: Actor | null;
  x: number; z: number; yaw: number; hx: number; hz: number; range: number;
  state: "rest" | "feed" | "walk" | "flee"; timer: number; flight: number; call: number;
}

export class Life {
  people: Person[] = [];
  animals: Animal[] = [];
  private ball: THREE.Object3D | null = null;
  private players: Person[] = [];
  private passT = 0;
  private passFrom = 0;
  private frame = 0;
  private alive = true;
  playSpot: { x: number; z: number } | null = null;

  constructor(private scene: THREE.Scene, private graph: RoadGraph, private terrain: Terrain, private settings: Settings) {}

  private buildingAt(x: number, z: number) {
    return this.terrain.region.buildings.some((b) => Math.abs(b.p[0] - x) < 80 && Math.abs(b.p[1] - z) < 80 && pointInPoly(x, z, b.p));
  }
  /** Open ground at least `clear` metres from any vehicle road. */
  openSpot(px: number, pz: number, clear: number, radius = 160) {
    for (let i = 0; i < 300; i++) {
      const a = Math.random() * 6.28, r = 15 + Math.random() * radius;
      const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      if (Math.abs(x) > this.terrain.region.half - 5 || Math.abs(z) > this.terrain.region.half - 5) continue;
      if (this.terrain.surface(x, z) === "water") continue;
      let ok = true;
      for (let k = 0; k < 9 && ok; k++) {
        const ox = k ? Math.cos(k * 0.785) * clear : 0, oz = k ? Math.sin(k * 0.785) * clear : 0;
        const road = this.terrain.roadAt(x + ox, z + oz, 0);
        if ((road && road.road.c !== "path" && road.road.c !== "steps") || this.buildingAt(x + ox * 0.4, z + oz * 0.4)) ok = false;
      }
      if (ok) return { x, z };
    }
    return null;
  }

  private async person(kind: PersonKind) {
    const female = Math.random() < 0.5;
    const path = kind === "elderly" ? (female ? "OldClassy_Female" : "OldClassy_Male")
      : kind === "child" || kind === "teen" ? pick(female ? ["Casual_Female", "Casual2_Female", "Casual3_Female"] : ["Casual_Male", "Casual2_Male", "Casual3_Male"])
      : pick(ADULTS);
    const h = kind === "child" ? 1.05 + Math.random() * 0.2 : kind === "teen" ? 1.5 + Math.random() * 0.12 : female ? 1.62 + Math.random() * 0.1 : 1.72 + Math.random() * 0.12;
    const actor = await Actor.create("characters/" + path, h, { colors: { Shirt: pick(SHIRTS), Pants: pick(PANTS) }, shadow: this.settings.shadows > 1 });
    const p = new Person(actor, kind);
    p.speed = kind === "elderly" ? 0.8 : kind === "teen" ? 1.55 : 1.15 + Math.random() * 0.4;
    p.side = Math.random() < 0.5 ? -1 : 1;
    return p;
  }

  private add(p: Person) {
    if (!this.alive) return;
    this.people.push(p);
    this.scene.add(p.actor.root);
  }

  private placeWalker(p: Person, px: number, pz: number, min: number) {
    const e = this.graph.randomEdgeNear(this.graph.walk, px, pz, min, 140);
    if (!e) return false;
    p.edge = e; p.d = Math.random() * e.len;
    p.x = e.a.x + e.dx * p.d; p.z = e.a.z + e.dz * p.d;
    return true;
  }

  async populate(px: number, pz: number) {
    const n = this.settings.pedestrians;
    const walkers = Math.round(n * 0.65);
    for (let i = 0; i < walkers && this.alive; i++) {
      const r = Math.random();
      const p = await this.person(r < 0.12 ? "elderly" : r < 0.25 ? "teen" : "adult");
      if (!this.placeWalker(p, px, pz, 5)) break;
      this.add(p);
      if (i % 7 === 3) {
        // A family: one or two children walking with a parent.
        for (let k = 0; k < 2 && i < walkers; k++) { const c = await this.person("child"); c.leader = p; c.side = k ? 1 : -1; c.x = p.x; c.z = p.z; this.add(c); }
      }
    }
    // Social groups chatting beside the street.
    for (let g = 0; g < Math.floor(n / 14) && this.alive; g++) {
      const s = this.openSpot(px, pz, 4, 90);
      if (!s) continue;
      for (let i = 0; i < 3; i++) {
        const p = await this.person("social");
        p.x = s.x + Math.cos(i * 2.09) * 0.8; p.z = s.z + Math.sin(i * 2.09) * 0.8;
        p.yaw = Math.atan2(s.x - p.x, s.z - p.z);
        p.home.set(p.x, p.z);
        this.add(p);
      }
    }
    // Neighbourhood football, well away from vehicle roads.
    const spot = this.openSpot(px, pz, 11, 180);
    if (spot && n >= 8) {
      this.playSpot = spot;
      for (let i = 0; i < 4; i++) {
        const c = await this.person("child");
        c.x = spot.x + (i % 2 ? 3 : -3); c.z = spot.z + (i < 2 ? 2 : -2);
        c.home.set(c.x, c.z);
        this.players.push(c);
        this.add(c);
      }
      const fb = await tryModel("props/football");
      const ball = fb ? fb.scene.clone(true) : createProp("football");
      this.ball = ball;
      this.scene.add(ball);
    }
    await this.populateAnimals(px, pz);
  }

  private async populateAnimals(px: number, pz: number) {
    const climate = this.terrain.region.climate;
    const n = this.settings.animals;
    const urban: [string, number][] = [["cat", 0.35], ["pigeon", 0.5], ["Pug", 0.15]];
    const rural: [string, number][] = climate === "desert" ? [["Sheep", 0.45], ["Horse", 0.15], ["chicken", 0.2], ["cat", 0.2]] : [["Sheep", 0.4], ["Cow", 0.2], ["Horse", 0.1], ["chicken", 0.2], ["Pug", 0.1]];
    const mix = climate === "mountain" ? rural : climate === "desert" ? rural : urban;
    for (const [kind, share] of mix) {
      const count = Math.max(1, Math.round(n * share));
      const farm = ["Sheep", "Cow", "Horse", "chicken"].includes(kind);
      const spot = this.openSpot(px, pz, farm ? 9 : 4, farm ? 250 : 80);
      if (!spot) continue;
      for (let i = 0; i < count && this.alive; i++) {
        let obj: THREE.Object3D, actor: Actor | null = null;
        if (kind === "cat" || kind === "pigeon" || kind === "chicken") obj = proceduralAnimal(kind);
        else { actor = await Actor.create("animals/" + kind, { Cow: 1.5, Sheep: 0.95, Horse: 1.7, Pug: 0.45 }[kind] ?? 1, { shadow: this.settings.shadows > 1 }); obj = actor.root; }
        const x = spot.x + (Math.random() - 0.5) * 6, z = spot.z + (Math.random() - 0.5) * 6;
        this.animals.push({ kind, obj, actor, x, z, yaw: Math.random() * 6, hx: spot.x, hz: spot.z, range: farm ? 14 : kind === "pigeon" ? 6 : 25, state: "rest", timer: Math.random() * 4, flight: 0, call: 5 + Math.random() * 20 });
        this.scene.add(obj);
      }
    }
  }

  private safeMove(p: { x: number; z: number }, nx: number, nz: number) {
    if (!this.buildingAt(nx, nz)) { p.x = nx; p.z = nz; }
  }

  update(dt: number, px: number, pz: number, threats: Threat[], onCall: (kind: string, vol: number) => void) {
    this.frame++;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const dist = Math.hypot(p.x - px, p.z - pz);
      const far = dist > 70;
      p.actor.root.visible = dist < Math.min(180, this.settings.viewDistance * 0.6);
      // Far NPCs tick at a quarter rate (or freeze if distant simulation is off).
      if (far && (!this.settings.farSim || (this.frame + i) % 4)) continue;
      const step = far ? dt * 4 : dt;
      const child = p.kind === "child";
      let anim = "Idle", rate = 1, flee = false;
      // Step out of the way of approaching vehicles; children react earlier.
      for (const t of threats) {
        if (!t.vehicle) continue;
        const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz) || 0.01;
        const sp = Math.hypot(t.vx, t.vz);
        const reach = child ? 7 + sp * 1.2 : 2.6 + sp * 0.45;
        if (d < reach && (child || (dx * t.vx + dz * t.vz > 0 && sp > 0.5) || d < 2.4)) {
          let ux = dx / d, uz = dz / d;
          if (sp > 1) { const side = Math.sign(dx * t.vz - dz * t.vx) || 1; ux = (t.vz / sp) * side; uz = (-t.vx / sp) * side; }
          const v = child ? 4.5 : 3.2;
          this.safeMove(p, p.x + ux * v * step, p.z + uz * v * step);
          // Hard guarantee: nobody is ever inside a vehicle footprint.
          const nd = Math.hypot(p.x - t.x, p.z - t.z), min = child ? 3.2 : 2;
          if (nd < min) { p.x = t.x + ((p.x - t.x) / (nd || 1)) * min; p.z = t.z + ((p.z - t.z) / (nd || 1)) * min; }
          p.yaw = Math.atan2(ux, uz);
          anim = "Walk"; rate = 2; flee = true;
          p.alarmed = 1.5;
        }
      }
      p.alarmed -= step;
      if (!flee && p.alarmed <= 0) {
        if (p.leader) {
          const l = p.leader;
          const tx = l.x + Math.cos(l.yaw) * p.side * 0.7 - Math.sin(l.yaw) * 0.5, tz = l.z - Math.sin(l.yaw) * p.side * 0.7 - Math.cos(l.yaw) * 0.5;
          const d = Math.hypot(tx - p.x, tz - p.z);
          if (d > 0.3) { const s = Math.min(d, (d > 3 ? 2.6 : l.speed * 1.1) * step); p.x += ((tx - p.x) / d) * s; p.z += ((tz - p.z) / d) * s; p.yaw = Math.atan2(tx - p.x, tz - p.z); anim = "Walk"; rate = 1.4; }
          else p.yaw = l.yaw;
        } else if (p.edge) {
          p.d += p.speed * step;
          while (p.d > p.edge.len) {
            const n = this.graph.next(p.edge);
            if (!n) { p.d = 0; break; }
            p.d -= p.edge.len;
            // Occasionally cross to the other pavement at a corner.
            if (Math.random() < 0.12) p.side = -p.side;
            p.edge = n;
          }
          const e = p.edge;
          const off = (e.road.c === "path" || e.road.c === "steps" ? 0.4 : e.road.w / 2 + 0.7) * p.side;
          const tx = e.a.x + e.dx * p.d - e.dz * off, tz = e.a.z + e.dz * p.d + e.dx * off;
          const d = Math.hypot(tx - p.x, tz - p.z);
          const s = Math.min(d, p.speed * 1.6 * step);
          if (d > 0.01) { p.x += ((tx - p.x) / d) * s; p.z += ((tz - p.z) / d) * s; p.yaw = Math.atan2(tx - p.x + e.dx, tz - p.z + e.dz); }
          anim = "Walk"; rate = p.speed / 1.3;
          if (dist > 170 && Math.random() < 0.02) this.placeWalker(p, px, pz, 50);
        } else {
          const d = Math.hypot(p.home.x - p.x, p.home.y - p.z);
          if (d > 0.4 && !this.players.includes(p)) { p.x += ((p.home.x - p.x) / d) * step * 1.2; p.z += ((p.home.y - p.z) / d) * step * 1.2; anim = "Walk"; }
        }
      }
      if (!this.players.includes(p) || flee || p.alarmed > 0) p.actor.play(anim, rate);
      p.actor.root.position.set(p.x, this.terrain.height(p.x, p.z, false), p.z);
      p.actor.root.rotation.y = p.yaw;
      if (p.actor.root.visible) p.actor.update(step);
    }
    this.updatePlay(dt);
    this.updateAnimals(dt, px, pz, threats, onCall);
  }

  private updatePlay(dt: number) {
    if (!this.ball || this.players.length < 4 || !this.playSpot) return;
    this.passT += dt / 1.3;
    const from = this.players[this.passFrom], to = this.players[(this.passFrom + 1) % 4];
    if (this.passT >= 1) { this.passT = 0; this.passFrom = (this.passFrom + 1) % 4; }
    const t = Math.min(1, this.passT);
    const x = from.x + (to.x - from.x) * t, z = from.z + (to.z - from.z) * t;
    this.ball.position.set(x, this.terrain.height(x, z, false) + Math.sin(t * Math.PI) * 0.45, z);
    this.ball.rotation.x += dt * 6;
    this.players.forEach((p, i) => {
      if (p.alarmed > 0) return;
      // Children drift back to their spot, shuffle towards the ball and face it.
      const hx = p.home.x + Math.sin(this.frame * 0.013 + i * 2) * 1.2, hz = p.home.y + Math.cos(this.frame * 0.011 + i) * 1.2;
      const d = Math.hypot(hx - p.x, hz - p.z);
      if (d > 0.2) { p.x += ((hx - p.x) / d) * Math.min(d, 2 * dt); p.z += ((hz - p.z) / d) * Math.min(d, 2 * dt); }
      p.yaw = Math.atan2(x - p.x, z - p.z);
      p.actor.play(d > 0.5 ? "Walk" : "Idle", 1.6);
    });
  }

  private updateAnimals(dt: number, px: number, pz: number, threats: Threat[], onCall: (kind: string, vol: number) => void) {
    this.animals.forEach((a, i) => {
      const dist = Math.hypot(a.x - px, a.z - pz);
      a.obj.visible = dist < 140;
      if (dist > 70 && (!this.settings.farSim || (this.frame + i) % 4)) return;
      const step = dist > 70 ? dt * 4 : dt;
      a.timer -= step;
      for (const t of threats) {
        const d = Math.hypot(a.x - t.x, a.z - t.z);
        if (d < (a.kind === "pigeon" ? 5 : t.vehicle ? 7 : a.kind === "cat" || a.kind === "chicken" ? 2.5 : 1.5) && (a.kind === "pigeon" || a.kind === "cat" || a.kind === "chicken" || t.vehicle)) {
          a.state = "flee"; a.timer = 2 + Math.random(); a.yaw = Math.atan2(a.x - t.x, a.z - t.z) + (Math.random() - 0.5);
        }
      }
      if (a.timer <= 0) {
        const away = Math.hypot(a.x - a.hx, a.z - a.hz) > a.range;
        a.state = away || Math.random() < 0.35 ? "walk" : Math.random() < 0.6 ? "feed" : "rest";
        a.timer = 2 + Math.random() * 6;
        a.yaw = away ? Math.atan2(a.hx - a.x, a.hz - a.z) : a.yaw + (Math.random() - 0.5) * 2.5;
      }
      const speed = a.state === "flee" ? (a.kind === "pigeon" ? 6 : 3.5) : a.state === "walk" ? (a.kind === "pigeon" || a.kind === "chicken" ? 0.4 : 0.7) : 0;
      if (speed) {
        // Flocking: drift towards the group centre.
        if (a.state === "walk") a.yaw += Math.sin(Math.atan2(a.hx - a.x, a.hz - a.z) - a.yaw) * step * 0.2;
        this.safeMove(a, a.x + Math.sin(a.yaw) * speed * step, a.z + Math.cos(a.yaw) * speed * step);
      }
      if (a.kind === "pigeon") {
        a.flight = THREE.MathUtils.clamp(a.flight + (a.state === "flee" ? step * 3 : -step * 1.5), 0, 3.5);
        a.obj.children.forEach((c) => { if (c.name) { c.visible = a.flight > 0.2; c.rotation.z = Math.sin(this.frame * 0.9 + i) * 0.9 * (c.name === "wingL" ? 1 : -1); } });
      }
      const bob = a.state === "feed" && !a.actor ? Math.max(0, Math.sin(this.frame * 0.15 + i)) * 0.5 : 0;
      const hop = a.actor && !a.actor.has("Walk") && speed ? Math.abs(Math.sin(this.frame * 0.2 + i)) * 0.06 : 0;
      a.obj.position.set(a.x, this.terrain.height(a.x, a.z, false) + a.flight + hop, a.z);
      a.obj.rotation.set(bob, a.yaw, 0, "YXZ");
      if (a.actor) {
        a.actor.play(a.state === "flee" ? (a.actor.has("Run") ? "Run" : "Idle") : a.state === "walk" && a.actor.has("Walk") ? "Walk" : "Idle");
        if (a.obj.visible) a.actor.update(step);
      }
      a.call -= step;
      if (a.call < 0) { a.call = 8 + Math.random() * 25; if (dist < 35) onCall(a.kind, 0.15 * (1 - dist / 35)); }
    });
  }

  /** A child inside the vehicle's braking envelope: the car must stop. */
  childAhead(x: number, z: number, vx: number, vz: number) {
    const sp = Math.hypot(vx, vz);
    if (sp < 1) return false;
    const reach = 5 + sp * 0.4 + (sp * sp) / 14;
    return this.people.some((p) => {
      if (p.kind !== "child") return false;
      const dx = p.x - x, dz = p.z - z;
      const along = (dx * vx + dz * vz) / sp, side = Math.abs(dx * vz - dz * vx) / sp;
      return along > 0 && along < reach && side < 3;
    });
  }

  destroy() {
    this.alive = false;
    for (const p of this.people) this.scene.remove(p.actor.root);
    for (const a of this.animals) this.scene.remove(a.obj);
    if (this.ball) this.scene.remove(this.ball);
  }
}
