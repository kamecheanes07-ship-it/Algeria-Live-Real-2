import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import type { Region } from "@/lib/geo/types";
import { Terrain, hash2, pointInPoly } from "./sim/terrain";
import { VehicleSim, type Controls, type VehicleEnv, type Assists } from "./sim/vehicle";
import { vehicleById } from "./sim/vehicleSpecs";
import { TRAILERS, trailerById, TrailerSim } from "./sim/trailer";
import { TrailerView } from "./render/trailerView";
import { assetsAvailable } from "./assets";
import { SURFACES } from "./sim/surfaces";
import { Weather, type WeatherId } from "./sim/weather";
import { RoadGraph } from "./sim/roadGraph";
import { WorldRender } from "./render/world";
import { Environment } from "./render/environment";
import { VehicleView } from "./render/vehicleView";
import { Actor } from "./render/actors";
import { Traffic, type Obstacle, type TrafficCar } from "./entities/traffic";
import { Life, type Threat } from "./entities/life";
import { placeVenues, venueMarker, Interior, INTERIOR_ORIGIN, type Venue } from "./gameplay/venues";
import { Wanted, offers, buy, buyProperty, FURNITURE, PROPERTY_PRICE, VENUE_LABEL, type Offer } from "./gameplay/economy";
import { GameAudio } from "./audio";
import { saveProfile, type Profile } from "./save";
import type { Settings } from "./settings";
import { allTextures } from "./assets";

const DT = 1 / 120;
export type CameraMode = "chase" | "hood" | "cockpit" | "cinematic";
export type MissionType = "delivery" | "taxi" | "race" | "photo" | "transport";
interface Mission { type: MissionType; title: string; targets: { x: number; z: number }[]; step: number; time: number; reward: number }

export interface Hud {
  mode: "foot" | "car"; kmh: number; rpm: number; maxRpm: number; gear: string; surface: string; wetness: number; weather: WeatherId; hour: number;
  money: number; xp: number; stamina: number; fuel: number; engine: number; suspension: number; body: number; tyres: number; tyreTemp: number;
  wanted: number; prompt: string; message: string; mission: { title: string; time: number; distance: number } | null; camera: CameraMode; car: string; carClass: string;
  abs: boolean; tcs: boolean; safety: boolean; fps: number; frameMs: number; drawCalls: number; triangles: number; physicsMs: number; aiMs: number;
  shop: { title: string; offers: Offer[]; property?: { price: number; owned: boolean }; furnish?: { item: string; label: string; count: number }[] } | null;
  rainOnGlass: number; interiorModel: boolean; loading: number;
  trailer: { id: string; name: string; mass: number; cargo: number; payload: number; angle: number; attached: boolean; over: boolean; tongue: number; distance: number } | null;
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(65, 1, 0.1, 2000);
  private world!: RAPIER.World;
  private terrain!: Terrain;
  private graph!: RoadGraph;
  private map!: WorldRender;
  private env!: Environment;
  readonly weather = new Weather();
  readonly audio = new GameAudio();
  private car!: VehicleSim;
  private carView!: VehicleView;
  private player!: Actor;
  private playerBody!: RAPIER.RigidBody;
  private playerCollider!: RAPIER.Collider;
  private controller!: RAPIER.KinematicCharacterController;
  private traffic!: Traffic;
  private life!: Life;
  private venues: Venue[] = [];
  private markers: THREE.Object3D[] = [];
  private interior: Interior | null = null;
  private shopOpen = false;
  private wanted = new Wanted();
  private mission: Mission | null = null;
  private beacon: THREE.Mesh;
  private passenger: Actor | null = null;
  private trailer: TrailerSim | null = null;
  private trailerView: TrailerView | null = null;
  private prevT = new THREE.Vector3(); private currT = new THREE.Vector3();
  private prevTQ = new THREE.Quaternion(); private currTQ = new THREE.Quaternion();

  mode: "foot" | "car" = "car";
  cameraMode: CameraMode = "chase";
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private touch: Record<string, boolean> = {};
  assists: Assists = { abs: true, tcs: true, automatic: true };
  private pos = new THREE.Vector3();
  private vy = 0;
  private grounded = true;
  private heading = 0;
  private camYaw = 0;
  private camPitch = 0.28;
  private camOrbit = 0;
  private stamina = 100;
  private stride = 0;
  private accumulator = 0;
  private prevP = new THREE.Vector3(); private currP = new THREE.Vector3();
  private prevQ = new THREE.Quaternion(); private currQ = new THREE.Quaternion();
  private controls: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  private message = ""; private messageT = 0;
  private safety = false;
  private raf = 0; private channel: MessageChannel | null = null;
  private last = 0; private running = false; private disposed = false;
  paused = false;
  private hudT = 0; private saveT = 0; private maintainT = 0;
  private time = 0;
  private frames: number[] = [];
  private physicsMs = 0; private aiMs = 0;
  private scale: number;
  private adaptT = 0;
  private loading = 0;
  private bench: { t: number; samples: number[]; done: (r: string) => void } | null = null;
  private routes: { x: number; z: number }[] = [];
  private lastGear = 1;
  private minimap: HTMLCanvasElement | null = null;

  constructor(private canvas: HTMLCanvasElement, private region: Region, readonly profile: Profile, readonly settings: Settings, private onHud: (h: Hud) => void) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.antialias === "msaa", powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = settings.shadows > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.scale = settings.renderScale;
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 30, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x22e39a, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
    this.beacon.visible = false;
    this.scene.add(this.beacon);
  }

  async init(progress: (s: string) => void) {
    progress("Starting physics");
    await RAPIER.init();
    progress("Checking optional art pack");
    await assetsAvailable();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = DT;
    progress("Building terrain");
    this.terrain = new Terrain(this.region);
    this.graph = new RoadGraph(this.region);
    this.addColliders();
    this.map = new WorldRender(this.region, this.terrain, this.settings);
    await this.map.load();
    this.scene.add(this.map.group);
    this.env = new Environment(this.renderer, this.scene, this.camera, this.settings);
    this.env.onThunder = () => setTimeout(() => this.audio.thunder(), 600 + Math.random() * 1500);
    this.weather.set("clear", true);

    // Spawn on the longest central road segment.
    const central = this.terrain.segs.filter((s) => ["primary", "secondary", "residential"].includes(this.region.roads[s.r].c) && s.len > 14 && this.terrain.surface((s.ax + s.bx) / 2, (s.az + s.bz) / 2) !== "water");
    // Spawn in a living street, not in a void: reward buildings fronting the
    // segment (they are what makes a city look like a city), prefer wide roads
    // near the middle, and reject the segment outright if the car itself would
    // start inside a footprint.
    const frontage = (s: (typeof central)[number]) => {
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      let n = 0;
      for (const b of this.region.buildings) {
        const bx = (b.p[0] + b.p[2]) / 2, bz = (b.p[1] + b.p[3]) / 2;
        const d = Math.hypot(bx - mx, bz - mz);
        if (d < 30) n += d < 18 ? 2 : 1;
      }
      return n;
    };
    const blocked = (s: (typeof central)[number]) => {
      const dx0 = (s.bx - s.ax) / s.len, dz0 = (s.bz - s.az) / s.len;
      const x = s.ax + dx0 * Math.min(6, s.len / 2) + dz0 * 1.6, z = s.az + dz0 * Math.min(6, s.len / 2) - dx0 * 1.6;
      return this.region.buildings.some((b) => pointInPoly(x, z, b.p)) ? 1 : 0;
    };
    central.sort((a, b) => Math.hypot(a.ax, a.az) - Math.hypot(b.ax, b.az));
    const s = central
      .slice(0, 120)
      .map((s) => ({ s, score: blocked(s) * 1e6 - frontage(s) * 3 - this.region.roads[s.r].w * 6 - Math.min(s.len, 50) + Math.hypot(s.ax, s.az) * 0.08 }))
      .sort((a, b) => a.score - b.score)[0]?.s ?? this.terrain.segs[0];
    const dx = (s.bx - s.ax) / s.len, dz = (s.bz - s.az) / s.len;
    let sx = s.ax + dx * 6 - dz * 1.6, sz = s.az + dz * 6 + dx * 1.6, syaw = Math.atan2(dx, dz);
    const p = this.profile;
    if (p.pos && p.region === this.region.id) ({ x: sx, z: sz, yaw: syaw } = p.pos);
    p.region = this.region.id;

    progress("Loading vehicle");
    await this.spawnCar(sx, sz, syaw);
    progress("Parking a trailer");
    this.spawnTrailer(undefined, sx, sz, syaw);
    this.camYaw = syaw;
    progress("Loading character");
    this.player = await Actor.create("characters/" + p.outfit, 1.76, { shadow: true });
    this.scene.add(this.player.root);
    this.player.root.visible = false;
    this.playerBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(sx, -100, sz));
    this.playerCollider = this.world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.3), this.playerBody);
    this.controller = this.world.createCharacterController(0.02);
    this.controller.setApplyImpulsesToDynamicBodies(false);
    this.controller.enableAutostep(0.35, 0.2, false);

    this.venues = placeVenues(this.terrain, { x: sx, z: sz });
    for (const v of this.venues) { const m = venueMarker(v, this.terrain.base(v.x, v.z)); this.markers.push(m); this.scene.add(m); }

    progress("Streaming city blocks");
    while (this.map.update(sx, sz, 0, 0, 3) > 0) await new Promise((r) => setTimeout(r, 0));

    progress("Populating streets");
    this.traffic = new Traffic(RAPIER, this.world, this.scene, this.graph, this.settings.shadows > 1 && this.settings.vehicleDetail > 0);
    for (let i = 0; i < this.settings.traffic; i++) await this.traffic.spawn(sx, sz, false, 25, 200);
    this.life = new Life(this.scene, this.graph, this.terrain, this.settings);
    await this.life.populate(sx, sz);
    for (const t of allTextures()) t.anisotropy = this.settings.anisotropy;

    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.keydown);
    window.addEventListener("keyup", this.keyup);
    window.addEventListener("blur", this.blur);
    this.canvas.addEventListener("pointermove", this.pointer);
    this.say(this.region.name + " — press E to get out, Esc for menu");
    this.running = true;
    this.schedule();
  }

  private addColliders() {
    const { dem, half } = this.region, n = dem.n;
    const v = new Float32Array(n * n * 3), idx = new Uint32Array((n - 1) * (n - 1) * 6);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v.set([-half + i * dem.step, dem.h[j * n + i] / 10, -half + j * dem.step], (j * n + i) * 3);
    let k = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; idx.set([a, a + n + 1, a + 1, a, a + n, a + n + 1], k); k += 6; }
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(v, idx));
    for (const b of this.region.buildings) {
      const p = b.p, m = p.length / 2;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.4) continue;
        const x = (ax + bx) / 2, z = (az + bz) / 2, y = this.terrain.base(x, z), yaw = Math.atan2(bx - ax, bz - az);
        // Skip walls that OSM places across a road (passages, arcades).
        const r = this.terrain.roadAt(x, z, 0);
        if (r && r.dist < r.road.w / 2 - 0.8) continue;
        this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.15, 3, len / 2).setTranslation(x, y + 2, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
      }
    }
  }

  private envFor(): VehicleEnv {
    return {
      height: (x, z) => this.terrain.height(x, z),
      surface: (x, z) => this.terrain.surface(x, z, this.weather.wetness, this.weather.snowCover),
      wetness: this.weather.wetness,
      wind: this.weather.windVector(),
    };
  }

  private async spawnCar(x: number, z: number, yaw: number) {
    this.trailer?.detach();
    const owned = this.profile.cars[this.profile.activeCar];
    const spec = vehicleById(owned.id);
    const view = await VehicleView.create(spec, owned.color, { detail: this.settings.vehicleDetail, shadows: this.settings.shadows > 0, player: true });
    if (this.car) this.world.removeRigidBody(this.car.body);
    if (this.carView) this.scene.remove(this.carView.root);
    this.carView = view;
    this.car = new VehicleSim(RAPIER, this.world, spec, { x, y: this.terrain.height(x, z), z }, yaw);
    this.car.fuel = owned.fuel;
    Object.assign(this.car.condition, { engine: owned.engine, suspension: owned.suspension, tyreWear: owned.tyreWear, body: owned.body });
    this.scene.add(view.root);
    const t = this.car.body.translation();
    this.prevP.set(t.x, t.y, t.z); this.currP.copy(this.prevP);
  }

  /** Park a trailer beside the nearest street (or behind the car when it is already driving). */
  spawnTrailer(id?: string, aroundX?: number, aroundZ?: number, yaw?: number) {
    const me = this.focus();
    const x = aroundX ?? me.x, z = aroundZ ?? me.z;
    const a0 = yaw ?? (this.mode === "car" ? Math.atan2(this.car.forward().x, this.car.forward().z) : 0);
    const spec = id ? trailerById(id) : TRAILERS[this.region.climate === "desert" ? 2 : this.region.climate === "coast" ? 1 : 0];
    const spot = this.findParking(x, z, a0);
    this.removeTrailer();
    const sim = new TrailerSim(RAPIER, this.world, spec, spot.x, spot.z, spot.a);
    const view = TrailerView.create(spec, sim.coM, sim.halfLength, { detail: this.settings.vehicleDetail, shadows: this.settings.shadows > 0 });
    this.scene.add(view.root);
    this.trailer = sim;
    this.trailerView = view;
    const t = sim.translation(), q = sim.rotation();
    this.prevT.set(t.x, t.y, t.z); this.currT.copy(this.prevT);
    this.prevTQ.set(q.x, q.y, q.z, q.w); this.currTQ.copy(this.prevTQ);
    view.root.position.copy(this.prevT);
    view.root.quaternion.copy(this.prevTQ);
    void this.terrain;
  }

  private findParking(x: number, z: number, yaw: number): { x: number; z: number; a: number } {
    const half = this.region.half - 14;
    let best: { x: number; z: number; a: number; score: number } | null = null;
    for (let i = 0; i < 72; i++) {
      const ang = yaw + (i % 2 ? 1 : -1) * i * 0.22;
      const dist = 14 + (i % 12) * 5;
      const px = x + Math.sin(ang) * dist, pz = z + Math.cos(ang) * dist;
      if (Math.abs(px) > half || Math.abs(pz) > half) continue;
      if (this.terrain.surface(px, pz) === "water") continue;
      if (this.region.buildings.some((b) => Math.abs(b.p[0] - px) < 40 && Math.abs(b.p[1] - pz) < 40 && pointInPoly(px, pz, b.p))) continue;
      const r = this.terrain.roadAt(px, pz, 5);
      if (!r) continue;
      const s = r.seg, a = Math.atan2(s.bx - s.ax, s.bz - s.az);
      // Park it beside the kerb, not on the carriageway.
      const len = s.len || 1, dx = (s.bx - s.ax) / len, dz = (s.bz - s.az) / len;
      const along = Math.max(0, Math.min(len, ((px - s.ax) * dx + (pz - s.az) * dz)));
      const cx = s.ax + dx * along, cz = s.az + dz * along;
      const sideX = cx - dz * (r.road.w / 2 + 2.2), sideZ = cz + dx * (r.road.w / 2 + 2.2);
      if (this.terrain.roadAt(sideX, sideZ, 0.4)) continue;
      const score = Math.abs(r.dist - (r.road.w / 2 + 2.6)) + dist * 0.05;
      if (!best || score < best.score) best = { x: sideX, z: sideZ, a, score };
      if (best && best.score < 0.9) break;
    }
    return best ? { x: best.x, z: best.z, a: best.a } : { x, z, a: yaw };
  }

  private removeTrailer() {
    this.trailer?.detach();
    if (this.trailer) this.world.removeRigidBody(this.trailer.body);
    if (this.trailerView) this.scene.remove(this.trailerView.root);
    this.trailer = null;
    this.trailerView = null;
  }

  /** J: couple or release the trailer. */
  toggleHitch() {
    const t = this.trailer;
    if (!t) { this.say("No trailer here — pick one in the menu"); return; }
    if (t.attached) {
      t.detach();
      this.audio.step(0.25);
      this.say("Trailer released. Reverse up and press J to couple again.");
      return;
    }
    if (this.mode !== "car") { this.say("Get in the car to couple the trailer"); return; }
    if (Math.abs(this.car.speed) > 1) { this.say("Stop the car before coupling"); return; }
    const err = t.attach(this.car);
    if (err) { this.say(err); return; }
    this.audio.step(0.35);
    this.say(this.car.spec.towCapacity < t.mass
      ? `Coupled — ${t.spec.name} (${t.mass} kg) exceeds this car's ${this.car.spec.towCapacity} kg limit!`
      : `Coupled: ${t.spec.name} · ${t.mass} kg · tongue ${t.tongueLoad.toFixed(0)} kg`);
  }

  private syncOwned() {
    const o = this.profile.cars[this.profile.activeCar];
    if (!this.car || o.id !== this.car.spec.id) return;
    Object.assign(o, this.car.condition, { fuel: this.car.fuel });
  }

  // ---------- input ----------
  private keydown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (!e.repeat) this.pressed.add(e.code);
    this.keys.add(e.code);
  };
  private keyup = (e: KeyboardEvent) => this.keys.delete(e.code);
  private blur = () => this.keys.clear();
  private pointer = (e: PointerEvent) => {
    if (!(e.buttons & 1)) return;
    this.camOrbit -= e.movementX * 0.005;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.004, -0.15, 1.1);
  };
  setTouch(k: string, v: boolean) { this.touch[k] = v; if (v) this.pressed.add(k); }
  private down = (...c: string[]) => c.some((k) => this.keys.has(k) || this.touch[k]);

  say(m: string, t = 4) { this.message = m; this.messageT = t; }

  // ---------- public actions from the UI ----------
  setWeather(id: WeatherId, instant = false) { this.weather.set(id, instant); }
  setHour(h: number) { this.env.hour = h; }
  attachMinimap(c: HTMLCanvasElement | null) { this.minimap = c; }
  closeShop() { this.shopOpen = false; }

  async purchase(offerId: string) {
    const v = this.interior?.venue ?? this.nearVenue();
    if (!v) return;
    this.syncOwned();
    const price = offers(v.type, this.profile).find((o) => o.id === offerId)?.price;
    const err = buy(this.profile, v.type, offerId);
    if (err) { this.say(err); return; }
    this.audio.coin();
    const [kind, arg] = offerId.split(":");
    if (kind === "food") this.stamina = Math.min(100, this.stamina + ({ water: 25, bread: 30, dates: 100, coffee: 40, tea: 40, chorba: 70, couscous: 100 }[arg] ?? 30));
    if (kind === "car" || kind === "use" || kind === "paint" || kind === "repair" || kind === "fuel") {
      const t = this.car.body.translation(), f = this.car.forward();
      await this.spawnCar(t.x, t.z, Math.atan2(f.x, f.z));
    }
    if (kind === "outfit") {
      this.scene.remove(this.player.root);
      this.player = await Actor.create("characters/" + arg, 1.76, { shadow: true });
      this.scene.add(this.player.root);
    }
    this.say(price ? `Done (−${price.toLocaleString("en")} DZD)` : "Done");
    void saveProfile(this.profile);
  }

  buyHome() {
    const v = this.interior?.venue;
    if (!v || (v.type !== "house" && v.type !== "apartment")) return;
    const err = buyProperty(this.profile, v.key, v.type);
    this.say(err ?? "Congratulations — the keys are yours.");
    if (!err) { this.audio.coin(); void saveProfile(this.profile); }
  }

  placeFurniture(item: string) {
    const it = this.interior, key = it?.venue.key;
    if (!it || !key || !this.profile.homes.includes(key)) return;
    if (!(this.profile.inventory["furn_" + item] > 0)) return;
    const O = INTERIOR_ORIGIN;
    const x = THREE.MathUtils.clamp(this.pos.x - O.x + Math.sin(this.heading), -it.half.x + 0.8, it.half.x - 0.8);
    const z = THREE.MathUtils.clamp(this.pos.z - O.z + Math.cos(this.heading), -it.half.z + 0.8, it.half.z - 0.8);
    this.profile.inventory["furn_" + item]--;
    this.profile.furniture.push({ home: key, item, x, z, rot: this.heading + Math.PI });
    void it.setFurniture(this.profile.furniture);
    void saveProfile(this.profile);
  }
  clearFurniture() {
    const key = this.interior?.venue.key;
    if (!key) return;
    for (const f of this.profile.furniture.filter((f) => f.home === key)) this.profile.inventory["furn_" + f.item] = (this.profile.inventory["furn_" + f.item] ?? 0) + 1;
    this.profile.furniture = this.profile.furniture.filter((f) => f.home !== key);
    void this.interior!.setFurniture(this.profile.furniture);
  }

  private randomRoadPoint(from: { x: number; z: number }, min: number, max: number) {
    const e = this.graph.randomEdgeNear(this.graph.drive, from.x, from.z, min, max) ?? this.graph.drive[Math.floor(Math.random() * this.graph.drive.length)];
    return { x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 };
  }

  async startMission(type: MissionType) {
    this.endMission();
    const me = this.focus();
    if (type === "transport") {
      const spot = this.findParking(me.x, me.z, this.mode === "car" ? Math.atan2(this.car.forward().x, this.car.forward().z) : 0);
      if (!this.trailer?.attached) {
        // A transport job always starts with a coupled trailer of the right type.
        this.spawnTrailer("cargo", spot.x, spot.z, spot.a);
        if (this.trailer && this.mode === "car") this.trailer.attach(this.car, 80);
      }
      const far = this.randomRoadPoint(me, 260, 700);
      const dist = Math.hypot(far.x - me.x, far.z - me.z);
      this.mission = { type, title: "Transport: tow the trailer to the depot", targets: [far], step: 0, time: dist / 9 + 120, reward: Math.round(4000 + dist * 9) };
      this.say(this.mission.title + " — keep it below the speed limit, the trailer is loaded");
      return;
    }
    const a = this.randomRoadPoint(me, 40, 220), b = this.randomRoadPoint(a, 120, 450);
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    if (type === "delivery") this.mission = { type, title: "Delivery: collect the parcel", targets: [a, b], step: 0, time: (dist + Math.hypot(a.x - me.x, a.z - me.z)) / 5 + 45, reward: Math.round(1500 + dist * 8) };
    else if (type === "taxi") {
      this.mission = { type, title: "Taxi: pick up your passenger", targets: [a, b], step: 0, time: (dist + Math.hypot(a.x - me.x, a.z - me.z)) / 4.5 + 60, reward: Math.round(2000 + dist * 10) };
      this.passenger = await Actor.create("characters/Casual2_Female", 1.68);
      this.passenger.root.position.set(a.x + 3, this.terrain.height(a.x + 3, a.z), a.z);
      this.scene.add(this.passenger.root);
    } else if (type === "race") {
      const far = this.randomRoadPoint(me, 250, 600);
      const path = this.graph.route(me.x, me.z, far.x, far.z);
      const pts: { x: number; z: number }[] = [];
      let acc = 0, len = 0;
      for (let i = 1; i < path.length; i++) {
        const d = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
        acc += d; len += d;
        if (acc > 70 || i === path.length - 1) { pts.push(path[i]); acc = 0; }
      }
      if (!pts.length) pts.push(far);
      this.mission = { type, title: "Street time trial (closed fictional event)", targets: pts, step: 0, time: len / 9 + 15, reward: Math.round(3000 + len * 6) };
    } else {
      const named = [...this.region.pois.filter((p) => p.n && !/^shop:/.test(p.t)), ...this.venues.map((v) => ({ x: v.x, z: v.z, n: v.name }))];
      const spot = named[Math.floor(Math.random() * named.length)];
      this.mission = { type, title: `Photograph: ${spot.n} (press P there)`, targets: [spot], step: 0, time: 600, reward: 3500 * (this.profile.inventory.camera ? 2 : 1) };
    }
    this.say(this.mission.title);
  }

  endMission() {
    this.mission = null;
    this.beacon.visible = false;
    if (this.passenger) this.scene.remove(this.passenger.root);
    this.passenger = null;
  }

  private complete() {
    const m = this.mission!;
    this.profile.money += m.reward;
    this.profile.xp += 100;
    this.profile.completed++;
    this.audio.coin();
    this.say(`Mission complete! +${m.reward.toLocaleString("en")} DZD`);
    this.endMission();
    void saveProfile(this.profile);
  }

  private updateMission(dt: number) {
    const m = this.mission;
    if (!m) return;
    m.time -= dt;
    if (m.time <= 0) { this.say("Mission failed: out of time"); this.endMission(); return; }
    const t = m.targets[m.step], me = this.focus();
    this.beacon.visible = true;
    this.beacon.position.set(t.x, this.terrain.base(t.x, t.z) + 14, t.z);
    this.passenger?.update(dt);
    const d = Math.hypot(t.x - me.x, t.z - me.z);
    const stopped = this.mode === "foot" || Math.abs(this.car.speed) < 2;
    if (m.type === "race" && d < 9) { m.step++; this.audio.coin(); if (m.step >= m.targets.length) { m.step--; this.complete(); } }
    else if (m.type === "transport" && d < 12 && stopped) {
      if (!this.trailer?.attached) { this.say("The trailer is not attached — couple it (J) and try again"); return; }
      this.complete();
    }
    else if ((m.type === "delivery" || m.type === "taxi") && d < 8 && stopped) {
      if (m.type === "taxi" && this.mode !== "car") return;
      if (m.step === 0) {
        m.step = 1;
        m.title = m.type === "taxi" ? "Taxi: drive to the destination" : "Delivery: drop off the parcel";
        if (this.passenger) { this.scene.remove(this.passenger.root); this.passenger = null; }
        this.say(m.title);
      } else this.complete();
    }
  }

  private takePhoto() {
    this.env.render();
    const a = document.createElement("a");
    a.href = this.canvas.toDataURL("image/jpeg", 0.9);
    a.download = `algeria-${this.region.id}-${Date.now()}.jpg`;
    a.click();
    const m = this.mission;
    if (m?.type === "photo" && Math.hypot(m.targets[0].x - this.focus().x, m.targets[0].z - this.focus().z) < 40) this.complete();
    else this.say("Photo saved");
  }

  focus(): { x: number; z: number; y: number } {
    if (this.interior) return { x: this.interior.venue.x, y: 0, z: this.interior.venue.z };
    return this.mode === "car" ? this.car.body.translation() : this.pos;
  }

  private nearVenue() {
    if (this.interior) return this.interior.venue;
    const me = this.focus();
    const r = this.mode === "car" ? 9 : 2.6;
    return this.venues.find((v) => (this.mode === "foot" || v.type === "fuel" || v.type === "garage") && Math.hypot(v.x - me.x, v.z - me.z) < r) ?? null;
  }

  private async enterVenue(v: Venue) {
    this.interior = new Interior(RAPIER, this.world, this.scene, v);
    this.pos.set(INTERIOR_ORIGIN.x, 0, INTERIOR_ORIGIN.z + this.interior.half.z - 2.6);
    this.heading = Math.PI; this.camYaw = Math.PI; this.camOrbit = 0; this.vy = 0;
    await this.interior.furnish(this.profile.furniture);
    this.say(v.name + (v.mapped ? "" : " (fictional business)"));
  }
  private leaveVenue() {
    const v = this.interior!.venue;
    this.interior!.destroy();
    this.interior = null;
    this.shopOpen = false;
    this.pos.set(v.x + v.nx * 0.8, this.terrain.height(v.x + v.nx, v.z + v.nz), v.z + v.nz * 0.8);
    this.heading = this.camYaw = Math.atan2(v.nx, v.nz);
  }

  private exitCar() {
    if (Math.abs(this.car.speed) > 2) { this.say("Stop the car before getting out"); return; }
    const t = this.car.body.translation(), f = this.car.forward();
    this.heading = this.camYaw = Math.atan2(f.x, f.z);
    // Driver side is the vehicle's left (+X in model space).
    const off = this.car.spec.width / 2 + 0.6;
    this.pos.set(t.x + Math.cos(this.heading) * off, 0, t.z - Math.sin(this.heading) * off);
    this.pos.y = this.terrain.height(this.pos.x, this.pos.z);
    this.mode = "foot";
    this.camOrbit = 0; this.vy = 0;
    this.player.root.visible = true;
    this.carView.setCockpit(false);
    this.audio.step(0.3);
  }

  private interact() {
    if (this.mode === "car") {
      const v = this.nearVenue();
      if (v && Math.abs(this.car.speed) < 2) { this.shopOpen = !this.shopOpen; return; }
      this.exitCar();
      return;
    }
    if (this.interior) {
      const O = INTERIOR_ORIGIN;
      if (this.pos.z - O.z > this.interior.half.z - 2.8 && Math.abs(this.pos.x - O.x) < 1.2) this.leaveVenue();
      else this.shopOpen = !this.shopOpen;
      return;
    }
    const t = this.car.body.translation();
    if (Math.hypot(t.x - this.pos.x, t.z - this.pos.z) < 3.6) {
      this.mode = "car";
      this.player.root.visible = false;
      this.playerBody.setTranslation({ x: 0, y: -100, z: 0 }, true);
      this.camOrbit = 0;
      this.audio.step(0.3);
      return;
    }
    const v = this.nearVenue();
    if (v) void this.enterVenue(v);
  }

  private handleKeys() {
    const p = this.pressed;
    if (p.has("KeyE")) this.interact();
    if (p.has("KeyC")) {
      const modes: CameraMode[] = ["chase", "hood", "cockpit", "cinematic"];
      this.cameraMode = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
      if (this.cameraMode === "cockpit" && !this.carView.hasInterior) this.say("Procedural cockpit — this car model is exterior only");
    }
    if (p.has("KeyT")) { this.assists.automatic = !this.assists.automatic; this.say(this.assists.automatic ? "Automatic gearbox" : "Manual gearbox: Q / Z to shift"); }
    if (p.has("KeyB")) { this.assists.abs = !this.assists.abs; this.say("ABS " + (this.assists.abs ? "on" : "off")); }
    if (p.has("KeyY")) { this.assists.tcs = !this.assists.tcs; this.say("Traction control " + (this.assists.tcs ? "on" : "off")); }
    if (p.has("KeyH")) { if (this.mode === "car") { this.audio.horn(); this.hornScare(); } else this.callCar(); }
    if (p.has("KeyR") && this.mode === "car") {
      const t = this.car.body.translation();
      const r = this.terrain.roadAt(t.x, t.z, 30);
      this.car.reset(this.envFor(), r ? undefined : this.terrain.segs[0].ax, r ? undefined : this.terrain.segs[0].az);
    }
    if (p.has("KeyJ")) this.toggleHitch();
    if (p.has("KeyP")) this.takePhoto();
  }

  private hornScare() { for (const c of this.traffic.cars) if (!c.police && Math.hypot(c.x - this.car.body.translation().x, c.z - this.car.body.translation().z) < 12) c.speed *= 0.7; }

  private callCar() {
    if (this.interior) return;
    const r = this.terrain.roadAt(this.pos.x, this.pos.z, 25);
    if (!r) { this.say("Move closer to a road to call your car"); return; }
    const s = r.seg, t = Math.max(0, Math.min(1, ((this.pos.x - s.ax) * (s.bx - s.ax) + (this.pos.z - s.az) * (s.bz - s.az)) / (s.len * s.len)));
    this.car.reset(this.envFor(), s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, Math.atan2(s.bx - s.ax, s.bz - s.az));
    this.say("Your car was brought to the road");
  }

  // ---------- simulation ----------
  private readControls() {
    const c = this.controls;
    if (this.mode === "car" && !this.shopOpen) {
      c.throttle = this.down("KeyW", "ArrowUp") ? 1 : 0;
      c.brake = this.down("KeyS", "ArrowDown") ? 1 : 0;
      c.steer = (this.down("KeyD", "ArrowRight") ? 1 : 0) - (this.down("KeyA", "ArrowLeft") ? 1 : 0);
      c.handbrake = this.down("Space");
      c.shiftUp = this.pressed.has("KeyQ");
      c.shiftDown = this.pressed.has("KeyZ");
    } else Object.assign(c, { throttle: 0, brake: 0, steer: 0, handbrake: true, shiftUp: false, shiftDown: false });
    const b = this.car.body, t = b.translation(), v = b.linvel();
    this.safety = this.life.childAhead(t.x, t.z, v.x, v.z);
    if (this.safety) { c.throttle = 0; c.brake = this.car.speed > 0 ? 1 : 0; if (this.car.speed < 0) c.handbrake = true; }
  }

  private physicsStep(env: VehicleEnv) {
    const before = this.car.body.linvel();
    this.car.step(DT, this.controls, env, this.assists);
    if (this.safety) {
      // Hard protective guarantee on top of braking: the car cannot reach a child.
      const v = this.car.body.linvel();
      this.car.body.setLinvel({ x: v.x * 0.965, y: v.y, z: v.z * 0.965 }, true);
    }
    const brakeCmd = this.mode === "car" ? Math.max(this.controls.brake, this.controls.handbrake ? 0.55 : 0) : 0;
    this.trailer?.step(DT, env, this.car, brakeCmd, this.controls.handbrake);
    if (this.trailer?.attached && Math.abs(this.trailer.angle) > 1.5 && this.mode === "car") {
      this.trailer.detach();
      this.say("Jack-knifed — coupling released");
    }
    const pre = this.car.body.linvel();
    this.world.step();
    this.controls.shiftUp = this.controls.shiftDown = false;
    // Impacts: velocity change that tyres cannot produce.
    const post = this.car.body.linvel();
    const dv = Math.hypot(post.x - pre.x, post.z - pre.z);
    if (dv > 1.2 && Math.hypot(before.x, before.z) > 2) {
      const cond = this.car.condition, k = dv / 60;
      cond.body = Math.max(0, cond.body - k);
      if (dv > 3) { cond.engine = Math.max(0.1, cond.engine - k * 0.6); cond.suspension = Math.max(0.1, cond.suspension - k * 0.5); }
      this.audio.crash(dv);
      const hit = this.nearestTraffic(6);
      if (hit) { hit.hit = 2; this.offence(hit.police ? "Hit a police car" : "Collision"); }
    }
  }

  private nearestTraffic(max: number): TrafficCar | null {
    const t = this.car.body.translation();
    let best: TrafficCar | null = null, d = max;
    for (const c of this.traffic.cars) { const x = Math.hypot(c.x - t.x, c.z - t.z); if (x < d) { d = x; best = c; } }
    return best;
  }

  private offence(reason: string) {
    const t = this.car.body.translation();
    const witnessed = this.life.people.some((p) => Math.hypot(p.x - t.x, p.z - t.z) < 45) || this.traffic.cars.some((c) => Math.hypot(c.x - t.x, c.z - t.z) < 45);
    if (this.wanted.offence(witnessed)) {
      this.say(`${reason} — a witness called the (fictional) police. Wanted ${"★".repeat(this.wanted.level)}`);
      void this.traffic.spawn(t.x, t.z, true, 60, 180).then((c) => { if (c) c.chasing = true; });
    }
  }

  private updatePolice(dt: number) {
    const t = this.focus();
    const police = this.traffic.cars.filter((c) => c.police);
    const nearest = police.length ? Math.min(...police.map((c) => Math.hypot(c.x - t.x, c.z - t.z))) : Infinity;
    if (this.mode === "car" && Math.abs(this.car.speed) > 25 && police.length === 0 && this.traffic.cars.some((c) => Math.hypot(c.x - t.x, c.z - t.z) < 14) && this.wanted.level === 0) this.offence("Dangerous speeding");
    const r = this.wanted.update(dt, this.interior ? Infinity : nearest, this.mode === "car" ? this.car.speed : 0);
    if (r === "busted") {
      const fine = Math.min(this.profile.money, 8000);
      this.profile.money -= fine;
      this.say(`Stopped by police. Fine: ${fine.toLocaleString("en")} DZD`);
    }
    if (r === "escaped") { this.say("You lost them"); this.profile.xp += 50; }
    if (r || !this.wanted.level) for (const c of police) this.traffic.remove(c);
  }

  private walk(dt: number) {
    let fwd = 0, side = 0;
    if (!this.shopOpen) {
      fwd = (this.down("KeyW", "ArrowUp") ? 1 : 0) - (this.down("KeyS", "ArrowDown") ? 1 : 0);
      side = (this.down("KeyD") ? 1 : 0) - (this.down("KeyA") ? 1 : 0);
      this.camOrbit += ((this.down("ArrowLeft") ? 1 : 0) - (this.down("ArrowRight") ? 1 : 0)) * dt * 2.2;
    }
    this.camYaw += this.camOrbit; this.camOrbit = 0;
    const moving = fwd !== 0 || side !== 0;
    const run = moving && this.down("ShiftLeft", "ShiftRight") && this.stamina > 1;
    this.stamina = THREE.MathUtils.clamp(this.stamina + dt * (run ? -5 : 2.5), 0, 100);
    const target = moving ? (run ? 4.8 : 1.7) : 0;
    this.stride += (target - this.stride) * Math.min(1, dt * 8);
    if (moving) {
      // Forward = camera direction; right = -X for yaw 0.
      const mx = Math.sin(this.camYaw) * fwd - Math.cos(this.camYaw) * side, mz = Math.cos(this.camYaw) * fwd + Math.sin(this.camYaw) * side;
      const want = Math.atan2(mx, mz);
      this.heading += Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading)) * Math.min(1, dt * 12);
    }
    if (this.pressed.has("Space") && this.grounded) { this.vy = 4.2; this.grounded = false; }
    this.vy -= 9.81 * dt;
    let dx = Math.sin(this.heading) * this.stride * dt, dz = Math.cos(this.heading) * this.stride * dt;
    if (!this.interior) {
      // Block slopes steeper than ~50 degrees and the open sea.
      const rise = this.terrain.base(this.pos.x + dx, this.pos.z + dz) - this.terrain.base(this.pos.x, this.pos.z);
      if (rise > Math.hypot(dx, dz) * 1.2 || this.terrain.surface(this.pos.x + dx, this.pos.z + dz) === "water" || Math.abs(this.pos.x + dx) > this.region.half || Math.abs(this.pos.z + dz) > this.region.half) dx = dz = 0;
    }
    const center = { x: this.pos.x, y: this.pos.y + 0.9, z: this.pos.z };
    this.playerBody.setTranslation(center, true);
    this.playerCollider.setTranslation(center);
    // Horizontal collision only; ground contact is resolved analytically below.
    this.controller.computeColliderMovement(this.playerCollider, { x: dx, y: 0, z: dz }, undefined, undefined, (c) => c.shape.type !== RAPIER.ShapeType.TriMesh);
    const mv = this.controller.computedMovement();
    this.pos.x += mv.x; this.pos.z += mv.z; this.pos.y += this.vy * dt;
    const ground = this.interior ? 0 : this.terrain.height(this.pos.x, this.pos.z, false);
    if (this.pos.y <= ground || (this.grounded && this.pos.y - ground < 0.4 && this.vy <= 0)) { this.pos.y = ground; this.vy = 0; this.grounded = true; }
    else this.grounded = false;
    if (this.pos.y < -30) this.pos.y = ground;
    const actual = Math.hypot(mv.x, mv.z) / Math.max(dt, 1e-4);
    const before = this.player.phase();
    if (actual > 0.3) this.player.play("Walk", actual > 3 ? 1.9 : actual / 1.5);
    else this.player.play("Idle");
    this.player.update(dt);
    const after = this.player.phase();
    // Footsteps synchronised to the two foot strikes of the walk cycle.
    if (this.grounded && actual > 0.3 && ((before < 0.5 && after >= 0.5) || after < before)) this.audio.step(run ? 0.22 : 0.12);
    this.player.root.position.copy(this.pos);
    this.player.root.rotation.y = this.heading;
  }

  private effects(dt: number) {
    if (this.interior) return;
    const v = this.car.body.linvel(), wet = this.weather.wetness;
    for (const w of this.car.wheels) {
      if (!w.contact || w.front) continue;
      const sp = Math.abs(this.car.speed), s = SURFACES[w.surface];
      if (wet > 0.3 && sp > 7 && Math.random() < sp / 30) for (let i = 0; i < 2; i++) this.env.spray.emit(w.point.x, w.point.y + 0.15, w.point.z, v.x * 0.35, 1 + Math.random() * 1.8, v.z * 0.35, 0.5);
      if (wet < 0.4 && s.dust > 0 && (sp > 3 || w.slide > 0.1) && Math.random() < s.dust) this.env.dustKick.emit(w.point.x, w.point.y + 0.2, w.point.z, v.x * 0.2 + this.weather.windVector().x * 0.2, 0.5, v.z * 0.2, 1.4);
      if (w.slide > 0.4 && s.dust === 0 && wet < 0.4 && Math.random() < w.slide) this.env.dustKick.emit(w.point.x, w.point.y + 0.15, w.point.z, 0, 0.6, 0, 0.8);
    }
    void dt;
  }

  private updateCamera(dt: number) {
    const cam = this.camera;
    let fov = 65;
    if (this.mode === "foot" || this.interior) {
      const dist = this.interior ? 3.4 : 4.6;
      const head = new THREE.Vector3(this.pos.x, this.pos.y + 1.55, this.pos.z);
      const want = new THREE.Vector3(head.x - Math.sin(this.camYaw) * Math.cos(this.camPitch) * dist, head.y + Math.sin(this.camPitch) * dist, head.z - Math.cos(this.camYaw) * Math.cos(this.camPitch) * dist);
      if (this.interior) {
        const O = INTERIOR_ORIGIN, h = this.interior.half;
        want.x = THREE.MathUtils.clamp(want.x, O.x - h.x + 0.4, O.x + h.x - 0.4);
        want.z = THREE.MathUtils.clamp(want.z, O.z - h.z + 0.4, O.z + h.z - 0.4);
        // Rise when a wall forces the camera close, so the character never fills the view.
        const flat = Math.hypot(want.x - head.x, want.z - head.z);
        want.y = Math.min(Math.max(want.y, head.y + (dist - flat) * 0.75), 3.3);
      } else {
        this.occlude(head, want);
        want.y = Math.max(want.y, this.terrain.base(want.x, want.z) + 0.4);
      }
      cam.position.lerp(want, Math.min(1, dt * 14));
      cam.lookAt(head);
    } else {
      const root = this.carView.root;
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion);
      const yaw = Math.atan2(f.x, f.z);
      const reversing = this.down("KeyV") || (this.car.gear < 0 && this.car.speed < -1);
      if (this.cameraMode === "chase") {
        this.camYaw += Math.atan2(Math.sin(yaw - this.camYaw), Math.cos(yaw - this.camYaw)) * Math.min(1, dt * 4);
        if (!(this.down("KeyW") || this.down("ArrowUp"))) { /* orbit persists while parked */ } else this.camOrbit *= Math.exp(-dt * 2);
        const a = this.camYaw + this.camOrbit + (reversing ? Math.PI : 0);
        const dist = this.car.spec.length + 2.4 + (this.trailer?.attached ? Math.min(6, this.trailer.spec.length * 0.6) : 0) + Math.abs(this.car.speed) * 0.03;
        const target = root.position.clone().add(new THREE.Vector3(0, 0.9, 0));
        const want = new THREE.Vector3(target.x - Math.sin(a) * dist, target.y + 0.6 + this.camPitch * 4, target.z - Math.cos(a) * dist);
        this.occlude(target, want);
        want.y = Math.max(want.y, this.terrain.base(want.x, want.z) + 0.5);
        cam.position.lerp(want, Math.min(1, dt * 12));
        cam.lookAt(target);
        fov = 62 + Math.min(14, Math.abs(this.car.speed) * 0.35);
      } else if (this.cameraMode === "cinematic") {
        const p = root.position;
        if (cam.position.distanceTo(p) > 45 || cam.position.distanceTo(p) < 3) {
          const ahead = p.clone().addScaledVector(f, 22).add(new THREE.Vector3(f.z * 7, 2 + Math.random() * 3, -f.x * 7));
          this.occlude(p.clone().setY(p.y + 1), ahead);
          cam.position.copy(ahead);
        }
        cam.lookAt(p);
        fov = 45;
      } else {
        const local = this.cameraMode === "hood" ? new THREE.Vector3(0, 1.35 - this.car.spec.cgHeight, 0.55) : this.carView.eye();
        cam.position.copy(local.applyQuaternion(root.quaternion).add(root.position));
        const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.cameraMode === "cockpit" ? -0.1 : -0.04, Math.PI + this.camOrbit + (reversing ? Math.PI : 0), 0, "YXZ"));
        cam.quaternion.copy(root.quaternion).multiply(look);
        fov = this.cameraMode === "cockpit" ? 72 : 68;
      }
      // Road vibration from surface roughness and speed.
      const rough = this.car.wheels.reduce((a, w) => a + (w.contact ? SURFACES[w.surface].rough : 0), 0) / 4;
      const shake = rough * Math.min(1, Math.abs(this.car.speed) / 15) * (this.cameraMode === "cinematic" ? 0 : 1);
      cam.position.y += (hash2(this.time * 60, 1) - 0.5) * shake * 1.6;
    }
    if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); }
    this.carView.setCockpit(this.mode === "car" && this.cameraMode === "cockpit");
  }

  /** Pull the camera in front of building walls. */
  private occlude(from: THREE.Vector3, to: THREE.Vector3) {
    const d = to.clone().sub(from), len = d.length();
    d.normalize();
    const hit = this.world.castRay(new RAPIER.Ray(from, d), len, true, RAPIER.QueryFilterFlags.ONLY_FIXED, undefined, undefined, undefined, (c) => c.shape.type === RAPIER.ShapeType.Cuboid);
    if (hit) {
      // Move in front of the wall and rise, rather than pressing the lens against it.
      const t = Math.max(0.6, hit.timeOfImpact - 0.6);
      to.copy(from).addScaledVector(d, t);
      to.y += Math.min(3.5, (len - t) * 0.65);
    }
  }

  private frame(now: number) {
    const raw = (now - this.last) / 1000;
    if (this.settings.fpsLimit && raw < 1 / this.settings.fpsLimit - 0.002) return;
    this.last = now;
    const dt = Math.min(0.1, raw);
    if (this.paused) return;
    this.time += dt;
    this.frames.push(raw * 1000);
    if (this.frames.length > 60) this.frames.shift();
    this.handleKeys();
    this.weather.step(dt);
    const envv = this.envFor();

    const t0 = performance.now();
    this.readControls();
    this.accumulator = Math.min(this.accumulator + dt, DT * 14);
    while (this.accumulator >= DT) {
      this.accumulator -= DT;
      this.prevP.copy(this.currP); this.prevQ.copy(this.currQ);
      this.physicsStep(envv);
      this.currP.copy(this.car.body.translation() as THREE.Vector3);
      this.currQ.copy(this.car.body.rotation() as THREE.Quaternion);
      if (this.trailer) {
        this.prevT.copy(this.currT);
        this.prevTQ.copy(this.currTQ);
        const tt = this.trailer.translation(), tq = this.trailer.rotation();
        this.currT.set(tt.x, tt.y, tt.z);
        this.currTQ.set(tq.x, tq.y, tq.z, tq.w);
      }
    }
    this.physicsMs = performance.now() - t0;
    if (this.currP.y < -40) this.car.reset(envv, this.terrain.segs[0].ax, this.terrain.segs[0].az);
    // Render interpolation between the last two fixed steps.
    const alpha = this.accumulator / DT;
    this.carView.root.position.lerpVectors(this.prevP, this.currP, alpha);
    this.carView.root.quaternion.slerpQuaternions(this.prevQ, this.currQ, alpha);
    this.carView.animate(this.car.wheels, this.car.steer);
    if (this.trailer && this.trailerView) {
      this.trailerView.sync(this.trailer, alpha, this.prevT, this.prevTQ);
      this.trailerView.setWheelSpin(this.trailer.wheels[0]?.angle ?? 0);
    }
    if (this.mode === "foot" || this.interior) this.walk(dt);

    const t1 = performance.now();
    const me = this.focus();
    const carT = this.car.body.translation(), carV = this.car.body.linvel();
    const threats: Threat[] = [{ x: carT.x, z: carT.z, vx: carV.x, vz: carV.z, vehicle: true }];
    for (const c of this.traffic.cars) threats.push({ x: c.x, z: c.z, vx: Math.sin(c.yaw) * c.speed, vz: Math.cos(c.yaw) * c.speed, vehicle: true });
    if (this.mode === "foot" && !this.interior) threats.push({ x: this.pos.x, z: this.pos.z, vx: 0, vz: 0, vehicle: false });
    const obstacles: Obstacle[] = [{ x: carT.x, z: carT.z, speed: this.car.speed, r: this.car.spec.length / 2 }];
    if (this.trailer) { const tt = this.trailer.translation(); obstacles.push({ x: tt.x, z: tt.z, speed: this.car.speed, r: this.trailer.halfLength }); }
    if (this.mode === "foot" && !this.interior) obstacles.push({ x: this.pos.x, z: this.pos.z, speed: 0, r: 0.5 });
    for (const c of this.traffic.cars) obstacles.push({ x: c.x, z: c.z, speed: c.speed, r: c.spec.length / 2 });
    for (const p of this.life.people) if (this.terrain.roadAt(p.x, p.z, -0.3)) obstacles.push({ x: p.x, z: p.z, speed: 0, r: 0.6 });
    const target = { x: me.x, z: me.z, speed: this.mode === "car" ? Math.abs(this.car.speed) : 0 };
    for (const c of this.traffic.cars) {
      const far = Math.hypot(c.x - me.x, c.z - me.z);
      c.view.root.visible = far < Math.min(300, this.settings.viewDistance);
      if (!this.settings.farSim && far > 140 && !c.police) continue;
      c.update(dt, this.graph, this.terrain, this.map, this.time, obstacles, c.chasing ? target : null, this.weather.wetness, (car) => { if (Math.hypot(car.x - me.x, car.z - me.z) < 50) this.audio.horn(0.07); });
    }
    this.life.update(dt, me.x, me.z, threats, (k, v) => this.audio.animal(k, v));
    this.maintainT -= dt;
    if (this.maintainT < 0) { this.maintainT = 1; this.traffic.maintain(this.settings.traffic, me.x, me.z); }
    this.aiMs = performance.now() - t1;

    this.updatePolice(dt);
    this.updateMission(dt);
    for (const p of this.region.pois) if (p.n && !/^shop:/.test(p.t) && Math.hypot(p.x - me.x, p.z - me.z) < 18 && !this.profile.discovered.includes(p.n)) {
      this.profile.discovered.push(p.n); this.profile.money += 500; this.profile.xp += 20; this.say(`Discovered: ${p.n} (+500 DZD)`);
    }
    this.interior?.update(dt);
    this.effects(dt);
    this.map.update(me.x, me.z, this.time, this.env.night);
    this.updateCamera(dt);
    const focus = this.interior ? this.pos : new THREE.Vector3(me.x, me.y ?? 0, me.z);
    this.env.update(dt, this.weather, focus, this.mode === "car" ? this.car.speed : 0, !!this.interior);
    this.env.setFocus(this.camera.position.distanceTo(this.mode === "car" ? this.carView.root.position : this.pos));
    const lightsOn = this.env.night > 0.3 || this.weather.v.rain > 0.3 || this.weather.v.fog > 0.5;
    this.carView.setLights(lightsOn, this.controls.brake > 0 && this.car.gear > 0);
    this.trailerView?.setLights(lightsOn, this.controls.brake > 0 || this.controls.handbrake);

    const gear = this.car.gear < 0 ? "R" : this.car.gear === 0 ? "N" : String(this.car.gear);
    if (this.car.gear !== this.lastGear) { this.lastGear = this.car.gear; if (this.mode === "car") this.audio.shift(); }
    this.carView.drawDash(dt, { kmh: Math.abs(this.car.speed) * 3.6, rpm: this.car.rpm, maxRpm: this.car.spec.maxRpm, gear, abs: this.car.absActive, tcs: this.car.tcsActive, hand: this.controls.handbrake, fuelLow: this.car.fuel < 8, engineWarn: this.car.condition.engine < 0.6, night: this.env.night });
    const surf = SURFACES[this.car.wheels[2].surface];
    this.audio.update({
      driving: this.mode === "car", rpm: this.car.rpm, throttle: this.car.throttle, speed: this.car.speed, surfaceNoise: surf.noise, surfaceHz: surf.noiseHz * (1 + this.weather.wetness),
      skid: Math.max(...this.car.wheels.map((w) => (w.contact && SURFACES[w.surface].dust < 0.3 ? w.slide : 0))), rain: this.weather.v.rain, wind: this.weather.v.wind,
      city: this.region.climate === "coast" || this.region.climate === "inland" ? 0.5 : 0.1, inside: !!this.interior, cockpit: this.cameraMode === "cockpit",
      siren: this.traffic.cars.reduce((a, c) => (c.police ? Math.max(a, 1 - Math.hypot(c.x - me.x, c.z - me.z) / 180) : a), 0), time: this.time,
    });

    this.renderer.info.reset();
    this.env.render();
    this.adapt(dt, raw * 1000);
    this.hudT -= dt;
    if (this.hudT < 0) { this.hudT = 0.1; this.emitHud(gear); this.drawMinimap(); }
    this.saveT += dt;
    if (this.saveT > 15) { this.saveT = 0; this.save(); }
    this.messageT -= dt;
    this.pressed.clear();
  }

  private adapt(dt: number, ms: number) {
    if (this.bench) {
      this.bench.t += dt;
      this.bench.samples.push(ms);
      if (this.bench.t > 15) {
        const s = [...this.bench.samples].sort((a, b) => a - b), avg = s.reduce((a, b) => a + b, 0) / s.length;
        this.bench.done(`Frames ${s.length} · average ${(1000 / avg).toFixed(1)} FPS (${avg.toFixed(1)} ms) · 95th percentile ${s[Math.floor(s.length * 0.95)].toFixed(1)} ms · draw calls ${this.renderer.info.render.calls} · triangles ${this.renderer.info.render.triangles} · physics ${this.physicsMs.toFixed(2)} ms · AI ${this.aiMs.toFixed(2)} ms · preset ${this.settings.preset} · ${this.gpu()}`);
        this.bench = null;
      }
      return;
    }
    if (!this.settings.dynamicResolution) return;
    this.adaptT += dt;
    if (this.adaptT < 2) return;
    this.adaptT = 0;
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length;
    const next = avg > 36 ? Math.max(0.5, this.scale - 0.1) : avg < 24 ? Math.min(this.settings.renderScale, this.scale + 0.05) : this.scale;
    if (next !== this.scale) { this.scale = next; this.resize(); }
  }

  private gpu() {
    const gl = this.renderer.getContext(), e = gl.getExtension("WEBGL_debug_renderer_info");
    return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "GPU hidden by browser";
  }

  runBenchmark(): Promise<string> {
    return new Promise((done) => { this.bench = { t: 0, samples: [], done }; this.paused = false; this.say("Benchmark running for 15 s — keep this tab focused", 15); });
  }

  private emitHud(gear: string) {
    const c = this.car.condition, p = this.profile;
    const avg = this.frames.reduce((a, b) => a + b, 0) / Math.max(1, this.frames.length);
    const v = this.nearVenue(), t = this.car.body.translation();
    let prompt = "";
    if (this.interior) prompt = this.pos.z - INTERIOR_ORIGIN.z > this.interior.half.z - 2.8 && Math.abs(this.pos.x - INTERIOR_ORIGIN.x) < 1.2 ? "E — leave" : "E — " + (v!.type === "house" || v!.type === "apartment" ? "property options" : "shop at the counter");
    else if (this.mode === "foot") prompt = Math.hypot(t.x - this.pos.x, t.z - this.pos.z) < 3.6 ? "E — drive" : v ? "E — enter " + v.name : "";
    else if (v && Math.abs(this.car.speed) < 2) prompt = "E — " + VENUE_LABEL[v.type];
    let shop: Hud["shop"] = null;
    if (this.shopOpen && v) {
      const home = v.type === "house" || v.type === "apartment";
      const owned = p.homes.includes(v.key);
      shop = {
        title: v.name, offers: offers(v.type, p),
        ...(home ? { property: { price: PROPERTY_PRICE[v.type as "house" | "apartment"], owned }, furnish: owned ? Object.entries(FURNITURE).map(([item, f]) => ({ item, label: f.label, count: p.inventory["furn_" + item] ?? 0 })) : undefined } : {}),
      };
    }
    const m = this.mission, me = this.focus();
    this.onHud({
      mode: this.interior ? "foot" : this.mode, kmh: Math.abs(this.car.speed) * 3.6, rpm: this.car.rpm, maxRpm: this.car.spec.maxRpm, gear,
      surface: SURFACES[this.car.wheels[2].surface].label, wetness: this.weather.wetness, weather: this.weather.id, hour: this.env.hour, money: p.money, xp: p.xp,
      stamina: this.stamina, fuel: this.car.fuel, engine: c.engine, suspension: c.suspension, body: c.body, tyres: 1 - c.tyreWear,
      tyreTemp: this.car.wheels.reduce((a, w) => a + w.temp, 0) / 4, wanted: this.wanted.level, prompt, message: this.messageT > 0 ? this.message : "",
      mission: m ? { title: m.title + (m.type === "race" ? ` (${m.step}/${m.targets.length})` : ""), time: m.time, distance: Math.hypot(m.targets[m.step].x - me.x, m.targets[m.step].z - me.z) } : null,
      camera: this.cameraMode, car: this.car.spec.name, carClass: `${this.car.spec.classLabel} · ${this.car.spec.drive} · ${this.car.spec.mass} kg`,
      abs: this.car.absActive, tcs: this.car.tcsActive, safety: this.safety, fps: 1000 / avg, frameMs: avg, drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
      physicsMs: this.physicsMs, aiMs: this.aiMs, shop,
      rainOnGlass: this.mode === "car" && this.cameraMode === "cockpit" && !this.interior ? this.weather.v.rain : 0,
      interiorModel: this.carView.hasInterior, loading: this.loading,
      trailer: this.trailer ? {
        id: this.trailer.spec.id, name: this.trailer.spec.name, mass: Math.round(this.trailer.mass), cargo: Math.round(this.trailer.cargo),
        payload: this.trailer.spec.payload, angle: this.trailer.angle, attached: this.trailer.attached, tongue: this.trailer.tongueLoad,
        over: this.trailer.mass > this.car.spec.towCapacity, distance: Math.hypot(this.trailer.translation().x - t.x, this.trailer.translation().z - t.z),
      } : null,
    });
  }

  private drawMinimap() {
    const c = this.minimap;
    if (!c) return;
    const g = c.getContext("2d")!, w = c.width;
    const me = this.focus(), big = c.dataset.big === "1";
    const scale = big ? w / (this.region.half * 2) : w / 260;
    const cx = big ? 0 : me.x, cz = big ? 0 : me.z;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#14202b"; g.fillRect(0, 0, w, w);
    g.translate(w / 2, w / 2); g.scale(scale, scale); g.translate(-cx, -cz);
    const reach = big ? 1e9 : 200;
    g.lineCap = "round";
    for (const s of this.terrain.segs) {
      if (Math.abs(s.ax - cx) > reach || Math.abs(s.az - cz) > reach) continue;
      const r = this.region.roads[s.r];
      g.strokeStyle = r.c === "primary" || r.c === "highway" ? "#e9c46a" : r.c === "path" || r.c === "steps" ? "#41546b" : "#9fb0c3";
      g.lineWidth = Math.max(r.w * 0.8, 1 / scale);
      g.beginPath(); g.moveTo(s.ax, s.az); g.lineTo(s.bx, s.bz); g.stroke();
    }
    const dot = (x: number, z: number, color: string, r: number) => { g.fillStyle = color; g.beginPath(); g.arc(x, z, r / scale, 0, 7); g.fill(); };
    for (const v of this.venues) { dot(v.x, v.z, v.type === "house" || v.type === "apartment" ? (this.profile.homes.includes(v.key) ? "#f59e0b" : "#b98b4a") : "#34d399", 3.5); if (big) { g.fillStyle = "#d1fae5"; g.font = `${10 / scale}px sans-serif`; g.fillText(VENUE_LABEL[v.type], v.x + 6 / scale, v.z); } }
    if (this.profile.inventory.gps) for (const p of this.region.pois) if (p.n && !/^shop:/.test(p.t)) dot(p.x, p.z, "#c4b5fd", 2);
    for (const t of this.traffic.cars) if (t.police) dot(t.x, t.z, Math.floor(this.time * 4) % 2 ? "#3b82f6" : "#ef4444", 5);
    if (this.mission) { const t = this.mission.targets[this.mission.step]; let x = t.x, z = t.z; if (!big) { const d = Math.hypot(x - cx, z - cz), max = 118; if (d > max) { x = cx + ((x - cx) / d) * max; z = cz + ((z - cz) / d) * max; } } dot(x, z, "#22e39a", 6); }
    const carT = this.car.body.translation();
    if (this.mode === "foot") dot(carT.x, carT.z, "#f87171", 4);
    const f = this.car.forward();
    const a = this.mode === "car" ? Math.atan2(f.x, f.z) : this.heading;
    g.save(); g.translate(me.x, me.z); g.rotate(-a); g.scale(1 / scale, 1 / scale);
    g.fillStyle = "#fff"; g.beginPath(); g.moveTo(0, 8); g.lineTo(5, -6); g.lineTo(-5, -6); g.fill(); g.restore();
    void this.routes;
  }

  save() {
    this.syncOwned();
    const t = this.car.body.translation(), f = this.car.forward();
    this.profile.pos = { x: t.x, z: t.z, yaw: Math.atan2(f.x, f.z) };
    void saveProfile(this.profile).catch(() => this.say("Could not save: browser storage unavailable"));
  }

  // ---------- loop & sizing ----------
  private schedule() {
    if (!this.running) return;
    const tick = () => {
      if (!this.running) return;
      this.frame(performance.now());
      this.schedule();
    };
    if (this.settings.vsync) this.raf = requestAnimationFrame(tick);
    else {
      // Uncapped loop (the browser compositor may still synchronise presentation).
      this.channel ??= new MessageChannel();
      this.channel.port1.onmessage = tick;
      this.channel.port2.postMessage(0);
    }
  }

  private resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    const cap = this.settings.resolution === "native" ? h * Math.min(window.devicePixelRatio, 1.5) : Number(this.settings.resolution);
    this.renderer.setPixelRatio((Math.min(cap, h * window.devicePixelRatio) / h) * this.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.env?.resize(w, h);
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.running) this.save();
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.channel?.port1.close();
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("keydown", this.keydown);
    window.removeEventListener("keyup", this.keyup);
    window.removeEventListener("blur", this.blur);
    this.canvas.removeEventListener("pointermove", this.pointer);
    this.audio.suspend();
    this.removeTrailer();
    this.traffic?.destroy();
    this.life?.destroy();
    this.map?.destroy();
    this.env?.dispose();
    this.renderer.dispose();
  }
}
