# Release checklist

Verified in the development sandbox (2026-12-29):

- [x] `npm run typecheck` — clean
- [x] `npm run build` — succeeds, including without `DATABASE_URL`
- [x] `npm test` — 31/31 (physics, trailer, economy, render, incl. headless world/prop/interior builds)
- [x] Game runs and looks coherent with **no** `public/assets` folder (everything procedural)
- [x] Attribution for OSM (ODbL) and elevation on the menu screen
- [x] No third-party binary art vendored; optional pack terms documented in ASSET_LICENSE_AUDIT.md
- [ ] `npx eslint .` clean — 8 pre-existing `react-hooks` errors in `src/components/GameApp.tsx` and 2 warnings in `tests/e2e/*.mjs`
- [ ] Browser gameplay flows (`tests/e2e/*.mjs`) — needs Chromium/Playwright, unavailable here
- [ ] Rebuild the 7 prebaked region tiles with the 2026 street-furniture query (needs Overpass access)
- [ ] Performance on the target hardware (i3-2120 + GT 610), Low preset, 30 FPS goal
- [ ] Human playtest of handling, towing, audio and controls
- [ ] Offline / PWA install test
- [ ] Rate limiting and caching headers on `/api/regions` before public exposure
- [ ] Legal review of the optional asset pack if it is ever shipped
- [ ] Publication (needs the owner's approval)
