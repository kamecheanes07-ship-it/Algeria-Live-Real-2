export type RoadClass = "highway" | "primary" | "secondary" | "residential" | "service" | "track" | "path" | "steps";
export type SurfaceId =
  | "asphalt" | "asphaltRough" | "asphaltDamaged" | "concrete" | "paving"
  | "shoulder" | "gravel" | "dirt" | "sand" | "mud" | "grass" | "snow" | "water";

export interface Road { c: RoadClass; n: string; pts: number[]; one: boolean; w: number; s: SurfaceId; round?: boolean; bridge?: boolean }
export interface Building { p: number[]; h: number; hEst: boolean; k: string; n?: string }
export interface Poi { x: number; z: number; t: string; n: string }
export interface Area { t: "park" | "water" | "wood" | "sand" | "farm" | "pitch"; p: number[] }
export interface Region {
  id: string;
  name: string;
  lat: number;
  lon: number;
  half: number; // half extent in metres
  climate: "coast" | "mountain" | "desert" | "inland";
  dem: { n: number; step: number; base: number; h: number[] }; // decimetres, row-major (z then x)
  roads: Road[];
  buildings: Building[];
  areas: Area[];
  pois: Poi[];
  signals: number[][];
  attribution: string;
}
