export type RoadClass = "highway" | "primary" | "secondary" | "residential" | "service" | "track" | "path" | "steps";
export type SurfaceId =
  | "asphalt" | "asphaltRough" | "asphaltDamaged" | "concrete" | "paving"
  | "shoulder" | "gravel" | "dirt" | "sand" | "mud" | "grass" | "snow" | "water";

export interface Road {
  c: RoadClass; n: string; pts: number[]; one: boolean; w: number; s: SurfaceId;
  round?: boolean; bridge?: boolean; tunnel?: boolean;
  /** Mapped lane count (OSM `lanes`). */
  lanes?: number;
  /** Posted speed limit, km/h (OSM `maxspeed`). */
  max?: number;
  /** Sidewalk width on each side, m (OSM `sidewalk`, `sidewalk:width`). */
  sw?: number;
  /** Street furniture flags from OSM (kept for the traffic system). */
  lit?: boolean;
}
export interface Building {
  p: number[]; h: number; hEst: boolean; k: string; n?: string;
  /** Roof shape from OSM (`roof:shape`), used by the renderer. */
  roof?: "flat" | "gabled" | "hipped" | "pyramidal" | "dome";
  /** Kind of business on the ground floor, from OSM tags. */
  shop?: string;
}
export interface Poi { x: number; z: number; t: string; n: string }
export interface Area { t: "park" | "water" | "wood" | "sand" | "farm" | "pitch"; p: number[] }
/** A mapped tree (OSM `natural=tree` or `natural=tree_row`). */
export interface TreePoint { x: number; z: number; k: "palm" | "tree" | "pine" | "olive" }
/** A wall, fence, hedge or guard rail along a mapped line. */
export interface Wall { p: number[]; h: number; k: "wall" | "fence" | "hedge" | "barrier" }
/** A zebra crossing on a mapped `highway=crossing` node. */
export interface Crossing { x: number; z: number; a: number; w: number }
/** A mapped street lamp. */
export interface Lamp { x: number; z: number }
/** A mapped bus stop / tram stop. */
export interface Stop { x: number; z: number; n?: string }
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
  /** Real street furniture, present in regions built with the 2026 detail query. */
  trees?: TreePoint[];
  walls?: Wall[];
  lamps?: Lamp[];
  crossings?: Crossing[];
  stops?: Stop[];
}
