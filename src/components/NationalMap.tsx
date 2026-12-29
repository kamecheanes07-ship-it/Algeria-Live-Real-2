"use client";
import { useEffect, useRef, useState } from "react";

interface National {
  outline: number[][][];
  provinces?: { n: string; code?: string | null; rings: number[][][] }[];
  places: { n: string; lat: number; lon: number; pop: number; adm1?: string | null; capital?: boolean }[];
  roads: number[][][];
  attribution?: string;
  generated?: string;
}

export default function NationalMap({ baked, onPick }: { baked: { lat: number; lon: number; name: string }[]; onPick: (lat: number, lon: number, name: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<National | null>(null);
  const [north, setNorth] = useState(true);
  const [roads, setRoads] = useState<{ pts: number[][]; c: string }[] | null>(null);
  useEffect(() => { fetch("/data/algeria.json").then((r) => r.json()).then(setData).catch(() => setData(null)); }, []);
  // Optional: real OSM road skeleton baked with `npm run import:pbf -- --roads`.
  useEffect(() => {
    fetch("/data/algeria-roads.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRoads(d?.lines ?? []))
      .catch(() => setRoads([]));
  }, []);

  const box = north ? { w: -2.5, e: 8.8, s: 31.5, n: 37.3 } : { w: -9, e: 12.2, s: 18.8, n: 37.3 };
  const W = 640, H = Math.round((W * (box.n - box.s)) / (box.e - box.w) / 0.85);
  const px = (lon: number) => ((lon - box.w) / (box.e - box.w)) * W;
  const py = (lat: number) => ((box.n - lat) / (box.n - box.s)) * H;

  useEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g || !data) return;
    g.fillStyle = "#08202b"; g.fillRect(0, 0, W, H);
    const drawRings = (list: number[][][]) => {
      for (const ring of list) {
        g.beginPath();
        ring.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
        g.closePath();
      }
    };
    // National landmass.
    g.fillStyle = "#3d3521"; g.strokeStyle = "#d6c58f"; g.lineWidth = 1;
    for (const ring of data.outline) {
      g.beginPath();
      ring.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
      g.closePath(); g.fill(); g.stroke();
    }
    // Wilaya boundaries, alternating a little shade so the internal borders read.
    if (data.provinces?.length) {
      g.strokeStyle = "rgba(233,196,106,.45)"; g.lineWidth = 0.7;
      data.provinces.forEach((p, i) => {
        if (i % 2 === 0) { g.fillStyle = "rgba(255,255,255,.025)"; drawRings(p.rings); g.fill(); }
        drawRings(p.rings); g.stroke();
      });
    }
    const skeleton = roads ?? (data.roads.map((pts) => ({ pts, c: "unknown" })) as { pts: number[][]; c: string }[]);
    if (skeleton.length) {
      const style: Record<string, [string, number]> = {
        motorway: ["rgba(247,215,116,.85)", 1.4],
        trunk: ["rgba(233,196,106,.7)", 1.2],
        primary: ["rgba(233,196,106,.5)", 1],
        secondary: ["rgba(233,196,106,.32)", 0.8],
        unknown: ["rgba(233,196,106,.5)", 0.8],
      };
      for (const l of skeleton) {
        const [colour, width] = style[l.c] ?? style.unknown;
        g.strokeStyle = colour; g.lineWidth = width;
        g.beginPath();
        l.pts.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
        g.stroke();
      }
    }
    g.font = "10px sans-serif";
    for (const p of data.places) {
      const r = Math.max(1.6, Math.min(6, Math.sqrt(p.pop) / 220));
      g.fillStyle = p.capital ? "#f7d774" : "#fff";
      g.beginPath(); g.arc(px(p.lon), py(p.lat), r, 0, 7); g.fill();
      const show = north ? p.pop > 60000 : p.pop > 150000;
      if (show) {
        g.fillStyle = "rgba(0,0,0,.55)"; g.fillText(p.n, px(p.lon) + 5, py(p.lat) - 2);
        g.fillStyle = "#e8e2d0"; g.fillText(p.n, px(p.lon) + 4, py(p.lat) - 3);
      }
    }
    g.fillStyle = "#34d399";
    for (const b of baked) { g.beginPath(); g.arc(px(b.lon), py(b.lat), 5, 0, 7); g.fill(); }
  });

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-300">
        <span>Click any town: its streets are fetched live from OpenStreetMap (1 × 1 km).</span>
        <button className="rounded bg-white/10 px-2 py-1" onClick={() => setNorth(!north)}>{north ? "Show whole country" : "Zoom to the north"}</button>
      </div>
      <canvas
        ref={ref} width={W} height={H} className="w-full cursor-crosshair rounded-xl"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          let lon = box.w + ((e.clientX - r.left) / r.width) * (box.e - box.w), lat = box.n - ((e.clientY - r.top) / r.height) * (box.n - box.s);
          let name = `Location ${lat.toFixed(2)}, ${lon.toFixed(2)}`;
          const near = data?.places.find((p) => Math.hypot(px(p.lon) - px(lon), py(p.lat) - py(lat)) < 9);
          if (near) ({ lat, lon, n: name } = near);
          onPick(lat, lon, name);
        }}
      />
      <p className="mt-1 text-[11px] text-slate-400">
        Outline, {data?.provinces?.length ?? 48} wilaya boundaries and {data?.places.length ?? 0} towns: Natural Earth 1:10m (public domain).
        {" "}Every town is a real settlement with a real population; click one to drive its streets.
        {roads && roads.length === 0 && " National highways appear after one offline OSM import (npm run import:pbf -- --roads)."}
      </p>
    </div>
  );
}
