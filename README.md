# Algeria Open World — The Living Algeria

A browser driving and exploration game set in **real Algeria**, built from OpenStreetMap geometry and real elevation. Streets, kerbs, crosswalks, street lamps, trees, walls, building footprints, roof shapes and shop names come from OSM; the ground is a real DEM. Cars are real models sold in Algeria, dimensioned from the manufacturers' published figures, and you can tow seven kinds of trailer.

Next.js 16 · React 19 · Three.js 0.188 · Rapier 0.21 · TypeScript. **No binary assets are required** — vehicles, characters, animals, props and textures are generated in code, so a bare checkout runs.

## What it looks like

![Algiers street level](docs/preview-algiers-2.png)

*Alger Centre, rendered from the game's own scene graph by `scripts/render-preview.ts`
(CPU rasteriser — there is no GPU in this build environment). It shows real
openings, sills, string courses, pilasters, kerbs, lane paint and a zebra crossing.
It does **not** show textures, shadows or frame rate; read `PREVIEW.md` before
judging the game by these images.*

| | |
|---|---|
| ![aerial](docs/preview-algiers-3.png) | ![facade](docs/preview-oran-2.png) |
| Algiers from 68 m up | Oran: a 5-storey block, ground floor included |

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

PostgreSQL is optional. Without `DATABASE_URL` the app builds and runs, and on-demand regions are cached in memory (last 12). With a database the cache holds up to 200 regions (see `scripts/`, `drizzle.config.json`).

## What you can do

- Drive in seven prebaked areas (Alger Centre, Oran front de mer, Constantine, Tipaza, Chréa, Ghardaïa, Tamanrasset) or build **any named place in Algeria** from the menu: 71 ready places, tile sizes 1 / 2 / 4 km², elevation at 10 m or 5 m.
- Drive 19 real cars — Dacia Sandero Stepway, Logan, Duster 4x4; Renault Clio V, Symbol taxi, Kangoo; Peugeot 208, 301; Citroën C-Elysée; Kia Picanto; Hyundai i10, H-1; Fiat Tipo, Doblò Cargo; VW Golf 8; Chery Tiggo 4 Pro; Toyota Hilux 4x4; Mercedes Sprinter; Iveco Daily 35C14.
- Hitch and tow a trailer: press **J** next to a coupling. Seven classes (750 kg bagagère up to a 3.5 t tipper, caravan, boat, livestock, car transporter) with braked axles, tongue load, tow ratings, jack-knife warning and a rear-camera style trailer panel.
- Walk, meet pedestrians and animals, do transport and delivery missions, earn money, get police attention.
- Weather, day/night, drivable surfaces (asphalt, gravel, sand, snow), ABS/TCS/automatic or manual gearbox.

Keys are listed in the menu (WASD / arrows, Space handbrake, J trailer, C camera, P pause…).

## Data and licensing

- Map, street furniture and place names © OpenStreetMap contributors, **ODbL**. Derived region JSON stays ODbL.
- National outline, wilaya boundaries and town populations: **Natural Earth 1:10m (public domain)** — `public/data/algeria.json`.
- Elevation: Terrarium tiles (SRTM and others) on AWS Open Data.
- Vehicles: real names and published specifications; **3D bodies are generated procedurally** — no manufacturer artwork, badges or licensed scans. Trailers, pedestrians and police events are fictional.
- No third-party art is vendored in this repository; `npm run assets` can optionally fetch a texture/model pack for a visual upgrade, and every asset lookup is optional.

Attribution is also shown on the game's menu screen.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js dev / production build / serve |
| `npm test` | Simulation, economy and render unit tests (Node, no browser) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (Next config) |
| `npm run build:regions` | Rebuild the national place index + 7 prebaked region tiles |
| `npx tsx scripts/build-regions.ts --place Batna --half 1000 --detail high` | Bake one extra place (Batna, 2 km × 2 km, 5 m DEM) into `public/data/regions/` |
| `npm run build:vehicles` | Regenerate `VEHICLE_DATABASE.json` from the specs |
| `npm run build:national` | Rebuild `public/data/algeria.json` from Natural Earth 1:10m (outline, 48 wilayas, 51 towns) |
| `node scripts/fetch-osm.mjs` | Show the disk budget for a real OSM extract, then download it with `--yes` and verify MD5 |
| `npm run import:pbf -- --file <pbf> --places` | National place index: every settlement in the extract with real populations |
| `npm run import:pbf -- --file <pbf> --roads` | National road skeleton for the map |
| `npm run import:pbf -- --file <pbf> --around 36.75,3.06 --half 1500 --id algiers --dem` | Bake a region offline from the extract (any city, any size) |
| `npm run build:registers` | Regenerate `ASSET_MANIFEST.csv`, `VEHICLE_REGISTER.csv`, `LANDMARK_REGISTER.csv` |

## Documentation

Start with **PROJECT_STATUS.md** (what works, what does not), then **KNOWN_LIMITATIONS.md**.
Coverage and sources: **GEOGRAPHIC_COVERAGE.md**, **DATA_SOURCE_REGISTER.md**, **LICENSE_REGISTER.md**,
**ASSET_MANIFEST.csv**, **VEHICLE_REGISTER.csv**, **LANDMARK_REGISTER.csv**.
Evidence: **PHYSICS_TEST_REPORT.md**, **PERFORMANCE_REPORT.md**, **TEST_REPORT.md**, **PREVIEW.md**.
Next work: **NEXT_STEPS.md**. Resuming development: **PROJECT_HANDOFF.md**.
Design notes: ARCHITECTURE, PHYSICS_DESIGN, NPC_SIMULATION, WEATHER_SYSTEM,
GRAPHICS_BENCHMARKS, GEOGRAPHIC_DATA_SOURCES, ASSET_LICENSE_AUDIT, RELEASE_CHECKLIST.
