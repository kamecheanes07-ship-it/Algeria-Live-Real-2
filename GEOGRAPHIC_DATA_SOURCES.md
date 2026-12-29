# Geographic data
- Streets, buildings, land use, places of interest: **OpenStreetMap** (ODbL) through Overpass mirrors, with the OSM API as a sparing fallback.
- Elevation: **Terrarium tiles** on AWS Open Data (SRTM and other sources, not Copernicus GLO-30), resampled to 10 m and smoothed.
- National map: **Natural Earth** (public domain): outline, major roads, places.
Regions: Alger Centre, Oran, Constantine, Tipaza, Chréa, Ghardaïa, Tamanrasset (`scripts/build-regions.ts`).
Estimates and additions: missing building heights are estimated (flagged `hEst`); facades and vegetation are procedural; some signals, road damage, speed bumps and, where OSM has no matching POI, businesses are invented for gameplay. Unmapped roads and buildings are not fabricated. No water polygons from relations or coastlines: the sea is derived from elevation.
