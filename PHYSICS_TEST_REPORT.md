# Physics test report

Run: `npm test` (Node's test runner via `tsx --test tests/*.test.ts`).
Last full run: **2026-12-29 — 43 tests, 43 passed, 0 failed**, ≈5.1 s of test time
across all five suites (physics 13, trailer 6, economy 5, render 8, façade 5,
offline OSM import 6).

The assertions below are transcribed from the test bodies. They are **plausibility
bands** (ordering, sign, monotonicity, documented ranges), not a claim that the
model reproduces a specific real car to a measured tolerance — no instrumented
vehicle data was used.

## Vehicle dynamics — 13 tests (`tests/physics.test.ts`)

| Test | Assertion (as coded) | Result |
|---|---|---|
| vehicle settles level with all four wheels loaded to its weight | For **every** vehicle spec: 4 wheels in contact, Σwheel load within **5 %** of `mass·g`, `up.y > 0.999`, speed < 0.1 m/s | ✅ |
| acceleration 0-100 km/h is plausible and ordered by class | Sandero 0–100 km/h lands in **9–22 s**; ordering `golf < sandero < logan` | ✅ |
| braking: wet and loose surfaces need longer distances than dry asphalt | 100–0 km/h on dry asphalt **32–55 m**; wet ∈ (1.2×, 2×) dry; gravel > 1.25× dry; snow > 1.5× gravel | ✅ |
| wet is not binary: intermediate wetness gives intermediate grip | µ(dry) > µ(wet 0.4) > µ(soaked), and soaked µ at 35 m/s is lower than at 15 m/s (hydroplaning term) | ✅ |
| ABS keeps wheels turning; without it they lock | Front wheel "locked" fraction over 1.5 s of full braking: **< 0.15 with ABS, > 0.6 without** | ✅ |
| cornering: lateral g falls on wet and loose surfaces; steering sign is correct | Peak lateral g on dry asphalt **0.55–1.2 g**; wet < 0.92× dry; dirt < 0.85× dry; positive steer ⇒ negative yaw (turns right); `up.y > 0.95` (no roll-over) | ✅ |
| drivetrains: on wet grass without TCS, AWD launches faster than RWD | 0–36 km/h on wet grass, TCS off: Duster (AWD) faster than Hilux (RWD) | ✅ |
| heavy SUV rolls more than the low sports sedan | Max body roll angle in a steady 0.8-steer corner: Duster > Golf | ✅ |
| crosswind pushes a tall van further than a calm day | Kangoo lateral drift in an 18 m/s crosswind minus calm baseline **> 0.3 m** over 14 s | ✅ |
| handbrake locks the rear wheels only | Rear wheel |ω| < 1 rad/s while front |ω| > 10 rad/s | ✅ |
| reverse engages from standstill and moves backwards | Gear becomes −1 and speed < −1 m/s | ✅ |
| weather accumulates wetness gradually and dries | Under heavy rain wetness rises monotonically to > 0.8; after switching to clear it falls below 0.2 | ✅ |
| real Algiers region: road surfaces resolve and a car stays on the ground | Uses the shipped `public/data/regions/algiers.json`: a primary segment > 30 m long resolves to a non-water surface, a spawned Logan stays within **0.4 m** of the terrain under it, and ≥ 12 surface types are defined | ✅ |

## Trailer — 6 tests (`tests/trailer.test.ts`)

| Test | Assertion (as coded) | Result |
|---|---|---|
| coupling: the ball must be close, then the trailer follows | Attach succeeds at close range; after 6 s at 60 % throttle it has moved > 8 m, stays coupled, points within `forward.z > 0.85` of the car, articulation < 0.35 rad, rides at its CoM height ±0.25 m | ✅ |
| a trailer parked far behind cannot be coupled | 6 m away: attach returns an error matching `/Reverse closer/` and stays uncoupled | ✅ |
| an unhitched trailer stands level on its jockey wheel and never creeps | After 10 s: height within 0.2 m of CoM, pitch and roll < 0.05, drift < 0.2 m | ✅ |
| payload adds mass and tongue load within the trailer's rating | Mass = tare + payload, tongue load rises, cargo is clamped to the payload rating | ✅ |
| reversing a coupled trailer makes it jack-knife | Reversing at 0.2 steer: car speed < −1 m/s and articulation exceeds **0.25 rad** | ✅ |
| every trailer class is lighter than the heaviest tow rating and has a real payload | Heaviest tare+payload ≤ 3,500 kg; every payload > 0; ball height within 0.35–0.65 m | ✅ |

## Offline OSM import — 6 tests (`tests/pbf.test.ts`, new)

| Test | Assertion | Result |
|---|---|---|
| PBF reader clips an extract to the requested box | 19 nodes visited, 14 cached inside a 400 m box, 3 ways kept, 1 (50 km away) dropped | ✅ |
| PBF reader keeps ways whole so long streets are not truncated mid-segment | The closed street ring keeps its 5 nodes | ✅ |
| settlement index comes out of the PBF with names and populations | Batna (pop 290,645, `place=city`) and Tazoult extracted with 1e-5 coordinate fidelity | ✅ |
| imported OSM geometry assembles into a playable region with sourced heights | `building:levels=4` ⇒ 12.4 m with `hEst:false`; a building with no height tag gets `hEst:true`; nothing outside the region half-extent | ✅ |
| bboxAround matches the game's metres convention | A ±1,000 m request spans 2,000 m ±1 m of latitude and is wider in longitude at 35° N | ✅ |
| polyline simplification keeps endpoints and drops collinear points | RDP keeps first/last, drops collinear middles, rings stay closed | ✅ |

## What is **not** tested (and therefore not claimed)

* No validation against measured real-world telemetry — no instrumented car, no
  supplier tyre data. Pacejka-style coefficients are hand-chosen.
* No crash/penetration testing of building collision meshes; no suspension
  geometry (camber/toe/anti-dive) — spring-damper only.
* Trailer sway under high speed + crosswind is implemented but only exercised
  indirectly (crosswind drift, jack-knife).
* The physics step cost on the target hardware (i3-2120 + GT 610) is unmeasured —
  there is no browser in this environment. See `PERFORMANCE_REPORT.md`.
* A real 400 MB national PBF has never been through the importer here; only a
  synthetic fixture. `scripts/fetch-osm.mjs` is untested against the live mirror.

## Reproduce

```bash
npm test                                  # all 43
npx tsx --test tests/physics.test.ts      # dynamics
npx tsx --test tests/trailer.test.ts      # towing
npx tsx --test tests/pbf.test.ts          # offline OSM import
```
