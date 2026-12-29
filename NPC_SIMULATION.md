# NPC simulation
- Characters are procedural (no downloaded rigs): bodies, clothing and animation cycles are generated in code, which is why there are no scanned faces or motion-captured gaits.
- Traffic: lane following on OSM graph (right-hand, one-ways), IDM car-following, driver variation, signals, bump slowing, passenger stops, horn, gridlock creep.
- Pedestrians: adults, elderly, teens, families, chatting groups; walk pavements, sometimes switch side, step away from vehicles.
- Children: football placed away from vehicle roads, or walking with a parent. They react earlier; positions are pushed out of vehicle footprints; the player car auto-brakes and is damped when a child is ahead. No injury or ragdoll exists.
- Animals: rest, feed, walk, flee, group drift. Cats, pigeons, chickens are procedural; cow, sheep, horse, dog are rigged models. No drinking; no goats, donkeys or wildlife.
- Far NPCs update at quarter rate (or freeze if disabled).
Missing: lane changes, overtaking, junction priority, roundabout yield, parking. Traffic cars can clip each other at junctions.
