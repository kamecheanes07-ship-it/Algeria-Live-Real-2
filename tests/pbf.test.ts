import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { assembleRegion } from "../src/lib/geo/build";
import { bboxAround, readPbf, readPlaces } from "../src/lib/geo/pbf";
import { encodePbf, type FixNode, type FixWay } from "./pbfFixture";

const LAT = 35.5559, LON = 6.1741; // Batna, Algeria

/** A synthetic extract: one street, three buildings (one with a sourced height, one without, one far away). */
function fixture(): { file: string; cleanup: () => void } {
  const nodes: FixNode[] = [];
  const ways: FixWay[] = [];
  let id = 100;
  const node = (dLat: number, dLon: number, tags?: Record<string, string>) => {
    nodes.push({ id: id++, lat: LAT + dLat, lon: LON + dLon, tags });
    return id - 1;
  };
  const square = (dLat: number, dLon: number, size = 0.0012) => {
    const a = node(dLat, dLon), b = node(dLat, dLon + size), c = node(dLat + size, dLon + size), d = node(dLat + size, dLon);
    return [a, b, c, d, a];
  };

  const street = [node(0, 0), node(0, 0.0027), node(0.0027, 0.0027), node(0.0027, 0)];
  ways.push({ id: 1, refs: [...street, street[0]], tags: { highway: "residential", name: "Rue des Tanneurs", lanes: "2" } });

  ways.push({ id: 2, refs: square(0.0004, 0.0004), tags: { building: "yes", "building:levels": "4" } });
  ways.push({ id: 3, refs: square(0.0016, 0.0016), tags: { building: "apartments", name: "Immeuble Test" } });

  // Same tags, but 50 km away: must be clipped, not rendered in the wrong place.
  const far = [node(0.45, 0.45), node(0.45, 0.4503), node(0.4503, 0.4503), node(0.4503, 0.45)];
  ways.push({ id: 4, refs: [...far, far[0]], tags: { building: "yes" } });

  nodes.push({ id: 900, lat: LAT, lon: LON, tags: { place: "city", name: "Batna", population: "290645", "name:fr": "Batna" } });
  nodes.push({ id: 901, lat: LAT + 0.01, lon: LON + 0.01, tags: { place: "village", name: "Tazoult" } });
  nodes.push({ id: 902, lat: LAT + 0.0006, lon: LON + 0.0006, tags: { highway: "traffic_signals" } });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aow-pbf-"));
  const file = path.join(dir, "test.osm.pbf");
  fs.writeFileSync(file, encodePbf(nodes, ways));
  return { file, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("PBF reader clips an extract to the requested box", async () => {
  const { file, cleanup } = fixture();
  try {
    const { els, stats } = await readPbf(file, { bbox: bboxAround(LAT, LON, 400) });
    assert.equal(stats.nodesSeen, 19, "every node in the file is visited");
    assert.equal(stats.nodesKept, 14, "only the nodes inside the 400 m box are cached");
    assert.equal(stats.waysKept, 3, "street + 2 nearby buildings");
    assert.equal(stats.droppedWays, 1, "the building 50 km away is clipped away");
    assert.equal(els.filter((e) => e.type === "way").length, 3);
    assert.ok(els.some((e) => e.tags?.highway === "traffic_signals"), "untagged-geometry nodes survive as point features");
  } finally { cleanup(); }
});

test("PBF reader keeps ways whole so long streets are not truncated mid-segment", async () => {
  const { file, cleanup } = fixture();
  try {
    const { els } = await readPbf(file, { bbox: bboxAround(LAT, LON, 400) });
    const street = els.find((e) => e.tags?.name === "Rue des Tanneurs");
    assert.ok(street?.geometry?.length === 5, "closing node retained");
  } finally { cleanup(); }
});

test("settlement index comes out of the PBF with names and populations", async () => {
  const { file, cleanup } = fixture();
  try {
    const places = await readPlaces(file);
    assert.equal(places.length, 2);
    assert.equal(places[0].n, "Batna");
    assert.equal(places[0].pop, 290645);
    assert.equal(places[0].place, "city");
    assert.equal(places[1].n, "Tazoult");
    assert.ok(Math.abs(places[0].lat - LAT) < 1e-5 && Math.abs(places[0].lon - LON) < 1e-5);
  } finally { cleanup(); }
});

test("imported OSM geometry assembles into a playable region with sourced heights", async () => {
  const { file, cleanup } = fixture();
  try {
    const { els } = await readPbf(file, { bbox: bboxAround(LAT, LON, 400) });
    const region = assembleRegion(
      els,
      { id: "batna-test", name: "Batna", lat: LAT, lon: LON, half: 400, climate: "inland" },
      { n: 3, step: 400, base: 0, h: new Array(9).fill(0) },
    );
    assert.equal(region.roads.length, 1);
    assert.equal(region.roads[0].n, "Rue des Tanneurs");
    assert.equal(region.roads[0].c, "residential");
    assert.equal(region.buildings.length, 2);
    const levels = region.buildings.find((b) => b.k === "yes");
    assert.ok(levels && levels.hEst === false, "building:levels is real data, not an estimate");
    assert.ok(Math.abs((levels?.h ?? 0) - 12.4) < 0.01, "4 levels × 3.1 m");
    const untagged = region.buildings.find((b) => b.k === "apartments");
    assert.ok(untagged && untagged.hEst === true, "missing height is flagged as an estimate");
    assert.equal(region.attribution.includes("OpenStreetMap"), true);
    assert.ok(region.buildings.every((b) => b.p.every((v) => Math.abs(v) <= 400)), "no geometry outside the region");
  } finally { cleanup(); }
});

test("bboxAround matches the game's metres convention", () => {
  const b = bboxAround(LAT, LON, 1000);
  const degLat = b[3] - b[1];
  const metres = degLat * 111320;
  assert.ok(Math.abs(metres - 2000) < 1, `expected ±1000 m, got ${metres.toFixed(1)}`);
  assert.ok(b[0] < LON && b[2] > LON && b[1] < LAT && b[3] > LAT);
  // Longitude degrees are wider than latitude degrees at 35°N.
  assert.ok(b[2] - b[0] > b[3] - b[1]);
});

test("polyline simplification keeps endpoints and drops collinear points", async () => {
  const { simplifyLine, simplifyRing } = await import("../src/lib/geo/simplify");
  const line: [number, number][] = [[3, 36], [3.1, 36], [3.2, 36], [3.3, 36.001], [3.4, 36]];
  const out = simplifyLine(line, 0.01);
  assert.ok(out.length < line.length, "collinear middle points removed");
  assert.deepEqual(out[0], line[0]);
  assert.deepEqual(out[out.length - 1], line[line.length - 1]);
  const ring: [number, number][] = [[3, 36], [3.2, 36], [3.2, 36.2], [3, 36.2], [3, 36]];
  const simplified = simplifyRing(ring, 0.01);
  assert.deepEqual(simplified[0], simplified[simplified.length - 1], "ring stays closed");
});
