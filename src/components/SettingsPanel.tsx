"use client";
import { PRESETS, type Settings } from "@/game/settings";

type K = keyof Settings;
type Row = [K, string, [string, string | number | boolean][]];
const onOff: [string, boolean][] = [["Off", false], ["On", true]];
const q = (labels: string[]): [string, number][] => labels.map((l, i) => [l, i]);
const nums = (v: number[], suffix = ""): [string, number][] => v.map((n) => [n + suffix, n]);

const GROUPS: [string, Row[]][] = [
  ["Display", [
    ["resolution", "Resolution", [["Native", "native"], ["1080p", "1080"], ["900p", "900"], ["720p", "720"], ["540p", "540"]]],
    ["renderScale", "Render scale", [["50%", 0.5], ["75%", 0.75], ["85%", 0.85], ["100%", 1]]],
    ["vsync", "V-Sync (frame loop)", onOff], ["fpsLimit", "FPS limit", [["None", 0], ["30", 30], ["45", 45], ["60", 60]]],
    ["dynamicResolution", "Dynamic resolution", onOff],
  ]],
  ["Graphics", [
    ["textures", "Textures", q(["Flat colour", "Albedo", "Full PBR"])], ["shadows", "Shadow quality", q(["Off", "1024", "2048", "4096"])],
    ["shadowDistance", "Shadow distance", nums([40, 60, 90, 130], " m")], ["terrainDetail", "Terrain detail", q(["10 m", "5 m"])],
    ["buildingDetail", "Building detail", q(["Simple", "Windows", "Rooftops"])], ["vehicleDetail", "Vehicle detail", q(["Basic", "Clearcoat"])],
    ["vegetation", "Vegetation", [["Minimal", 0.15], ["Low", 0.4], ["Medium", 0.7], ["High", 1]]],
    ["viewDistance", "View distance", nums([180, 280, 450, 700, 1100], " m")], ["antialias", "Anti-aliasing", [["Off", "off"], ["SMAA", "smaa"], ["MSAA 4×", "msaa"]]],
    ["anisotropy", "Anisotropic filtering", nums([1, 2, 4, 8, 16], "×")], ["ssao", "Ambient occlusion", onOff],
    ["reflections", "Reflections", q(["Off", "Sky (slow refresh)", "Sky (fast refresh)"])],
  ]],
  ["Effects", [
    ["bloom", "Bloom", onOff], ["motionBlur", "Motion blur", onOff], ["fog", "Weather fog", onOff],
    ["rain", "Rain density", [["Low", 0.2], ["Medium", 0.4], ["High", 0.7], ["Max", 1]]], ["wetRoads", "Wet-road visuals", onOff],
    ["water", "Water", q(["Flat", "Animated"])], ["particles", "Particles", [["Low", 0.2], ["Medium", 0.4], ["High", 0.7], ["Max", 1]]],
    ["dof", "Depth of field", onOff], ["colorGrading", "Colour grading", onOff],
  ]],
  ["Simulation", [
    ["traffic", "Traffic density", nums([0, 4, 8, 14, 22, 30])], ["pedestrians", "Pedestrian density", nums([0, 8, 14, 26, 38, 55])],
    ["animals", "Animal density", nums([0, 4, 8, 14, 20, 26])], ["farSim", "Distant NPC simulation", onOff],
    ["worldDetail", "World detail", q(["Essential", "Street furniture", "Full"])],
  ]],
];

export default function SettingsPanel({ value, onChange }: { value: Settings; onChange: (s: Settings) => void }) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {(["veryLow", "low", "medium", "high", "ultra"] as const).map((p) => (
          <button key={p} onClick={() => onChange({ ...PRESETS[p] })} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${value.preset === p ? "bg-emerald-500 text-black" : "bg-white/10 hover:bg-white/20"}`}>
            {p === "veryLow" ? "Very Low" : p[0].toUpperCase() + p.slice(1)}
          </button>
        ))}
        {value.preset === "custom" && <span className="rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-semibold text-black">Custom</span>}
      </div>
      <button className="mb-3 rounded-lg bg-white/10 px-3 py-1.5 text-sm" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
        Toggle fullscreen
      </button>
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {GROUPS.map(([title, rows]) => (
          <div key={title}>
            <h4 className="mb-1 text-xs font-bold uppercase tracking-widest text-emerald-300">{title}</h4>
            {rows.map(([key, label, options]) => (
              <label key={key} className="flex items-center justify-between gap-2 py-0.5 text-sm">
                <span>{label}</span>
                <select className="rounded bg-slate-800 px-2 py-1" value={String(value[key])} onChange={(e) => onChange({ ...value, preset: "custom", [key]: options.find((o) => String(o[1]) === e.target.value)![1] })}>
                  {options.map(([l, v]) => <option key={l} value={String(v)}>{l}</option>)}
                </select>
              </label>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
