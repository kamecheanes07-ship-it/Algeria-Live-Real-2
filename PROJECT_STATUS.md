# Project status

**Playable early release, not the finished product in the directive.** "Partial" means the code exists and runs but the milestone's scope is not met.

Last verified: 2026-12-29 — `npm run typecheck` clean, `npm run build` succeeds, `npm test` **53/53 pass** (physics 13, trailer 6, economy 5, render 9, facade 5, offline OSM import 6, road paint 7, ground textures 2 — see TEST_REPORT.md and PHYSICS_TEST_REPORT.md).

New in build `2026-12-29g`: a **visual realism pass** on roads and buildings — procedural ground/road textures (no binary assets, no licence problem), real window *openings* with reveals and sills, a string course at every floor line, pilasters, and an inhabited ground floor with doors and windows instead of a blank band. Previews: `docs/preview-*.png`, explained in `PREVIEW.md` (CPU geometry renders, not screenshots).

Build `2026-12-29f` added: the national tier is now built from **real data** (Natural Earth: 48 wilaya boundaries, 51 towns with populations, 97-place menu), the fake national road layer is gone, and an **offline OSM import pipeline** (`scripts/fetch-osm.mjs` + `scripts/import-pbf.ts`, 6 tests against a synthetic PBF) can bake the whole country from one `.osm.pbf` on your machine. Hardware-aware preset defaults were added. Coverage numbers: GEOGRAPHIC_COVERAGE.md; sources and reachability: DATA_SOURCE_REGISTER.md; registers: ASSET_MANIFEST.csv, VEHICLE_REGISTER.csv, LANDMARK_REGISTER.csv; honest numbers: PERFORMANCE_REPORT.md; what is next: NEXT_STEPS.md.

| Milestone | State | Notes |
|---|---|---|
| 0 Environment / engine | Partial | Three.js + Rapier chosen by reasoning; no engine benchmark was run |
| 1 Web + graphics foundation | Done | Next.js 16 App Router, PWA manifest, service worker |
| 2 Asset pipeline | Done (optional) | The game ships **no binary assets**: cars, characters, animals, props and textures are procedural. `npm run assets` can fetch an optional pack and every lookup is guarded |
| 3 Algerian driving scene | **Strong for geography, much closer for buildings** | Roads, lanes, kerbs, crossings, lamps, trees, walls and building footprints come from OSM at metre detail on real elevation. Buildings are now modelled floor by floor: recessed windows with sills, plaster bands, cornice, parapet, 3D balconies, shopfronts with awnings and signboards. Still procedural art, not photoreal |
| 4 Vehicle physics | Done for the model | 19 real vehicles with published specs; 0–100 km/h, braking, ABS, lateral g measured in Node tests. Not validated against instrumented real cars |
| 5 Weather + surfaces | Done | 10 weather states, wetness build-up, hydroplaning, snow, sand storm |
| 6 Walkable player | Partial | Walk/run and jump; jump has no animation |
| 7 Pedestrians / traffic / animals | Partial | Procedural characters, IDM car following, signals. No lane changes, no junction priority, traffic can clip at junctions |
| 8 Buildings / shops / properties | Partial | Real footprints; **94 % of shipped building heights are estimates** (`hEst: true`), facades generated with recessed windows, cornices, parapets, balconies, shopfronts, roof tanks and dishes; interiors are a generic room, not the building's real layout |
| 9 Economy / missions / police | Done (simple) | Delivery, transport, taxi, discovery rewards; police attention |
| 10 Nationwide coverage | Partial, much closer | National tier is real: outline + **48 wilaya boundaries** + 51 towns (Natural Earth, public domain) and a 97-place searchable index. 7 real baked regions (1,640 road segments, 4,409 real footprints). Offline PBF import lets any of Algeria's towns be baked at any size, but that pass has **not been run here** (the mirror is unreachable from this sandbox). Tiles remain separate: no seamless countrywide drive yet |
| 11 Vehicle collection | Partial | 19 real Algeria-market cars and 7 trailers, paint and trailer choice; bodies are procedural, no licensed 3D models or badges |
| 12 Storage / PWA | Partial | Saves in IndexedDB, settings in localStorage; offline caches visited regions, offline mode untested |
| 13 Minimum hardware | **Not verified** | No GPU in the development sandbox; the 30 FPS target on i3-2120 + GT 610 is unmeasured |
| 14 QA / release | Partial | Typecheck, build, 53 unit tests green; browser and e2e flows cannot run in this sandbox (see RELEASE_CHECKLIST.md) |

## What changed in this pass

- **Trailer towing** is now a first-class system: seven trailer classes with their own rigid body, axle suspension, braked/unbraked behaviour, tongue load and tow ratings, ball coupling (`J`), articulation angle, jack-knife warning, trailer missions. A parked trailer now stands on a jockey wheel instead of tipping forward on its drawbar.
- **Every vehicle is a real car sold in Algeria**, dimensioned from published figures (length, width, height, wheelbase, track, wheel radius, mass, tow rating). Bodies are generated from those numbers; `tests/render.test.ts` asserts the built meshes match the spec.
- **Metre-detail city generation** from OSM: per-lane widths, sidewalks and kerbs, crossings, street lamps, trees and tree rows, walls/fences/hedges, building footprints with `height`/`building:levels`/`roof:shape`, shop and amenity names, roundabouts, bridges, tunnels, real elevation from Terrarium tiles.
- **Stale-bundle self-heal**: the server stamps the running build into `<meta name="aow-build">`; if the client bundle disagrees (cached JS), the app reloads itself once instead of running old code. The menu footer shows the build id, and the service worker never serves JS cache-first.
- **Real facades instead of textured boxes**: every wall is emitted floor by floor (proud plaster band, 14 cm recessed window strip, sills, lintels, ground-floor plinth, doorway or shopfront, cornice and a 0.8 m parapet ring), with instanced 3D balconies and railings on street-facing walls, plus awnings and signboards on shops. Palette colour is carried per vertex, so a whole chunk of buildings still costs 7 draw calls; chunk cost measured at 32 draw calls / 19k triangles versus 26 / 15k for the old flat walls.
- **Roads are legible now**: the flat grey ribbons were caused by `assetsPresent = false` — every texture was `null`, so asphalt, pavement and plaster all collapsed to one colour. Textures are now generated procedurally at runtime (`src/game/render/groundTex.ts`: asphalt with aggregate grain and tar seams, concrete paving with joints, kerbstones, sand, grass), tiled every 4 m to match the road UVs, with a per-cell UV phase so a 10 m terrain cell does not repeat on a grid. Lane paint (`roadPaint.ts`) is authoritative and unit-tested: solid edge lines, dashed lane dividers (4/6 m arterial, 3/7 residential), double-solid axis on two-way four-lane, single-solid on one-way, plus zebra bars and stop bars at signals.
- **Buildings stopped being flat**: every window on a street-facing wall is a real opening — a glazing pane recessed 16 cm, a plaster pier between bays, a per-window sill, a string course at each floor line and pilasters every 19.2 m. Below that, a plinth and a ground floor with doors every third bay and windows on the same rhythm, because a blank three-metre band at eye level is what made blocks look like barracks. Detail is tiered (openings from Medium, reveals from High) so the low presets still run.
- **Spawn point fixed**: the game used to prefer the *emptiest* wide road near the tile centre, which in sparsely mapped Algiers put the car in a void. It now rewards building frontage within 30 m, penalises narrow roads and rejects any segment whose start point falls inside a footprint.
- **Two browser-only crashes fixed** (and covered by headless tests): props assigning three's read-only `position` (`Object.assign(mesh, { position })`) broke street lamps, A/C units and café tables, and the water animation dereferenced a null normal map without the optional asset pack.
- **Rendering cost cut**: cars are batched to ~21 draw calls (45 before) at ~3.8k triangles; trailer ~15.
- **The app builds and runs without PostgreSQL** (memory cache), so `npm run build` and a fresh clone work with no database.
