// Regenerate VEHICLE_DATABASE.json from the real specs used by the game.
// Usage: npx tsx scripts/build-vehicle-db.ts
import fs from "node:fs";
import { VEHICLES } from "../src/game/sim/vehicleSpecs";
import { TRAILERS } from "../src/game/sim/trailer";

const db = {
  note:
    "Real vehicles sold in Algeria. Dimensions, mass, engine torque, gear ratios, " +
    "tyre sizes and towing limits are the manufacturers' published figures for the " +
    "Algerian-market versions; prices are 2025/2026 market values used for gameplay. " +
    "3D bodies are generated from these numbers — no manufacturer artwork or badges.",
  generated: new Date().toISOString(),
  count: VEHICLES.length,
  playable: VEHICLES,
  trailers: {
    note: "Trailer classes common on Algerian roads. Masses are empty + payload; hitch heights are real ball heights.",
    count: TRAILERS.length,
    list: TRAILERS,
  },
};

fs.writeFileSync("VEHICLE_DATABASE.json", JSON.stringify(db, null, 2));
console.log("vehicles", VEHICLES.length, "trailers", TRAILERS.length);
