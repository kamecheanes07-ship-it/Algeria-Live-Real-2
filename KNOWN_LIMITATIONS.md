# Known limitations

Honest list, ordered by how much it hurts "maximum realism".

## Vehicles

- **Bodies are procedural.** Each car is generated from its published length, width, height, wheelbase, track and wheel size, so proportions and stance are right, but there are no licensed scans, no manufacturer badges, no real interior. Paint, glass and lights are shaded with simple materials; body panels are boxes and extrusions, not pressed steel.
- **Tyres are a simplified model** (magic-formula-ish curve, combined slip, load sensitivity, temperature and wear factors). No tyre deformation, no belt/carcass dynamics, no manual clutch.
- **Handling is plausible, not validated.** 0–100 km/h and braking distances land near published figures, but nothing was compared against an instrumented real car. Crosswind drift is exaggerated (a van drifts about 12 m in 14 s of 18 m/s side wind).
- Trailers are simulated with their own rigid body, springs and tyres, but **loading is symmetric**: putting all the weight on one side is not modelled, and cargo cannot shift.

## Rendering
- **All textures are procedural.** The game ships no image files: asphalt, paving, kerbstone, plaster, glazing, shopfront, roof and ground textures are drawn into an offscreen canvas at startup. They read correctly at driving distance but they are not photographs, and there is no baked ambient occlusion in them.
- **The only rendered images in this repository are CPU geometry renders** (`docs/preview-*.png`, `scripts/render-preview.ts`). They rasterise the real scene graph without any GPU, so they show massing and openings but not textures, shadows, reflections or frame rate — see `PREVIEW.md`.
- **Window openings cost triangles.** Medium is ~4× Low (883 k vs 200 k in Alger Centre) because from Medium up every window is a modelled opening with a pier and a sill. Low keeps painted bands; that is the intended tier for old integrated graphics.
- **Facade art is generated, not surveyed.** Floors, bay rhythm, window size, string courses, pilasters, balconies, awnings and shop signs follow rules from building height and tags; they are plausible approximations, not what the real building looks like. Only footprint, height (when tagged), roof shape and business names come from OSM.

## World and geography

- **The seven prebaked areas are older than the street-furniture query.** `public/data/regions/{algiers,oran,constantine,tipaza,chrea,ghardaia,tamanrasset}.json` predate lanes / sidewalks / trees / lamps / walls / crossings, so they render with fewer mapped details (lamps and furniture are partly procedural). Regions built from the menu today (`POST /api/regions`, or `npm run build:regions`) carry the full detail. Re-baking the seven tiles needs network access to Overpass.
- **OSM completeness limits realism.** Where `lanes`, `maxspeed` or `sidewalk` tags are missing, widths and limits are inferred from the road class. Buildings without `height`/`building:levels` get an estimated height (flagged `hEst`). Unmapped streets, buildings and businesses are not invented.
- Shop and amenity names come from OSM `name` only when it exists; elsewhere the facade is anonymous rather than fake-named.
- **Facades are invented, not surveyed.** Footprint, height and roof come from OSM, but which window is open, where the shutters are, how many balconies a wall has and what colour the plaster is are procedural. There are no photographs, no surveyed elevations and no interiors beyond a generic room.
- **Tiles are islands.** Each region is 1, 2 or 4 km² with its own colliders; there is no seamless drive between neighbouring tiles, and the boundary is visible.
- The sea and rivers are derived from elevation and map areas, not from OSM water relations or a coastline mesh; **no navigable water**.
- Building interiors are a generic room, not the real floor plan.
- Road damage, speed bumps and some police events are gameplay inventions, not OSM data.

## Traffic and people

- Traffic follows lanes with IDM car-following but never changes lanes or overtakes, has no junction priority or roundabout yielding, and cars can clip each other at junctions.
- Pedestrians and animals are procedural low-poly characters with simple cycles; no ragdolls, no injury model, no children's play equipment beyond a football.
- No goats, donkeys or wildlife beyond the modelled species.

## Performance and hardware

- **The 30 FPS target on i3-2120 + GT 610 is untested** — the development sandbox has no GPU. Draw-call and triangle counts per preset are in GRAPHICS_BENCHMARKS.md.
- High and Ultra are not intended for a GT 610.
- Browser and end-to-end flows (`tests/e2e/*.mjs`) could not be executed here (no Chromium, no Playwright); they must be run on a machine with a browser.

## Product and infrastructure

- `/api/regions` has no authentication or per-client rate limit, and on-demand building depends on public Overpass mirrors; a build can fail or take a minute. Without `DATABASE_URL`, the cache is a 12-entry in-memory ring, lost on restart.
- All audio is synthesised (no recordings).
- Touch controls are minimal; no gamepad support.
- Graphics settings require a reload to apply.
- The chosen trailer type and its cargo are not saved; on load a climate-appropriate trailer is parked beside the car (the menu choice overrides it for the session).
- Seen twice in testing: Next's "This page couldn't load" right after a server restart; reloading after the server settled worked.
- A cached JS bundle behind fresh HTML still shows a one-time hydration warning before the app reloads itself to the matching build (see `aow-build` meta).
