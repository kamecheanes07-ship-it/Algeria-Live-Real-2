// Last-resort cache for on-demand regions when PostgreSQL is not configured.
// The game still works from the prebaked regions in public/data/regions.
import type { Region } from "./types";

const g = globalThis as typeof globalThis & { __aowRegions?: Map<string, Region> };
const store = (g.__aowRegions ??= new Map<string, Region>());
const LIMIT = 12;

export function memoryPut(region: Region) {
  store.delete(region.id);
  store.set(region.id, region);
  while (store.size > LIMIT) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

export const memoryGet = (id: string) => store.get(id) ?? null;
export const memoryList = () => [...store.values()].map((r) => ({ id: r.id, name: r.name, lat: r.lat, lon: r.lon }));
