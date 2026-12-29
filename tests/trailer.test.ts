// Towing tests: coupling, following, payload and reverse jack-knifing, all on Rapier.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { VehicleSim, type Controls, type VehicleEnv } from "../src/game/sim/vehicle";
import { vehicleById } from "../src/game/sim/vehicleSpecs";
import { TRAILERS, TrailerSim, trailerById } from "../src/game/sim/trailer";

const DT = 1 / 120;
const env: VehicleEnv = { height: () => 0, surface: () => "asphalt", wetness: 0, wind: { x: 0, z: 0 } };

before(async () => { await RAPIER.init(); });

function rig(carId = "hilux", trailerId = "cargo", gap = 0.6) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const car = new VehicleSim(RAPIER, world, vehicleById(carId), { x: 0, y: 0, z: 0 }, 0);
  const spec = trailerById(trailerId);
  const halfLength = spec.length / 2 + 0.42;
  // Park the trailer directly behind the car so the balls line up.
  const carBallZ = -car.spec.length / 2 + 0.02;
  const trailer = new TrailerSim(RAPIER, world, spec, 0, carBallZ - halfLength - gap, 0);
  const run = (seconds: number, c: Partial<Controls>, trailerBrake = 0) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      car.step(DT, { throttle: 0, brake: 0, steer: 0, handbrake: false, ...c }, env, { abs: true, tcs: true, automatic: true });
      trailer.step(DT, env, car, trailerBrake, false);
      world.step();
    }
  };
  run(1.2, {});
  return { world, car, trailer, spec, run };
}

test("coupling: the ball must be close, then the trailer follows", () => {
  const { car, trailer, run } = rig();
  const err = trailer.attach(car);
  assert.equal(err, null, String(err));
  assert.ok(trailer.attached);
  const z0 = trailer.translation().z;
  run(6, { throttle: 0.6 });
  const moved = trailer.translation().z - z0;
  assert.ok(moved > 8, "trailer travelled " + moved.toFixed(1) + " m forward");
  assert.ok(trailer.attached, "still coupled");
  assert.ok(trailer.forward().z > 0.85, "trailer points the same way as the car");
  assert.ok(Math.abs(trailer.angle) < 0.35, "articulation " + trailer.angle.toFixed(2));
  const p = trailer.translation();
  assert.ok(Math.abs(p.y - trailer.coM) < 0.25, `trailer rides at ${p.y.toFixed(2)} m (CoM ${trailer.coM.toFixed(2)})`);
});

test("a trailer parked far behind cannot be coupled", () => {
  const { car, trailer } = rig("sandero", "remorque", 6);
  const err = trailer.attach(car);
  assert.ok(err && /Reverse closer/.test(err), String(err));
  assert.ok(!trailer.attached);
});

test("an unhitched trailer stands level on its jockey wheel and never creeps", () => {
  const { trailer, run } = rig("hilux", "caravane", 1.2);
  const p0 = trailer.translation();
  run(10, {});
  const p = trailer.translation();
  const q = trailer.rotation();
  assert.ok(Math.abs(p.y - trailer.coM) < 0.2, `drawbar support holds it at ${p.y.toFixed(2)} m (CoM ${trailer.coM.toFixed(2)})`);
  assert.ok(Math.abs(q.x) < 0.05 && Math.abs(q.z) < 0.05, `stands level (pitch ${q.x.toFixed(3)}, roll ${q.z.toFixed(3)})`);
  const creep = Math.hypot(p.x - p0.x, p.z - p0.z);
  assert.ok(creep < 0.2, `parked trailer crept ${creep.toFixed(2)} m`);
});

test("payload adds mass and tongue load within the trailer's rating", () => {
  const { trailer, spec } = rig("hilux", "benne");
  const emptyTongue = trailer.tongueLoad;
  trailer.setCargo(spec.payload);
  assert.equal(trailer.mass, spec.mass + spec.payload);
  assert.ok(trailer.tongueLoad > emptyTongue);
  trailer.setCargo(spec.payload * 10);
  assert.equal(trailer.cargo, spec.payload, "cargo is clamped to the payload rating");
});

test("reversing a coupled trailer makes it jack-knife", () => {
  const { car, trailer, world, run } = rig("hilux", "cargo", 0.4);
  trailer.attach(car);
  // Drive forward, stop, then reverse with lock — the classic jack-knife.
  run(4, { throttle: 0.6 });
  run(3.5, { brake: 1 });
  let maxAngle = 0;
  for (let i = 0; i < 7 / DT; i++) {
    car.step(DT, { throttle: 0, brake: 0.7, steer: 0.2, handbrake: false }, env, { abs: true, tcs: true, automatic: true });
    trailer.step(DT, env, car, 0.7, false);
    world.step();
    maxAngle = Math.max(maxAngle, Math.abs(trailer.angle));
  }
  assert.ok(car.speed < -1, "car is reversing (" + car.speed.toFixed(1) + " m/s)");
  assert.ok(maxAngle > 0.25, "articulation reached " + maxAngle.toFixed(2) + " rad");
});

test("every trailer class is lighter than the heaviest tow rating and has a real payload", () => {
  const heaviest = Math.max(...TRAILERS.map((t) => t.mass + t.payload));
  assert.ok(heaviest <= 3500 * 1.0 + 1e-6, "heaviest combination " + heaviest);
  for (const t of TRAILERS) {
    assert.ok(t.payload > 0 && t.mass > 0);
    assert.ok(t.hitchHeight > 0.35 && t.hitchHeight < 0.65, t.id + " ball height");
  }
});
