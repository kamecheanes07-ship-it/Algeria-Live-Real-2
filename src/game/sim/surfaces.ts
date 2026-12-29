import type { SurfaceId } from "@/lib/geo/types";

export interface SurfaceParams {
  label: string;
  muDry: number;       // peak friction coefficient, dry
  muWet: number;       // peak friction coefficient, fully wet
  rr: number;          // rolling-resistance coefficient
  peakSlip: number;    // slip-ratio at peak force (loose surfaces peak later)
  peakAngle: number;   // slip angle (rad) at peak force
  rough: number;       // random height amplitude in metres
  dust: number;        // 0..1 dust emission when dry
  noise: number;       // tyre noise level 0..1
  noiseHz: number;     // tyre noise centre frequency
}

export const SURFACES: Record<SurfaceId, SurfaceParams> = {
  asphalt:        { label: "Asphalt",         muDry: 1.0,  muWet: 0.72, rr: 0.012, peakSlip: 0.10, peakAngle: 0.14, rough: 0,     dust: 0,    noise: 0.25, noiseHz: 700 },
  asphaltRough:   { label: "Rough asphalt",   muDry: 0.95, muWet: 0.74, rr: 0.016, peakSlip: 0.11, peakAngle: 0.15, rough: 0.006, dust: 0.05, noise: 0.45, noiseHz: 500 },
  asphaltDamaged: { label: "Damaged asphalt", muDry: 0.88, muWet: 0.64, rr: 0.020, peakSlip: 0.12, peakAngle: 0.16, rough: 0.012, dust: 0.1,  noise: 0.55, noiseHz: 380 },
  concrete:       { label: "Concrete",        muDry: 0.96, muWet: 0.68, rr: 0.013, peakSlip: 0.10, peakAngle: 0.14, rough: 0.002, dust: 0,    noise: 0.35, noiseHz: 900 },
  paving:         { label: "Paving stones",   muDry: 0.86, muWet: 0.54, rr: 0.018, peakSlip: 0.12, peakAngle: 0.16, rough: 0.008, dust: 0,    noise: 0.6,  noiseHz: 250 },
  shoulder:       { label: "Road shoulder",   muDry: 0.68, muWet: 0.50, rr: 0.030, peakSlip: 0.16, peakAngle: 0.19, rough: 0.012, dust: 0.5,  noise: 0.6,  noiseHz: 320 },
  gravel:         { label: "Gravel",          muDry: 0.60, muWet: 0.53, rr: 0.035, peakSlip: 0.20, peakAngle: 0.23, rough: 0.015, dust: 0.7,  noise: 0.85, noiseHz: 1600 },
  dirt:           { label: "Dirt",            muDry: 0.65, muWet: 0.45, rr: 0.040, peakSlip: 0.18, peakAngle: 0.21, rough: 0.018, dust: 0.9,  noise: 0.55, noiseHz: 300 },
  sand:           { label: "Sand",            muDry: 0.45, muWet: 0.52, rr: 0.130, peakSlip: 0.28, peakAngle: 0.28, rough: 0.01,  dust: 1,    noise: 0.45, noiseHz: 1100 },
  mud:            { label: "Mud",             muDry: 0.40, muWet: 0.28, rr: 0.110, peakSlip: 0.30, peakAngle: 0.30, rough: 0.02,  dust: 0,    noise: 0.5,  noiseHz: 180 },
  grass:          { label: "Grass",           muDry: 0.55, muWet: 0.35, rr: 0.060, peakSlip: 0.20, peakAngle: 0.22, rough: 0.012, dust: 0.1,  noise: 0.3,  noiseHz: 400 },
  snow:           { label: "Snow",            muDry: 0.28, muWet: 0.22, rr: 0.045, peakSlip: 0.22, peakAngle: 0.24, rough: 0.004, dust: 0,    noise: 0.25, noiseHz: 1400 },
  water:          { label: "Water",           muDry: 0.20, muWet: 0.20, rr: 0.350, peakSlip: 0.30, peakAngle: 0.30, rough: 0,     dust: 0,    noise: 0.5,  noiseHz: 500 },
};

/**
 * Effective friction: interpolates dry->wet with surface wetness, then applies
 * hydroplaning above ~80 km/h on standing water, worsened by tyre wear.
 */
export function effectiveMu(s: SurfaceId, wetness: number, speed: number, wear: number): number {
  const p = SURFACES[s];
  const w = Math.min(1, Math.max(0, wetness));
  let mu = p.muDry + (p.muWet - p.muDry) * w;
  const standing = Math.max(0, w - 0.6) / 0.4;
  if (standing > 0 && (s === "asphalt" || s === "asphaltDamaged" || s === "concrete" || s === "paving")) {
    const over = Math.max(0, Math.abs(speed) - 22) / 25;
    mu *= 1 - Math.min(0.45, over * standing * (0.35 + wear * 0.8));
  }
  return mu * (1 - 0.12 * wear - 0.2 * wear * w);
}
