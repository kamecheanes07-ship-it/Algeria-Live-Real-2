// Procedural body checks: every real car and trailer builds valid geometry at
// the real dimensions, with wheels where the physics puts them.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildTrailer, buildVehicle } from "../src/game/render/vehicleModel";
import { VEHICLES, vehicleById } from "../src/game/sim/vehicleSpecs";
import { TRAILERS, TrailerSim } from "../src/game/sim/trailer";
import { bakedProp, createProp } from "../src/game/render/props";
import fs from "node:fs";
import path from "node:path";
import { Terrain } from "../src/game/sim/terrain";
import { WorldRender } from "../src/game/render/world";
import { PRESETS } from "../src/game/settings";
import { Interior, placeVenues } from "../src/game/gameplay/venues";
import type { Region } from "../src/lib/geo/types";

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

const PROPS = ["street_lamp", "aircon", "table_set", "chair", "sofa", "shelves", "tv", "register", "football"];

test("every procedural prop builds and bakes without touching read-only transforms", () => {
  // Regression: Object.assign(mesh, { position }) throws
  // "Cannot assign to read only property 'position' of object '#<Mesh>'"
  // and used to break street lamps, A/C units and café tables in the world.
  for (const name of PROPS) {
    const group = createProp(name);
    const meshes = group.children.filter((c) => (c as THREE.Mesh).isMesh);
    assert.ok(meshes.length > 0, name + " has no meshes");
    const baked = bakedProp(name);
    assert.equal(baked.length, meshes.length, name + " baked mesh count");
    for (const { geo } of baked) {
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      assert.ok(Number.isFinite(bb.min.x) && Number.isFinite(bb.max.y), name + " has invalid bounds");
      assert.ok(bb.max.y - bb.min.y > 0.01, name + " baked flat geometry");
    }
  }
});

test("no source assigns three's read-only position/rotation/scale properties", () => {
  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  const bad: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.tsx?$/.test(entry.name)) {
        const src = strip(fs.readFileSync(file, "utf8"));
        if (/Object\.assign\([^;]*?\{\s*(position|rotation|scale|quaternion)\s*:/.test(src)) bad.push(file + " (bulk assign)");
        if (/\.(position|rotation|quaternion)\s*=\s*[^=]/.test(src)) bad.push(file + " (direct assignment)");
      }
    }
  };
  walk("src");
  assert.deepEqual(bad, [], "files that would throw on three's read-only transforms");
});

test("real regions build and stream chunks headlessly: props, facades, water, lamps", async () => {
  // This is the test that catches the browser-only crashes: Object.assign on
  // three's read-only transforms (street lamps, A/C units, café tables) and a
  // missing water normal map when the optional asset pack is absent.
  for (const file of ["algiers", "oran", "ghardaia"]) {
    const region = JSON.parse(fs.readFileSync(`public/data/regions/${file}.json`, "utf8")) as Region;
    const terrain = new Terrain(region);
    const world = new WorldRender(region, terrain, PRESETS.medium);
    await world.load();
    for (let i = 0; i < 4; i++) world.update(i * 40, -i * 60, i * 0.5, 1, 6);
    assert.ok(world.loadedChunks > 0, file + ": no chunks were built");
    world.destroy();
    assert.equal(world.loadedChunks, 0, file + ": chunks were not disposed");
  }
});

test("shop interiors furnish every venue type without throwing", async () => {
  const region = JSON.parse(fs.readFileSync("public/data/regions/algiers.json", "utf8")) as Region;
  const terrain = new Terrain(region);
  const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const scene = new THREE.Scene();
  const venues = placeVenues(terrain, { x: 0, z: 0 });
  assert.ok(venues.length > 0, "no venues were placed");
  const seen = new Set<string>();
  for (const v of venues) {
    if (seen.has(v.type)) continue;
    seen.add(v.type);
    const interior = new Interior(RAPIER, physics, scene, v);
    await interior.furnish([{ home: v.key, item: "sofa", x: 0, z: 0, rot: 0 }]);
    assert.ok(interior.half.x > 1 && interior.half.z > 1, v.type + " has a degenerate floor");
    interior.destroy();
  }
});

test("a real chunk gets balconies, awnings and signs, and every tinted vertex has colour", async () => {
  const region = JSON.parse(fs.readFileSync("public/data/regions/algiers.json", "utf8")) as Region;
  const world = new WorldRender(region, new Terrain(region), PRESETS.medium);
  await world.load();
  const chunk = (world as unknown as { buildChunk: (k: string) => THREE.Group }).buildChunk("0,0");
  let instancedCount = 0;
  chunk.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const colors = m.geometry.getAttribute("color");
    const pos = m.geometry.getAttribute("position");
    if (colors) assert.equal(colors.count, pos.count, "vertex colours do not match positions");
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat.vertexColors && !colors) assert.fail(`material ${mat.name || mat.type} needs vertex colours but the geometry has none`);
    if ((m as THREE.InstancedMesh).isInstancedMesh) instancedCount++;
  });
  assert.ok(instancedCount >= 4, `expected instanced detail (balconies, awnings, signs), got ${instancedCount}`);
  world.destroy();
});

test("preset recommendation errs low on weak GPUs and never returns custom", async () => {
  const { recommendPreset } = await import("../src/game/settings");
  const g = globalThis as unknown as Record<string, unknown>;
  const setGlobal = (name: string, value: unknown) => Object.defineProperty(g, name, { value, configurable: true, writable: true });
  const hadNav = "navigator" in g, hadDoc = "document" in g;
  const beforeNav = g.navigator, beforeDoc = g.document;
  const detect = (renderer: string, cores: number) => {
    setGlobal("document", {
      createElement: () => ({
        getContext: () => ({
          getExtension: (name: string) =>
            name === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: 1 } : name === "WEBGL_lose_context" ? { loseContext() {} } : null,
          getParameter: () => renderer,
        }),
      }),
    });
    setGlobal("navigator", { hardwareConcurrency: cores });
    return recommendPreset();
  };
  try {
    assert.equal(detect("GeForce GT 610/PCIe/SSE2", 4), "veryLow", "the directive's target GPU gets the lowest preset");
    assert.equal(detect("ANGLE (NVIDIA GeForce RTX 4070)", 16), "high");
    assert.equal(detect("Mesa/X.org llvmpipe (LLVM 15.0.7, 256 bits)", 8), "veryLow", "software rendering must not get a heavy preset");
    assert.equal(detect("Something Unknown", 2), "veryLow");
    assert.equal(detect("Something Unknown", 16), "medium");
  } finally {
    if (hadNav) setGlobal("navigator", beforeNav); else delete g.navigator;
    if (hadDoc) setGlobal("document", beforeDoc); else delete g.document;
  }
});
