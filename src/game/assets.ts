import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const models = new Map<string, Promise<GLTF>>();
const textures = new Map<string, THREE.Texture>();
const texLoader = () => new THREE.TextureLoader();

export function model(path: string): Promise<GLTF> {
  let p = models.get(path);
  if (!p) {
    p = loader.loadAsync(`/assets/${path}.glb`);
    models.set(path, p);
  }
  return p;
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
