# Next steps

Ordered, honest, and split by **who can do it**. Part A needs a normal internet
connection (this build sandbox only reaches npm and GitHub — measured in
`DATA_SOURCE_REGISTER.md`); Part B is work that can be done inside the sandbox in a
later session.

## A. On your machine (network required) — highest value first

### A1. Get the real national street data (≈400 MB, one command each)

```bash
node scripts/fetch-osm.mjs              # prints the byte budget, downloads nothing
node scripts/fetch-osm.mjs --yes        # downloads data/osm/algeria-latest.osm.pbf + verifies MD5
```

Then, in the same checkout:

```bash
# 1. every settlement in Algeria, from OSM: names, coordinates, populations
npm run import:pbf -- --file data/osm/algeria-latest.osm.pbf --places

# 2. the national road skeleton for the map (motorway → secondary, simplified)
npm run import:pbf -- --file data/osm/algeria-latest.osm.pbf --roads

# 3. bake any city you want to drive, at any size
npm run import:pbf -- --file data/osm/algeria-latest.osm.pbf \
  --around 35.5559,6.1741 --half 1500 --id batna --name Batna --climate inland --dem
```

`--places` is the cheap one (single pass, tens of MB of RAM) and immediately turns
the 97-place menu into a national one. `--roads` is the same cost. Region baking is
the expensive part: ~6 MB of JSON per 2.4 km × 2.4 km at standard detail, and a
national pass over 20 cities will take 30–90 minutes and a few hundred MB.

**Report back:** the console lines the importer prints (nodes seen, roads,
buildings, KB per region). They are the evidence needed to replace the estimates in
`GEOGRAPHIC_COVERAGE.md` with measurements.

### A2. Buildings with real heights (the biggest accuracy gap)

94 % of the shipped buildings have estimated heights. In order of legality and
value:

1. **OSM `building:levels` is already used where present** — no work needed.
2. **Microsoft GlobalMLBuildingFootprints (CDLA-Permissive 2.0)** — download the DZA
   quadkeys, then dedup against OSM footprints by IoU > 0.6. Adds footprints where
   OSM has none; heights come only from the dataset's own property.
3. **Overture Maps buildings (ODbL / CDLA-Permissive 2.0)** — GeoParquet; needs either
   GDAL locally (`ogr2ogr`) or a pure-JS reader. Includes `height` where sources have it.
4. Never invent a height: the `hEst` flag exists so estimated values stay visible.

### A3. Terrain

```bash
# Copernicus DEM GLO-30 (free, attribution required) replaces the Terrarium fallback
# Register at dataspace.copernicus.eu, download the 1°×1° GeoTIFFs covering Algeria
```
Store as `.hgt`/GeoTIFF next to the PBF and extend `elevation()` to read them
locally instead of fetching PNGs per region.

### A4. Landmarks (17 are registered as "not acquired")

For each row in `LANDMARK_REGISTER.csv` with `status = not acquired`, the requirement is:
a model under a licence that permits redistribution, a measured footprint + height,
and an interior/exterior decision. Priority: Djamaa el Djazaïr, Maqam Echahid,
Casbah, Sidi M'Cid bridge, Timgad's arch and theatre, M'Zab ksour.

### A5. Vehicles with interiors

No real car model with an interior could be acquired legally here. Options, in
licence order: (a) CC0/CC-BY models from Poly Haven-style sources, (b) a paid
Sketchfab/TurboSquid licence **with your explicit approval**, (c) keep extending the
procedural bodies (currently exterior-only, `VEHICLE_REGISTER.csv`). Blender is
excluded by the directive, so any import must go through `gltf-transform` /
`fbx2gltf` in Node.

## B. In the sandbox next (no network needed)

1. **National tile batching.** `--batch` exists; add `--grid step=0.05` to generate a
   towns list from `algeria.json`'s 51 towns automatically, then a resume file so a
   90-minute run can be interrupted.
2. **Streaming budget.** `/api/regions` currently builds on demand with no auth;
   add a per-IP token bucket and a size cap before exposing it publicly.
3. **National index UI.** Read `public/data/national-places.json` when present and
   use it instead of the static 97-place list, with wilaya grouping and Arabic
   names (`name:int` is already captured by the importer).
4. **Façade variety by wilaya.** Ghardaïa's M'Zab fabric (earth plaster, no
   balconies, crenellated parapets) looks wrong with the Algiers palette; parameterise
   `FacadeStyle` by region climate/architecture style.
5. **Street furniture re-bake.** Every shipped region has empty `trees`/`lamps`/
   `crossings`/`stops`; re-baking with the detail query fills them (needs network —
   Overpass works from your machine).
6. **Docs**: keep `GEOGRAPHIC_COVERAGE.md` and `ASSET_MANIFEST.csv` regenerated
   whenever data changes (`npm run build:registers`).

## C. Explicitly blocking, needs a decision from you

| Decision | Why it matters |
|---|---|
| Any **paid** asset purchase (Sketchfab/TurboSquid/RenderHub/CGTrader, Visicom 3D cities) | The directive forbids spending without approval. A single licensed city block or car interior is the only way past the "no interiors" limit. |
| Redistribution of **NC-licensed** Freesound/CC assets | This project ships publicly; NC is incompatible. |
| Whether the public `/api/regions` should be authenticated | It currently fetches from Overpass on demand. |

## D. What not to do (decided, with reasons)

* Do not point the game at OSM raster tiles (403, and the directive bans bulk use).
* Do not cache or re-serve Google Photorealistic 3D Tiles.
* Do not claim Ultra settings on the i3-2120 + GT 610: the honest default there is
  Very Low (see `PERFORMANCE_REPORT.md`).
* Do not call an estimated height or a procedural façade "surveyed".
