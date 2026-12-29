# Architecture
- `src/game/sim/` pure simulation (no rendering): vehicle, tyres, surfaces, terrain queries, weather, road graph. Runs in Node tests.
- `src/game/render/` chunked world (200 m), sky/precipitation/post-processing, vehicles, characters. Vehicles and trailers are built procedurally from their specs and merged (`mergeStatic`) to ~21 and ~15 draw calls; root space is the centre of mass.
- `src/game/entities/` traffic/police, pedestrians/animals. `src/game/gameplay/` economy, venues/interiors.
- `src/game/Game.ts` orchestrator: 120 Hz fixed step with render interpolation.
- `src/components/` React menu and HUD. `src/lib/geo/` OSM + DEM → Region (CLI and API).
- `/api/regions` builds and caches regions. PostgreSQL is **optional**: with `DATABASE_URL` the cache holds up to 200 regions; without it, an in-memory ring of 12 serves the same API, so the app builds and runs from a bare checkout. One build at a time, Algeria only, no authentication or per-client rate limit.
- Saves: IndexedDB; settings: localStorage; offline: `public/sw.js`.
Chunk geometry is streamed and disposed by distance. Region data and static colliders load whole (0.36–4 km², chosen in the menu).
- No binary art is required: `src/game/assets.ts` probes `public/assets` once and every model/texture lookup falls back to procedural geometry and materials.
