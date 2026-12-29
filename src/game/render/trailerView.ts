import * as THREE from "three";
import { buildTrailer } from "./vehicleModel";
import type { TrailerSim, TrailerSpec } from "../sim/trailer";

export class TrailerView {
  readonly root = new THREE.Group();
  private wheels: { spin: THREE.Group }[] = [];
  private lamp: THREE.MeshStandardMaterial;
  private built: ReturnType<typeof buildTrailer>;
  private scratchV = new THREE.Vector3();
  private scratchQ = new THREE.Quaternion();

  private constructor(spec: TrailerSpec, coM: number, halfLength: number, opts: { detail: number; shadows: boolean }) {
    this.built = buildTrailer(spec, coM, halfLength, opts);
    this.root.add(this.built.root);
    this.wheels = this.built.wheels;
    this.lamp = this.built.lamp;
  }

  static create(spec: TrailerSpec, coM: number, halfLength: number, opts: { detail: number; shadows: boolean }) {
    return new TrailerView(spec, coM, halfLength, opts);
  }

  /** Follow the simulated trailer, interpolating like the car view does. */
  sync(sim: TrailerSim, alpha: number, prev: THREE.Vector3, prevQ: THREE.Quaternion) {
    const t = sim.translation(), q = sim.rotation();
    this.root.position.lerpVectors(prev, this.scratchV.set(t.x, t.y, t.z), alpha);
    this.root.quaternion.slerpQuaternions(prevQ, this.scratchQ.set(q.x, q.y, q.z, q.w), alpha);
  }

  setWheelSpin(angle: number) {
    for (const w of this.wheels) w.spin.rotation.x = angle;
  }

  setLights(on: boolean, braking: boolean) {
    this.lamp.emissiveIntensity = braking ? 1.8 : on ? 0.5 : 0.06;
  }
}
