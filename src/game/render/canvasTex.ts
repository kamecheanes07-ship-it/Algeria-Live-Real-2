// Canvas texture helper shared by the world and facade builders.
// In Node (unit tests) there is no 2D canvas: a neutral pixel stands in so the
// world can still be built and streamed headlessly.
import * as THREE from "three";

export function canvasTexture(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
): THREE.Texture {
  if (typeof document === "undefined") {
    const t = new THREE.DataTexture(new Uint8Array([228, 224, 214, 255]), 1, 1, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Deterministic pseudo-random in [0,1) so a texture is stable between loads. */
export function rnd(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Fine plaster grain over a filled background. */
export function grain(g: CanvasRenderingContext2D, w: number, h: number, strength = 0.05, seed = 1) {
  for (let i = 0; i < 400; i++) {
    const t = rnd(seed + i) < 0.5 ? "0,0,0" : "255,255,255";
    g.fillStyle = `rgba(${t},${strength})`;
    g.fillRect(rnd(seed + i * 3.1) * w, rnd(seed + i * 7.7) * h, 2 + rnd(seed + i * 5.3) * 6, 1 + rnd(seed + i * 2.9) * 3);
  }
}
