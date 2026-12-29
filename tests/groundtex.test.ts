import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { GROUND_TILE_M, groundTextureCount, groundTextures } from "../src/game/render/groundTex";

test("every ground surface has a procedural texture, shared across calls", () => {
  const a = groundTextures();
  const b = groundTextures();
  const keys = ["asphalt", "asphalt_rough", "asphalt_damaged", "concrete", "paving", "kerb", "gravel", "dirt", "sand", "grass", "mud"];
  for (const k of keys) {
    assert.ok(a[k] instanceof THREE.Texture, `${k} is a texture`);
    assert.equal(a[k], b[k], `${k} is cached, not rebuilt per region`);
    assert.equal(a[k].wrapS, THREE.RepeatWrapping, `${k} tiles`);
  }
  assert.ok(groundTextureCount() >= keys.length);
});

test("ground textures are drawn at the same 4 m scale the road UVs use", () => {
  // strip() maps u = metres / 4, so one tile must be 4 m or the asphalt grain
  // would stretch by the width of the road.
  assert.equal(GROUND_TILE_M, 4);
  // Pixel dimensions only exist in a browser (a 1×1 DataTexture stands in under
  // Node), so the scale is asserted through the constant the UVs are written for.
  assert.ok(groundTextures().asphalt instanceof THREE.Texture);
  assert.equal(groundTextures().asphalt.wrapS, THREE.RepeatWrapping);
});
