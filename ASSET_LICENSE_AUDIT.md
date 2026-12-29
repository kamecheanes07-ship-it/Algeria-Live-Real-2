# Asset license audit

## Shipped in this repository: no third-party art

`public/assets/` is not part of the repository. Every visible thing is generated in code:

- vehicle and trailer bodies (`src/game/render/vehicleModel.ts`) — procedural meshes from published dimensions;
- characters, animals, police events, props, street furniture, road markings, building facades and roofs;
- sky, weather, materials and audio (synthesised).

That means a checkout has no binary licensing obligations, and every optional asset lookup in the renderer is guarded (`assetsPresent` / `tryModel` / `texture`), so the game runs and looks coherent with the folder missing.

## Optional pack (`npm run assets`)

`scripts/fetch-assets.mjs` can download, convert (FBX→GLB), optimise and catalogue an optional texture/model pack into `public/assets/`. If that pack is fetched and redistributed, these terms apply:

| Kind · author · license | Files |
|---|---|
| vehicle · Kenney · CC0-1.0 | 11 |
| vehicle · Eric Chadwick / Darmstadt Graphics Group (Khronos glTF Sample Assets) · CC-BY-4.0 | 1 |
| character · Quaternius · CC0-1.0 | 12 |
| animal · Quaternius (mirrored listing credits tylerhollow on OpenGameArt) · CC0-1.0 | 5 |
| texture · Poly Haven · CC0-1.0 | 42 |
| prop · Poly Haven · CC0-1.0 | 9 |

`ASSET_CATALOG.json` is the manifest produced by that script (file, bytes, SHA-256, title, author, licence). It currently describes the pack as last built on 2026-12-29; the files themselves are not in git.

Obligations if you ship the pack:

- **Car Concept** (CC BY 4.0) requires credit — the game shows it on the menu screen. Khronos logos and trademarks are excluded from that licence.
- CC0 sets require no attribution but crediting the authors is good practice.

## Geographic data

- **OpenStreetMap** data is ODbL: attribution on the menu screen and in each region file, and derived region JSON stays under ODbL.
- Elevation tiles come from AWS Open Data (Terrarium, SRTM and others) — public domain data.
- Natural Earth (national outline, public domain).

## Caveats

- The Kenney and Quaternius packs come from a third-party GitHub mirror, not the authors' own sites. Licence files were inside those archives and were recorded in the catalogue, but the files were not byte-compared with the originals.
- The animated farm animals appear under two different author credits (Quaternius folder, tylerhollow uploader); both state CC0.
- No game-ripped assets are used, and no manufacturer badges, logos or 3D scans of real cars are included.

This is not legal advice.
