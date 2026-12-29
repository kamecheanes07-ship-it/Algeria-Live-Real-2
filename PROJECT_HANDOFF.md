# Handoff

## State

Green: `npm run typecheck`, `npm run build` (no database needed), `npm test` (**44/44**). Browser and e2e flows were **not** run — this sandbox has no Chromium or Playwright. See TEST_REPORT.md and KNOWN_LIMITATIONS.md before claiming anything is finished.

## The one thing to do next

National coverage exists as a **pipeline**, not as data: this sandbox cannot reach
`download.geofabrik.de` (measured HTTP 000). On a normal connection run

```bash
node scripts/fetch-osm.mjs --yes                                   # ~400 MB, MD5-verified
npm run import:pbf -- --file data/osm/algeria-latest.osm.pbf --places
npm run import:pbf -- --file data/osm/algeria-latest.osm.pbf --roads
npm run import:pbf -- --file data/osm/algeria-latest.osm.pbf --around 35.5559,6.1741 --half 1500 --id batna --name Batna --dem
```

and paste the printed counts into GEOGRAPHIC_COVERAGE.md. Full order of work,
including licences that need a decision, is in NEXT_STEPS.md.

## Common commands

```bash
npm install
npm run dev                     # http://localhost:3000
npm run build && npm start      # production

npm test                        # 37 unit tests: physics, trailer, economy, render, facade
npm run typecheck
npm run lint

npm run build:regions           # national place index + 7 prebaked tiles (needs internet)
npx tsx scripts/build-regions.ts --place Batna --half 1000 --detail high
npm run build:vehicles          # regenerate VEHICLE_DATABASE.json from the specs
npm run assets                  # OPTIONAL: fetch the third-party texture/model pack
```

Region builds hit public Overpass mirrors and the Terrarium DEM bucket, so they need outbound internet, and a 4 km² high-detail tile can take minutes. Without `DATABASE_URL` regions are cached in memory (last 12), with Postgres up to 200.

## Browser tests (only on a machine with Chromium)

```bash
npm run build && npm start &
PW_DIR=/path/to/playwright node tests/e2e/probe.mjs tests/e2e/gameplay.mjs
PW_DIR=/path/to/playwright node tests/e2e/probe.mjs tests/e2e/stats.mjs
node tests/e2e/probe.mjs tests/e2e/smoke.mjs
```

## Where things live

- `src/game/sim/vehicle.ts` — chassis, ray wheels, tyres, drivetrain, ABS/TCS.
- `src/game/sim/trailer.ts` — trailer rigid body, axle springs, jockey wheel (parked support), coupling, tongue load.
- `src/game/sim/vehicleSpecs.ts` — 19 real cars with published figures; `TRAILERS` holds the 7 trailer classes.
- `src/game/render/vehicleModel.ts` — `buildVehicle` / `buildTrailer`, batched with `mergeStatic`; root space is the centre of mass, so ground-referenced parts subtract `coM`.
- `src/game/render/world.ts`, `venues.ts` — chunked world, street furniture, facades, interiors.
- `src/lib/geo/build.ts` — OSM + DEM → Region; `types.ts` has the region/furniture schema.
- `src/app/api/regions/*` — on-demand builds; memory + optional Postgres cache.
- `src/components/GameApp.tsx` — menus, HUD, place search, tile/elevation pickers, trailer panel.
- `tests/` — Node tests; `tests/e2e/` — Playwright scripts (not runnable here).

## Next priorities

0. **Look at it in a browser** and tune the new facade proportions (window strip height 0.56 × floor, sill 7 cm, parapet 0.78 m, balcony every other floor on street walls). All of these are constants in `src/game/render/facade.ts`; `tests/facade.test.ts` locks the relationships, not the exact numbers.
1. **Re-bake the 7 prebaked tiles** on a machine with network access so they include lanes, sidewalks, trees, lamps, walls and crossings (`npm run build:regions`). This is the single biggest realism gap right now.
2. **Browser verification** of the whole loop on a real GPU: menu → build a place → drive → hitch the trailer (`J`) → transport mission; then measure FPS on the i3-2120 + GT 610 target.
3. **Traffic realism**: lane changes, overtaking, junction priority, roundabout yielding, no clipping at intersections.
4. **End-to-end streaming between adjacent tiles** so a city is one continuous world instead of 1–4 km² islands.
5. **Art upgrade path**: keep procedural bodies as the default, but allow real licensed models to be dropped in (loading, LODs, collision boxes).
6. **Save the trailer**: type, cargo and coupling state in the save file.
7. Fix the 8 pre-existing `react-hooks` lint errors in `GameApp.tsx` (refs read during render, `setState` inside an effect).
