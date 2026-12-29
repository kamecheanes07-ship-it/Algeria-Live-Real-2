# Test report

Run: 2026-12-29, Node 22 + `tsx --test`, no browser, no GPU. Command: `npm test` (`tsx --test tests/*.test.ts`).

| Suite | Tests | Result | What it proves |
|---|---|---|---|
| `tests/physics.test.ts` | 13 | pass | Static load balance on all 19 cars, 0–100 ordering, braking on dry/wet/gravel/sand/snow, partial wetness, ABS lock-up, cornering g, AWD vs RWD on wet grass, body roll, crosswind, handbrake, reverse, weather build-up, real Algiers region drivability |
| `tests/trailer.test.ts` | 6 | pass | Coupling distance and towing behaviour, refusal when too far, **a parked trailer stands on its jockey wheel without creeping**, payload and tongue load within rating, reverse jack-knife, every trailer lighter than the heaviest tow rating |
| `tests/economy.test.ts` | 5 | pass | Purchases, garage repair, fuel, property, save validation, wanted level |
| `tests/render.test.ts` | 3 | pass | Every real car builds a body at its published dimensions, legacy save ids map to real cars, every trailer builds with the right axle count |
| **Total** | **27** | **27 pass, 0 fail** | ~7 s wall clock |

Also verified in this pass:

- `npx tsc --noEmit` — no errors.
- `npm run build` — succeeds (production build; routes `/`, `/api/health`, `/api/regions`, `/api/regions/[id]`, `/manifest.webmanifest`). It builds **without** `DATABASE_URL`.
- `npx eslint .` — 8 errors + 2 warnings, all pre-existing and unrelated to this work: `react-hooks` ref reads and `setState` in an effect inside `src/components/GameApp.tsx`, plus two warnings in `tests/e2e/*.mjs`. The app runs; the rules are about render purity.

Not run here (no browser in the sandbox): `tests/e2e/probe.mjs`, `gameplay.mjs`, `stats.mjs`, `smoke.mjs`. They need Playwright and Chromium on a real machine:

```bash
npm run build && npm start &
PW_DIR=/path/to/playwright node tests/e2e/probe.mjs tests/e2e/gameplay.mjs
```

`tests/physics-results.json` is the raw output of the physics suite (0–100 times per car, braking distances, lateral g); it is reproduced in PHYSICS_VALIDATION.md.
