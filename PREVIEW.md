# Rendered previews — what they are, and what they are not

The images in `docs/preview-*.png` are produced by
`scripts/render-preview.ts`, a **software rasteriser** that loads the same
`WorldRender` the game uses, walks its meshes, and paints triangles into a PNG.
There is no browser and no GPU in the build environment, so this is the only way
to look at the world from inside it.

```bash
npx tsx scripts/render-preview.ts algiers docs/preview-algiers.png
# writes preview-algiers.png (street level), -2.png (facade), -3.png (aerial)
```

## What the previews prove

* **Geometry and massing.** Building footprints, floor counts, window openings
  with their reveals, sills, string courses, pilasters, parapets, balconies,
  shopfronts and awnings are all real triangles in the scene graph — you can see
  them cut shadows into each other.
* **Placement.** Kerbs, sidewalk widths, lane markings, zebra crossings, stop
  bars, street lamps, trees, AC units, water tanks and rooftop bulkheads sit where
  the road data and the façade rules put them.
* **Palette.** Each material contributes its measured average colour
  (`GROUND_AVG`, `userData.avgColor`), so the tonal relationship between asphalt,
  pavement, sand, plaster and glazing is honest even though textures are not
  sampled.

## What the previews do **not** prove

* **Textures, PBR, normal maps, roughness, wetness.** Procedural textures are
  generated with an offscreen 2D canvas, which in Node resolves to a 1×1 pixel, so
  the rasteriser only ever sees an average colour. The in-game look has joints,
  grain, wall stains, window frames and glass reflections that the PNG flattens to
  a single tone.
* **Shadows, SSAO, bloom, fog in the distance, tone mapping.** The game renders
  with shadow cascades and post-processing; the rasteriser draws a flat sun term
  plus a fake contact darkening at ground level.
* **Frame rate.** No FPS number anywhere in this repository comes from a browser.
  See `PERFORMANCE_REPORT.md`, which measures triangles and draw calls only.

Treat a preview as a **block model with real openings**, not as a screenshot.

## Frames kept in the repository

| File | Viewpoint | Shows |
|---|---|---|
| `preview-algiers.png` | 1.7 m, street level | kerb, pavement, lane edge, shopfront band, window grid |
| `preview-algiers-2.png` | 5.5 m, across the carriageway | asphalt, edge lines, zebra crossing, balcony, AC unit, sign band |
| `preview-algiers-3.png` | 26 m, aerial | block massing, courtyards, roofs and parapets, street canyon |
| `preview-ghardaia-3.png` | 26 m, aerial | M'Zab fabric: contiguous walls, flat lime roofs, roof tanks, palm |
| `preview-oran-2.png` | 5.5 m, facade | coastal render palette, shutters, string courses |

The Algiers frames were taken at `+1.7 m`, `+5.5 m` and `+26 m` **above
`terrain.height(x, z)`** — Algiers' DEM base is 0 m but the ground itself sits at
30–33 m, so camera heights are terrain-relative in the script.
