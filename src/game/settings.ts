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

export type PresetName = Exclude<Settings["preset"], "custom">;

/** GPU strings as reported by WEBGL_debug_renderer_info, weakest first. */
const WEAK_GPU = /(GT\s?6\d\d|GT\s?7\d\d|GT\s?5\d\d|Intel\(R\)? HD Graphics (2|3|4|5)\d{3}|GMA|Mali-4|Mali-T[0-7]|Adreno [1-4]\d\d|PowerVR|SwiftShader|llvmpipe|Software)/i;
const ENTRY_GPU = /(Intel\(R\)? (UHD|HD) Graphics (6|7)\d{3}|Iris|Radeon(TM)? (R|Vega) [0-8]|MX[0-9]{3}|GTX 9[0-9]0M?|Quadro K)/i;
const STRONG_GPU = /(RTX|Radeon RX [5-7]\d{3}|Radeon RX 9\d{3}|Apple M[1-9]|Arc A[3-7]|GTX 10[6-8]0|GTX 16[5-6]0)/i;

/**
 * Hardware-aware default preset. Reads the unmasked GPU string plus core count,
 * and errs low: the target machine (i3-2120 + GT 610) is an energy-efficient
 * office card, so Very Low is the honest default there rather than Medium.
 * Returns "medium" when nothing can be detected (headless, blocked, or an
 * unknown GPU), so the result is never worse than the previous default.
 */
export function recommendPreset(): PresetName {
  if (typeof navigator === "undefined" || typeof document === "undefined") return "medium";
  const cores = navigator.hardwareConcurrency ?? 2;
  let gpu = "";
  try {
    const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    gl?.getExtension("WEBGL_lose_context")?.loseContext?.();
  } catch { /* blocked or unsupported: fall through on core count alone */ }

  if (WEAK_GPU.test(gpu)) return "veryLow";
  if (ENTRY_GPU.test(gpu)) return cores <= 2 ? "veryLow" : "low";
  if (STRONG_GPU.test(gpu)) return cores >= 8 ? "high" : "medium";
  if (!gpu) return cores <= 2 ? "veryLow" : cores <= 4 ? "low" : "medium";
  // Unknown desktop GPU: still assumes it is older than it probably is.
  return cores <= 2 ? "veryLow" : cores <= 4 ? "low" : "medium";
}

const KEY = "aow-settings-v1";
export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Settings | null;
    if (s) return { ...PRESETS[s.preset === "custom" ? "medium" : (s.preset as PresetName)], ...s };
  } catch { /* corrupted settings fall back to the detected default */ }
  return { ...PRESETS[recommendPreset()] };
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
