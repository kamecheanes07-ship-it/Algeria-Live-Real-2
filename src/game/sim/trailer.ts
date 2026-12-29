// Towed trailers: real Algerian-market trailer classes with their own rigid body,
// axle suspension and tyres, hitched to the car with a ball-and-socket joint.
// Pure simulation (no rendering), so it runs in Node tests.
import type RAPIER from "@dimforge/rapier3d-compat";
import type { SurfaceId } from "@/lib/geo/types";
import { SURFACES, effectiveMu } from "./surfaces";
import type { VehicleEnv } from "./vehicle";
import type { VehicleSpec } from "./vehicleSpecs";

export type TrailerKind = "flatbed" | "box" | "caravan" | "boat" | "tipper" | "carTransporter" | "livestock";

export interface TrailerSpec {
  id: string;
  name: string;
  kind: TrailerKind;
  /** Cargo-box / deck length, m. Overall length adds the drawbar. */
  length: number;
  width: number;
  height: number;
  mass: number;       // empty mass, kg
  payload: number;    // maximum load, kg
  axles: 1 | 2;
  wheelRadius: number;
  track: number;
  /** Ball height above ground when standing level, m. */
  hitchHeight: number;
  colour: number;
  price: number;      // DZD, used by the dealership
  braked: boolean;
}

export const TRAILERS: TrailerSpec[] = [
  {
    id: "remorque", name: "Remorque bagagère 750 kg", kind: "flatbed", length: 2.6, width: 1.4, height: 0.42,
    mass: 240, payload: 510, axles: 1, wheelRadius: 0.258, track: 1.28, hitchHeight: 0.42,
    colour: 0xb9bcc0, price: 185_000, braked: false,
  },
  {
    id: "cargo", name: "Remorque fourgon 1300 kg", kind: "box", length: 3.1, width: 1.6, height: 1.75,
    mass: 460, payload: 840, axles: 1, wheelRadius: 0.29, track: 1.5, hitchHeight: 0.45,
    colour: 0xf2f2f0, price: 390_000, braked: true,
  },
  {
    id: "benne", name: "Remorque benne 3,5 t", kind: "tipper", length: 3.6, width: 1.9, height: 0.62,
    mass: 780, payload: 2720, axles: 2, wheelRadius: 0.316, track: 1.62, hitchHeight: 0.52,
    colour: 0x2f5f8a, price: 720_000, braked: true,
  },
  {
    id: "caravane", name: "Caravane 4 places", kind: "caravan", length: 4.4, width: 2.1, height: 2.45,
    mass: 960, payload: 260, axles: 1, wheelRadius: 0.29, track: 1.72, hitchHeight: 0.45,
    colour: 0xe8e2d0, price: 2_400_000, braked: true,
  },
  {
    id: "bateau", name: "Remorque porte-bateau", kind: "boat", length: 4.6, width: 1.8, height: 0.95,
    mass: 400, payload: 900, axles: 1, wheelRadius: 0.283, track: 1.58, hitchHeight: 0.4,
    colour: 0x8a9096, price: 320_000, braked: false,
  },
  {
    id: "betail", name: "Remorque bétaillère", kind: "livestock", length: 4.2, width: 1.95, height: 2.1,
    mass: 850, payload: 1500, axles: 2, wheelRadius: 0.303, track: 1.64, hitchHeight: 0.5,
    colour: 0xc9c4b8, price: 880_000, braked: true,
  },
  {
    id: "porte-voitures", name: "Porte-voitures 2 essieux", kind: "carTransporter", length: 4.9, width: 2.0, height: 0.4,
    mass: 700, payload: 2000, axles: 2, wheelRadius: 0.303, track: 1.7, hitchHeight: 0.52,
    colour: 0x3a3f45, price: 640_000, braked: true,
  },
];

export const trailerById = (id: string) => TRAILERS.find((t) => t.id === id) ?? TRAILERS[1];

export interface TrailerWheel {
  local: { x: number; y: number; z: number };
  comp: number; load: number; contact: boolean;
  spin: number; angle: number; surface: SurfaceId;
  slip: number; point: { x: number; y: number; z: number };
}

export class TrailerSim {
  readonly spec: TrailerSpec;
  readonly body: RAPIER.RigidBody;
  cargo = 0;                 // kg carried
  attached = false;
  angle = 0;                 // articulation angle vs the car, radians
  private joint: RAPIER.ImpulseJoint | null = null;
  private R: typeof RAPIER;
  private world: RAPIER.World;
  wheels: TrailerWheel[] = [];
  private k: number;
  private c: number;
  private restComp: number;
  private travel = 0.14;
  /** Centre of mass height above ground. */
  readonly coM: number;
  /** Ball position in trailer space. */
  private readonly ballLocal: { x: number; y: number; z: number };
  /** Half of the total frame length including the drawbar. */
  readonly halfLength: number;
  /** Jockey wheel under the coupler: keeps a parked trailer level and still. */
  private readonly jackLocal: { x: number; y: number; z: number };
  private readonly jackRestY: number;

  constructor(R: typeof RAPIER, world: RAPIER.World, spec: TrailerSpec, x: number, z: number, yaw: number) {
    this.R = R;
    this.world = world;
    this.spec = spec;
    this.coM = spec.kind === "caravan" || spec.kind === "box" || spec.kind === "livestock"
      ? spec.wheelRadius + spec.height * 0.45
      : spec.wheelRadius + 0.32;
    this.halfLength = spec.length / 2 + 0.42; // drawbar
    // Trailer space: +Z is forward, so the coupling sits at the front of the drawbar.
    this.ballLocal = { x: 0, y: spec.hitchHeight - this.coM, z: this.halfLength };
    // The jockey wheel stands under the coupler at ball height, so an unhitched
    // trailer rests level on its own axle + jockey instead of tipping forward.
    this.jackLocal = { x: 0, y: spec.hitchHeight - this.coM, z: this.halfLength - 0.06 };
    this.jackRestY = this.coM + this.jackLocal.y;
    const mass = spec.mass + this.cargo;
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(x, this.coM + 0.06, z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setLinearDamping(0.05)
      .setAngularDamping(spec.kind === "caravan" ? 1.6 : 1.1)
      .setCanSleep(false)
      .setCcdEnabled(true);
    this.body = world.createRigidBody(desc);
    const h = spec.height * 0.5 + 0.12;
    const collider = R.ColliderDesc.cuboid(spec.width / 2, h, this.halfLength)
      .setTranslation(0, spec.wheelRadius + 0.06 - this.coM + h, 0)
      .setFriction(0.4)
      .setRestitution(0.05)
      .setMass(mass);
    world.createCollider(collider, this.body);
    const axleCount = spec.axles === 2 ? 4 : 2;
    const axleZ = spec.axles === 2 ? [-this.halfLength * 0.45, -this.halfLength * 0.72] : [-this.halfLength * 0.55];
    const perWheelMass = mass / axleCount;
    this.k = perWheelMass * (2 * Math.PI * 2.4) ** 2; // stiff trailer springs
    this.c = 2 * 0.55 * Math.sqrt(this.k * perWheelMass);
    this.restComp = Math.min(this.travel * 0.6, (perWheelMass * 9.81) / this.k);
    const restLen = this.travel - this.restComp;
    for (const zAxle of axleZ)
      for (const side of [-1, 1]) {
        this.wheels.push({
          local: { x: side * spec.track / 2, y: spec.wheelRadius + restLen - this.coM, z: zAxle },
          comp: this.restComp, load: perWheelMass * 9.81, contact: true, spin: 0, angle: 0,
          surface: "asphalt", slip: 0, point: { x, y: 0, z },
        });
      }
  }

  /** Attach the coupling to the car if the ball is close enough. */
  attach(car: { body: RAPIER.RigidBody; spec: VehicleSpec }, maxDistance = 2.6): string | null {
    if (this.attached) return null;
    const q = car.body.rotation();
    const ball = this.ballWorld();
    const carBall = carBallWorld(car, this.spec.hitchHeight);
    const d = Math.hypot(carBall.x - ball.x, carBall.z - ball.z);
    if (d > maxDistance) return `Reverse closer to the coupling (${d.toFixed(1)} m away)`;
    // Snap the trailer behind the car: keep it level and aligned with the car's yaw.
    const yaw = Math.atan2(2 * (q.w * q.y), 1 - 2 * q.y * q.y);
    const rotated = rotateY(yaw, this.ballLocal);
    this.body.setTranslation({ x: carBall.x - rotated.x, y: carBall.y - rotated.y, z: carBall.z - rotated.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    const joint = this.R.JointData.spherical(ballLocalCar(car.spec, this.spec.hitchHeight), this.ballLocal);
    this.joint = this.world.createImpulseJoint(joint, car.body, this.body, true) as RAPIER.ImpulseJoint;
    // The trailer must never fight the car's body collider through the coupling.
    const j = this.joint as unknown as { setContactsEnabled?: (b: boolean) => void };
    j.setContactsEnabled?.(false);
    this.attached = true;
    return null;
  }

  detach() {
    if (this.joint) this.world.removeImpulseJoint(this.joint, true);
    this.joint = null;
    this.attached = false;
  }

  private ballWorld() {
    const p = this.body.translation(), q = this.body.rotation();
    return add(p, rotateQ(q, this.ballLocal));
  }

  /** Update articulation angle and run suspension/tyre forces for one fixed step. */
  step(dt: number, env: VehicleEnv, car: { body: RAPIER.RigidBody } | null, brake: number, handbrake: boolean) {
    const s = this.spec, body = this.body;
    const pos = body.translation(), q = body.rotation();
    const lin = body.linvel(), ang = body.angvel();
    const up = rotateQ(q, { x: 0, y: 1, z: 0 });
    const fwd = rotateQ(q, { x: 0, y: 0, z: 1 });
    if (car) {
      const cf = rotateQ(car.body.rotation(), { x: 0, y: 0, z: 1 });
      this.angle = Math.atan2(cf.x * fwd.z - cf.z * fwd.x, cf.x * fwd.x + cf.z * fwd.z);
    }
    const rayLen = this.travel + s.wheelRadius;
    const mass = s.mass + this.cargo;
    const states = this.wheels.map((w) => {
      const attach = add(pos, rotateQ(q, w.local));
      let comp = 0, t = rayLen;
      if (up.y > 0.3) {
        for (let i = 0; i < 2; i++) {
          const x = attach.x - up.x * t, z = attach.z - up.z * t;
          const gy = env.height(x, z);
          t = (attach.y - gy) / up.y;
        }
        comp = Math.max(0, Math.min(this.travel, rayLen - t));
      }
      return { attach, comp, compVel: (comp - w.comp) / dt, t };
    });
    this.wheels.forEach((w, i) => {
      const st = states[i];
      w.comp = st.comp;
      w.contact = st.comp > 0.001;
      let load = 0;
      if (w.contact) {
        load = this.k * st.comp + this.c * Math.max(-4, Math.min(4, st.compVel));
        load = Math.max(0, Math.min(load, mass * 9.81 * 1.4));
      }
      w.load = load;
    });
    this.wheels.forEach((w, i) => {
      const st = states[i];
      if (!w.contact || w.load <= 0) { w.slip *= 0.9; return; }
      const point = sub(st.attach, mul(up, st.t));
      w.point = point;
      w.surface = env.surface(point.x, point.z);
      const surf = SURFACES[w.surface];
      const mu = effectiveMu(w.surface, env.wetness, Math.hypot(lin.x, lin.z), 0) * 0.95;
      const vel = add(lin, cross(ang, sub(point, pos)));
      const vf = dot(vel, fwd), vs = dot(vel, cross(fwd, up));
      // Lateral grip: trailer tyres resist side slip hard (this is what stops sway).
      const lat = -Math.sign(vs) * Math.min(Math.abs(vs) * mass * 0.55 / Math.max(1, this.wheels.length), mu * w.load * 0.9);
      const long_ = -Math.sign(vf) * (surf.rr * w.load + (brake * (s.braked ? mass * 3.4 : mass * 0.6) + (handbrake ? mass * 2.2 : 0)) / Math.max(1, this.wheels.length));
      const lift = add(point, mul(up, 0.05));
      body.applyImpulseAtPoint(mul(cross(fwd, up), lat * dt), lift, true);
      body.applyImpulseAtPoint(mul(fwd, long_ * dt), lift, true);
      // Spring force.
      body.applyImpulseAtPoint(mul(up, w.load * dt), st.attach, true);
      const slipSpeed = Math.abs(vs) + Math.abs(vf) * (brake > 0.6 ? 0.2 : 0);
      w.slip += (Math.min(1, slipSpeed / 4) - w.slip) * Math.min(1, dt * 6);
      w.spin += (vf / s.wheelRadius) * dt;
      w.angle += (vf / s.wheelRadius) * dt;
    });
    if (!this.attached) {
      // Parked trailer: the jockey wheel carries the drawbar, and its tyre holds
      // the trailer still (no creep, no nose-dive around the axle).
      const jack = add(pos, rotateQ(q, this.jackLocal));
      const vJack = add(lin, cross(ang, sub(jack, pos)));
      const comp = Math.max(0, Math.min(0.35, this.jackRestY - jack.y));
      const kJ = (mass * 9.81) / 0.03;
      const cJ = 2 * 0.8 * Math.sqrt(kJ * mass);
      const load = Math.min(Math.max(0, kJ * comp - cJ * vJack.y), mass * 9.81);
      body.applyImpulseAtPoint({ x: 0, y: load * dt, z: 0 }, jack, true);
      // Parking friction at the jockey: kill slow horizontal motion, including
      // yaw creep, up to the tyre's grip.
      const vh = Math.hypot(vJack.x, vJack.z);
      if (vh > 0.002) {
        const hold = Math.min(vh * mass * 0.5, 0.75 * load) * dt;
        body.applyImpulseAtPoint({ x: (-vJack.x / vh) * hold, y: 0, z: (-vJack.z / vh) * hold }, jack, true);
      }
      if (brake < 0.05 && Math.abs(ang.y) < 0.05) {
        body.applyImpulse({ x: 0, y: 0, z: 0 }, true);
      }
    }
  }

  /** Total mass including cargo, kg. */
  get mass() { return this.spec.mass + this.cargo; }

  /** Tongue load the trailer puts on the tow ball, kg (about 7 % of mass). */
  get tongueLoad() { return Math.min(this.mass * 0.07, this.spec.payload * 0.1 + 20); }

  setCargo(kg: number) {
    this.cargo = Math.max(0, Math.min(this.spec.payload, kg));
    // The collider carries the empty mass; cargo is added on top.
    this.body.setAdditionalMass(this.cargo, true);
  }

  forward() { return rotateQ(this.body.rotation(), { x: 0, y: 0, z: 1 }); }
  translation() { return this.body.translation(); }
  rotation() { return this.body.rotation(); }
}

/** The tow ball sits at the rear of the car (‑Z is rear in vehicle space). */
function ballLocalCar(spec: VehicleSpec, hitchHeight: number) {
  return { x: 0, y: hitchHeight - spec.cgHeight, z: -spec.length / 2 + 0.02 };
}

function carBallWorld(car: { body: RAPIER.RigidBody; spec: VehicleSpec }, hitchHeight: number) {
  const p = car.body.translation(), q = car.body.rotation();
  return add(p, rotateQ(q, ballLocalCar(car.spec, hitchHeight)));
}

type V = { x: number; y: number; z: number };
const add = (a: V, b: V): V => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a: V, s: number): V => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const rotateQ = (q: { x: number; y: number; z: number; w: number }, v: V): V => {
  const t = mul(cross(q, v), 2);
  return add(add(v, mul(t, q.w)), cross(q, t));
};
const rotateY = (a: number, v: V): V => ({ x: v.x * Math.cos(a) + v.z * Math.sin(a), y: v.y, z: -v.x * Math.sin(a) + v.z * Math.cos(a) });
