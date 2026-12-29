# Project status
**Playable early release, not the complete product in the directive.** "Partial" means code exists and runs but the milestone's scope is not met.

| Milestone | State | Notes |
|---|---|---|
| 0 Environment/engine | Partial | Choice made by reasoning; engines were not benchmarked against each other |
| 1 Web + graphics foundation | Done | |
| 2 Asset pipeline | Done | `scripts/fetch-assets.mjs` |
| 3 Algerian driving scene | Partial | Real geography; low-poly models, procedural facades, not photoreal |
| 4 Vehicle physics | Done for the simplified model | Node tests; not validated against real vehicles |
| 5 Weather + surfaces | Done | |
| 6 Walkable player | Partial | No dedicated run/jump animation |
| 7 Pedestrians/traffic/animals | Partial | No lane changes, junction priority or roundabout yielding |
| 8 Buildings/shops/properties | Partial | Interiors are generic rooms, not the building's real shape |
| 9 Economy/missions/police | Done (simple) | |
| 10 Nationwide coverage | Partial | 7 prebaked areas, on-demand 1×1 km anywhere mapped; no seamless countrywide driving |
| 11 Vehicle collection/customisation | Partial | 7 fictional vehicles, paint only; no real makes |
| 12 Storage/PWA | Partial | Offline caches what has been visited; offline mode not tested |
| 13 Minimum hardware | **Not verified** | No access to a GT 610 or any GPU |
| 14 QA/release | Partial | See RELEASE_CHECKLIST.md |
