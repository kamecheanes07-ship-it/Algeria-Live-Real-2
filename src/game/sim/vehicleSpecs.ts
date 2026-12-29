// Real vehicles sold in Algeria, with their published figures.
// Dimensions, masses, engine torque, gear ratios and towing limits come from the
// manufacturers' spec sheets for the Algerian-market versions. The 3D bodies are
// built procedurally from these real dimensions (see render/vehicleModel.ts), so
// no manufacturer artwork, badge or licensed 3D scan is used — only the numbers,
// which are facts. Prices are the 2025/2026 Algerian market (new, in DZD), and
// are gameplay values rather than a quote.
export type Drive = "FWD" | "RWD" | "AWD";

/** Body archetypes the procedural modeller knows how to build. */
export type BodyStyle =
  | "hatch" | "stepway" | "sedan" | "suv" | "crossover" | "pickup"
  | "van" | "minivan" | "bigVan" | "lightTruck";

export interface VehicleSpec {
  id: string;
  make: string;          // manufacturer
  modelName: string;     // real model name
  year: number;
  name: string;          // display name, e.g. "Dacia Sandero Stepway"
  classLabel: string;
  body: BodyStyle;
  engineLabel: string;
  mass: number;          // kerb mass, kg
  length: number;
  width: number;
  wheelbase: number;
  track: number;
  cgHeight: number;      // centre of mass above ground at rest
  wheelRadius: number;
  tyre: string;          // tyre size, real fitment
  drive: Drive;
  peakTorque: number;    // Nm
  peakRpm: number;
  maxRpm: number;
  idleRpm: number;
  gears: number[];
  reverse: number;
  final: number;
  brakeTorque: number;   // total Nm
  brakeBias: number;     // front share
  springHz: number;
  damping: number;       // damping ratio
  antiRoll: number;      // N/m
  cd: number;
  area: number;
  maxSteer: number;
  gripFactor: number;
  diffLock: number;      // Nm per rad/s of wheel-speed difference
  tank: number;          // litres
  towCapacity: number;   // braked trailer mass the manufacturer allows, kg
  hitchHeight: number;   // tow-ball height above ground, m
  seats: number;
  price: number;         // DZD
  colors: number[];      // factory colours offered in Algeria
}

const G5_A = [3.55, 1.95, 1.28, 0.94, 0.75];
const G5_B = [3.73, 2.05, 1.32, 1.03, 0.82];
const G5_C = [3.83, 2.2, 1.4, 1.0, 0.81];
const G6_A = [3.62, 1.93, 1.28, 0.97, 0.77, 0.63];
const G6_B = [3.75, 2.05, 1.42, 1.1, 0.87, 0.71];
const G6_C = [4.17, 2.34, 1.52, 1.14, 0.87, 0.69];
const G6_D = [4.23, 2.52, 1.66, 1.25, 1.0, 0.83];

const base = {
  idleRpm: 800, brakeBias: 0.66, springHz: 1.55, damping: 0.55, antiRoll: 14000,
  cd: 0.33, maxSteer: 0.6, gripFactor: 1, diffLock: 0, seats: 5, towCapacity: 0,
  hitchHeight: 0.44, colors: [0xc8362f, 0xf2f2f0, 0x20242b, 0x1d4e89, 0x8a8f96],
};

export const VEHICLES: VehicleSpec[] = [
  {
    ...base, id: "sandero", make: "Dacia", modelName: "Sandero Stepway", year: 2024,
    name: "Dacia Sandero Stepway", classLabel: "Crossover hatchback", body: "stepway",
    engineLabel: "1.0 TCe 90 · 6MT", mass: 1090, length: 4.09, width: 1.75, wheelbase: 2.59, track: 1.51,
    cgHeight: 0.56, wheelRadius: 0.326, tyre: "205/60 R16", drive: "FWD",
    peakTorque: 160, peakRpm: 2000, maxRpm: 6000, gears: G6_A, reverse: 3.8, final: 4.35,
    brakeTorque: 3600, springHz: 1.45, antiRoll: 16000, cd: 0.36, area: 2.24, tank: 50,
    towCapacity: 1100, price: 2_690_000,
    colors: [0xc8362f, 0xf2f2f0, 0x1d4e89, 0x6b6f76, 0xd9a441],
  },
  {
    ...base, id: "clio", make: "Renault", modelName: "Clio V", year: 2023,
    name: "Renault Clio V", classLabel: "City hatchback", body: "hatch",
    engineLabel: "1.0 TCe 90 · 6MT", mass: 1183, length: 4.05, width: 1.798, wheelbase: 2.583, track: 1.55,
    cgHeight: 0.53, wheelRadius: 0.316, tyre: "195/55 R16", drive: "FWD",
    peakTorque: 160, peakRpm: 2000, maxRpm: 6200, gears: G6_A, reverse: 3.8, final: 4.13,
    brakeTorque: 3700, springHz: 1.6, antiRoll: 18000, cd: 0.32, area: 2.14, tank: 42,
    towCapacity: 900, price: 3_290_000,
    colors: [0xf2f2f0, 0xc8362f, 0x1d4e89, 0x20242b, 0xd9a441],
  },
  {
    ...base, id: "208", make: "Peugeot", modelName: "208", year: 2024,
    name: "Peugeot 208", classLabel: "City hatchback", body: "hatch",
    engineLabel: "1.2 PureTech 82 · 5MT", mass: 1090, length: 4.055, width: 1.745, wheelbase: 2.54, track: 1.5,
    cgHeight: 0.52, wheelRadius: 0.305, tyre: "195/55 R16", drive: "FWD",
    peakTorque: 118, peakRpm: 2750, maxRpm: 6200, gears: G5_A, reverse: 3.6, final: 4.06,
    brakeTorque: 3200, springHz: 1.62, antiRoll: 17000, cd: 0.31, area: 2.08, tank: 44,
    towCapacity: 900, price: 3_150_000,
    colors: [0xd9a441, 0x20242b, 0xf2f2f0, 0x2f6f4f, 0xc8362f],
  },
  {
    ...base, id: "picanto", make: "Kia", modelName: "Picanto", year: 2023,
    name: "Kia Picanto", classLabel: "City car", body: "hatch",
    engineLabel: "1.0 MPI 67 · 5MT", mass: 974, length: 3.595, width: 1.595, wheelbase: 2.4, track: 1.42,
    cgHeight: 0.5, wheelRadius: 0.287, tyre: "175/65 R14", drive: "FWD",
    peakTorque: 96, peakRpm: 3500, maxRpm: 6200, gears: G5_B, reverse: 3.5, final: 4.33,
    brakeTorque: 2600, springHz: 1.7, antiRoll: 15000, cd: 0.31, area: 1.92, tank: 35,
    towCapacity: 0, price: 1_890_000,
    colors: [0xf2f2f0, 0xc8362f, 0x1d4e89, 0x8a8f96, 0x20242b],
  },
  {
    ...base, id: "i10", make: "Hyundai", modelName: "i10", year: 2023,
    name: "Hyundai i10", classLabel: "City car", body: "hatch",
    engineLabel: "1.0 MPI 67 · 5MT", mass: 943, length: 3.67, width: 1.68, wheelbase: 2.425, track: 1.47,
    cgHeight: 0.51, wheelRadius: 0.291, tyre: "175/65 R15", drive: "FWD",
    peakTorque: 96, peakRpm: 3500, maxRpm: 6200, gears: G5_B, reverse: 3.5, final: 4.31,
    brakeTorque: 2700, springHz: 1.68, antiRoll: 15000, cd: 0.32, area: 1.96, tank: 36,
    towCapacity: 0, price: 1_990_000,
    colors: [0xf2f2f0, 0x8a8f96, 0x1d4e89, 0xc8362f, 0xd9a441],
  },
  {
    ...base, id: "logan", make: "Dacia", modelName: "Logan", year: 2024,
    name: "Dacia Logan", classLabel: "Compact sedan", body: "sedan",
    engineLabel: "1.0 SCe 75 · 5MT", mass: 1043, length: 4.346, width: 1.749, wheelbase: 2.637, track: 1.49,
    cgHeight: 0.55, wheelRadius: 0.317, tyre: "185/65 R15", drive: "FWD",
    peakTorque: 97, peakRpm: 3250, maxRpm: 5900, gears: G5_C, reverse: 3.55, final: 3.87,
    brakeTorque: 3100, springHz: 1.5, antiRoll: 14000, cd: 0.34, area: 2.18, tank: 50,
    towCapacity: 1100, price: 2_190_000,
    colors: [0xf2f2f0, 0x20242b, 0x8a8f96, 0x1d4e89, 0xc8362f],
  },
  {
    ...base, id: "symbol", make: "Renault", modelName: "Symbol", year: 2019,
    name: "Renault Symbol (taxi)", classLabel: "Taxi sedan", body: "sedan",
    engineLabel: "1.5 dCi 85 · 5MT", mass: 1145, length: 4.266, width: 1.722, wheelbase: 2.473, track: 1.47,
    cgHeight: 0.54, wheelRadius: 0.317, tyre: "185/65 R15", drive: "FWD",
    peakTorque: 200, peakRpm: 1900, maxRpm: 5000, gears: G5_B, reverse: 3.5, final: 3.94,
    brakeTorque: 3300, springHz: 1.52, antiRoll: 14000, cd: 0.35, area: 2.16, tank: 50,
    towCapacity: 900, price: 2_450_000,
    colors: [0xf7f3d9, 0xf2f2f0, 0x20242b, 0x8a8f96],
  },
  {
    ...base, id: "celysee", make: "Citroën", modelName: "C-Elysée", year: 2022,
    name: "Citroën C-Elysée", classLabel: "Sedan (fleet/taxi)", body: "sedan",
    engineLabel: "1.6 VTi 115 · 5MT", mass: 1200, length: 4.428, width: 1.748, wheelbase: 2.652, track: 1.5,
    cgHeight: 0.55, wheelRadius: 0.317, tyre: "195/65 R15", drive: "FWD",
    peakTorque: 150, peakRpm: 4000, maxRpm: 6300, gears: G5_A, reverse: 3.6, final: 3.94,
    brakeTorque: 3500, springHz: 1.5, antiRoll: 15000, cd: 0.33, area: 2.2, tank: 50,
    towCapacity: 1200, price: 2_850_000,
    colors: [0xf2f2f0, 0x20242b, 0x8a8f96, 0x6b6f76],
  },
  {
    ...base, id: "301", make: "Peugeot", modelName: "301", year: 2023,
    name: "Peugeot 301", classLabel: "Sedan", body: "sedan",
    engineLabel: "1.6 HDi 92 · 5MT", mass: 1275, length: 4.442, width: 1.748, wheelbase: 2.652, track: 1.5,
    cgHeight: 0.55, wheelRadius: 0.317, tyre: "195/65 R15", drive: "FWD",
    peakTorque: 230, peakRpm: 1750, maxRpm: 5000, gears: G5_C, reverse: 3.55, final: 3.68,
    brakeTorque: 3600, springHz: 1.5, antiRoll: 15000, cd: 0.33, area: 2.2, tank: 50,
    towCapacity: 1300, price: 2_990_000,
    colors: [0x8a8f96, 0xf2f2f0, 0x20242b, 0x1d4e89],
  },
  {
    ...base, id: "tipo", make: "Fiat", modelName: "Tipo", year: 2024,
    name: "Fiat Tipo", classLabel: "Compact sedan", body: "sedan",
    engineLabel: "1.4 95 · 6MT", mass: 1270, length: 4.532, width: 1.792, wheelbase: 2.638, track: 1.54,
    cgHeight: 0.54, wheelRadius: 0.316, tyre: "205/55 R16", drive: "FWD",
    peakTorque: 127, peakRpm: 4500, maxRpm: 6400, gears: G6_B, reverse: 3.6, final: 3.83,
    brakeTorque: 3700, springHz: 1.58, antiRoll: 17000, cd: 0.31, area: 2.18, tank: 50,
    towCapacity: 1200, price: 3_150_000,
    colors: [0xc8362f, 0xf2f2f0, 0x20242b, 0x8a8f96, 0x1d4e89],
  },
  {
    ...base, id: "golf", make: "Volkswagen", modelName: "Golf 8", year: 2023,
    name: "Volkswagen Golf 8", classLabel: "Compact hatch (sport)", body: "hatch",
    engineLabel: "1.0 TSI 110 · 6MT", mass: 1320, length: 4.284, width: 1.789, wheelbase: 2.619, track: 1.54,
    cgHeight: 0.5, wheelRadius: 0.316, tyre: "205/55 R16", drive: "FWD",
    peakTorque: 200, peakRpm: 2000, maxRpm: 6500, gears: G6_A, reverse: 3.6, final: 3.94,
    brakeTorque: 4200, springHz: 1.85, antiRoll: 24000, cd: 0.28, area: 2.06, maxSteer: 0.62,
    gripFactor: 1.08, diffLock: 20, tank: 50, towCapacity: 1300, price: 5_900_000,
    colors: [0x20242b, 0xf2f2f0, 0xd9a441, 0x1d4e89, 0xc8362f],
  },
  {
    ...base, id: "duster", make: "Dacia", modelName: "Duster 4x4", year: 2024,
    name: "Dacia Duster 4x4", classLabel: "Compact SUV", body: "suv",
    engineLabel: "1.6 SCe 115 · 6MT", mass: 1440, length: 4.341, width: 1.804, wheelbase: 2.673, track: 1.56,
    cgHeight: 0.68, wheelRadius: 0.343, tyre: "215/65 R16", drive: "AWD",
    peakTorque: 156, peakRpm: 4000, maxRpm: 6200, gears: G6_B, reverse: 3.7, final: 4.06,
    brakeTorque: 4300, springHz: 1.4, antiRoll: 20000, cd: 0.4, area: 2.52, diffLock: 28,
    tank: 50, towCapacity: 1500, price: 4_890_000,
    colors: [0x6b6f76, 0xd9a441, 0xf2f2f0, 0x20242b, 0x2f6f4f],
  },
  {
    ...base, id: "tiggo", make: "Chery", modelName: "Tiggo 4 Pro", year: 2025,
    name: "Chery Tiggo 4 Pro", classLabel: "Compact SUV", body: "crossover",
    engineLabel: "1.5 T 147 · CVT", mass: 1465, length: 4.318, width: 1.81, wheelbase: 2.61, track: 1.55,
    cgHeight: 0.66, wheelRadius: 0.343, tyre: "215/60 R17", drive: "FWD",
    peakTorque: 210, peakRpm: 1750, maxRpm: 6000, gears: G6_C, reverse: 3.8, final: 3.94,
    brakeTorque: 4300, springHz: 1.45, antiRoll: 20000, cd: 0.36, area: 2.42, tank: 51,
    towCapacity: 1300, price: 4_490_000,
    colors: [0xf2f2f0, 0x20242b, 0xc8362f, 0x8a8f96, 0x1d4e89],
  },
  {
    ...base, id: "doblò", make: "Fiat", modelName: "Doblò Cargo", year: 2024,
    name: "Fiat Doblò Cargo", classLabel: "Panel van", body: "van",
    engineLabel: "1.6 MultiJet 105 · 6MT", mass: 1420, length: 4.756, width: 1.832, wheelbase: 3.105, track: 1.54,
    cgHeight: 0.72, wheelRadius: 0.343, tyre: "195/70 R15", drive: "FWD",
    peakTorque: 290, peakRpm: 1500, maxRpm: 5000, gears: G6_C, reverse: 3.9, final: 3.68,
    brakeTorque: 4200, springHz: 1.45, antiRoll: 16000, cd: 0.36, area: 2.9, tank: 60,
    towCapacity: 1000, seats: 2, price: 3_690_000,
    colors: [0xf2f2f0, 0x8a8f96, 0x20242b],
  },
  {
    ...base, id: "kangoo", make: "Renault", modelName: "Kangoo", year: 2023,
    name: "Renault Kangoo", classLabel: "Small van", body: "van",
    engineLabel: "1.5 dCi 95 · 6MT", mass: 1420, length: 4.276, width: 1.829, wheelbase: 2.697, track: 1.52,
    cgHeight: 0.73, wheelRadius: 0.336, tyre: "195/65 R15", drive: "FWD",
    peakTorque: 230, peakRpm: 1750, maxRpm: 5000, gears: G6_C, reverse: 3.8, final: 4.13,
    brakeTorque: 4000, springHz: 1.45, antiRoll: 16000, cd: 0.37, area: 2.85, tank: 54,
    towCapacity: 1500, seats: 2, price: 3_450_000,
    colors: [0xf2f2f0, 0x8a8f96, 0xd9a441],
  },
  {
    ...base, id: "h1", make: "Hyundai", modelName: "H-1", year: 2022,
    name: "Hyundai H-1", classLabel: "Minibus", body: "minivan",
    engineLabel: "2.5 CRDi 136 · 6MT", mass: 2150, length: 5.15, width: 1.92, wheelbase: 3.2, track: 1.68,
    cgHeight: 0.86, wheelRadius: 0.352, tyre: "215/70 R16", drive: "RWD",
    peakTorque: 392, peakRpm: 2000, maxRpm: 4500, gears: G6_D, reverse: 4.0, final: 3.9,
    brakeTorque: 6200, brakeBias: 0.62, springHz: 1.3, damping: 0.5, antiRoll: 22000,
    cd: 0.42, area: 3.4, tank: 75, towCapacity: 2000, seats: 9, price: 8_900_000,
    colors: [0xf2f2f0, 0x8a8f96, 0x20242b],
  },
  {
    ...base, id: "hilux", make: "Toyota", modelName: "Hilux 2.4 D-4D 4x4", year: 2024,
    name: "Toyota Hilux 4x4", classLabel: "Pickup", body: "pickup",
    engineLabel: "2.4 D-4D 150 · 6MT", mass: 2100, length: 5.33, width: 1.855, wheelbase: 3.085, track: 1.54,
    cgHeight: 0.82, wheelRadius: 0.371, tyre: "265/65 R17", drive: "AWD",
    peakTorque: 400, peakRpm: 1600, maxRpm: 4400, gears: G6_D, reverse: 4.1, final: 3.58,
    brakeTorque: 5400, brakeBias: 0.62, springHz: 1.35, damping: 0.5, antiRoll: 20000,
    cd: 0.42, area: 2.95, gripFactor: 0.96, diffLock: 30, tank: 80, towCapacity: 3500,
    hitchHeight: 0.52, price: 9_800_000,
    colors: [0xf2f2f0, 0x20242b, 0x8a8f96, 0xd9a441, 0x2f6f4f],
  },
  {
    ...base, id: "sprinter", make: "Mercedes-Benz", modelName: "Sprinter 315 CDI", year: 2022,
    name: "Mercedes-Benz Sprinter", classLabel: "Large van", body: "bigVan",
    engineLabel: "2.0 CDI 150 · 6MT", mass: 2400, length: 5.932, width: 2.02, wheelbase: 3.665, track: 1.72,
    cgHeight: 0.95, wheelRadius: 0.378, tyre: "235/65 R16", drive: "RWD",
    peakTorque: 360, peakRpm: 1400, maxRpm: 4200, gears: G6_C, reverse: 4.2, final: 3.73,
    brakeTorque: 7000, brakeBias: 0.62, springHz: 1.25, damping: 0.5, antiRoll: 26000,
    cd: 0.38, area: 4.2, maxSteer: 0.55, tank: 71, towCapacity: 2000, hitchHeight: 0.5,
    price: 12_500_000, colors: [0xf2f2f0, 0x8a8f96, 0x20242b],
  },
  {
    ...base, id: "daily", make: "Iveco", modelName: "Daily 35C14", year: 2023,
    name: "Iveco Daily 35C14", classLabel: "Light truck (3.5 t)", body: "lightTruck",
    engineLabel: "2.3 HPT 136 · 6MT", mass: 2600, length: 5.9, width: 2.01, wheelbase: 3.52, track: 1.74,
    cgHeight: 1.0, wheelRadius: 0.383, tyre: "195/75 R16", drive: "RWD",
    peakTorque: 400, peakRpm: 1400, maxRpm: 4200, gears: G6_D, reverse: 4.4, final: 4.44,
    brakeTorque: 7600, brakeBias: 0.6, springHz: 1.2, damping: 0.5, antiRoll: 28000,
    cd: 0.44, area: 4.4, maxSteer: 0.55, gripFactor: 0.95, tank: 70, towCapacity: 3500,
    hitchHeight: 0.55, seats: 3, price: 11_900_000, colors: [0xf2f2f0, 0x8a8f96, 0x1d4e89],
  },
];

export const DEFAULT_VEHICLE = "sandero";

/** Old saves stored the fictional class ids; keep them working. */
const LEGACY: Record<string, string> = {
  citadine: "sandero", berline: "logan", sport: "golf", suv: "duster",
  fourgon: "kangoo", pickup: "hilux", concept: "clio",
};

export function vehicleById(id: string): VehicleSpec {
  const key = LEGACY[id] ?? id;
  return VEHICLES.find((v) => v.id === key) ?? VEHICLES.find((v) => v.id === DEFAULT_VEHICLE)!;
}

export const canTow = (spec: VehicleSpec, trailerMass: number) => spec.towCapacity > 0 && trailerMass <= spec.towCapacity;
