"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Game, Hud } from "@/game/Game";
import type { Region } from "@/lib/geo/types";
import { loadSettings, saveSettings, PRESETS, type Settings } from "@/game/settings";
import { listProfiles, saveProfile, deleteProfile, newProfile, parseProfile, storageInfo, type Profile } from "@/game/save";
import { allowedWeather, WEATHER } from "@/game/sim/weather";
import { TRAILERS } from "@/game/sim/trailer";
import SettingsPanel from "./SettingsPanel";
import { BUILD } from "@/game/version";
import NationalMap from "./NationalMap";

interface RegionInfo { id: string; name: string; lat: number; lon: number; climate?: string; roads?: number; buildings?: number; dynamic?: boolean }
interface Place { n: string; w: string; lat: number; lon: number; climate: string; kind: "city" | "district" | "town" }

const btn = "rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20 disabled:opacity-40";
const primary = "rounded-lg bg-emerald-500 px-4 py-2 font-bold text-black hover:bg-emerald-400 disabled:opacity-40";
const panel = "rounded-2xl border border-white/10 bg-slate-950/85 p-4 backdrop-blur";

const CONTROLS = [
  ["W A S D / arrows", "drive / walk"], ["Space", "handbrake / jump"], ["Shift", "run"], ["E", "enter/exit car, doors, counters"], ["C", "camera: chase, hood, cockpit, cinematic"],
  ["V", "look back"], ["Mouse drag", "orbit camera"], ["T", "automatic / manual"], ["Q / Z", "shift up / down"], ["B / Y", "ABS / traction control"],
  ["H", "horn (on foot: call car)"], ["J", "hitch / release trailer"], ["R", "put car back on road"], ["P", "photo"], ["M", "large map"], ["Esc", "menu"],
];

export default function GameApp() {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Callback ref: the canvas can mount after the game is ready, or remount when toggling the large map.
  const attachMap = useCallback((c: HTMLCanvasElement | null) => { if (c) game.current?.attachMinimap(c); }, []);
  const game = useRef<Game | null>(null);
  const [settings, setSettings] = useState<Settings>(PRESETS.medium);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [name, setName] = useState("Player");
  const [regions, setRegions] = useState<RegionInfo[]>([]);
  const [regionId, setRegionId] = useState("algiers");
  const [status, setStatus] = useState<"menu" | "loading" | "playing">("menu");
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [hud, setHud] = useState<Hud | null>(null);
  const [menu, setMenu] = useState<"" | "pause" | "settings" | "missions" | "help">("");
  const [bigMap, setBigMap] = useState(false);
  const [bench, setBench] = useState("");
  const [storage, setStorage] = useState("");
  const [tab, setTab] = useState<"play" | "map" | "settings" | "help">("play");
  const [places, setPlaces] = useState<Place[]>([]);
  const [query, setQuery] = useState("");
  const [tile, setTile] = useState(500);
  const [detail, setDetail] = useState<"standard" | "high">("standard");

  const refresh = useCallback(async () => {
    try {
      const list = await listProfiles();
      setProfiles(list.sort((a, b) => b.savedAt - a.savedAt));
      if (list[0]) { setName(list[0].name); setRegionId(list[0].region); }
      const s = await storageInfo();
      if (s) setStorage(`Browser storage: ${s.usedMB.toFixed(1)} MB of ~${s.quotaMB.toFixed(0)} MB (not guaranteed permanent — export your save)`);
    } catch { setStorage("Browser storage is unavailable; progress will not be kept."); }
  }, []);

  // A cached JS bundle behind fresh HTML shows up as a hydration diff and, worse,
  // keeps running old code. Compare the build id the server sent with ours and
  // reload once per session when they disagree.
  useEffect(() => {
    const served = document.querySelector('meta[name="aow-build"]')?.getAttribute("content");
    if (!served || served === BUILD) return;
    const key = "aow-build-reload";
    if (sessionStorage.getItem(key) === served) return;
    try { sessionStorage.setItem(key, served); } catch { /* private mode */ }
    location.reload();
  }, []);

  useEffect(() => {
    setSettings(loadSettings());
    void refresh();
    Promise.all([
      fetch("/data/regions/index.json").then((r) => r.json()).catch(() => []) as Promise<RegionInfo[]>,
      fetch("/data/places.json").then((r) => r.json()).catch(() => []) as Promise<Place[]>,
      fetch("/api/regions").then((r) => r.json()).catch(() => []) as Promise<RegionInfo[]>,
    ]).then(([baked, realPlaces, dynamic]) => {
      setPlaces(Array.isArray(realPlaces) ? realPlaces : []);
      setRegions([...(Array.isArray(baked) ? baked : []), ...(Array.isArray(dynamic) ? dynamic : []).map((x) => ({ ...x, dynamic: true }))]);
    }).catch(() => setError("Could not load the region list"));
    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
      else {
        // A service worker registered by an earlier production session keeps
        // serving cache-first JS and hides every code change: remove it in dev.
        void navigator.serviceWorker.getRegistrations()
          .then((rs) => Promise.all(rs.map((r) => r.unregister())))
          .then(() => caches?.keys?.())
          .then((keys) => Promise.all((keys ?? []).map((k) => caches.delete(k))))
          .catch(() => {});
      }
    }
    return () => game.current?.dispose();
  }, [refresh]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (status !== "playing") return;
      if (e.code === "Escape") { setBigMap(false); setMenu((m) => (m ? "" : "pause")); game.current?.closeShop(); }
      if (e.code === "KeyM") setBigMap((v) => !v);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [status]);

  useEffect(() => { if (game.current) game.current.paused = !!menu; }, [menu]);

  const changeSettings = (s: Settings) => { setSettings(s); saveSettings(s); };

  async function start(id = regionId, profileName = name, s = settings) {
    setError(""); setStatus("loading"); setMenu(""); setLoading("Loading map data");
    try {
      const info = regions.find((r) => r.id === id);
      const res = await fetch(info?.dynamic || id.startsWith("osm_") ? `/api/regions/${id}` : `/data/regions/${id}.json`);
      if (!res.ok) throw new Error("Region data unavailable");
      const region = (await res.json()) as Region;
      const profile = (await listProfiles().catch(() => [] as Profile[])).find((p) => p.name === profileName) ?? newProfile(profileName.trim() || "Player");
      const { Game } = await import("@/game/Game");
      game.current?.dispose();
      // A fresh canvas per session: antialiasing is fixed when a WebGL context is created.
      await new Promise((r) => setTimeout(r, 50));
      const g = new Game(canvas.current!, region, profile, s, setHud);
      game.current = g;
      (window as unknown as { __game: Game }).__game = g;
      g.audio.start();
      await g.init(setLoading);
      setStatus("playing");
      void saveProfile(profile).catch(() => {});
    } catch (e) {
      console.error(e);
      game.current?.dispose();
      game.current = null;
      setError((e as Error).message || "The game failed to start. WebGL 2 is required.");
      setStatus("menu");
    }
  }

  function quit() {
    game.current?.dispose();
    game.current = null;
    // Reload to release the WebGL context cleanly.
    setTimeout(() => window.location.reload(), 250);
  }
  function applyGraphics() {
    game.current?.save();
    saveSettings(settings);
    setTimeout(() => window.location.reload(), 300);
  }

  async function pickLocation(lat: number, lon: number, label: string) {
    setError(""); setBusy(`Building ${label} (${(tile * 2) / 1000} km × ${(tile * 2) / 1000} km${detail === "high" ? ", 5 m elevation" : ""}) from OpenStreetMap… this can take up to two minutes`);
    try {
      const res = await fetch("/api/regions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lat, lon, name: label, half: tile, detail }) });
      const j = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !j.id) throw new Error(j.error ?? "Build failed");
      setRegions((r) => (r.some((x) => x.id === j.id) ? r : [...r, { id: j.id!, name: label, lat, lon, dynamic: true }]));
      setRegionId(j.id);
      setTab("play");
    } catch (e) { setError((e as Error).message); }
    setBusy("");
  }

  function exportSave(p: Profile) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(p)], { type: "application/json" }));
    a.download = `algeria-save-${p.name}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const g = game.current;
  const time = hud ? `${String(Math.floor(hud.hour)).padStart(2, "0")}:${String(Math.floor((hud.hour % 1) * 60)).padStart(2, "0")}` : "";

  return (
    <main className="fixed inset-0 overflow-hidden select-none">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full touch-none" />

      {status !== "playing" && (
        <div className="absolute inset-0 overflow-y-auto bg-[radial-gradient(ellipse_at_top,#14503d,#06130f_65%)]">
          <div className="mx-auto max-w-3xl px-4 py-8">
            <p className="text-xs font-bold uppercase tracking-[0.35em] text-amber-300">The Living Algeria</p>
            <h1 className="text-4xl font-black sm:text-6xl">Algeria Open World</h1>
            <p className="mt-2 max-w-xl text-slate-300">Drive, walk and tow in real Algerian streets built metre by metre from OpenStreetMap and elevation data. Real cars sold in Algeria — Dacia, Renault, Peugeot, Toyota, Hyundai, Fiat, Iveco — with seven towable trailers.</p>
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/20 p-3 text-red-200">{error}</p>}
            {status === "loading" ? (
              <div className={`${panel} mt-6`}><p className="animate-pulse text-lg font-semibold">{loading}…</p></div>
            ) : (
              <>
                <div className="mt-5 flex flex-wrap gap-2">
                  {(["play", "map", "settings", "help"] as const).map((t) => (
                    <button key={t} onClick={() => setTab(t)} className={tab === t ? primary : btn}>{{ play: "Play", map: "National map", settings: "Graphics", help: "Controls" }[t]}</button>
                  ))}
                </div>
                {busy && <p className="mt-3 animate-pulse text-amber-200">{busy}</p>}
                <div className={`${panel} mt-3`}>
                  {tab === "play" && (
                    <>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {regions.map((r) => (
                          <button key={r.id} onClick={() => setRegionId(r.id)} className={`rounded-xl border p-3 text-left ${regionId === r.id ? "border-emerald-400 bg-emerald-500/15" : "border-white/10 bg-white/5"}`}>
                            <div className="font-bold">{r.name}</div>
                            <div className="text-xs text-slate-400">{r.dynamic ? "Built on demand" : `${r.roads} roads · ${r.buildings} buildings · ${r.climate}`}</div>
                          </button>
                        ))}
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <label className="text-sm">Profile <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} className="ml-1 rounded bg-slate-800 px-2 py-1.5" /></label>
                        <button className={primary} disabled={!regions.length || !name.trim() || !!busy} onClick={() => start()}>Start driving →</button>
                        <label className={`${btn} cursor-pointer`}>Import save<input type="file" accept="application/json" className="hidden" onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          try { await saveProfile(parseProfile(await f.text())); await refresh(); setError(""); } catch (err) { setError((err as Error).message); }
                        }} /></label>
                      </div>
                      {profiles.map((p) => (
                        <div key={p.name} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                          <button className="font-semibold underline" onClick={() => { setName(p.name); setRegionId(p.region); }}>{p.name}</button>
                          <span className="text-slate-400">{p.money.toLocaleString("en")} DZD · {p.cars.length} car(s) · {p.completed} missions</span>
                          <button className={btn} onClick={() => exportSave(p)}>Export</button>
                          <button className={btn} onClick={async () => { if (confirm(`Delete profile ${p.name}?`)) { await deleteProfile(p.name); await refresh(); } }}>Delete</button>
                        </div>
                      ))}
                      <p className="mt-3 text-xs text-slate-400">{storage}</p>
                    </>
                  )}
                  {tab === "map" && (
                    <>
                      <NationalMap baked={regions.filter((r) => !r.dynamic)} onPick={pickLocation} />
                      <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-emerald-300">Real places · متر بمتر</span>
                          <label className="text-slate-300">Tile
                            <select value={tile} onChange={(e) => setTile(Number(e.target.value))} className="ml-1 rounded bg-slate-800 px-1.5 py-1">
                              <option value={500}>1 km × 1 km</option>
                              <option value={1000}>2 km × 2 km</option>
                              <option value={2000}>4 km × 4 km</option>
                            </select>
                          </label>
                          <label className="text-slate-300">Elevation
                            <select value={detail} onChange={(e) => setDetail(e.target.value as "standard" | "high")} className="ml-1 rounded bg-slate-800 px-1.5 py-1">
                              <option value="standard">10 m</option>
                              <option value="high">5 m (slower)</option>
                            </select>
                          </label>
                        </div>
                        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a city or district: Batna, Bab El Oued, Oran…" className="mt-2 w-full rounded bg-slate-800 px-2 py-1.5 text-sm" />
                        <div className="mt-2 grid max-h-52 gap-1 overflow-y-auto sm:grid-cols-2">
                          {places
                            .filter((p) => !query.trim() || p.n.toLowerCase().includes(query.trim().toLowerCase()) || p.w.toLowerCase().includes(query.trim().toLowerCase()))
                            .slice(0, 40)
                            .map((p) => (
                              <button key={p.n + p.w} disabled={!!busy} onClick={() => pickLocation(p.lat, p.lon, p.n)}
                                className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1.5 text-left text-sm hover:bg-white/15 disabled:opacity-40">
                                <span>{p.n}</span><span className="text-[10px] text-slate-400">{p.w} · {p.kind}</span>
                              </button>
                            ))}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">Each tile is built from real OSM streets, buildings, sidewalks, crossings, lamps, trees, walls and shop names, then cached in PostgreSQL.</p>
                      </div>
                    </>
                  )}
                  {tab === "settings" && <SettingsPanel value={settings} onChange={changeSettings} />}
                  {tab === "help" && <dl className="grid gap-1 text-sm sm:grid-cols-2">{CONTROLS.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="min-w-32 font-mono text-emerald-300">{k}</dt><dd>{v}</dd></div>)}</dl>}
                </div>
                <p suppressHydrationWarning className="mt-4 text-[11px] text-slate-400">Map, street furniture and place names © OpenStreetMap contributors (ODbL). Elevation: Terrarium tiles (SRTM and others, AWS Open Data). Vehicles are real models sold in Algeria, built procedurally from their published dimensions — no manufacturer badges or licensed 3D scans are used. Trailers, people and police events are fictional. · build {BUILD}</p>
              </>
            )}
          </div>
        </div>
      )}

      {status === "playing" && hud && (
        <>
          {hud.rainOnGlass > 0.05 && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ opacity: hud.rainOnGlass }}>
              <div className="absolute inset-0 animate-[drops_0.9s_linear_infinite] bg-[radial-gradient(circle_at_23%_31%,rgba(210,230,255,.4)_0_2px,transparent_3px),radial-gradient(circle_at_71%_64%,rgba(210,230,255,.25)_0_3px,transparent_5px),radial-gradient(circle_at_48%_87%,rgba(210,230,255,.35)_0_1px,transparent_2px),radial-gradient(circle_at_88%_12%,rgba(210,230,255,.3)_0_2px,transparent_3px)] bg-[length:211px_83px,307px_127px,139px_83px,263px_127px]" />
              <div className="absolute bottom-0 left-1/2 h-[55vh] w-1.5 origin-bottom animate-[wiper_1.4s_ease-in-out_infinite] rounded bg-black/80" />
            </div>
          )}
          <div className="pointer-events-none absolute left-3 top-3 space-y-1 text-sm drop-shadow-[0_1px_2px_#000]">
            <div className="text-2xl font-black text-amber-200">{hud.money.toLocaleString("en")} DZD</div>
            <div>{time} · {WEATHER[hud.weather].label} · road wetness {(hud.wetness * 100).toFixed(0)}%</div>
            <div>XP {hud.xp} · stamina {hud.stamina.toFixed(0)}%</div>
            {hud.wanted > 0 && <div className="text-xl text-red-400">WANTED {"★".repeat(hud.wanted)}</div>}
            {hud.mission && <div className="rounded bg-black/55 px-2 py-1"><b>{hud.mission.title}</b><br />{hud.mission.distance.toFixed(0)} m · {hud.mission.time.toFixed(0)} s</div>}
          </div>
          <div className="absolute right-3 top-3 flex flex-col items-end gap-2">
            <canvas ref={bigMap ? undefined : attachMap} width={180} height={180} className={`rounded-full border-2 border-white/30 ${bigMap ? "hidden" : ""}`} />
            <div className="flex gap-2">
              <button className={`${btn} bg-black/50`} onClick={() => setMenu("missions")}>Missions</button>
              <button className={`${btn} bg-black/50`} onClick={() => setMenu("pause")}>Menu</button>
            </div>
            <div className="text-right text-[11px] text-white/70 drop-shadow-[0_1px_1px_#000]">{hud.fps.toFixed(0)} FPS · {hud.frameMs.toFixed(1)} ms · {hud.drawCalls} draws · {(hud.triangles / 1000).toFixed(0)}k tris<br />physics {hud.physicsMs.toFixed(1)} ms · AI {hud.aiMs.toFixed(1)} ms</div>
          </div>
          {bigMap && <div className="absolute inset-0 grid place-items-center bg-black/60" onClick={() => setBigMap(false)}><canvas ref={attachMap} data-big="1" width={900} height={900} className="max-h-[92vh] max-w-[92vw] rounded-2xl" /></div>}

          {hud.message && <div role="status" className="pointer-events-none absolute left-1/2 top-24 max-w-[80vw] -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-center text-sm font-semibold">{hud.message}</div>}
          {hud.safety && <div className="pointer-events-none absolute left-1/2 top-36 -translate-x-1/2 rounded-full bg-amber-400 px-4 py-2 font-bold text-black">Safety brake — children ahead</div>}
          {hud.prompt && !hud.shop && <div className="pointer-events-none absolute bottom-36 left-1/2 -translate-x-1/2 rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-black">{hud.prompt}</div>}

          {hud.mode === "car" && (
            <div className="pointer-events-none absolute bottom-3 right-3 w-64 rounded-2xl bg-black/60 p-3">
              <div className="flex items-end justify-between"><span className="text-5xl font-black tabular-nums">{hud.kmh.toFixed(0)}</span><span className="text-slate-300">km/h</span><span className="text-4xl font-black text-emerald-300">{hud.gear}</span></div>
              <div className="my-1 h-2 rounded bg-white/15"><div className={`h-2 rounded ${hud.rpm > hud.maxRpm * 0.85 ? "bg-red-500" : "bg-emerald-400"}`} style={{ width: `${(hud.rpm / hud.maxRpm) * 100}%` }} /></div>
              <div className="text-xs text-slate-300">{hud.rpm.toFixed(0)} rpm · {hud.surface} · tyres {hud.tyreTemp.toFixed(0)}°C</div>
              <div className="mt-1 text-xs">Fuel {hud.fuel.toFixed(0)} L · Engine {(hud.engine * 100).toFixed(0)}% · Susp. {(hud.suspension * 100).toFixed(0)}% · Body {(hud.body * 100).toFixed(0)}% · Tyres {(hud.tyres * 100).toFixed(0)}%</div>
              <div className="mt-1 flex gap-2 text-xs font-bold"><span className={hud.abs ? "text-amber-300" : "text-white/25"}>ABS</span><span className={hud.tcs ? "text-amber-300" : "text-white/25"}>TCS</span>{hud.fuel < 8 && <span className="text-orange-400">LOW FUEL</span>}{hud.engine < 0.6 && <span className="text-red-400">ENGINE</span>}</div>
              <div className="mt-1 text-[11px] text-slate-400">{hud.car} · {hud.carClass}{hud.camera === "cockpit" && (hud.interiorModel ? " · modelled cockpit" : " · procedural cockpit")}</div>
              {hud.trailer && (
                <div className={`mt-2 rounded-lg px-2 py-1 text-[11px] ${hud.trailer.over ? "bg-red-500/25" : "bg-white/5"}`}>
                  <div className="font-semibold">{hud.trailer.attached ? "Towing" : "Trailer parked"} · {hud.trailer.name}</div>
                  <div className="text-slate-300">{hud.trailer.mass} kg · {hud.trailer.payload} kg payload · tongue {hud.trailer.tongue.toFixed(0)} kg</div>
                  {hud.trailer.attached
                    ? <div className={Math.abs(hud.trailer.angle) > 0.9 ? "text-amber-300" : "text-slate-400"}>articulation {(hud.trailer.angle * 180 / Math.PI).toFixed(0)}°{Math.abs(hud.trailer.angle) > 0.9 ? " — jack-knife risk" : ""}</div>
                    : <div className="text-slate-400">J — couple ({hud.trailer.distance.toFixed(1)} m away)</div>}
                  {hud.trailer.over && <div className="text-red-300">Exceeds this car&apos;s tow rating</div>}
                </div>
              )}
            </div>
          )}

          <div className="absolute bottom-3 left-3 flex gap-2 [@media(pointer:fine)]:hidden">
            {([["KeyA", "◀"], ["KeyD", "▶"], ["KeyS", "▼"], ["KeyW", "▲"], ["KeyE", "E"]] as const).map(([k, l]) => (
              <button key={k} className="h-14 w-14 rounded-full bg-black/55 text-xl" onPointerDown={() => g?.setTouch(k, true)} onPointerUp={() => g?.setTouch(k, false)} onPointerLeave={() => g?.setTouch(k, false)}>{l}</button>
            ))}
          </div>

          {hud.shop && (
            <div className={`${panel} absolute left-1/2 top-1/2 max-h-[75vh] w-[min(440px,92vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto`}>
              <div className="mb-2 flex justify-between gap-2"><h3 className="text-lg font-bold">{hud.shop.title}</h3><button className={btn} onClick={() => g?.closeShop()}>Close</button></div>
              {hud.shop.property && (hud.shop.property.owned ? <p className="text-emerald-300">You own this property.</p> : <button className={primary} onClick={() => g?.buyHome()}>Buy for {hud.shop.property.price.toLocaleString("en")} DZD</button>)}
              {hud.shop.furnish && (
                <div className="mt-2">
                  <p className="text-xs text-slate-400">Places the item one step in front of you. Buy furniture at the furniture shop.</p>
                  {hud.shop.furnish.map((f) => <button key={f.item} className={`${btn} mr-2 mt-2`} disabled={!f.count} onClick={() => g?.placeFurniture(f.item)}>Place {f.label} ({f.count})</button>)}
                  <button className={`${btn} mt-2`} onClick={() => g?.clearFurniture()}>Store all</button>
                </div>
              )}
              {hud.shop.offers.map((o) => (
                <button key={o.id} onClick={() => void g?.purchase(o.id)} className="mt-1 flex w-full justify-between gap-3 rounded-lg bg-white/5 px-3 py-2 text-left text-sm hover:bg-white/15">
                  <span>{o.label}{o.note && <span className="ml-2 text-xs text-slate-400">{o.note}</span>}</span><span className="whitespace-nowrap font-bold text-amber-200">{o.price ? o.price.toLocaleString("en") + " DZD" : "—"}</span>
                </button>
              ))}
              {!hud.shop.offers.length && !hud.shop.property && <p className="text-sm text-slate-400">Nothing needed right now.</p>}
            </div>
          )}

          {menu && g && (
            <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-black/60 p-4">
              <div className={`${panel} max-h-full w-[min(720px,96vw)] overflow-y-auto`}>
                <div className="mb-3 flex flex-wrap gap-2">
                  <button className={primary} onClick={() => setMenu("")}>Resume</button>
                  <button className={btn} onClick={() => setMenu("pause")}>World</button>
                  <button className={btn} onClick={() => setMenu("missions")}>Missions</button>
                  <button className={btn} onClick={() => setMenu("settings")}>Graphics</button>
                  <button className={btn} onClick={() => setMenu("help")}>Controls</button>
                  <button className={btn} onClick={quit}>Save & quit</button>
                </div>
                {menu === "pause" && (
                  <div className="space-y-3 text-sm">
                    <div><h4 className="mb-1 font-bold">Weather</h4>{allowedWeather(regions.find((r) => r.id === regionId)?.climate as Region["climate"] ?? "inland").map((w) => <button key={w} className={`${btn} mb-2 mr-2 ${hud.weather === w ? "ring-2 ring-emerald-400" : ""}`} onClick={() => { g.setWeather(w); setMenu(""); }}>{WEATHER[w].label}</button>)}
                      <p className="text-xs text-slate-400">Weather builds up gradually: roads take about half a minute to get fully wet and dry slowly.</p></div>
                    <div>
                      <h4 className="mb-1 font-bold">Trailer</h4>
                      <p className="mb-1 text-xs text-slate-400">Choose a trailer and park it beside the street near you. Drive up to the coupling and press J.</p>
                      <div className="flex flex-wrap gap-2">
                        {TRAILERS.map((t) => (
                          <button key={t.id} className={`${btn} ${hud.trailer?.id === t.id ? "ring-2 ring-emerald-400" : ""}`}
                            onClick={() => { g.spawnTrailer(t.id); setMenu(""); }}>
                            {t.name} <span className="text-xs text-slate-400">· {t.mass + t.payload} kg</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="block">Time of day <input type="range" min={0} max={23.9} step={0.1} defaultValue={hud.hour} onChange={(e) => g.setHour(Number(e.target.value))} className="w-64 align-middle" /></label>
                    <label className="block">Volume <input type="range" min={0} max={1} step={0.05} defaultValue={g.audio.volume} onChange={(e) => g.audio.setVolume(Number(e.target.value))} className="w-64 align-middle" /></label>
                    <div className="flex flex-wrap gap-2">
                      <button className={btn} onClick={() => { g.save(); exportSave(g.profile); }}>Save & export</button>
                      <button className={btn} onClick={async () => { setMenu(""); setBench(await g.runBenchmark()); setMenu("pause"); }}>Run benchmark</button>
                    </div>
                    {bench && <p className="rounded bg-white/5 p-2 font-mono text-xs">{bench}</p>}
                  </div>
                )}
                {menu === "missions" && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {([["delivery", "Delivery", "Collect a parcel and drop it off in time."], ["taxi", "Taxi", "Pick up a passenger and drive them across town."], ["transport", "Trailer transport", "Tow a loaded trailer across the city."], ["race", "Time trial", "Fictional closed-road checkpoint event."], ["photo", "Photography", "Find a place and photograph it with P."]] as const).map(([t, l, d]) => (
                      <button key={t} className="rounded-xl bg-white/5 p-3 text-left hover:bg-white/15" onClick={() => { void g.startMission(t); setMenu(""); }}><b>{l}</b><br /><span className="text-xs text-slate-400">{d}</span></button>
                    ))}
                    {hud.mission && <button className={btn} onClick={() => { g.endMission(); setMenu(""); }}>Abandon current mission</button>}
                    <p className="text-xs text-slate-400 sm:col-span-2">Exploring named places also pays. Discovered: {g.profile.discovered.length}</p>
                  </div>
                )}
                {menu === "settings" && <><SettingsPanel value={settings} onChange={changeSettings} /><button className={`${primary} mt-3`} onClick={applyGraphics}>Apply (saves and reloads)</button></>}
                {menu === "help" && <dl className="grid gap-1 text-sm sm:grid-cols-2">{CONTROLS.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="min-w-32 font-mono text-emerald-300">{k}</dt><dd>{v}</dd></div>)}</dl>}
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
