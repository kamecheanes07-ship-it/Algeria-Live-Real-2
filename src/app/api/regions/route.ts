import fs from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { regionsTable } from "@/lib/geo/store";
import { buildRegion } from "@/lib/geo/build";
import type { Region } from "@/lib/geo/types";
import { memoryGet, memoryList, memoryPut } from "@/lib/geo/memory";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

let building = false;

async function insideAlgeria(lat: number, lon: number) {
  const { outline } = JSON.parse(await fs.readFile(path.join(process.cwd(), "public/data/algeria.json"), "utf8")) as { outline: number[][][] };
  return outline.some((ring) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  });
}

export async function GET() {
  try {
    const { db, regions } = await regionsTable();
    const rows = await db.select({ id: regions.id, name: regions.name, lat: regions.lat, lon: regions.lon }).from(regions).limit(100);
    return Response.json([...memoryList(), ...rows]);
  } catch {
    return Response.json(memoryList());
  }
}

/** Build (or return the cached) region around a coordinate inside Algeria. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { lat?: unknown; lon?: unknown; name?: unknown; half?: unknown; detail?: unknown } | null;
  const lat = Number(body?.lat), lon = Number(body?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return Response.json({ error: "lat and lon are required" }, { status: 400 });
  if (!(await insideAlgeria(lat, lon))) return Response.json({ error: "That point is outside Algeria" }, { status: 400 });
  // Tile half-extent: 500 m = 1 km², 1000 m = 2 km², 2000 m = 4 km² of real streets.
  const requested = Number(body?.half);
  const half = [300, 500, 1000, 2000].includes(requested) ? requested : 500;
  const detail = body?.detail === "high" ? "high" : "standard";
  const id = `osm_${lat.toFixed(3)}_${lon.toFixed(3)}_${half}_${detail}`.replace(/\./g, "p").replace(/-/g, "m");
  const name = String(body?.name ?? "Custom location").slice(0, 60);

  if (memoryGet(id)) return Response.json({ id });
  let store: Awaited<ReturnType<typeof regionsTable>> | null = null;
  try {
    store = await regionsTable();
    const [hit] = await store.db.select({ id: store.regions.id }).from(store.regions).where(eq(store.regions.id, id));
    if (hit) return Response.json({ id });
    const [{ n }] = await store.db.select({ n: sql<number>`count(*)::int` }).from(store.regions);
    if (n >= 200) return Response.json({ error: "Region cache is full" }, { status: 429 });
  } catch {
    store = null; // no database: build into the in-memory cache instead
  }
  if (building) return Response.json({ error: "Another region is being built — try again in a moment" }, { status: 429 });
  building = true;
  try {
    const climate: Region["climate"] =
      lat < 33 ? "desert" : lat < 34.6 ? (lon > 3 && lon < 6.5 ? "desert" : "inland") : lat > 36.5 && lon > -2.5 && lon < 8.7 ? "coast" : "inland";
    const data = await buildRegion({ id, name, lat, lon, half, climate, detail });
    memoryPut(data);
    if (store) await store.db.insert(store.regions).values({ id, name, lat, lon, data }).onConflictDoNothing();
    return Response.json({ id });
  } catch (e) {
    console.error("region build failed", e);
    return Response.json({ error: (e as Error).message }, { status: 502 });
  } finally {
    building = false;
  }
}
