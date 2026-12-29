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
| Alger Centre | 174 / 86 k | 304 / 145 k | 618 / 317 k | 788 / 376 k | 788 / 376 k |
| Oran | 153 / 76 k | 240 / 117 k | 567 / 213 k | 635 / 264 k | 635 / 264 k |
| Constantine | 175 / 84 k | 267 / 115 k | 558 / 280 k | 607 / 329 k | 607 / 329 k |
| Tipaza | 165 / 62 k | 270 / 88 k | 515 / 293 k | 727 / 350 k | 727 / 350 k |
| Ghardaïa | 125 / 46 k | 187 / 77 k | 454 / 313 k | 517 / 363 k | 517 / 363 k |
| Chréa | 90 / 28 k | 123 / 38 k | 366 / 125 k | 412 / 187 k | 412 / 187 k |
| Tamanrasset | 96 / 27 k | 140 / 44 k | 347 / 101 k | 393 / 149 k | 393 / 149 k |

Chunks resident at spawn: 9 (Very Low) → 15 (Low) → 23–24 (Medium and above).

**High and Ultra produce identical geometry** — the difference between them is
shadows (3 cascades vs 2), shadow distance (130 m vs 90 m), view distance
(1,100 m vs 700 m), SSAO, reflections and motion blur. So Ultra costs fill rate, not
polygons. Medium → High adds ~25 % meshes and ~20–45 % triangles (more chunks and
façade detail).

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

## Chunk cost (façade system, measured earlier this session)

For the densest shipped chunk (`algiers` chunk 0,0):

| Building detail | Draw batches | Triangles |
|---|---|---|
| 1 (Low) | 26 | ~15 k |
| 2 (Medium+) | 32 | ~19 k |

Façade details (window strips, sills, cornices, balconies, awnings, signs) add
~4 k triangles and 6 draw batches per dense chunk over the plain box version — the
price of "real buildings, not cubes".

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
