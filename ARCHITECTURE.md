# Architecture
- `src/game/sim/` pure simulation (no rendering): vehicle, tyres, surfaces, terrain queries, weather, road graph. Runs in Node tests.
- `src/game/render/` chunked world (200 m), sky/precipitation/post-processing, vehicles, characters.
- `src/game/entities/` traffic/police, pedestrians/animals. `src/game/gameplay/` economy, venues/interiors.
- `src/game/Game.ts` orchestrator: 120 Hz fixed step with render interpolation.
- `src/components/` React menu and HUD. `src/lib/geo/` OSM + DEM → Region (CLI and API).
- `/api/regions` builds and caches regions in PostgreSQL (one build at a time, max 200, Algeria only). No authentication or per-client rate limit.
- Saves: IndexedDB; settings: localStorage; offline: `public/sw.js`.
Chunk geometry is streamed and disposed by distance. Region data and static colliders load whole (about 1 km).
