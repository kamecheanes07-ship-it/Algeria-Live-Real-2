export interface Settings {
  preset: "veryLow" | "low" | "medium" | "high" | "ultra" | "custom";
  // display
  resolution: "native" | "1080" | "900" | "720" | "540";
  renderScale: number; vsync: boolean; fpsLimit: number; dynamicResolution: boolean;
  // graphics
  textures: 0 | 1 | 2; shadows: 0 | 1 | 2 | 3; shadowDistance: number; terrainDetail: 0 | 1;
  buildingDetail: 0 | 1 | 2; vehicleDetail: 0 | 1; vegetation: number; viewDistance: number;
  antialias: "off" | "smaa" | "msaa"; anisotropy: number; ssao: boolean; reflections: 0 | 1 | 2;
  // effects
  bloom: boolean; motionBlur: boolean; fog: boolean; rain: number; wetRoads: boolean;
  water: 0 | 1; particles: number; dof: boolean; colorGrading: boolean;
  // simulation
  traffic: number; pedestrians: number; animals: number; farSim: boolean; worldDetail: 0 | 1 | 2;
}

const low: Settings = {
  preset: "low", resolution: "720", renderScale: 0.85, vsync: true, fpsLimit: 0, dynamicResolution: true,
  textures: 1, shadows: 0, shadowDistance: 40, terrainDetail: 0, buildingDetail: 1, vehicleDetail: 0, vegetation: 0.4,
  viewDistance: 280, antialias: "off", anisotropy: 2, ssao: false, reflections: 0, bloom: false, motionBlur: false,
  fog: true, rain: 0.4, wetRoads: true, water: 0, particles: 0.4, dof: false, colorGrading: false,
  traffic: 8, pedestrians: 14, animals: 8, farSim: false, worldDetail: 0,
};
const medium: Settings = {
  ...low, preset: "medium", resolution: "native", renderScale: 1, textures: 2, shadows: 1, shadowDistance: 60, buildingDetail: 2,
  vehicleDetail: 1, vegetation: 0.7, viewDistance: 450, antialias: "smaa", anisotropy: 4, reflections: 1,
  rain: 0.7, water: 1, particles: 0.7, colorGrading: true, traffic: 14, pedestrians: 26, animals: 14, farSim: true, worldDetail: 1,
};
const high: Settings = {
  ...medium, preset: "high", shadows: 2, shadowDistance: 90, terrainDetail: 1, vegetation: 1, viewDistance: 700,
  antialias: "msaa", anisotropy: 8, bloom: true, rain: 1, particles: 1, traffic: 22, pedestrians: 38, animals: 20, worldDetail: 2,
};

export const PRESETS: Record<Exclude<Settings["preset"], "custom">, Settings> = {
  veryLow: { ...low, preset: "veryLow", resolution: "540", renderScale: 0.75, textures: 0, buildingDetail: 0, vegetation: 0.15, viewDistance: 180, anisotropy: 1, rain: 0.2, wetRoads: false, particles: 0.2, traffic: 4, pedestrians: 8, animals: 4 },
  low, medium, high,
  ultra: { ...high, preset: "ultra", shadows: 3, shadowDistance: 130, viewDistance: 1100, anisotropy: 16, ssao: true, reflections: 2, motionBlur: true, traffic: 30, pedestrians: 55, animals: 26 },
};

const KEY = "aow-settings-v1";
export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Settings | null;
    if (s) return { ...PRESETS.medium, ...s };
  } catch { /* corrupted settings fall back to default */ }
  return { ...PRESETS.medium };
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
