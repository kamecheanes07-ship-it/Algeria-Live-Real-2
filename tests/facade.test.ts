// Facade geometry rules: a wall must be built floor by floor with recessed
// windows, sills, a cornice and a parapet above the roof — not a flat box.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { emitFacade, type FacadeSink, type FacadeStyle } from "../src/game/render/facade";

const mat = (name: string) => new THREE.MeshStandardMaterial({ name });

const style: FacadeStyle = {
  plaster: mat("plaster"),
  windows: [mat("windowA"), mat("windowB")],
  shop: mat("shop"),
  trim: mat("trim"),
  plinth: mat("plinth"),
  door: mat("door"),
};

interface Panel { mat: string; y0: number; y1: number; depth: number; u0: number; u1: number }
function recorder() {
  const panels: Panel[] = [], caps: { mat: string; y: number }[] = [], balconies: THREE.Matrix4[] = [];
  const awnings: THREE.Matrix4[] = [], signs: THREE.Matrix4[] = [];
  const sink: FacadeSink = {
    panel: (m, ax, az, _bx, _bz, y0, y1, u0, u1) => panels.push({ mat: (m as THREE.Material).name, y0, y1, depth: az, u0, u1 }),
    cap: (m, _pts, y) => caps.push({ mat: (m as THREE.Material).name, y }),
    balcony: (mm) => balconies.push(mm),
    awning: (mm) => awnings.push(mm),
    sign: (mm) => signs.push(mm),
  };
  return { sink, panels, caps, balconies, awnings, signs };
}

/** A 14 m wall on z = 0, facing +z, from 0 to 12 m tall. */
const wall = (over: Partial<Parameters<typeof emitFacade>[1]> = {}) => ({
  ax: 0, az: 0, bx: 14, bz: 0, outX: 0, outZ: 1,
  yBase: 0, yTop: 12, flip: false, seed: 4, shop: false, street: true, ...over,
});

test("a facade is built floor by floor, with recessed windows between proud bands", () => {
  const r = recorder();
  emitFacade(r.sink, wall(), style, { balconies: true, roofs: true });
  const windows = r.panels.filter((p) => p.mat.startsWith("window"));
  assert.ok(windows.length >= 3, `expected several window strips, got ${windows.length}`);
  // Windows are recessed behind the wall plane, spandrels stand proud of it.
  for (const w of windows) assert.ok(w.depth < -0.1, `window strip at depth ${w.depth.toFixed(2)} m is not recessed`);
  const plaster = r.panels.filter((p) => p.mat === "plaster");
  assert.ok(plaster.length >= windows.length, "each window should sit between two plaster bands");
  for (const p of plaster) if (p.y1 < 11.5) assert.ok(p.depth >= 0, "plaster band must be flush or proud");
  // Sills stick out under every window.
  assert.ok(r.panels.filter((p) => p.mat === "trim" && p.depth > 0.05).length >= windows.length, "missing sills");
  // Upper floors tile the wall with no gaps and no overlaps (the ground floor
  // may layer a plinth and a doorway on purpose).
  const yGF = Math.min(...r.panels.filter((p) => p.mat.startsWith("window")).map((p) => p.y0)) - 3;
  const upper = r.panels
    .filter((p) => p.y0 >= yGF && p.y1 <= 11.5 && p.mat !== "trim" && p.mat !== "door" && p.y1 - p.y0 > 0.12)
    .sort((a, b) => a.y0 - b.y0);
  for (let i = 1; i < upper.length; i++) {
    const gap = upper[i].y0 - upper[i - 1].y1;
    assert.ok(Math.abs(gap) < 0.05, `bands do not meet at y=${upper[i].y0.toFixed(2)} (gap ${gap.toFixed(2)} m)`);
  }
});

test("the roof is capped by a parapet above the top floor, not a bare box", () => {
  const r = recorder();
  emitFacade(r.sink, wall(), style, { balconies: true, roofs: true });
  const top = Math.max(...r.panels.map((p) => p.y1));
  assert.ok(top > 12.5, `parapet only reaches ${top.toFixed(2)} m above a 12 m wall`);
  assert.ok(r.caps.length >= 1, "no parapet cap");
  assert.ok(r.caps[0].y > 12.5, "cap below the parapet top");
  // The cornice is the last band below the roof line.
  assert.ok(r.panels.some((p) => p.mat === "trim" && p.y0 > 11.5 && p.y0 < 12), "no cornice under the roof");
});

test("a street-facing wall gets 3D balconies, a courtyard wall does not", () => {
  const street = recorder();
  emitFacade(street.sink, wall({ seed: 8 }), style, { balconies: true, roofs: true });
  assert.ok(street.balconies.length >= 1, "no balcony on a street wall");
  const p = new THREE.Vector3();
  street.balconies[0].decompose(p, new THREE.Quaternion(), new THREE.Vector3());
  assert.ok(p.z > 0 && p.z < 0.3, `balcony should hang off the wall (+z), got ${p.z.toFixed(2)}`);
  assert.ok(p.y > 2, "balcony on the ground floor");

  const court = recorder();
  emitFacade(court.sink, wall({ seed: 8, street: false }), style, { balconies: true, roofs: true });
  assert.equal(court.balconies.length, 0, "courtyard walls must not grow balconies");
});

test("a shop gets glass, a sign band, an awning and a signboard", () => {
  const r = recorder();
  emitFacade(r.sink, wall({ shop: true }), style, { balconies: true, roofs: true });
  assert.ok(r.panels.some((p) => p.mat === "shop"), "no shopfront");
  assert.equal(r.awnings.length, 1, "one awning per shopfront");
  assert.equal(r.signs.length, 1, "one signboard per shopfront");
  // The ground floor of a house instead has a recessed doorway.
  const house = recorder();
  emitFacade(house.sink, wall(), style, { balconies: true, roofs: true });
  assert.ok(house.panels.some((p) => p.mat === "door"), "no doorway");
  assert.equal(house.awnings.length, 0, "a house should not have a shop awning");
});

test("UVs are physically scaled: one window bay every ~3.2 m", () => {
  const r = recorder();
  emitFacade(r.sink, wall(), style, { balconies: true, roofs: true });
  const win = r.panels.find((p) => p.mat.startsWith("window"))!;
  const bays = win.u1 - win.u0;
  assert.ok(Math.abs(bays - 14 / 3.2) < 0.01, `expected ${(14 / 3.2).toFixed(2)} bays, got ${bays.toFixed(2)}`);
});
