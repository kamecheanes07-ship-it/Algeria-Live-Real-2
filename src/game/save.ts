// Local profiles in IndexedDB. No account; browsers may evict storage, so export is offered.
export interface OwnedCar { id: string; color: number; engine: number; suspension: number; tyreWear: number; body: number; fuel: number }
export interface Furniture { home: string; item: string; x: number; z: number; rot: number }
export interface Profile {
  version: 1;
  name: string;
  money: number;
  xp: number;
  cars: OwnedCar[];
  activeCar: number;
  homes: string[];
  furniture: Furniture[];
  inventory: Record<string, number>;
  outfit: string;
  discovered: string[];
  completed: number;
  region: string;
  pos?: { x: number; z: number; yaw: number };
  savedAt: number;
}

export const newProfile = (name: string): Profile => ({
  version: 1, name, money: 250_000, xp: 0,
  // A used Dacia Sandero Stepway is the classic first car in Algeria.
  cars: [{ id: "sandero", color: 0xc8362f, engine: 1, suspension: 1, tyreWear: 0, body: 1, fuel: 50 }],
  activeCar: 0, homes: [], furniture: [], inventory: {}, outfit: "Casual_Male", discovered: [], completed: 0, region: "algiers", savedAt: Date.now(),
});

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open("algeria-open-world", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("profiles", { keyPath: "name" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction("profiles", mode);
    const r = fn(t.objectStore("profiles"));
    t.oncomplete = () => { db.close(); res(r.result); };
    t.onerror = t.onabort = () => { db.close(); rej(t.error); };
  });
}

export const listProfiles = () => tx<Profile[]>("readonly", (s) => s.getAll() as IDBRequest<Profile[]>);
export const saveProfile = (p: Profile) => tx("readwrite", (s) => s.put({ ...p, savedAt: Date.now() }));
export const deleteProfile = (name: string) => tx("readwrite", (s) => s.delete(name));

export function parseProfile(text: string): Profile {
  const p = JSON.parse(text) as Profile;
  if (p?.version !== 1 || typeof p.name !== "string" || !Array.isArray(p.cars) || !p.cars.length || typeof p.money !== "number")
    throw new Error("Not a valid save file");
  return { ...newProfile(p.name), ...p };
}

export async function storageInfo() {
  const e = await navigator.storage?.estimate?.();
  return e ? { usedMB: (e.usage ?? 0) / 1e6, quotaMB: (e.quota ?? 0) / 1e6 } : null;
}
