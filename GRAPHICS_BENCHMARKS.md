# Graphics measurements
Alger Centre, 1280×720, headless Chromium with **software rendering (no GPU)**. Geometry and draw calls are meaningful; frame rates are not, so none are claimed.

| Preset | Draw calls | Triangles/frame | Load |
|---|---|---|---|
| Very Low | 146 | 86k | 2.7 s |
| Low | 269 | 166k | 2.8 s |
| Medium | 496 | 451k | 7.3 s |
| High | 1131 | 2.7M (measured before facade props were thinned) | 13.2 s |

Ultra was not measured. JS heap about 54 MB (excludes GPU memory).

**The 30 FPS target on i3-2120 + GT 610 is untested.** To test: choose Low on that PC, then Menu → Run benchmark (15 s; reports average FPS, 95th percentile, draws, GPU name). If it misses, use Very Low.
V-Sync "off" uncaps the frame loop only; the browser still controls presentation.
