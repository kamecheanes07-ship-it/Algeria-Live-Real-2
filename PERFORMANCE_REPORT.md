# Performance report

**Read this first:** there is no browser or GPU in the build environment, so this
report contains **no FPS numbers**. Every figure below is a *scene-graph
measurement* taken headlessly (Node + three.js, no rasterisation): how many meshes
and triangles a preset produces for a baked region. That tells you the workload,
not the frame rate. Any FPS claim for the i3-2120 + GT 610 target would be invented.

## Method

```bash
# tmp/measure.ts (throwaway, same API the game uses)
new WorldRender(region, new Terrain(region), PRESETS[preset])
await world.load()
world.update(0, 0, 0, 1, 6)  × 4   # stream chunks like the game does at spawn
count meshes + triangles in world.group
```

Measured 2026-12-29 on the seven shipped regions, all five presets.

## Meshes / triangles per preset (chunks loaded at spawn)

| Region | Very Low | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| Alger Centre | 195 / 113 k | 338 / 200 k | 670 / 883 k | 840 / 1 123 k | 840 / 1 123 k |
| Oran | 165 / 110 k | 258 / 181 k | 622 / 473 k | 693 / 598 k | 693 / 598 k |
| Constantine | 202 / 116 k | 303 / 171 k | 608 / 755 k | 658 / 938 k | 658 / 938 k |
| Tipaza | 190 / 87 k | 306 / 136 k | 563 / 809 k | 778 / 1 044 k | 778 / 1 044 k |
| Ghardaïa | 144 / 51 k | 223 / 92 k | 468 / 831 k | 534 / 1 050 k | 534 / 1 050 k |
| Chréa | 99 / 45 k | 132 / 116 k | 397 / 565 k | 446 / 806 k | 446 / 806 k |
| Tamanrasset | 108 / 27 k | 159 / 48 k | 379 / 218 k | 425 / 301 k | 425 / 301 k |

Chunks resident at spawn: 9 (Very Low) → 15 (Low) → 23–24 (Medium and above).

**High and Ultra produce identical geometry** — the difference between them is
shadows (3 cascades vs 2), shadow distance (130 m vs 90 m), view distance
(1,100 m vs 700 m), SSAO, reflections and motion blur. So Ultra costs fill rate, not
polygons. Medium → High adds ~15 % meshes and ~25 % triangles (more chunks and
façade detail).

**Why Medium is ~4× Low in triangles.** From Medium up every window on a
street-facing wall is a real opening: a recessed pane, a pier between two windows
and a sill per window (6 triangles per window instead of 2 for a flat painted
band), plus string courses at each floor line and pilasters every 19.2 m. That is
what removed the "flat cubes" look, and it is why the Medium/High column jumped
from the ~300 k measured before the façade rework. If a machine cannot hold ~800 k
triangles in view, Low (200 k, painted band, no openings) is the intended step
down — `recommendPreset()` already sends a GT 610 there.

The ground floor is part of that cost: from Medium up a non-shop ground floor gets
its own bay rhythm — doors every third bay, windows with sills, a 0.24 m plinth —
because a blank three-metre band at eye level is what makes a block look like a
barracks. That is roughly 60 triangles per bay on top of the upper floors.

## What each preset actually changes (`src/game/settings.ts`)

| Knob | Very Low | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| Resolution / render scale | 540p @ 0.75 | 720p @ 0.85 | native @ 1.0 | native @ 1.0 | native @ 1.0 |
| Textures (0/1/2) | 0 | 1 | 2 | 2 | 2 |
| Shadows (cascades) | 0 | 0 | 1 | 2 | 3 |
| Shadow distance | 40 m | 40 m | 60 m | 90 m | 130 m |
| View distance | 180 m | 280 m | 450 m | 700 m | 1,100 m |
| Building detail (0–2) | 0 | 1 | 2 | 2 | 2 |
| Vegetation | 0.15 | 0.4 | 0.7 | 1.0 | 1.0 |
| Anti-aliasing | off | off | SMAA | MSAA | MSAA |
| SSAO / bloom / motion blur | – | – | – | bloom | SSAO + bloom + blur |
| Traffic / pedestrians / animals | 4 / 8 / 4 | 8 / 14 / 8 | 14 / 26 / 14 | 22 / 38 / 20 | 30 / 55 / 26 |

### Hardware-aware default (new in this pass)

`recommendPreset()` in `src/game/settings.ts` reads the unmasked GPU string
(`WEBGL_debug_renderer_info`) plus `navigator.hardwareConcurrency` and picks the
starting preset when no settings are saved:

| Detected | Preset |
|---|---|
| Software renderer (`llvmpipe`, `SwiftShader`), `GT 5xx/6xx/7xx`, Intel HD 2/3/4/5000, Mali-T, Adreno 1–4 | **veryLow** |
| Entry integrated/discrete (Intel UHD/HD 6xx–7xx, Iris, Vega 0–8, MX, GTX 9xx) | low (veryLow if ≤ 2 threads) |
| RTX / RX 5xxx–7xxx / Apple M-series / Arc / GTX 1060+ | high (medium if < 8 threads) |
| Unrecognised GPU | veryLow ≤ 2 threads, low ≤ 4, otherwise medium |

Covered by a test (`preset recommendation errs low on weak GPUs…`) that asserts a
**GeForce GT 610** — the directive's target card — resolves to `veryLow`, and that a
software renderer never gets a heavy preset. The honest expectation for the
i3-2120 + GT 610 machine is **veryLow at 540p** (≈90–175 meshes, 27–86 k
triangles, no shadows) or **low at 720p** with dynamic resolution on. That is a
workload estimate from the table above, not a measured FPS.

### In-game measurements you can take yourself

The HUD already prints FPS, frame ms, draw calls, triangles, physics ms and AI ms,
and `Game.runBenchmark()` runs a 15-second sample with the GPU name attached. Run it
per preset on the target machine to get the numbers this report deliberately omits.

## What the façade detail costs (measured, Alger Centre)

The scene total is the honest unit here, because terrain and road ribbons are
shared and a per-building figure hides them. Comparing the same region and the
same camera radius across tiers isolates the façade system:

| Tier | Triangles | What changed |
|---|---|---|
| Low | 200 k | painted window bands, one door, flat shopfront |
| Medium | 883 k | + real openings on street walls (pane, pier, per-window sill), string course per floor, pilasters every 19.2 m, inhabited ground floor |
| High | 1 123 k | + modelled return reveals, + more chunks and props |

So the "not cubes" pass roughly **quadruples** the triangle count between Low and
Medium. That is the deliberate trade: Low is for the GT 610 class, Medium for
anything made after ~2015. It is not free and it is not hidden — the HUD prints
the live triangle count, and `recommendPreset()` picks the tier from the GPU.

Cost is bounded by the streaming ring (a chunk is dropped when it leaves), so
peak triangles stay close to the table at spawn, plus ~20 % for the ring turning.


## Memory

* Shipped region JSON: 80 KB (Tamanrasset) to 285 KB (Alger Centre), 1.3 MB total.
* A national import is not measured here: the disk budget printed by
  `scripts/fetch-osm.mjs` assumes ≈6 MB per 2.4 × 2.4 km region at standard detail,
  which is an estimate from the seven shipped sizes, not a measurement of an
  imported region.

## Not measured (deliberately, because it cannot be measured here)

1. **FPS on any GPU.** No browser, no WebGL context.
2. **Frame time split** (CPU vs GPU), draw-call overhead, texture bandwidth.
3. **Shader compile/hitch time** in the first seconds after load.
4. **Thermal/steady-state behaviour** on the target laptop-class hardware.
5. **Physics step cost** with full traffic + pedestrians + animals at Ultra.

To produce real numbers, run the game on the target machine, open the in-game
stats overlay, and record the values per preset per region — the DataFrame any
honest benchmark needs cannot be produced from inside this sandbox.
