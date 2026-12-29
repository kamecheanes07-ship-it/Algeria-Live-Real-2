# Geographic coverage

What the build actually contains, measured on 2026-12-29. Nothing here is a
projection of future work — see `NEXT_STEPS.md` for that.

## Tier 0 — national (whole country, always available)

| Layer | Content | Source | Verified |
|---|---|---|---|
| National outline | 1 ring, 493 points, simplified at 0.006° | Natural Earth 1:10m admin-0 | ✅ `public/data/algeria.json` |
| Internal boundaries | **48 wilayas**, 3,053 points | Natural Earth 1:10m admin-1 | ✅ (Algeria has 58 today — 10 missing, see gap #1) |
| Towns | **51 settlements** with real populations and wilaya names | Natural Earth 1:10m populated places | ✅ |
| Searchable places | **97 entries** (71 curated districts/towns + 26 Natural Earth towns) | curated + Natural Earth | ✅ `public/data/places.json` |
| Point-in-country test | ray casting against the outline, used by `/api/regions` | — | ✅ `src/app/api/regions/route.ts` |
| National road skeleton | **none yet** | — | ❌ The previous 377 polylines were of unknown provenance (several were in France) and have been removed rather than relabelled. One command regenerates them from a real PBF: `npm run import:pbf -- --roads` |

## Tier 1 — regional (seven baked areas, real geometry)

Each region is a square centred on real coordinates, built from OpenStreetMap
data with a Terrarium DEM. All seven carry ODbL attribution in-file.

| Region | Centre | Half-extent | Roads | Buildings | of which height estimated | Areas | POIs | DEM |
|---|---|---|---|---|---|---|---|---|
| Alger Centre | 36.7708, 3.0578 | 650 m | 630 | 840 | 608 (72 %) | 44 | 419 | 131² @ 10 m |
| Chréa (Atlas blidéen) | 36.4265, 2.8760 | 600 m | 30 | 415 | 405 | 1 | 30 | 121² @ 10 m |
| Constantine | 36.3660, 6.6120 | 500 m | 218 | 550 | 526 | 38 | 77 | 101² @ 10 m |
| Ghardaïa (M'zab) | 32.4900, 3.6750 | 500 m | 213 | 1,144 | 1,144 (100 %) | 3 | 28 | 101² @ 10 m |
| Oran — Front de Mer | 35.7020, -0.6470 | 500 m | 253 | 117 | 111 | 19 | 171 | 101² @ 10 m |
| Tamanrasset | 22.7855, 5.5228 | 500 m | 94 | 272 | 271 | 3 | 42 | 101² @ 10 m |
| Tipaza | 36.5910, 2.4475 | 500 m | 202 | 1,071 | 1,063 | 19 | 95 | 101² @ 10 m |
| **Total** | 7 cities, 4 wilayas directly | 1.3 MB of JSON | 1,640 | 4,409 | 4,128 (94 %) | 127 | 862 | — |

"Height estimated" means the OSM file had neither `height` nor `building:levels`;
those buildings get a deterministic estimate and are flagged `hEst: true`, which
the façade/render layer uses to avoid pretending it is surveyed data. 94 % of the
shipped buildings are estimates — that is the single biggest accuracy caveat.

**Street furniture is empty in shipped data**: `trees`, `lamps`, `crossings` and
`stops` are all `[]` in all seven regions because they were baked before the
detail query existed. The code paths and tests for them exist; re-baking a region
fills them.

## Tier 2 — national import capability (new in this pass)

`src/lib/geo/pbf.ts` + `scripts/import-pbf.ts` + `scripts/fetch-osm.mjs` let the
whole country be baked offline from one `.osm.pbf` file:

| Command | Effect |
|---|---|
| `node scripts/fetch-osm.mjs` | Prints the byte budget for `algeria-latest.osm.pbf` (≈400 MB) plus baked output; downloads only with `--yes` and verifies MD5 |
| `npm run import:pbf -- --file data/osm/algeria-latest.osm.pbf --places` | Writes `public/data/national-places.json`: **every** city/town/village/hamlet/suburb in Algeria with names, coordinates and populations straight from OSM |
| `npm run import:pbf -- --file … --roads` | Writes `public/data/algeria-roads.json`: motorway/trunk/primary/secondary skeleton, simplified, drawn on the national map |
| `npm run import:pbf -- --file … --around 36.7538,3.0588 --half 1500 --id algiers-big --name Algiers --climate coast --dem` | Bakes one region of any size with real streets + footprints + Terrarium DEM |
| `npm run import:pbf -- --file … --batch towns.json` | Bakes a list of towns in one pass and updates `public/data/regions/index.json` |

The importer reuses **the same** `assembleRegion()` the live Overpass path uses,
so imported regions are schema-identical to the shipped seven and appear in the
menu automatically.

**Verified here:** the full chain (PBF framing → dense nodes → ways → bbox clip →
region JSON → region index) runs against a synthetic PBF fixture, 6 tests, all
green. **Not verified here:** a real 400 MB Geofabrik file, because the sandbox
cannot reach `download.geofabrik.de` (measured: HTTP 000).

## Gaps, stated plainly

1. **10 wilayas missing internal borders** (Natural Earth is a 48-wilaya layer).
2. **No national road network shipped** — one command away, needs the user's network.
3. **No national building coverage.** 4,409 real footprints in seven city cores is
   not a country. A national pass needs the PBF *plus* roughly 1–2 GB of baked
   tiles for the towns you actually want to drive.
4. **No Microsoft/Overture footprint merge.** Dedup/height enrichment is designed
   but not implemented, and neither dataset was reachable.
5. **Terrain outside baked regions** is fetched at runtime from Terrarium tiles
   (user's browser); Copernicus GLO-30 would be better but is unreachable here.
6. **No imagery-based terrain textures.** Land cover shading is procedural.
7. **Landmarks**: 23 real OSM landmark points exist inside the baked regions as
   *mapped massing only* (position + footprint, no bespoke mesh). 17 major
   landmarks are listed in `LANDMARK_REGISTER.csv` as **not acquired**.
