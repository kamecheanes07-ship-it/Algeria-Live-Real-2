# Test report

Run: 2026-12-29, Node 22 + `tsx --test`, no browser, no GPU. Command: `npm test` (`tsx --test tests/*.test.ts`).

| Suite | Tests | Result | What it proves |
|---|---|---|---|
| `tests/physics.test.ts` | 13 | pass | Static load balance on all 19 cars, 0–100 ordering, braking on dry/wet/gravel/sand/snow, partial wetness, ABS lock-up, cornering g, AWD vs RWD on wet grass, body roll, crosswind, handbrake, reverse, weather build-up, real Algiers region drivability |
| `tests/trailer.test.ts` | 6 | pass | Coupling distance and towing behaviour, refusal when too far, **a parked trailer stands on its jockey wheel without creeping**, payload and tongue load within rating, reverse jack-knife, every trailer lighter than the heaviest tow rating |
| `tests/economy.test.ts` | 5 | pass | Purchases, garage repair, fuel, property, save validation, wanted level |
| `tests/render.test.ts` | 9 | pass | Every real car builds a body at its published dimensions, legacy save ids map to real cars, every trailer builds with the right axle count, **every procedural prop builds**, **no source assigns three's read-only transforms**, **real regions build and stream chunks headlessly** (props, facades, water, lamps), **every shop interior furnishes**, **preset recommendation errs low on weak GPUs** (a GT 610 resolves to `veryLow`, software renderers never get a heavy preset) |
| `tests/facade.test.ts` | 5 | pass | Facades are built floor by floor (recessed windows deeper than 10 cm, proud plaster bands, sills with no gaps), the roof is capped by a parapet above the top floor with a cornice, street-facing walls grow balconies while courtyard walls do not, shops get glass + awning + signboard and houses a doorway, and window UVs are physically scaled (one bay per 3.2 m) |
| `tests/roadpaint.test.ts` | 7 | pass | Lane paint is authoritative: edges inside the carriageway, dashed dividers only on wide arterials, double-solid axis on two-way four-lane, single-solid on one-way, no paint on track/path/gravel/dirt, stop bars behind the signal, zebra geometry |
| `tests/groundtex.test.ts` | 2 | pass | Every procedural ground texture builds with `RepeatWrapping` and a documented average colour, and the road/ground tile size matches the 4 m UVs |
| `tests/pbf.test.ts` | 6 | pass | Offline OSM import: PBF framing, dense nodes, ways, bbox clipping, settlement index with populations, `building:levels` → sourced height (`hEst:false`) vs flagged estimate, metres-accurate bbox, RDP simplification |
| **Total** | **53** | **53 pass, 0 fail** | ~5 s of test time |

Also verified in this pass:

- `npx tsc --noEmit` — no errors.
- `npm run build` — succeeds (production build; routes `/`, `/api/health`, `/api/regions`, `/api/regions/[id]`, `/manifest.webmanifest`). It builds **without** `DATABASE_URL`.
- `npx eslint .` — 8 errors + 2 warnings, all pre-existing and unrelated to this work: `react-hooks` ref reads and `setState` in an effect inside `src/components/GameApp.tsx`, plus two warnings in `tests/e2e/*.mjs`. The app runs; the rules are about render purity.

### Browser-only crashes now covered by Node tests

Two runtime faults that only appeared in a browser were found and fixed, and both are now prevented by tests that run headlessly:

1. `Cannot assign to read only property 'position' of object '#<Mesh>'` — procedural street lamps, A/C units and café tables used `Object.assign(mesh, { position })`. Three defines `position`/`rotation`/`scale` as read-only properties, so this threw while the first world chunk was built (and in shops). Fixed with a small `at(mesh, x, y, z)` helper; tests build and bake all nine props and statically scan `src/` for the pattern.
2. `Cannot read properties of null (reading 'offset')` — the water shader animation read `normalMap!`, which is null without the optional asset pack, so any coastal region would crash. Now guarded.

The headless world test loads the real `algiers`, `oran` and `ghardaia` regions, builds 24+ chunks, disposes them, and furnishes one interior of every venue type. A chunk-level test also verifies the new facade detail is present (instanced balconies, awnings, signs) and that every vertex-coloured batch matches its position count.

Not run here (no browser in the sandbox): `tests/e2e/probe.mjs`, `gameplay.mjs`, `stats.mjs`, `smoke.mjs`. They need Playwright and Chromium on a real machine:

```bash
npm run build && npm start &
PW_DIR=/path/to/playwright node tests/e2e/probe.mjs tests/e2e/gameplay.mjs
```

`tests/physics-results.json` is the raw output of the physics suite (0–100 times per car, braking distances, lateral g); it is reproduced in PHYSICS_VALIDATION.md.
