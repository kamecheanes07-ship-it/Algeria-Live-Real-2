// Raycast-wheel vehicle on a Rapier rigid body with a simplified combined-slip tyre model.
// Model space: +Z forward, +Y up, +X is the vehicle's LEFT.
import type RAPIER from "@dimforge/rapier3d-compat";
import type { SurfaceId } from "@/lib/geo/types";
import { SURFACES, effectiveMu } from "./surfaces";
import type { VehicleSpec } from "./vehicleSpecs";

export interface VehicleEnv {
  height(x: number, z: number): number;
  surface(x: number, z: number): SurfaceId;
  wetness: number;
  wind: { x: number; z: number };
}
export interface Controls { throttle: number; brake: number; steer: number; handbrake: boolean; shiftUp?: boolean; shiftDown?: boolean }
export interface Assists { abs: boolean; tcs: boolean; automatic: boolean }
export interface Condition { engine: number; suspension: number; tyreWear: number; body: number }

type V = { x: number; y: number; z: number };
const add = (a: V, b: V) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V, b: V) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a: V, s: number) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: V) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return mul(a, 1 / l); };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export function rotate(q: { x: number; y: number; z: number; w: number }, v: V): V {
  const t = mul(cross(q, v), 2);
  return add(add(v, mul(t, q.w)), cross(q, t));
}

export interface Wheel {
  local: V; front: boolean; left: boolean; driven: boolean;
  omega: number; angle: number; steer: number; comp: number; load: number;
  slipRatio: number; slipAngle: number; temp: number; contact: boolean;
  surface: SurfaceId; point: V; slide: number;
}

/** Tyre force shape: rises to 1 at sigma = 1, then falls to ~0.8 (sliding). */
export function tyreCurve(sigma: number) {
  return Math.sin(1.55 * Math.atan(1.64 * sigma));
}

export class VehicleSim {
  readonly spec: VehicleSpec;
  readonly body: RAPIER.RigidBody;
  wheels: Wheel[] = [];
  gear = 1;              // -1 reverse, 0 neutral, 1..n
  rpm: number;
  throttle = 0;
  steer = 0;
  speed = 0;             // signed forward speed, m/s
  absActive = false;
  tcsActive = false;
  fuel = 45;             // litres
  condition: Condition = { engine: 1, suspension: 1, tyreWear: 0, body: 1 };
  private shiftTimer = 0;
  private reverseHold = 0;
  private restComp: number;
  private travel = 0.22;
  private k: number;
  private c: number;
  readonly rideDrop: number; // distance from body origin (CoM) down to ground at rest

  constructor(R: typeof RAPIER, world: RAPIER.World, spec: VehicleSpec, pos: V, yaw: number) {
    this.spec = spec;
    this.rpm = spec.idleRpm;
    const m = spec.mass, L = spec.length, W = spec.width, H = 1.45;
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y + spec.cgHeight + 0.05, pos.z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setCcdEnabled(true)
      .setCanSleep(false)
      .setAdditionalMassProperties(
        m, { x: 0, y: 0, z: 0 },
        { x: (m / 12) * (H * H + L * L) * 0.9, y: (m / 12) * (W * W + L * L) * 0.95, z: (m / 12) * (W * W + H * H) },
        { x: 0, y: 0, z: 0, w: 1 },
      );
    this.body = world.createRigidBody(desc);
    const bottom = 0.34 - spec.cgHeight, top = H - spec.cgHeight;
    world.createCollider(
      R.ColliderDesc.roundCuboid(W / 2 - 0.1, (top - bottom) / 2 - 0.1, L / 2 - 0.1, 0.1)
        .setTranslation(0, (top + bottom) / 2, 0).setDensity(0).setFriction(0.3).setRestitution(0.1),
      this.body,
    );
    const omegaN = 2 * Math.PI * spec.springHz;
    this.k = (m / 4) * omegaN * omegaN;
    this.c = 2 * spec.damping * Math.sqrt(this.k * (m / 4));
    this.restComp = Math.min(this.travel * 0.7, (m * 9.81) / 4 / this.k);
    this.rideDrop = spec.cgHeight;
    // Attachment points: at rest the wheel centre sits at wheelRadius above ground.
    const restLen = this.travel - this.restComp;
    for (const front of [true, false])
      for (const left of [true, false]) {
        const driven = spec.drive === "AWD" || (spec.drive === "FWD") === front;
        this.wheels.push({
          local: { x: (left ? 1 : -1) * spec.track / 2, y: spec.wheelRadius + restLen - spec.cgHeight, z: (front ? 1 : -1) * spec.wheelbase / 2 },
          front, left, driven, omega: 0, angle: 0, steer: 0, comp: this.restComp, load: (m * 9.81) / 4,
          slipRatio: 0, slipAngle: 0, temp: 25, contact: false, surface: "asphalt", point: { x: 0, y: 0, z: 0 }, slide: 0,
        });
      }
  }

  engineTorque(rpm: number) {
    const s = this.spec;
    const x = (rpm - s.peakRpm) / (rpm < s.peakRpm ? s.peakRpm * 1.25 : (s.maxRpm - s.peakRpm) * 1.9);
    return s.peakTorque * Math.max(0.3, 1 - x * x) * (0.45 + 0.55 * this.condition.engine);
  }

  ratio(gear = this.gear) {
    if (gear === 0) return 0;
    return (gear < 0 ? -this.spec.reverse : this.spec.gears[gear - 1]) * this.spec.final;
  }

  forward(): V { return rotate(this.body.rotation(), { x: 0, y: 0, z: 1 }); }
  up(): V { return rotate(this.body.rotation(), { x: 0, y: 1, z: 0 }); }

  private shift(to: number) {
    if (to === this.gear || to < -1 || to > this.spec.gears.length) return;
    this.gear = to;
    this.shiftTimer = 0.22;
  }

  /** Apply forces for one fixed step. Call world.step() afterwards. */
  step(dt: number, input: Controls, env: VehicleEnv, assists: Assists) {
    const s = this.spec, body = this.body;
    const q = body.rotation(), pos = body.translation(), com = body.worldCom();
    const lin = body.linvel(), ang = body.angvel();
    const up = rotate(q, { x: 0, y: 1, z: 0 }), fwd = rotate(q, { x: 0, y: 0, z: 1 });
    this.speed = dot(lin, fwd);
    const absSpeed = Math.abs(this.speed);

    // --- pedals and automatic gearbox ---
    let throttle = clamp(input.throttle, 0, 1), brake = clamp(input.brake, 0, 1);
    if (assists.automatic) {
      this.reverseHold = absSpeed < 0.8 && ((this.gear > 0 && brake > 0.5 && throttle < 0.1) || (this.gear < 0 && throttle > 0.5 && brake < 0.1)) ? this.reverseHold + dt : 0;
      if (this.reverseHold > 0.35) { this.shift(this.gear > 0 ? -1 : 1); this.reverseHold = 0; }
      if (this.gear === 0) this.gear = 1;
      if (this.gear < 0) [throttle, brake] = [brake, throttle];
    } else {
      if (input.shiftUp) this.shift(this.gear + 1);
      if (input.shiftDown) this.shift(this.gear - 1);
    }
    if (this.fuel <= 0) throttle = 0;
    this.throttle += clamp(throttle - this.throttle, -dt * 8, dt * 4.5);

    // --- steering: speed-sensitive limit, rate limited, self-centring ---
    const limit = s.maxSteer / (1 + (absSpeed / 14) ** 2 * 0.9);
    const target = clamp(input.steer, -1, 1) * limit;
    const rate = Math.abs(target) < Math.abs(this.steer) || Math.sign(target) !== Math.sign(this.steer) ? 3.2 : 1.7;
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);

    // --- engine speed from driven wheels, with automatic clutch slip at low speed ---
    const driven = this.wheels.filter((w) => w.driven);
    const wheelW = driven.reduce((a, w) => a + w.omega, 0) / driven.length;
    const ratio = this.ratio();
    const coupled = Math.abs(wheelW * ratio) * (60 / (2 * Math.PI));
    const launch = s.idleRpm + this.throttle * (s.peakRpm * 0.55);
    const targetRpm = this.gear === 0 ? s.idleRpm + this.throttle * (s.maxRpm - s.idleRpm) : Math.max(coupled, this.gear === 1 || this.gear === -1 ? launch : s.idleRpm);
    this.rpm += (clamp(targetRpm, s.idleRpm, s.maxRpm + 200) - this.rpm) * Math.min(1, dt * 14);

    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (assists.automatic && this.gear > 0 && this.shiftTimer === 0) {
      const slipping = driven.some((w) => Math.abs(w.slipRatio) > 0.3);
      const upAt = s.maxRpm * (0.5 + 0.42 * this.throttle);
      if (!slipping && coupled > upAt && this.gear < s.gears.length) { this.shift(this.gear + 1); this.shiftTimer = 0.7; }
      else if (this.gear > 1 && coupled * (s.gears[this.gear - 2] / s.gears[this.gear - 1]) < upAt * (0.55 + 0.3 * this.throttle)) { this.shift(this.gear - 1); this.shiftTimer = 0.5; }
    }

    let engine = 0;
    if (this.gear !== 0 && this.shiftTimer < 0.25) {
      const cut = this.rpm >= s.maxRpm ? 0 : 1;
      engine = this.engineTorque(this.rpm) * this.throttle * cut;
      // Engine braking when off throttle, only while the clutch is effectively engaged.
      if (coupled > s.idleRpm * 1.1) engine -= s.peakTorque * 0.18 * (this.rpm / s.maxRpm) * (1 - this.throttle) * Math.sign(wheelW * ratio);
    }
    if (this.gear !== 0 && Math.abs(this.shiftTimer) > 0.1 && this.shiftTimer < 0.25) engine *= 0.4;
    const axleTorque = engine * ratio * 0.9;
    this.fuel = Math.max(0, this.fuel - dt * (0.00018 + this.throttle * this.rpm * 0.00000028 * (s.peakTorque / 150)));

    // --- suspension ---
    const rayLen = this.travel + s.wheelRadius;
    const states = this.wheels.map((w) => {
      const attach = add(pos, rotate(q, w.local));
      let comp = 0, groundY = 0, t = rayLen;
      if (up.y > 0.35) {
        // Two refinement passes so the ray meets sloped ground accurately.
        for (let i = 0; i < 2; i++) {
          const x = attach.x - up.x * t, z = attach.z - up.z * t;
          groundY = env.height(x, z);
          t = (attach.y - groundY) / up.y;
        }
        comp = clamp(rayLen - t, 0, this.travel + 0.08);
      }
      const compVel = (comp - w.comp) / dt;
      w.comp = comp;
      w.contact = comp > 0;
      return { attach, comp, compVel, t: Math.min(t, rayLen) };
    });

    let lockedLoad = 0;
    this.wheels.forEach((w, i) => {
      const st = states[i], other = states[i ^ 1];
      let load = 0;
      if (w.contact) {
        const damp = this.c * (0.4 + 0.6 * this.condition.suspension) * (st.compVel > 0 ? 0.8 : 1.2);
        load = this.k * st.comp + damp * clamp(st.compVel, -3, 3) + s.antiRoll * (st.comp - other.comp);
        if (st.comp > this.travel) load += (st.comp - this.travel) * this.k * 6;
        load = clamp(load, 0, s.mass * 9.81 * 1.6);
      }
      w.load = load;
      lockedLoad += load;
    });

    // --- tyres ---
    this.absActive = false;
    this.tcsActive = false;
    this.wheels.forEach((w, i) => {
      const st = states[i];
      w.steer = w.front ? -this.steer : 0;
      const point = sub(st.attach, mul(up, st.t));
      w.point = point;
      const r = s.wheelRadius;
      let drive = 0;
      if (w.driven) {
        const share = s.drive === "AWD" ? 0.25 : 0.5;
        drive = axleTorque * share;
        const mate = this.wheels[i ^ 1];
        drive -= clamp((w.omega - mate.omega) * s.diffLock, -600, 600);
      }
      if (assists.tcs && w.driven && Math.abs(w.slipRatio) > 0.18 && absSpeed > 0.5 && this.throttle > 0.2) { drive *= 0.35; this.tcsActive = true; }

      let brakeT = brake * s.brakeTorque * (w.front ? s.brakeBias : 1 - s.brakeBias) / 2;
      if (assists.abs && brake > 0.1 && absSpeed > 3 && w.slipRatio < -SURFACES[w.surface].peakSlip * 1.25) { brakeT *= 0.25; this.absActive = true; }
      if (input.handbrake && !w.front) brakeT += s.brakeTorque * 0.55;
      if (this.throttle < 0.05 && brake < 0.05 && absSpeed < 0.4) brakeT += 120; // parking creep hold

      const inertia = 1.1 * (r / 0.31) ** 2 + (w.driven && this.gear !== 0 ? 0.12 * ratio * ratio / driven.length : 0);
      let fx = 0, fy = 0, stiff = 0;
      let f: V = { x: 0, y: 0, z: 1 }, right: V = { x: -1, y: 0, z: 0 }, normal: V = { x: 0, y: 1, z: 0 };
      if (w.contact && w.load > 0) {
        const e = 0.4;
        normal = norm({ x: env.height(point.x - e, point.z) - env.height(point.x + e, point.z), y: 2 * e, z: env.height(point.x, point.z - e) - env.height(point.x, point.z + e) });
        // Potholes and bumps tilt the normal; blend with vertical so curbs don't launch the car.
        normal = norm({ x: normal.x * 0.6, y: normal.y * 0.6 + 0.4, z: normal.z * 0.6 });
        w.surface = env.surface(point.x, point.z);
        const surf = SURFACES[w.surface];
        const heading = rotate(q, { x: Math.sin(w.steer), y: 0, z: Math.cos(w.steer) });
        f = norm(sub(heading, mul(normal, dot(heading, normal))));
        right = cross(f, normal);
        const vel = add(lin, cross(ang, sub(point, com)));
        const vx = dot(vel, f), vy = dot(vel, right);
        const vref = Math.max(Math.abs(vx), 3);
        const kappa = clamp((w.omega * r - vx) / vref, -1.5, 1.5);
        const alpha = Math.atan2(vy, vref);
        const relax = Math.min(1, dt * Math.max(12, absSpeed / 0.35));
        w.slipRatio += (kappa - w.slipRatio) * relax;
        w.slipAngle += (alpha - w.slipAngle) * relax;
        const sx = w.slipRatio / surf.peakSlip, sy = w.slipAngle / surf.peakAngle;
        const sigma = Math.hypot(sx, sy);
        const wheelSpeed = absSpeed;
        const loadSens = 1 - 0.07 * clamp(w.load / (s.mass * 2.45) - 1, -0.6, 1.5);
        const tempF = 1 - clamp(((w.temp - 70) / 200) ** 2, 0, 0.12);
        const mu = effectiveMu(w.surface, env.wetness, wheelSpeed, this.condition.tyreWear) * s.gripFactor * loadSens * tempF;
        const total = sigma > 1e-4 ? mu * w.load * tyreCurve(sigma) : 0;
        if (sigma > 1e-4) {
          fx = total * (sx / sigma);
          fy = -total * (sy / sigma);
        }
        // Never push harder than needed to cancel lateral motion this step (low-speed stability).
        const maxFy = (Math.abs(vy) * s.mass) / 4 / dt * 0.6;
        fy = clamp(fy, -maxFy, maxFy);
        stiff = sigma < 1 ? (mu * w.load * 2.4) / surf.peakSlip : 0;
        w.slide = Math.max(0, sigma - 1.1) * Math.min(1, Math.hypot(w.omega * r - vx, vy) / 3);

        // Tyre temperature and wear from sliding power.
        const slipPower = Math.abs(fx * (w.omega * r - vx)) + Math.abs(fy * vy);
        w.temp += (slipPower * 0.00004 - (w.temp - 22) * 0.02 * (1 + env.wetness * 2 + absSpeed / 40)) * dt;
        this.condition.tyreWear = Math.min(1, this.condition.tyreWear + slipPower * dt * 2e-9);

        const rr = surf.rr * w.load * clamp(vx / 0.5, -1, 1);
        const jSusp = mul(normal, w.load * dt);
        body.applyImpulseAtPoint(jSusp, sub(st.attach, mul(up, st.t * 0.5)), true);
        // Lateral force is applied part-way up towards the CoM (roll-centre approximation).
        const lift = add(point, mul(up, s.cgHeight * 0.35));
        body.applyImpulseAtPoint(mul(f, (fx - rr) * dt), lift, true);
        body.applyImpulseAtPoint(mul(right, fy * dt), lift, true);
      } else {
        w.slide = 0; w.slipRatio *= 0.9; w.slipAngle *= 0.9;
      }

      // --- wheel rotational dynamics (semi-implicit against tyre stiffness) ---
      const vxNow = w.contact ? dot(add(lin, cross(ang, sub(point, com))), f) : w.omega * r;
      const implicit = w.contact ? (dt * r * r * stiff) / Math.max(Math.abs(vxNow), 3) : 0;
      w.omega += (dt * (drive - fx * r)) / (inertia + implicit);
      const dBrake = (brakeT * dt) / inertia;
      w.omega = Math.abs(w.omega) <= dBrake ? 0 : w.omega - Math.sign(w.omega) * dBrake;
      // A free rolling wheel settles onto ground speed.
      if (w.contact && !w.driven && brakeT === 0) w.omega += (vxNow / r - w.omega) * Math.min(1, dt * 30);
      w.angle += w.omega * dt;
    });

    // --- aerodynamics (relative to wind) ---
    const rel = { x: lin.x - env.wind.x, y: lin.y, z: lin.z - env.wind.z };
    const relF = dot(rel, fwd), relS = sub(rel, mul(fwd, relF));
    body.applyImpulse(mul(fwd, -0.6 * s.cd * s.area * relF * Math.abs(relF) * dt), true);
    const side = Math.hypot(relS.x, relS.z);
    body.applyImpulse(mul({ x: relS.x, y: 0, z: relS.z }, -0.6 * 0.9 * s.area * 1.7 * side * dt), true);

    // Water drag when driven into the sea.
    if (this.wheels.some((w) => w.contact && w.surface === "water")) body.applyImpulse(mul(lin, -s.mass * dt * 1.2), true);
  }

  /** Put the car back on its wheels. */
  reset(env: VehicleEnv, x?: number, z?: number, yaw?: number) {
    const p = this.body.translation(), f = this.forward();
    const nx = x ?? p.x, nz = z ?? p.z, a = yaw ?? Math.atan2(f.x, f.z);
    this.body.setTranslation({ x: nx, y: env.height(nx, nz) + this.spec.cgHeight + 0.2, z: nz }, true);
    this.body.setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.gear = 1;
    for (const w of this.wheels) { w.omega = 0; w.comp = this.restComp; w.slipAngle = 0; w.slipRatio = 0; }
  }
}
