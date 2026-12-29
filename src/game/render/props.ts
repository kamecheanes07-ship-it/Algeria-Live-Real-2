// Procedural street and interior props, used when the optional asset pack is
// absent. Geometry is baked into world space on request so the chunk renderer can
// instance it exactly like the downloaded meshes.
import * as THREE from "three";

const std = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

function box(w: number, h: number, d: number, mat: THREE.Material) {
  return mesh(new THREE.BoxGeometry(w, h, d), mat);
}

/**
 * Place a mesh at a local offset. Never assign `mesh.position = …`: three
 * defines position/rotation/scale as read-only properties, so an assignment
 * (or a bulk object assign) throws "Cannot assign to read only property
 * 'position' of object '#<Mesh>'".
 */
function at<T extends THREE.Object3D>(m: T, x: number, y: number, z: number): T {
  m.position.set(x, y, z);
  return m;
}

/** Build a prop by name. Throws for unknown names so callers can fall back. */
export function createProp(name: string): THREE.Group {
  const g = new THREE.Group();
  const iron = std(0x3b4046, 0.55, 0.5);
  switch (name) {
    case "street_lamp":
      g.add(at(box(0.14, 4.2, 0.14, iron), 0, 2.1, 0));
      g.add(at(box(1.15, 0.1, 0.12, iron), 0.5, 4.15, 0));
      g.add(at(box(0.42, 0.12, 0.24, std(0xf3f0e6, 0.4)), 1.0, 4.06, 0));
      break;
    case "aircon": {
      const unit = box(0.75, 0.52, 0.3, std(0xdad6cc, 0.6));
      unit.position.set(0, 0.26, 0);
      g.add(unit);
      const grille = box(0.6, 0.34, 0.03, std(0x9aa0a4, 0.7));
      grille.position.set(0, 0.28, 0.17);
      g.add(grille);
      break;
    }
    case "table_set":
      g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 16), std(0xf0ece0, 0.5)), 0, 0.73, 0));
      g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.73, 8), iron), 0, 0.36, 0));
      for (const [x, z] of [[-0.95, 0], [0.95, 0]]) {
        const seat = box(0.42, 0.05, 0.42, std(0x2f6f4f, 0.75));
        seat.position.set(x, 0.45, z);
        g.add(seat);
        const back = box(0.05, 0.45, 0.42, std(0x2f6f4f, 0.75));
        back.position.set(x + Math.sign(x) * 0.2, 0.67, z);
        g.add(back);
        for (const [lx, lz] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) {
          const leg = box(0.04, 0.45, 0.04, iron);
          leg.position.set(x + lx, 0.22, z + lz);
          g.add(leg);
        }
      }
      break;
    case "chair": {
      const seat = box(0.45, 0.05, 0.45, std(0xd8d2c0, 0.7));
      seat.position.y = 0.45;
      g.add(seat);
      const back = box(0.45, 0.5, 0.05, std(0xd8d2c0, 0.7));
      back.position.set(0, 0.7, -0.2);
      g.add(back);
      for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
        const leg = box(0.04, 0.45, 0.04, iron);
        leg.position.set(x, 0.22, z);
        g.add(leg);
      }
      break;
    }
    case "sofa": {
      const base = box(2.0, 0.45, 0.85, std(0x5a6f8a, 0.9));
      base.position.y = 0.28;
      g.add(base);
      const back = box(2.0, 0.55, 0.2, std(0x5a6f8a, 0.9));
      back.position.set(0, 0.72, -0.32);
      g.add(back);
      for (const side of [-1, 1]) {
        const arm = box(0.18, 0.3, 0.85, std(0x4c607a, 0.9));
        arm.position.set(side * 0.91, 0.6, 0);
        g.add(arm);
      }
      break;
    }
    case "shelves": {
      const frame = box(1.1, 1.9, 0.4, std(0x8a6a44, 0.85));
      frame.position.y = 0.95;
      g.add(frame);
      for (let i = 0; i < 4; i++) {
        const shelf = box(1.0, 0.04, 0.36, std(0xd8cfc0, 0.8));
        shelf.position.set(0, 0.3 + i * 0.45, 0.02);
        g.add(shelf);
        for (let j = 0; j < 5; j++) {
          const item = box(0.14, 0.24, 0.12, std([0xb23b2e, 0x2f6f4f, 0xd9a441, 0x1d4e89][j % 4], 0.7));
          item.position.set(-0.4 + j * 0.2, 0.44 + i * 0.45, 0.02);
          g.add(item);
        }
      }
      break;
    }
    case "tv": {
      const frame = box(1.2, 0.7, 0.06, std(0x1b1d20, 0.5));
      frame.position.y = 0.35;
      g.add(frame);
      const screen = box(1.1, 0.6, 0.02, new THREE.MeshStandardMaterial({ color: 0x0d1a24, roughness: 0.25, emissive: 0x111c24, emissiveIntensity: 0.4 }));
      screen.position.set(0, 0.35, 0.04);
      g.add(screen);
      const stand = box(0.3, 0.08, 0.2, std(0x1b1d20, 0.5));
      g.add(stand);
      break;
    }
    case "register": {
      const base = box(0.45, 0.18, 0.4, std(0x2f3338, 0.7));
      base.position.y = 0.09;
      g.add(base);
      const head = box(0.4, 0.3, 0.3, std(0x4a5057, 0.6));
      head.position.set(0, 0.32, -0.02);
      head.rotation.x = -0.25;
      g.add(head);
      const display = box(0.3, 0.12, 0.02, new THREE.MeshStandardMaterial({ color: 0x1b3b2c, emissive: 0x2f8f5f, emissiveIntensity: 0.5 }));
      display.position.set(0, 0.4, 0.13);
      display.rotation.x = -0.25;
      g.add(display);
      break;
    }
    case "football": {
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), std(0xf2f2ee, 0.6));
      ball.castShadow = true;
      g.add(ball);
      break;
    }
    default:
      throw new Error("No procedural prop named " + name);
  }
  return g;
}

/** Prop geometry baked into local space, matching the GLB loader's output. */
export function bakedProp(name: string) {
  const root = createProp(name);
  root.updateMatrixWorld(true);
  const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    out.push({ geo, mat: m.material as THREE.Material });
  });
  return out;
}
