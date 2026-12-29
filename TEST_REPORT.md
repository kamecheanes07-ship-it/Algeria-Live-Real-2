# Test report
## Automated (Node, production simulation code): 18/18 pass
13 vehicle/weather/terrain tests and 5 economy/police/save tests. Figures: PHYSICS_VALIDATION.md.
## Browser gameplay (headless Chromium, software rendering), final build
```
PASS shop/grocery 
PASS shop/refusesPoor 
PASS shop/buyCar 
PASS shop/paint 
PASS shop/furnitureBought 
PASS shop/property 
PASS shop/placed 
PASS shop/outfit 
PASS shop/leftInterior 
PASS play/enterCar 
PASS play/mission_delivery 
PASS play/mission_taxi 
PASS play/mission_race 
PASS play/mission_photo 
PASS play/deliveryPaid 
PASS play/police 
PASS play/policeCleared 
PASS play/population 
PASS play/childDetected 
PASS save/persisted-in-IndexedDB 
PASS api/rejects-outside-Algeria 
PASS api/on-demand-region {"outside":400,"status":200,"id":"osm_35p190_m0p630","roads":184,"buildings":195}
PASS region/ghardaia up=1.00 contact=4 surface=asphalt venues=17 people=18
PASS region/chrea up=0.95 contact=4 surface=snow venues=17 people=7
```
The mission, police and child checks set positions programmatically; they are not human play.
`childDetected` checks the detector; the braking response is not measured by a test.
## Also observed in screenshots
Driving view, both cockpits, rain, night, café interior, football, Algiers, Oran, Constantine, Ghardaïa, Chréa.
## Not tested
Real GPU performance, audio by ear, keyboard feel, touch, offline/PWA install, save-file import via UI, other browsers, long sessions, Tipaza and Tamanrasset in the browser.
