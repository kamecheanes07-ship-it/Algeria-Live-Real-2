# Graphics measurements
Alger Centre, 1280×720, headless Chromium with **software rendering (no GPU)**. Geometry and draw calls are meaningful; frame rates are not, so none are claimed.

| Preset | Draw calls | Triangles/frame | Load |
|---|---|---|---|
| Very Low | 146 | 86k | 2.7 s |
| Low | 269 | 166k | 2.8 s |
| Medium | 496 | 451k | 7.3 s |
| High | 1131 | 2.7M (measured before facade props were thinned) | 13.2 s |

**Buildings (measured headlessly, chunk `0,0` of Algiers, 2026-12-29):** the floor-by-floor facade costs 32 draw calls and 19k triangles per chunk, against 26 draw calls / 15k triangles for the old flat textured walls — about +23 % geometry for recessed windows, sills, cornices, parapets, balconies, awnings and signs. The palette colour travels as a vertex attribute, so all buildings in a chunk still share 7 materials.

These numbers were measured with the **old** seven-car set and before the vehicle batching pass. The batching pass cut a car from 45 to ~21 draw calls (20 for the Sprinter) and a trailer to ~15, measured in Node by counting meshes, so the real browser numbers should now be lower — they have not been re-measured because this sandbox has no GPU.

Ultra was not measured. JS heap about 54 MB (excludes GPU memory).

**The 30 FPS target on i3-2120 + GT 610 is untested.** To test: choose Low on that PC, then Menu → Run benchmark (15 s; reports average FPS, 95th percentile, draws, GPU name). If it misses, use Very Low.
V-Sync "off" uncaps the frame loop only; the browser still controls presentation.
