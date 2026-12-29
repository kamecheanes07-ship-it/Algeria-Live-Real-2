export type Drive = "FWD" | "RWD" | "AWD";

export interface VehicleSpec {
  id: string;
  name: string;
  classLabel: string;
  model: string;
  mass: number;
  length: number;
  width: number;
  wheelbase: number;
  track: number;
  cgHeight: number;     // above ground at rest
  wheelRadius: number;
  drive: Drive;
  peakTorque: number;   // Nm
  peakRpm: number;
  maxRpm: number;
  idleRpm: number;
  gears: number[];
  reverse: number;
  final: number;
  brakeTorque: number;  // total Nm
  brakeBias: number;    // front share
  springHz: number;
  damping: number;      // damping ratio
  antiRoll: number;     // N/m
  cd: number;
  area: number;
  maxSteer: number;
  gripFactor: number;
  diffLock: number;     // Nm per rad/s of wheel-speed difference
  price: number;        // DZD (fictional economy)
}

const G5 = [3.73, 2.05, 1.39, 1.03, 0.82];
const G6 = [3.6, 2.1, 1.45, 1.1, 0.88, 0.73];

const base = {
  wheelRadius: 0.31, maxRpm: 6300, idleRpm: 850, gears: G5, reverse: 3.55, final: 4.2, brakeBias: 0.66,
  springHz: 1.55, damping: 0.55, antiRoll: 14000, cd: 0.33, area: 2.1, maxSteer: 0.6, gripFactor: 1, diffLock: 0,
};

// Fictional models representing vehicle classes common on Algerian roads. No manufacturer assets or badges are used.
export const VEHICLES: VehicleSpec[] = [
  { ...base, id: "citadine", name: "Kahina 1.2", classLabel: "City hatchback", model: "hatchbackSports", mass: 1050, length: 3.95, width: 1.72, wheelbase: 2.47, track: 1.47, cgHeight: 0.52, drive: "FWD", peakTorque: 118, peakRpm: 4200, brakeTorque: 2900, price: 1_450_000 },
  { ...base, id: "berline", name: "Numidia 1.6", classLabel: "Compact sedan", model: "sedan", mass: 1220, length: 4.35, width: 1.74, wheelbase: 2.63, track: 1.49, cgHeight: 0.53, drive: "FWD", peakTorque: 155, peakRpm: 4000, brakeTorque: 3400, price: 2_200_000 },
  { ...base, id: "sport", name: "Djurdjura RS", classLabel: "Sports sedan", model: "sedanSports", mass: 1340, length: 4.45, width: 1.82, wheelbase: 2.7, track: 1.55, cgHeight: 0.47, drive: "RWD", peakTorque: 290, peakRpm: 4500, maxRpm: 6900, gears: G6, final: 3.7, brakeTorque: 4600, springHz: 1.95, damping: 0.65, antiRoll: 24000, gripFactor: 1.08, diffLock: 40, price: 4_800_000 },
  { ...base, id: "suv", name: "Aurès 4x4", classLabel: "SUV", model: "suv", mass: 1650, length: 4.5, width: 1.86, wheelbase: 2.67, track: 1.57, cgHeight: 0.68, wheelRadius: 0.35, drive: "AWD", peakTorque: 280, peakRpm: 2400, maxRpm: 4800, gears: G6, final: 3.9, brakeTorque: 4800, springHz: 1.4, cd: 0.38, area: 2.6, diffLock: 25, price: 4_200_000 },
  { ...base, id: "fourgon", name: "Mitidja Cargo", classLabel: "Small van", model: "van", mass: 1520, length: 4.3, width: 1.8, wheelbase: 2.75, track: 1.52, cgHeight: 0.72, drive: "FWD", peakTorque: 200, peakRpm: 2200, maxRpm: 4600, final: 4.0, brakeTorque: 4000, springHz: 1.5, cd: 0.4, area: 2.9, price: 2_600_000 },
  { ...base, id: "pickup", name: "Hoggar Pick-up", classLabel: "Pickup", model: "truck", mass: 1950, length: 5.1, width: 1.85, wheelbase: 3.05, track: 1.55, cgHeight: 0.74, wheelRadius: 0.37, drive: "RWD", peakTorque: 340, peakRpm: 2200, maxRpm: 4400, gears: G6, final: 3.9, brakeTorque: 5400, brakeBias: 0.62, springHz: 1.65, damping: 0.5, cd: 0.44, area: 2.8, gripFactor: 0.94, price: 3_900_000 },
  { ...base, id: "concept", name: "Sahara Concept", classLabel: "Concept coupé (modelled interior)", model: "carConcept", mass: 1420, length: 4.4, width: 2.05, wheelbase: 2.8, track: 1.66, cgHeight: 0.43, wheelRadius: 0.36, drive: "AWD", peakTorque: 420, peakRpm: 4800, maxRpm: 7400, gears: G6, final: 3.6, brakeTorque: 5600, springHz: 2.1, damping: 0.68, antiRoll: 30000, cd: 0.29, area: 2.0, gripFactor: 1.15, diffLock: 50, price: 9_500_000 },
];

export const vehicleById = (id: string) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[1];
