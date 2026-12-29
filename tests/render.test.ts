// Procedural body checks: every real car and trailer builds valid geometry at
// the real dimensions, with wheels where the physics puts them.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildTrailer, buildVehicle } from "../src/game/render/vehicleModel";
import { VEHICLES, vehicleById } from "../src/game/sim/vehicleSpecs";
import { TRAILERS, TrailerSim } from "../src/game/sim/trailer";

before(async () => { await RAPIER.init(); });

function finiteGeometry(root: THREE.Object3D) {
  let bad = 0, tris = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute("position");
    tris += (m.geometry.index?.count ?? pos.count) / 3;
    for (let i = 0; i < pos.count; i++) if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) bad++;
  });
  return { bad, tris };
}

test("every real car builds a body at its published dimensions", () => {
  for (const spec of VEHICLES) {
    const built = buildVehicle(spec, 0xffffff, { detail: 1, shadows: false });
    const { bad } = finiteGeometry(built.root);
    assert.equal(bad, 0, spec.id + " has invalid vertices");
    const box = new THREE.Box3().setFromObject(built.root);
    const size = box.getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.x - spec.width) < 0.4, `${spec.id} width ${size.x.toFixed(2)} vs ${spec.width}`);
    assert.ok(size.z > spec.length * 0.85 && size.z < spec.length * 1.15, `${spec.id} length ${size.z.toFixed(2)} vs ${spec.length}`);
    // Includes the roof antenna; the roof line itself is cgHeight + style roof.
    assert.ok(size.y > 1.2 && size.y < spec.cgHeight + 2.6, `${spec.id} height ${size.y.toFixed(2)}`);
    assert.equal(built.wheels.length, 4, spec.id + " wheel count");
    const front = built.wheels.find((w) => w.front && w.left)!;
    assert.ok(Math.abs(front.holder.position.z - spec.wheelbase / 2) < 0.01, spec.id + " front axle");
    assert.ok(Math.abs(front.holder.position.x - spec.track / 2) < 0.01, spec.id + " track");
    assert.ok(Math.abs(front.holder.position.y - (spec.wheelRadius - spec.cgHeight)) < 0.02, spec.id + " wheel height");
    assert.ok(built.lamps.length >= 2 && built.paint.length >= 1);
  }
});

test("legacy save ids still resolve to a real car", () => {
  assert.equal(vehicleById("citadine").id, "sandero");
  assert.equal(vehicleById("pickup").id, "hilux");
  assert.equal(vehicleById("nonsense").id, "sandero");
});

test("every trailer builds a body with the right axle count", () => {
  for (const spec of TRAILERS) {
    const sim = new TrailerSim(RAPIER, new RAPIER.World({ x: 0, y: -9.81, z: 0 }), spec, 0, 0, 0);
    const built = buildTrailer(spec, sim.coM, sim.halfLength, { detail: 1, shadows: false });
    const { bad } = finiteGeometry(built.root);
    assert.equal(bad, 0, spec.id + " has invalid vertices");
    assert.equal(built.wheels.length, spec.axles === 2 ? 4 : 2, spec.id + " wheels");
    const box = new THREE.Box3().setFromObject(built.root);
    assert.ok(box.getSize(new THREE.Vector3()).z > spec.length * 0.85, spec.id + " length");
  }
});
