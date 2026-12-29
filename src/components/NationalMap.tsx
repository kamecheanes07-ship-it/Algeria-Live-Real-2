"use client";
import { useEffect, useRef, useState } from "react";

interface National { outline: number[][][]; places: { n: string; lat: number; lon: number; pop: number }[]; roads: number[][][] }

export default function NationalMap({ baked, onPick }: { baked: { lat: number; lon: number; name: string }[]; onPick: (lat: number, lon: number, name: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState<National | null>(null);
  const [north, setNorth] = useState(true);
  useEffect(() => { fetch("/data/algeria.json").then((r) => r.json()).then(setData).catch(() => setData(null)); }, []);

  const box = north ? { w: -2.5, e: 8.8, s: 31.5, n: 37.3 } : { w: -9, e: 12.2, s: 18.8, n: 37.3 };
  const W = 640, H = Math.round((W * (box.n - box.s)) / (box.e - box.w) / 0.85);
  const px = (lon: number) => ((lon - box.w) / (box.e - box.w)) * W;
  const py = (lat: number) => ((box.n - lat) / (box.n - box.s)) * H;

  useEffect(() => {
    const g = ref.current?.getContext("2d");
    if (!g || !data) return;
    g.fillStyle = "#08202b"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#3d3521"; g.strokeStyle = "#d6c58f";
    for (const ring of data.outline) { g.beginPath(); ring.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y)))); g.closePath(); g.fill(); g.stroke(); }
    g.strokeStyle = "rgba(233,196,106,.55)";
    for (const l of data.roads) { g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y)))); g.stroke(); }
    g.font = "11px sans-serif";
    for (const p of data.places) {
      g.fillStyle = "#fff"; g.beginPath(); g.arc(px(p.lon), py(p.lat), 2.5, 0, 7); g.fill();
      if (p.pop > (north ? 90000 : 200000)) g.fillText(p.n, px(p.lon) + 4, py(p.lat) - 3);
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
      <p className="mt-1 text-[11px] text-slate-400">Country outline, highways and places: Natural Earth (public domain).</p>
    </div>
  );
}
