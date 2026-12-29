import * as THREE from "three";
import { tryModel } from "../assets";
import type { VehicleSpec } from "../sim/vehicleSpecs";
import { buildVehicle, type WheelView } from "./vehicleModel";

export interface DashState { kmh: number; rpm: number; maxRpm: number; gear: string; abs: boolean; tcs: boolean; hand: boolean; fuelLow: boolean; engineWarn: boolean; night: number }

export class VehicleView {
  readonly root = new THREE.Group();
  readonly hasInterior: boolean;
  private bodyGroup = new THREE.Group();
  private wheels: { holder: THREE.Group; steer: THREE.Group; spin: THREE.Group; front: boolean; left: boolean; rest: THREE.Vector3 }[] = [];
  private paint: THREE.MeshStandardMaterial[] = [];
  private lamps: { m: THREE.MeshStandardMaterial; rear: boolean }[] = [];
  private steering: { node: THREE.Object3D; q: THREE.Quaternion; axis: THREE.Vector3 } | null = null;
  private cockpit = new THREE.Group();
  private dashCanvas: HTMLCanvasElement | null = null;
  private dashTex: THREE.CanvasTexture | null = null;
  private dashTimer = 0;
  headlights: THREE.SpotLight[] = [];
  private driverEye: THREE.Vector3 | null = null;

  private constructor(readonly spec: VehicleSpec) {
    // The procedural bodies model every car's real proportions; none ships a
    // licensed interior scan, so the cockpit is always procedural.
    this.hasInterior = false;
    this.root.add(this.bodyGroup);
  }

  static async create(spec: VehicleSpec, color: number | null, opts: { detail: number; shadows: boolean; player?: boolean }) {
    const gltf = await tryModel("vehicles/" + spec.body);
    if (!gltf) return VehicleView.procedural(spec, color, opts);
    const v = new VehicleView(spec);
    const scene = gltf.scene.clone(true);
    const inner = new THREE.Group();
    inner.add(scene);
    inner.updateMatrixWorld(true);
    const wheelNodes: THREE.Object3D[] = [];
    scene.traverse((o) => { if (/^wheel[_ ]?(front|back|rear)/i.test(o.name) && !/^wheel[_ ]?(front|back|rear)\w*?(rim|brake|tire|tyre|disc|pad)/i.test(o.name) && !wheelNodes.some((w) => w.getObjectById(o.id))) wheelNodes.push(o); });
    const center = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const frontZ = wheelNodes.filter((w) => /front/i.test(w.name)).reduce((a, w) => a + center(w).z, 0);
    if (frontZ < 0) inner.rotation.y = Math.PI;
    inner.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(inner).getSize(new THREE.Vector3());
    const sz = spec.length / size.z;
    const sx = v.hasInterior ? sz : spec.width / size.x;
    const outer = new THREE.Group();
    outer.add(inner);
    outer.scale.set(sx, v.hasInterior ? sz : sz * 0.92, sz);
    outer.updateMatrixWorld(true);
    const wheelBoxes = wheelNodes.map((w) => new THREE.Box3().setFromObject(w));
    const ground = wheelBoxes.length ? Math.min(...wheelBoxes.map((b) => b.min.y)) : 0;
    outer.position.y = -spec.cgHeight - ground;
    // Centre the model on its axles so it matches the physics wheel positions.
    if (wheelBoxes.length) {
      const zs = wheelBoxes.map((b) => (b.min.z + b.max.z) / 2);
      outer.position.z = -(Math.min(...zs) + Math.max(...zs)) / 2;
    }
    outer.updateMatrixWorld(true);

    const cache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    outer.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = opts.shadows;
      const src = mesh.material as THREE.MeshStandardMaterial;
      let m = cache.get(src);
      if (!m) {
        const n = src.name;
        const isPaint = v.hasInterior ? /^Paint/i.test(n) : /^paint/i.test(n);
        if (isPaint && opts.detail > 0) {
          m = new THREE.MeshPhysicalMaterial({ color: src.color, map: src.map, metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
        } else m = src.clone();
        m.name = n;
        if (/window|glass/i.test(n)) { m.transparent = true; m.opacity = v.hasInterior ? 0.28 : 0.82; m.roughness = 0.05; m.metalness = 0.6; m.color.set(v.hasInterior ? 0x99aabb : 0x35475a); m.depthWrite = !v.hasInterior; }
        if (isPaint) v.paint.push(m);
        if (/light(front)|headlight/i.test(n)) v.lamps.push({ m, rear: false });
        if (/lightback|brakelight/i.test(n)) v.lamps.push({ m, rear: true });
        cache.set(src, m);
      }
      mesh.material = m;
      if (opts.detail === 0 && /^(Engine|InteriorCage)|BrakeDisc|BrakePad/i.test(mesh.name)) mesh.visible = false;
    });

    v.bodyGroup.add(outer);
    v.root.updateMatrixWorld(true);
    for (const node of wheelNodes) {
      const box = new THREE.Box3().setFromObject(node);
      const c = box.getCenter(new THREE.Vector3());
      const radius = (box.max.y - box.min.y) / 2;
      const holder = new THREE.Group(), steer = new THREE.Group(), spin = new THREE.Group();
      holder.position.copy(c);
      holder.add(steer); steer.add(spin);
      v.root.add(holder);
      holder.updateMatrixWorld(true);
      spin.attach(node);
      holder.scale.setScalar(spec.wheelRadius / radius);
      v.wheels.push({ holder, steer, spin, front: /front/i.test(node.name), left: c.x > 0, rest: c.clone() });
    }
    const wheel = outer.getObjectByName("InteriorSteeringCylinder");
    if (wheel) {
      v.steering = { node: wheel, q: wheel.quaternion.clone(), axis: new THREE.Vector3(0, 1, 0) };
      v.root.updateMatrixWorld(true);
      const c = new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3());
      v.driverEye = new THREE.Vector3(c.x, c.y + 0.3, c.z - 0.5);
    }
    if (color !== null) v.setColor(color);
    if (opts.player) v.buildPlayerExtras();
    return v;
  }

  /** Body built from the real dimensions in vehicleSpecs.ts (no downloaded mesh needed). */
  private static procedural(spec: VehicleSpec, color: number | null, opts: { detail: number; shadows: boolean; player?: boolean }) {
    const v = new VehicleView(spec);
    const built = buildVehicle(spec, color, { detail: opts.detail, shadows: opts.shadows });
    v.bodyGroup.add(built.root);
    v.wheels = built.wheels.map((w: WheelView) => ({ ...w, rest: new THREE.Vector3() }));
    v.paint = built.paint;
    v.lamps = built.lamps;
    v.steering = built.steering;
    v.driverEye = built.driverEye;
    if (color !== null) {
      const c = color;
      v.paint.forEach((m) => m.color.set(c));
    }
    if (opts.player) v.buildPlayerExtras();
    return v;
  }

  setColor(c: number) {
    this.paint.forEach((m, i) => m.color.set(c).multiplyScalar(this.hasInterior && i % 2 ? 0.55 : 1));
  }

  private buildPlayerExtras() {
    const s = this.spec;
    for (const side of [-1, 1]) {
      const l = new THREE.SpotLight(0xfff0d0, 0, 70, 0.55, 0.6, 1.2);
      l.position.set(side * s.width * 0.32, 0.65 - s.cgHeight, s.length / 2);
      l.target.position.set(side * s.width * 0.4, -s.cgHeight - 0.4, s.length / 2 + 14);
      this.root.add(l, l.target);
      this.headlights.push(l);
    }
    const eye = this.eye();
    this.dashCanvas = document.createElement("canvas");
    this.dashCanvas.width = 256; this.dashCanvas.height = 96;
    this.dashTex = new THREE.CanvasTexture(this.dashCanvas);
    this.dashTex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.128), new THREE.MeshBasicMaterial({ map: this.dashTex, toneMapped: false }));
    screen.position.set(eye.x, eye.y - 0.215, eye.z + 0.62);
    screen.rotation.set(-0.3, Math.PI, 0, "YXZ");
    screen.rotation.x = 0.3;
    this.cockpit.add(screen);
    if (!this.hasInterior) {
      // Acquired model is exterior only: this cockpit is procedural and only used in cockpit view.
      const dark = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.8 });
      const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material = dark) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); this.cockpit.add(b); return b; };
      box(s.width * 0.92, 0.2, 0.34, 0, eye.y - 0.42, eye.z + 0.78);
      box(0.44, 0.04, 0.1, eye.x, eye.y - 0.115, eye.z + 0.68);
      for (const side of [-1, 1]) box(0.06, 0.62, 0.06, side * s.width * 0.45, eye.y - 0.02, eye.z + 0.72).rotation.x = -0.65;
      box(s.width * 0.92, 0.06, 0.12, 0, eye.y + 0.24, eye.z + 0.5);
      box(s.width * 0.92, 0.04, 1.6, 0, eye.y - 1.0, eye.z + 0.1);
      for (const side of [-1, 1]) box(0.06, 0.4, 1.5, side * s.width * 0.47, eye.y - 0.55, eye.z);
      const col = new THREE.Group();
      col.position.set(eye.x, eye.y - 0.38, eye.z + 0.5);
      col.rotation.x = 0.4;
      const rim = new THREE.Group();
      rim.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 8, 24), dark), new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.035, 0.02), dark));
      col.add(rim);
      this.cockpit.add(col);
      this.steering = { node: rim, q: new THREE.Quaternion(), axis: new THREE.Vector3(0, 0, -1) };
    }
    this.cockpit.visible = false;
    this.root.add(this.cockpit);
  }

  /** Driver eye point in body space (left-hand drive). */
  eye() {
    const s = this.spec;
    return this.driverEye ? this.driverEye.clone() : new THREE.Vector3(0.36, 1.22 - s.cgHeight, -0.15);
  }

  setCockpit(on: boolean) {
    this.cockpit.visible = on;
    if (!this.hasInterior) {
      this.bodyGroup.visible = !on;
      this.wheels.forEach((w) => (w.holder.visible = !on));
    }
  }

  animate(wheels: { local: { x: number; y: number; z: number }; comp: number; angle: number; steer: number; front: boolean; left: boolean }[] | null, steer: number, spinAll = 0) {
    for (const w of this.wheels) {
      const p = wheels?.find((x) => x.front === w.front && x.left === w.left);
      if (p) {
        // Wheel centre = attachment point minus the extended part of the suspension.
        w.holder.position.y = p.local.y - (0.22 + this.spec.wheelRadius - p.comp) + this.spec.wheelRadius;
        w.spin.rotation.x = p.angle;
        w.steer.rotation.y = p.steer;
      } else {
        w.spin.rotation.x = spinAll;
        w.steer.rotation.y = w.front ? -steer : 0;
      }
    }
    if (this.steering) this.steering.node.quaternion.copy(this.steering.q).multiply(new THREE.Quaternion().setFromAxisAngle(this.steering.axis, -steer * 7));
  }

  setLights(headOn: boolean, braking: boolean) {
    for (const l of this.headlights) l.intensity = headOn ? 140 : 0;
    for (const { m, rear } of this.lamps) {
      m.emissive.set(rear ? 0xff1a10 : 0xfff0c8);
      m.emissiveIntensity = rear ? (braking ? 2.4 : headOn ? 0.7 : 0) : headOn ? 2 : 0;
    }
  }

  drawDash(dt: number, d: DashState) {
    this.dashTimer -= dt;
    if (!this.dashCanvas || !this.cockpit.visible || this.dashTimer > 0) return;
    this.dashTimer = 0.08;
    const g = this.dashCanvas.getContext("2d")!;
    g.fillStyle = "#05080d"; g.fillRect(0, 0, 256, 96);
    g.fillStyle = d.night > 0.5 ? "#ffb45a" : "#d8f0ff";
    g.font = "bold 44px monospace"; g.textAlign = "right"; g.fillText(String(Math.round(d.kmh)), 100, 52);
    g.font = "12px monospace"; g.fillText("km/h", 98, 68);
    g.textAlign = "center"; g.font = "bold 40px monospace"; g.fillText(d.gear, 140, 52);
    g.textAlign = "right"; g.font = "16px monospace"; g.fillText((d.rpm / 1000).toFixed(1) + "k rpm", 250, 36);
    for (let i = 0; i < 20; i++) {
      const f = i / 20;
      g.fillStyle = f < d.rpm / d.maxRpm ? (f > 0.8 ? "#ff3b30" : "#34d399") : "#1f2937";
      g.fillRect(8 + i * 12, 4, 10, 10);
    }
    const lights: [string, boolean, string][] = [["ABS", d.abs, "#fbbf24"], ["TCS", d.tcs, "#fbbf24"], ["(P)", d.hand, "#ef4444"], ["FUEL", d.fuelLow, "#fb923c"], ["ENG", d.engineWarn, "#ef4444"]];
    g.font = "bold 14px monospace"; g.textAlign = "left";
    lights.forEach(([t, on, c], i) => { g.fillStyle = on ? c : "#1f2937"; g.fillText(t, 8 + i * 50, 88); });
    this.dashTex!.needsUpdate = true;
  }
}
