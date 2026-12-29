// Repeatable vehicle tests running the production simulation on Rapier in Node.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { VehicleSim, type Controls, type VehicleEnv, type Assists } from "../src/game/sim/vehicle";
import { vehicleById, VEHICLES } from "../src/game/sim/vehicleSpecs";
import { SURFACES, effectiveMu } from "../src/game/sim/surfaces";
import { Weather } from "../src/game/sim/weather";
import { Terrain } from "../src/game/sim/terrain";
import type { Region, SurfaceId } from "../src/lib/geo/types";

const DT = 1 / 120;
const assists: Assists = { abs: true, tcs: true, automatic: true };
const results: [string, string][] = [];
const log = (k: string, v: string) => results.push([k, v]);

before(async () => { await RAPIER.init(); });
after(() => {
  fs.writeFileSync("tests/physics-results.json", JSON.stringify(Object.fromEntries(results), null, 2));
});

function flat(surface: SurfaceId = "asphalt", wetness = 0, wind = { x: 0, z: 0 }): VehicleEnv {
  return { height: () => 0, surface: () => surface, wetness, wind };
}
function setup(id: string, env = flat()) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const car = new VehicleSim(RAPIER, world, vehicleById(id), { x: 0, y: 0, z: 0 }, 0);
  const run = (seconds: number, c: Partial<Controls>, a = assists, each?: () => boolean | void) => {
    for (let i = 0; i < seconds / DT; i++) {
      car.step(DT, { throttle: 0, brake: 0, steer: 0, handbrake: false, ...c }, env, a);
      world.step();
      if (each?.() === false) return i * DT;
    }
    return seconds;
  };
  run(1.5, {});
  return { world, car, run };
}
function accelTime(id: string, target: number, env = flat(), a = assists) {
  const { run, car } = setup(id, env);
  return run(60, { throttle: 1 }, a, () => car.speed < target);
}
function brake(env: VehicleEnv, abs = true) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const car = new VehicleSim(RAPIER, world, vehicleById("logan"), { x: 0, y: 0, z: 0 }, 0);
  for (let i = 0; i < 4000 && car.speed < 27.8; i++) { car.step(DT, { throttle: i > 180 ? 1 : 0, brake: 0, steer: 0, handbrake: false }, flat(), assists); world.step(); }
  const z0 = car.body.translation().z;
  for (let i = 0; i < 3600 && car.speed > 0.5; i++) { car.step(DT, { throttle: 0, brake: 1, steer: 0, handbrake: false }, env, { abs, tcs: true, automatic: false }); world.step(); }
  return car.body.translation().z - z0;
}

test("vehicle settles level with all four wheels loaded to its weight", () => {
  for (const v of VEHICLES) {
    const { car } = setup(v.id);
    const load = car.wheels.reduce((a, w) => a + w.load, 0);
    assert.ok(car.wheels.every((w) => w.contact), v.id + " wheel contact");
    assert.ok(Math.abs(load - v.mass * 9.81) / (v.mass * 9.81) < 0.05, `${v.id} load ${load}`);
    assert.ok(car.up().y > 0.999, v.id + " level");
    assert.ok(Math.abs(car.speed) < 0.1, v.id + " stationary");
  }
  log("Static load", `${VEHICLES.length} vehicles: 4 wheels in contact, total load within 5 % of weight`);
});

test("acceleration 0-100 km/h is plausible and ordered by class", () => {
  const t = Object.fromEntries(VEHICLES.map((v) => [v.id, accelTime(v.id, 27.78)]));
  for (const [k, v] of Object.entries(t)) log(`0-100 km/h ${k}`, v.toFixed(1) + " s");
  // Real-world 0-100 km/h for these cars is roughly 10-18 s.
  assert.ok(t.sandero > 9 && t.sandero < 22, "sandero " + t.sandero);
  assert.ok(t.golf < t.sandero && t.sandero < t.logan, JSON.stringify(t));
});

test("braking: wet and loose surfaces need longer distances than dry asphalt", () => {
  const dry = brake(flat("asphalt", 0)), wet = brake(flat("asphalt", 1));
  const gravel = brake(flat("gravel", 0)), sand = brake(flat("sand", 0)), snow = brake(flat("snow", 0));
  Object.entries({ dry, wet, gravel, sand, snow }).forEach(([k, v]) => log(`100-0 km/h ${k}`, v.toFixed(1) + " m"));
  assert.ok(dry > 32 && dry < 55, "dry " + dry);
  assert.ok(wet > dry * 1.2 && wet < dry * 2, "wet " + wet);
  assert.ok(gravel > dry * 1.25 && snow > gravel * 1.5, `${gravel} ${snow}`);
});

test("wet is not binary: intermediate wetness gives intermediate grip", () => {
  const a = effectiveMu("asphalt", 0, 15, 0), b = effectiveMu("asphalt", 0.4, 15, 0), c = effectiveMu("asphalt", 1, 15, 0);
  assert.ok(a > b && b > c);
  assert.ok(effectiveMu("asphalt", 1, 35, 0.5) < effectiveMu("asphalt", 1, 15, 0.5), "hydroplaning at speed");
});

test("ABS keeps wheels turning; without it they lock", () => {
  for (const abs of [true, false]) {
    const { car, run } = setup("logan", flat("asphalt", 1));
    run(8, { throttle: 1 });
    let locked = 0, n = 0;
    run(1.5, { brake: 1 }, { ...assists, abs, automatic: false }, () => { n++; if (Math.abs(car.wheels[0].omega) < 1) locked++; });
    log(`front wheel locked fraction, ABS ${abs ? "on" : "off"}`, (locked / n).toFixed(2));
    if (abs) assert.ok(locked / n < 0.15); else assert.ok(locked / n > 0.6);
  }
});

function skidpad(id: string, surface: SurfaceId, wet: number) {
  const { car, run } = setup(id, flat(surface, wet));
  run(20, { throttle: 1 }, assists, () => car.speed < 16);
  // Lateral acceleration from the actual change of velocity, averaged over 0.25 s windows.
  let peak = 0, n = 0, prev = { ...car.body.linvel() };
  run(3.5, { steer: 1, throttle: 0.35 }, assists, () => {
    if (++n % 30) return;
    const v = car.body.linvel(), sp = Math.hypot(prev.x, prev.z) || 1;
    const ax = (v.x - prev.x) / 0.25, az = (v.z - prev.z) / 0.25;
    peak = Math.max(peak, Math.abs((ax * prev.z - az * prev.x) / sp));
    prev = { ...v };
  });
  return { g: peak / 9.81, up: car.up().y, yaw: car.body.angvel().y };
}

test("cornering: lateral g falls on wet and loose surfaces; steering sign is correct", () => {
  const dry = skidpad("logan", "asphalt", 0), wet = skidpad("logan", "asphalt", 1), dirt = skidpad("logan", "dirt", 0);
  log("lateral g dry / wet / dirt", [dry, wet, dirt].map((r) => r.g.toFixed(2)).join(" / "));
  assert.ok(dry.yaw < 0, "positive steer turns right (negative yaw)");
  assert.ok(dry.g > 0.55 && dry.g < 1.2, "dry " + dry.g);
  assert.ok(wet.g < dry.g * 0.92 && dirt.g < dry.g * 0.85);
  assert.ok(dry.up > 0.95, "no rollover");
});

test("drivetrains: on wet grass without TCS, AWD launches faster than RWD", () => {
  const env = flat("grass", 1), a = { abs: true, tcs: false, automatic: true };
  const awd = accelTime("duster", 10, env, a), rwd = accelTime("hilux", 10, env, a);
  log("wet grass 0-36 km/h AWD suv / RWD pickup", `${awd.toFixed(1)} s / ${rwd.toFixed(1)} s`);
  assert.ok(awd < rwd);
});

test("heavy SUV rolls more than the low sports sedan", () => {
  const roll = (id: string) => {
    const { car, run } = setup(id);
    run(20, { throttle: 1 }, assists, () => car.speed < 15);
    let m = 0;
    run(2.5, { steer: 0.8 }, assists, () => { m = Math.max(m, Math.acos(Math.min(1, car.up().y))); });
    return (m * 180) / Math.PI;
  };
  const suv = roll("duster"), sport = roll("golf");
  log("body roll SUV / sports sedan", `${suv.toFixed(1)}° / ${sport.toFixed(1)}°`);
  assert.ok(suv > sport);
});

test("crosswind pushes a tall van further than a calm day", () => {
  const drift = (w: number) => {
    const { car, run } = setup("kangoo", flat("asphalt", 0, { x: w, z: 0 }));
    run(14, { throttle: 0.8 });
    return car.body.translation().x;
  };
  const d = drift(18) - drift(0);
  log("van drift in 18 m/s crosswind over 14 s", d.toFixed(2) + " m");
  assert.ok(d > 0.3);
});

test("handbrake locks the rear wheels only", () => {
  const { car, run } = setup("logan");
  run(8, { throttle: 1 });
  run(0.5, { handbrake: true });
  assert.ok(Math.abs(car.wheels[2].omega) < 1 && Math.abs(car.wheels[0].omega) > 10);
});

test("reverse engages from standstill and moves backwards", () => {
  const { car, run } = setup("logan");
  run(4, { brake: 1 });
  assert.equal(car.gear, -1);
  assert.ok(car.speed < -1);
});

test("weather accumulates wetness gradually and dries", () => {
  const w = new Weather();
  w.set("heavyRain");
  for (let i = 0; i < 100; i++) w.step(0.1);
  const early = w.wetness;
  for (let i = 0; i < 1200; i++) w.step(0.1);
  assert.ok(early > 0 && early < w.wetness && w.wetness > 0.8);
  w.set("clear");
  for (let i = 0; i < 6000; i++) w.step(0.1);
  assert.ok(w.wetness < 0.2);
});

test("real Algiers region: road surfaces resolve and a car stays on the ground", () => {
  const region = JSON.parse(fs.readFileSync("public/data/regions/algiers.json", "utf8")) as Region;
  const t = new Terrain(region);
  const s = t.segs.find((s) => s.len > 30 && region.roads[s.r].c === "primary")!;
  assert.notEqual(t.surface((s.ax + s.bx) / 2, (s.az + s.bz) / 2), "water");
  const env: VehicleEnv = { height: (x, z) => t.height(x, z), surface: (x, z) => t.surface(x, z), wetness: 0, wind: { x: 0, z: 0 } };
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const yaw = Math.atan2(s.bx - s.ax, s.bz - s.az);
  const car = new VehicleSim(RAPIER, world, vehicleById("logan"), { x: s.ax, y: t.height(s.ax, s.az), z: s.az }, yaw);
  for (let i = 0; i < 600; i++) { car.step(DT, { throttle: i > 120 ? 0.3 : 0, brake: 0, steer: 0, handbrake: false }, env, assists); world.step(); }
  const p = car.body.translation();
  assert.ok(Math.abs(p.y - t.height(p.x, p.z) - car.spec.cgHeight) < 0.4, "ride height " + (p.y - t.height(p.x, p.z)));
  assert.ok(Object.keys(SURFACES).length >= 12);
});
