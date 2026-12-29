// Procedural characters and animals: a small skeletal hierarchy animated in code.
// Used when the optional downloaded asset pack is not present, so the game runs
// from a bare checkout, and for the extra crowd variety it gives for free.
import * as THREE from "three";

export interface ProceduralActor {
  root: THREE.Group;
  play(name: string, timeScale?: number): void;
  phase(): number;
  update(dt: number): void;
}

const SKIN = [0xd9a77f, 0xc68e66, 0xb07a55, 0xe3b893, 0x94603f];
const HAIR = [0x1b1512, 0x2f2118, 0x4a3423, 0x6a5136, 0x101010];

interface Outfit { top: number; bottom: number; shoes: number; cuffs?: number }
function outfitFor(name: string): Outfit {
  if (/suit/i.test(name)) return { top: 0x232a36, bottom: 0x1b2029, shoes: 0x141414 };
  if (/worker/i.test(name)) return { top: 0x1f4e79, bottom: 0x2b3a4a, shoes: 0x3a2a1c };
  if (/chef/i.test(name)) return { top: 0xf2f2ee, bottom: 0x2a2f36, shoes: 0x151515 };
  if (/oldclassy/i.test(name)) return { top: 0x6d2f4d, bottom: 0x2a2430, shoes: 0x201810 };
  const palette: Outfit[] = [
    { top: 0x2f6f4f, bottom: 0x28303a, shoes: 0x1a1a1a },
    { top: 0x9b2c2c, bottom: 0x22262c, shoes: 0x2a1e14 },
    { top: 0x1d4e89, bottom: 0x3b4048, shoes: 0x141414 },
    { top: 0xd9a441, bottom: 0x2a2f36, shoes: 0x211a12 },
    { top: 0xf2f2f0, bottom: 0x36414d, shoes: 0x101010 },
  ];
  return palette[Math.abs(hash(name)) % palette.length];
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

function box(w: number, h: number, d: number, color: number, rough = 0.85) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: rough }));
  m.castShadow = true;
  return m;
}

function limb(r: number, len: number, color: number) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), 3, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
  m.castShadow = true;
  // Capsule origin is its centre: shift so the joint is at the top.
  m.position.y = -len / 2;
  return m;
}

/** Humanoid with a two-bone walk cycle, idle sway and a sitting pose. */
export function buildCharacter(path: string, height: number, opts: { shadow?: boolean } = {}): ProceduralActor {
  const name = path.split("/").pop() ?? "Casual_Male";
  const female = /female/i.test(name);
  const outfit = outfitFor(name);
  const skin = SKIN[Math.abs(hash(name + "skin")) % SKIN.length];
  const hair = HAIR[Math.abs(hash(name + "hair")) % HAIR.length];
  const root = new THREE.Group();
  const scale = height / 1.76;

  const hips = new THREE.Group();
  hips.position.y = 0.94 * scale;
  root.add(hips);
  const torsoLen = 0.55 * scale;
  const torso = new THREE.Group();
  hips.add(torso);
  const chest = box(0.36 * scale * (female ? 0.92 : 1.05), torsoLen, 0.22 * scale, outfit.top, 0.8);
  chest.position.y = torsoLen / 2;
  torso.add(chest);
  // Shoulders and neck.
  const shoulders = box(0.44 * scale, 0.12 * scale, 0.2 * scale, outfit.top, 0.8);
  shoulders.position.y = torsoLen - 0.02 * scale;
  torso.add(shoulders);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * scale, 0.06 * scale, 0.09 * scale, 8), new THREE.MeshStandardMaterial({ color: skin, roughness: 0.8 }));
  neck.position.y = torsoLen + 0.04 * scale;
  torso.add(neck);
  const head = new THREE.Group();
  head.position.y = torsoLen + 0.16 * scale;
  torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105 * scale, 12, 10), new THREE.MeshStandardMaterial({ color: skin, roughness: 0.75 }));
  skull.scale.set(0.92, 1.06, 0.95);
  skull.castShadow = true;
  head.add(skull);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.108 * scale, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.MeshStandardMaterial({ color: hair, roughness: 0.95 }));
  cap.scale.set(1, 1.05, 1);
  head.add(cap);
  // Simple face: eyes and nose read at game distance.
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014 * scale, 6, 5), new THREE.MeshStandardMaterial({ color: 0x17110d, roughness: 0.4 }));
    eye.position.set(side * 0.036 * scale, 0.012 * scale, 0.093 * scale);
    head.add(eye);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016 * scale, 0.04 * scale, 5), new THREE.MeshStandardMaterial({ color: skin, roughness: 0.8 }));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.012 * scale, 0.1 * scale);
  head.add(nose);

  // Arms.
  const arms: { upper: THREE.Group; lower: THREE.Group; side: number }[] = [];
  for (const side of [-1, 1]) {
    const upper = new THREE.Group();
    upper.position.set(side * 0.21 * scale, torsoLen - 0.03 * scale, 0);
    torso.add(upper);
    upper.add(limb(0.048 * scale, 0.29 * scale, outfit.top));
    const lower = new THREE.Group();
    lower.position.y = -0.29 * scale;
    upper.add(lower);
    lower.add(limb(0.043 * scale, 0.27 * scale, skin));
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045 * scale, 8, 6), new THREE.MeshStandardMaterial({ color: skin, roughness: 0.8 }));
    hand.position.y = -0.3 * scale;
    lower.add(hand);
    arms.push({ upper, lower, side });
  }

  // Legs.
  const legs: { upper: THREE.Group; lower: THREE.Group; foot: THREE.Mesh; side: number }[] = [];
  for (const side of [-1, 1]) {
    const upper = new THREE.Group();
    upper.position.set(side * 0.09 * scale, 0, 0);
    hips.add(upper);
    upper.add(limb(0.062 * scale, 0.44 * scale, outfit.bottom));
    const lower = new THREE.Group();
    lower.position.y = -0.44 * scale;
    upper.add(lower);
    lower.add(limb(0.052 * scale, 0.42 * scale, outfit.bottom));
    const foot = box(0.1 * scale, 0.07 * scale, 0.24 * scale, outfit.shoes, 0.7);
    foot.position.set(0, -0.45 * scale, 0.05 * scale);
    lower.add(foot);
    legs.push({ upper, lower, foot, side });
  }

  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = !!opts.shadow; });

  let mode = "Idle";
  let speed = 1;
  let t = Math.random() * 10;
  let sit = 0;
  const target: Record<string, number> = {};

  function update(dt: number) {
    t += dt;
    const moving = mode === "Walk" || mode === "Run";
    const stride = moving ? Math.min(2.4, speed * (mode === "Run" ? 2.4 : 1.5)) : 0;
    const cycle = t * stride;
    const swing = Math.sin(cycle * Math.PI * 2);
    const amt = moving ? Math.min(1, 0.35 + speed * 0.5) : 0;
    const sitWant = mode === "SitDown" || mode === "Sit" ? 1 : 0;
    sit += (sitWant - sit) * Math.min(1, dt * 6);

    for (const l of legs) {
      const phase = l.side > 0 ? swing : -swing;
      l.upper.rotation.x = -phase * 0.62 * amt + sit * 1.35;
      l.lower.rotation.x = Math.max(0, -phase) * 0.9 * amt - sit * 1.3;
      l.foot.rotation.x = -l.upper.rotation.x - l.lower.rotation.x * 0.5;
    }
    for (const a of arms) {
      const phase = a.side > 0 ? -swing : swing;
      a.upper.rotation.x = phase * 0.55 * amt;
      a.upper.rotation.z = a.side * (0.08 + sit * 0.12);
      a.lower.rotation.x = -Math.max(0, phase) * 0.5 * amt - 0.12;
    }
    const breathe = Math.sin(t * 1.6) * 0.012;
    torso.rotation.z = moving ? swing * 0.04 * amt : breathe;
    torso.rotation.x = moving ? 0.06 * amt : 0.01;
    torso.position.y = moving ? Math.abs(Math.sin(cycle * Math.PI * 2)) * 0.02 * amt : breathe * 0.5;
    head.rotation.y = moving ? Math.sin(t * 0.7) * 0.06 : Math.sin(t * 0.6) * 0.12;
    hips.position.y = 0.94 * scale - sit * 0.42 * scale + (moving ? Math.abs(Math.cos(cycle * Math.PI * 2)) * 0.012 : 0);
  }

  return {
    root,
    play(name: string, timeScale = 1) {
      void target;
      if (name !== mode) { mode = name; }
      speed = timeScale;
    },
    phase() {
      const stride = mode === "Idle" ? 0 : Math.min(2.4, speed * (mode === "Run" ? 2.4 : 1.5));
      return (t * stride) % 1;
    },
    update,
  };
}

/** Quadruped for the animals that ship as separate downloads (cow, sheep, horse, pug). */
export function buildAnimal(kind: string, height: number, opts: { shadow?: boolean } = {}): ProceduralActor {
  const root = new THREE.Group();
  const small = /pug/i.test(kind);
  const scale = height / (small ? 0.45 : 1.5);
  const coats: Record<string, [number, number]> = {
    cow: [0xf0ece2, 0x2a2622], sheep: [0xe8e2d4, 0xd6cfc0], horse: [0x6b4a2f, 0x3b2a1c], pug: [0x2b2724, 0x1a1715],
  };
  const [coat, dark] = coats[kind.toLowerCase()] ?? [0x9a8f80, 0x6b6155];
  const bodyMat = new THREE.MeshStandardMaterial({ color: coat, roughness: 0.9 });
  const legMat = new THREE.MeshStandardMaterial({ color: dark, roughness: 0.9 });
  const body = new THREE.Group();
  const bellyY = small ? 0.24 * scale : 0.62 * scale;
  body.position.y = bellyY;
  root.add(body);
  const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(small ? 0.12 : 0.34, small ? 0.26 : 0.75, 4, 10), bodyMat);
  trunk.rotation.x = Math.PI / 2;
  trunk.castShadow = true;
  body.add(trunk);
  const neck = new THREE.Group();
  neck.position.set(0, small ? 0.08 : 0.2, small ? 0.22 : 0.55);
  body.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(small ? 0.16 : 0.3, small ? 0.16 : 0.3, small ? 0.2 : 0.45), bodyMat);
  head.position.y = small ? 0.02 : 0.05;
  head.castShadow = true;
  neck.add(head);
  if (/cow/i.test(kind)) {
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 5), new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.6 }));
      horn.position.set(side * 0.12, 0.22, 0);
      neck.add(horn);
    }
  }
  if (/horse/i.test(kind)) {
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.5), new THREE.MeshStandardMaterial({ color: 0x241812, roughness: 0.95 }));
    mane.position.set(0, 0.26, -0.05);
    neck.add(mane);
  }
  const legs: THREE.Group[] = [];
  const legLen = small ? 0.2 : 0.62;
  for (const side of [-1, 1]) for (const z of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * (small ? 0.09 : 0.22), -0.05, z * (small ? 0.16 : 0.42));
    body.add(leg);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(small ? 0.022 : 0.055, small ? 0.018 : 0.045, legLen, 6), legMat);
    shin.position.y = -legLen / 2;
    shin.castShadow = true;
    leg.add(shin);
    legs.push(leg);
  }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.012, small ? 0.16 : 0.5, 5), legMat);
  tail.position.set(0, small ? 0.05 : 0.15, small ? -0.2 : -0.55);
  tail.rotation.x = -0.5;
  body.add(tail);

  let mode = "Idle", t = Math.random() * 10, speed = 1;
  return {
    root,
    play(name: string, timeScale = 1) { mode = name; speed = timeScale; },
    phase() { return t % 1; },
    update(dt: number) {
      t += dt * speed;
      const moving = mode === "Walk" || mode === "Run";
      const swing = moving ? Math.sin(t * 2.6) : 0;
      legs.forEach((l, i) => (l.rotation.x = swing * 0.42 * (i % 2 ? -1 : 1)));
      neck.rotation.x = Math.sin(t * (moving ? 2.6 : 0.8)) * (moving ? 0.06 : 0.16);
      body.position.y = bellyY + (moving ? Math.abs(Math.sin(t * 2.6)) * 0.02 : 0);
    },
  };
}
