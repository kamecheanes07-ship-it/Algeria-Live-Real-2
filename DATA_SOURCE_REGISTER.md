# Data source register

Every source this project uses or plans to use, with **what was actually measured**
rather than assumed. The measurements below were taken on 2026-12-29 from the
Arena build sandbox, whose egress is restricted to `api.github.com`,
`github.com`/`codeload.github.com`, `registry.npmjs.org` and `pypi.org`.

Legend — reachability from the sandbox: ✅ reached (HTTP 200) · ⛔ blocked (curl exit 000 / connection failure) · ⚠️ reachable only via a mirror.

## 1. Geographic data

| Source | What it gives | Licence | Sandbox test | Used for | Status |
|---|---|---|---|---|---|
| **Natural Earth 1:10m** (`ne_10m_admin_0_countries`, `ne_10m_admin_1_states_provinces`, `ne_10m_populated_places`) via `github.com/nvkelso/natural-earth-vector` | National outline, internal admin-1 boundaries, towns with populations | Public domain | ✅ cloned with `git clone --filter=blob:none --sparse` (1.2 GB checkout, only Algeria extracted) | `public/data/algeria.json` (outline, 48 wilayas, 51 towns) and `public/data/places.json` | **In use** |
| **OpenStreetMap PBF** (`download.geofabrik.de/africa/algeria-latest.osm.pbf`) | Real streets, building footprints, amenities, place nodes for the whole country | ODbL 1.0 | ⛔ `curl` → 000 (mirror unreachable from sandbox) | Offline importer `scripts/import-pbf.ts` + `src/lib/geo/pbf.ts` | **Pipeline built, data must be fetched on the user's machine** |
| **OpenStreetMap Overpass / API** | Live region builds around any clicked coordinate | ODbL 1.0 | ⛔ `overpass-api.de` → 000 | Existing `/api/regions` live path | Works only from normal networks; not relied on for national coverage |
| **OpenStreetMap raster tiles** | Old basemap layer | ODbL 1.0 + tile usage policy | ⛔ (and previously 403) | — | **Banned by the directive**; replaced by local geometry |
| **Microsoft GlobalMLBuildingFootprints** | ML building footprints (DZA tiles) | CDLA-Permissive 2.0 (OSM-derived parts ODbL) | ⛔ (Azure blob host unreachable) | Planned dedup against OSM footprints | Not acquired |
| **Overture Maps buildings** (S3 `overturemaps-us-west-2`) | Building heights/geometry in GeoParquet | ODbL 1.0 (OSM portion) / CDLA-Permissive 2.0 (ML portion) | ⛔ S3 → 000 | Planned third footprint source; no GDAL in sandbox so a pure-JS GeoParquet reader would be needed | Not acquired |
| **Copernicus DEM GLO-30/GLO-90** (dataspace.copernicus.eu) | Real terrain | Copernicus licence, attribution required | ⛔ 000 (auth wall anyway) | Planned replacement for the Terrarium tiles | Not acquired |
| **AWS Terrarium DEM** (`elevation-tiles-prod`) | Elevation used at runtime | SRTM/others, public | ⛔ 000 from sandbox; ✅ works in the user's browser (existing regions were built with it) | `elevation()` in `src/lib/geo/build.ts` | In use (runtime, user network) |
| **ESA WorldCover 10 m** | Land cover for terrain shading | CC BY 4.0 | ⛔ 000 | Planned terrain texturing | Not acquired |
| **Sentinel-2 / OpenAerialMap** | Satellite/aerial imagery | Copernicus / per-image | ⛔ 000 | Not permitted as game textures without a per-image licence review | Not acquired |
| **ASAL Géoportail REST** (`geoportail.asal.dz`) | Algerian national geodata | Unknown/terms unclear | ⛔ 000 | Would be the authoritative source for the 58 wilayas and land registry layers | Not acquired — licence must be read first |
| **Visicom "Algeria 3D cities" (2019 catalogue)** | Commercial 3D city meshes | Commercial | ⛔ 000 | — | **Not purchased** (directive forbids purchase without approval) |
| **Cesium OSM Buildings / World Terrain** | Streamed 3D + terrain | Apache-2.0 client, data licences vary | ⛔ 000 | Not used: streaming-only, and the directive's target GPU cannot run it | Rejected |
| **Google Photorealistic 3D Tiles** | Photoreal meshes | Google ToS: no caching/redistribution | ⛔ 000 | — | **Prohibited** by the directive: never downloaded, archived or redistributed |

**National boundary caveat:** Natural Earth's admin-1 layer has **48** wilayas.
Algeria has **58** since the 2019/2021 reorganisation, so ten new wilayas are
missing internal borders (their territories are still inside the national outline).
The authoritative fix is the ASAL dataset or OSM `admin_level=4` relations —
neither could be fetched here.

## 2. Vehicles, sound, textures, people

| Source | What | Licence | Sandbox test | Status |
|---|---|---|---|---|
| Manufacturer spec sheets (public PDFs/web) | Dimensions, masses, torque, gear ratios, towing | Facts, not copyrightable expression | n/a (figures already in `src/game/sim/vehicleSpecs.ts`) | **In use** — numbers only, no artwork |
| TurboSquid / CGTrader / Sketchfab / RenderHub (e.g. Algiers/DZ car models, Mercedes C-Class etc.) | Real licensed 3D vehicle models with interiors | Per-model commercial licence, paid or non-commercial | ⛔ 000 | **Not acquired** (paid or licence-restricted; needs user approval and a licence record per file) |
| Mixamo | Rigged characters/animations | Adobe: royalty-free for use in projects | ⛔ 000 | Not acquired |
| Quaternius | Low-poly props (QAL) | QAL: may not redistribute assets as standalone files | ⛔ 000 | Not used; QAL conflicts with shipping assets in a public repo |
| Poly Haven (HDRIs/textures), ambientCG | Materials and lighting | CC0 | ⛔ 000 | Not acquired yet (CC0 is safe to ship) |
| Sonniss GDC bundle / Freesound | Sound effects | Sonniss: royalty-free; Freesound: per-file CC | ⛔ 000 | Not acquired |

## 3. Software

| Package | Version | Licence | Role |
|---|---|---|---|
| `next`, `react`, `three`, `@dimforge/rapier3d-compat` | 16.4.6 / 19.2.6 / 0.188 / 0.21 | MIT / Apache-2.0 | App, rendering, physics |
| `osm-pbf-parser` | 2.3.0 | MIT | Streaming OSM PBF decode |
| `pbf` (dev) | 3.x | BSD-3-Clause | Test fixture PBF writer |
| `pngjs` | 7 | MIT | Terrarium DEM decoding |

## 4. What the sandbox could not do (and how the work compensates)

* No GDAL/`ogr2ogr`/`osmium`/`7z` — PBF and (planned) GeoParquet handling is
  pure JavaScript, verified with a synthetic PBF fixture in `tests/pbf.test.ts`.
* No browser/Chromium — no screenshots, no in-browser FPS numbers. Every
  performance figure in `PERFORMANCE_REPORT.md` is a scene-graph count from
  headless tests, never an FPS claim.
* 18 GB free disk and ~1 MB/s of reachable bandwidth — a 400 MB national PBF
  plus baked tiles cannot be produced here; `scripts/fetch-osm.mjs` prints a
  disk budget and requires `--yes` before downloading anything.
