import assert from "node:assert/strict";
import test from "node:test";
import { MARK, isPainted, lanePaint, nearestSeg, stopBars } from "../src/game/render/roadPaint";
import { contactShade } from "../src/game/render/facade";
import type { Road } from "../src/lib/geo/types";

const road = (over: Partial<Road>): Road => ({
  c: "primary", n: "Test", pts: [], one: false, w: 10, s: "asphalt", ...over,
} as Road);

const LEN = 60;
/** A segment along +x, 60 m long. */
const seg = { ax: 0, az: 0, bx: LEN, bz: 0, len: LEN };

const along = (b: { ax: number; az: number; bx: number; bz: number }) => Math.hypot(b.bx - b.ax, b.bz - b.az);

test("a 4-lane arterial gets a solid double axis line, edges and lane dividers", () => {
  const bars = lanePaint(seg.ax, seg.az, seg.bx, seg.bz, road({ lanes: 4 }));
  const axis = bars.filter((b) => Math.abs(b.az) < 0.35 && Math.abs(b.bz) < 0.35);
  assert.equal(axis.length, 2, "two continuous lines down the middle");
  for (const b of axis) {
    assert.equal(b.w, MARK.double);
    assert.ok(Math.abs(along(b) - LEN) < 1e-6, "axis lines run the whole segment");
  }
  // They sit either side of the centre with a gap.
  const offsets = axis.map((b) => b.az).sort((a, c) => a - c);
  assert.ok(offsets[0] < -0.1 && offsets[1] > 0.1, `gap between the two lines: ${offsets}`);
  // Edge lines at ±(w/2 − 0.3).
  const edges = bars.filter((b) => Math.abs(Math.abs(b.az) - (10 / 2 - 0.3)) < 1e-6 && Math.abs(b.bz) === Math.abs(b.az));
  assert.equal(edges.length, 2, "one edge line each side");
  assert.equal(edges[0].w, MARK.edge);
  // Lane dividers exist somewhere between the axis and the edge.
  const dividers = bars.filter((b) => b.w === MARK.lane);
  assert.ok(dividers.length >= 4, `lane dividers: ${dividers.length}`);
});

test("a 2-lane primary road gets dashes, not a solid line", () => {
  const bars = lanePaint(seg.ax, seg.az, seg.bx, seg.bz, road({ lanes: 2 }));
  const centre = bars.filter((b) => b.w === MARK.centre);
  const expected = Math.floor((LEN - MARK.dash) / (MARK.dash + MARK.gap)) + 1;
  assert.ok(Math.abs(centre.length - expected) <= 1, `dashes ${centre.length}, expected ~${expected}`);
  for (const b of centre) {
    assert.ok(Math.abs(along(b) - MARK.dash) < 1e-6, "each dash is 4 m");
    assert.ok(Math.abs(b.az) < 1e-6 && Math.abs(b.bz) < 1e-6, "dashes sit on the centre line");
  }
  // The gaps are real: consecutive dashes do not touch.
  const starts = centre.map((b) => b.ax).sort((a, c) => a - c);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] > MARK.dash + MARK.gap - 1e-6);
});

test("one-way roads get lane dividers but no axis line", () => {
  const bars = lanePaint(seg.ax, seg.az, seg.bx, seg.bz, road({ lanes: 4, one: true }));
  // No solid line running the length of the road on the centreline.
  const solidCentre = bars.filter((b) => Math.abs(b.az) < 0.3 && Math.abs(b.bz) < 0.3 && Math.abs(along(b) - LEN) < 0.01);
  assert.equal(solidCentre.length, 0, "no axis line on a one-way street");
  // Four lanes across one carriageway: three bottom-to-top boundaries, evenly
  // spaced at 2.5 m for a 10 m road, all of them dashed (3 m), never solid.
  const dividers = bars.filter((b) => Math.abs(Math.abs(b.az) - 4.7) > 0.05);
  const offsets = [...new Set(dividers.map((b) => Math.round(b.az * 100) / 100))].sort((a, c) => a - c);
  assert.deepEqual(offsets, [-2.5, 0, 2.5], "4-lane one-way: lane boundaries every 2.5 m");
  for (const b of dividers) assert.ok(Math.abs(along(b) - 3) < 1e-6, "dividers are short dashes");
});

test("unpainted surfaces carry no paint at all", () => {
  for (const over of [{ c: "track" as const }, { c: "path" as const }, { s: "gravel" as const }, { s: "dirt" as const }, { round: true }]) {
    const r = road(over as Partial<Road>);
    assert.equal(isPainted(r), false, JSON.stringify(over));
    assert.equal(lanePaint(seg.ax, seg.az, seg.bx, seg.bz, r).length, 0, JSON.stringify(over));
  }
});

test("stop bars are perpendicular, full-carriageway and set back from the signal", () => {
  const bars = stopBars(30, 0, seg, 10);
  assert.equal(bars.length, 2, "one approach from each side");
  for (const b of bars) {
    // Perpendicular to the segment (which runs along +x): the bar runs along z.
    assert.ok(Math.abs(b.bx - b.ax) < 1e-6, "bar is perpendicular");
    assert.ok(Math.abs(along(b) - (10 / 2 - 0.4) * 2) < 1e-6, "spans the carriageway minus 0.4 m each side");
    assert.equal(b.w, MARK.stop);
    const cx = (b.ax + b.bx) / 2;
    assert.ok(Math.abs(Math.abs(cx - 30) - (30 - MARK.stopSetback)) < 1e-6 || Math.abs(cx - MARK.stopSetback) < 1e-6,
      `bar centre ${cx} is a setback away from the signal`);
  }
});

test("nearestSeg finds the closest road and refuses distant ones", () => {
  const segs = [
    { ax: 0, az: 0, bx: 40, bz: 0 },
    { ax: 0, az: 30, bx: 40, bz: 30 },
  ];
  const hit = nearestSeg(20, 2, segs, 14);
  assert.ok(hit && hit.dist === 2, `hit ${hit?.dist}`);
  assert.equal(nearestSeg(20, 20, segs, 5), null, "10 m away with a 5 m tolerance: no signal paint");
});

test("contact shading darkens the foot of a wall and fades out with height", () => {
  assert.equal(contactShade(0, 0), 0.82, "ground level is darkest");
  assert.ok(Math.abs(contactShade(3.5, 0) - 0.91) < 1e-9, "half way up the 7 m falloff");
  assert.equal(contactShade(7, 0), 1, "no darkening above 7 m");
  assert.equal(contactShade(20, 0), 1, "clamped");
  assert.ok(contactShade(1, 0) < contactShade(2, 0), "monotonic");
  // Buildings whose foot is below zero (slope) still shade from their own base.
  assert.equal(contactShade(-2, -2), 0.82);
});
