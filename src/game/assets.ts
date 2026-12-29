import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const models = new Map<string, Promise<GLTF>>();
const textures = new Map<string, THREE.Texture>();
const texLoader = () => new THREE.TextureLoader();

/** True once an optional downloaded asset pack has been detected under /assets. */
export let assetsPresent = false;
let probe: Promise<boolean> | null = null;

/**
 * The game ships without binary art: cars, characters and props are generated
 * procedurally from real dimensions. If `scripts/fetch-assets.mjs` has been run,
 * the downloaded pack is used instead. This probe decides once per session.
 */
export function assetsAvailable(): Promise<boolean> {
  if (probe) return probe;
  probe = (async () => {
    try {
      const r = await fetch("/assets/manifest.json", { cache: "force-cache" });
      assetsPresent = r.ok;
    } catch {
      assetsPresent = false;
    }
    return assetsPresent;
  })();
  return probe;
}

export function model(path: string): Promise<GLTF> {
  let p = models.get(path);
  if (!p) {
    p = loader.loadAsync(`/assets/${path}.glb`);
    models.set(path, p);
  }
  return p;
}

/** Load an optional GLB, returning null when the asset pack is absent or broken. */
export async function tryModel(path: string): Promise<GLTF | null> {
  if (!(await assetsAvailable())) return null;
  try {
    return await model(path);
  } catch {
    return null;
  }
}

export function texture(name: string, srgb = false, repeat = 1): THREE.Texture {
  const key = name + repeat;
  let t = textures.get(key);
  if (!t) {
    t = texLoader().load(`/assets/textures/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    textures.set(key, t);
  }
  return t;
}
export const allTextures = () => [...textures.values()];
