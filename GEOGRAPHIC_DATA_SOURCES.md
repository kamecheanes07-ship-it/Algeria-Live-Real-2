# Geographic data

Everything in the world comes from real data; nothing about the street layout is invented.

## Streets, buildings, furniture — OpenStreetMap

Fetched from Overpass (`overpass.private.coffee`, `overpass.kumi.systems`, `maps.mail.ru`, `overpass-api.de`, tried in that order) with `api.openstreetmap.org/api/0.6/map.json` as a last-resort fallback for small areas. Licence **ODbL**; attribution is on the menu screen and in every region JSON.

Tags that change what is built:

| Data | OSM tags | Effect in game |
|---|---|---|
| Roads | `highway` class, `oneway`, `lanes`, `maxspeed`, `surface`, `smoothness`, `bridge`, `tunnel`, `junction=roundabout` | Geometry, lane count and width, surface friction, speed limits, one-way traffic, raised bridges, roundabouts |
| Sidewalks | `sidewalk`, `sidewalk:*`, `sidewalk:width` | Kerbs and pavement strips beside the carriageway |
| Crossings | `highway=crossing` | Zebra stripes with orientation |
| Lighting | `highway=street_lamp` | Lamp posts (and `lit` on roads for the traffic system) |
| Vegetation | `natural=tree`, `natural=tree_row`, `landuse=forest`, `leisure=park` | Palms, olives, pines and generic trees with crowns; parks |
| Boundaries | `barrier=*`, `man_made=wall`, `fence`, `hedge` | Walls, fences, hedges and guard rails at their mapped height |
| Buildings | footprint, `building:levels`, `height`, `roof:shape`, `name`, `shop`, `amenity` | Footprint and storeys, estimated flag when height is missing, flat/gabled/hipped/pyramidal/dome roofs, shop names on facades |
| Water, sand, farmland, pitches | `natural=water`, `natural=sand`, `landuse=farmland`, `leisure=pitch` | Surface areas (the sea itself is derived from elevation, not from water relations) |
| Transit | `highway=bus_stop`, tram stops | Stops in the traffic system |

Coverage is whatever OSM has: dense in Algiers, Oran and Constantine, sparse in the deep south.

## Elevation — Terrarium tiles

`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` (zoom 14, AWS Open Data; SRTM and other sources, not Copernicus GLO-30). Decoded as `R*256 + G + B/256 − 32768` metres, resampled to a **10 m** grid (standard) or **5 m** grid (high detail), smoothed, and stored in decimetres row-major so the physics and renderer share one ground function.

## Places and coverage

- `public/data/places.json` — **71 named places across 34 wilayas** (Alger Centre, Bab El Oued, Sidi M'Hamed, El Biar, Oran, Constantine, Annaba, Batna, Tlemcen, Ghardaïa, Tamanrasset…), searchable in the menu; picking one builds that area on demand.
- `public/data/algeria.json` — national outline and major-road map for the menu's national view (Natural Earth, public domain).
- Tile sizes from the menu: **1, 2 or 4 km²** (300 m half-extent is also accepted by the API for very small builds). The API rejects anything outside Algeria's bounding box.
- `public/data/regions/` — seven prebaked areas: Alger Centre, Oran front de mer, Constantine, Tipaza, Chréa, Ghardaïa, Tamanrasset. These were baked before the 2026 street-furniture query, so they lack lanes/sidewalks/trees/lamps/walls/crossings; rebuild with `npm run build:regions` to refresh them.
- Region IDs for on-demand builds look like `osm_36p7708_3p0578_500_standard`.

## What is estimated or invented

- Missing building heights are estimated from the building type and flagged `hEst`.
- Missing lane counts, speed limits and sidewalk widths are inferred from the road class.
- Facade materials, vegetation species mix, some street lamps, road damage, speed bumps and a few police events are procedural gameplay additions.
- Unmapped streets and buildings are **not** fabricated — if OSM does not have a street, it is not in the world.
- Place and shop names are only used when OSM has a `name`; no business names are invented.

Build times depend entirely on the public servers: a 1 km² standard tile is usually under a minute, 4 km² with the 5 m DEM can take several minutes. Results are cached (memory: last 12; PostgreSQL: up to 200).
