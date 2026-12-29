// Sky, sun, fog, precipitation, particles and post-processing.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { AOPass } from "./aoPass";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { Settings } from "../settings";
import type { Weather } from "../sim/weather";
import { shared } from "./world";

const skyFrag = `
uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform float cloud; uniform float night; uniform float time; uniform float flash;
varying vec3 vP;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){
  vec3 d=normalize(vP); float e=max(d.y,0.);
  vec3 c=mix(horizon,top,pow(e,.55));
  float s=max(dot(d,sunDir),0.);
  c+=vec3(1.,.8,.55)*(pow(s,800.)*6.+pow(s,12.)*.25)*(1.-cloud*.9)*(1.-night);
  vec2 uv=d.xz/(e+.12)*1.4+time*.006;
  float f=n(uv)*.55+n(uv*2.3)*.3+n(uv*5.1)*.15;
  float cl=smoothstep(1.-cloud*.95,1.25-cloud*.75,f)*smoothstep(0.,.12,e);
  c=mix(c,mix(horizon*1.1,vec3(.85),.5)*(1.-night*.85)*(1.-smoothstep(.75,1.,cloud)*.45),cl);
  c+=step(.997,h(floor(d.xz/(e+.3)*260.)))*night*(1.-cl)*.8;
  c+=flash*vec3(.7,.75,.9);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, grade: { value: 0 }, blur: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float grade; uniform float blur; varying vec2 vUv;
  void main(){
    vec2 d=vUv-.5; vec3 c=texture2D(tDiffuse,vUv).rgb;
    if(blur>0.001){ float w=smoothstep(.15,.7,length(d))*blur; for(int i=1;i<7;i++) c+=texture2D(tDiffuse,vUv-d*w*float(i)*.012).rgb; c/=7.; }
    float l=dot(c,vec3(.299,.587,.114));
    vec3 g=mix(vec3(l),c,1.14); g*=mix(vec3(.96,.98,1.06),vec3(1.06,1.01,.94),smoothstep(0.,.8,l)); g*=1.-dot(d,d)*.45;
    gl_FragColor=vec4(mix(c,g,grade),1.);
  }`,
};

class Particles {
  readonly points: THREE.Points;
  private vel: Float32Array;
  private life: Float32Array;
  private next = 0;
  constructor(readonly max: number, color: number, size: number, opacity: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 3).fill(-9999), 3));
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false }));
    this.points.frustumCulled = false;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) {
    const i = this.next = (this.next + 1) % this.max;
    (this.points.geometry.attributes.position as THREE.BufferAttribute).setXYZ(i, x + Math.random() * 0.4 - 0.2, y, z + Math.random() * 0.4 - 0.2);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = life;
  }
  update(dt: number, gravity: number) {
    const p = this.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= gravity * dt;
      p.setXYZ(i, p.getX(i) + this.vel[i * 3] * dt, this.life[i] <= 0 ? -9999 : p.getY(i) + this.vel[i * 3 + 1] * dt, p.getZ(i) + this.vel[i * 3 + 2] * dt);
    }
    p.needsUpdate = true;
  }
}

export class Environment {
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xcfe2ff, 0x8a7a63, 1.1);
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private snow: THREE.Points;
  private dust: THREE.Points;
  readonly spray: Particles;
  readonly dustKick: Particles;
  private composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private bokeh: BokehPass | null = null;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envScene = new THREE.Scene();
  private envKey = "";
  hour = 10.5;
  night = 0;
  flash = 0;
  onThunder: (() => void) | null = null;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private settings: Settings) {
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, cloud: { value: 0 }, night: { value: 0 }, time: shared.uTime, flash: { value: 0 } },
      vertexShader: "varying vec3 vP; void main(){vP=position; vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww;}",
      fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false,
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.sky.scale.setScalar(900);
    scene.add(this.sky, this.hemi, this.sun, this.sun.target);
    const sizes = [0, 1024, 2048, 4096];
    if (settings.shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.setScalar(sizes[settings.shadows]);
      const d = settings.shadowDistance, c = this.sun.shadow.camera;
      c.left = c.bottom = -d; c.right = c.top = d; c.near = 1; c.far = 500;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.05;
    }
    const nr = Math.round(3500 * settings.rain);
    this.rainPos = new Float32Array(nr * 6);
    for (let i = 0; i < nr; i++) this.rainPos.set([Math.random() * 50 - 25, Math.random() * 22, Math.random() * 50 - 25], i * 6);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xb9c8dc, transparent: true, opacity: 0.45 }));
    const cloudPts = (n: number, color: number, size: number, opacity: number) => {
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([Math.random() * 60 - 30, Math.random() * 18, Math.random() * 60 - 30], i * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(a, 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false }));
      p.frustumCulled = false;
      return p;
    };
    this.snow = cloudPts(Math.round(2500 * settings.particles), 0xffffff, 0.09, 0.9);
    this.dust = cloudPts(Math.round(1800 * settings.particles), 0xc9a26c, 0.07, 0.7);
    this.rain.frustumCulled = false;
    this.spray = new Particles(Math.round(500 * settings.particles) + 1, 0xcfd8e2, 0.22, 0.45);
    this.dustKick = new Particles(Math.round(400 * settings.particles) + 1, 0xb89a72, 0.55, 0.3);
    scene.add(this.rain, this.snow, this.dust, this.spray.points, this.dustKick.points);
    scene.fog = new THREE.FogExp2(0xbfd0e0, 0.002);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.buildComposer();
  }

  private buildComposer() {
    const s = this.settings;
    if (!(s.bloom || s.ssao || s.dof || s.motionBlur || s.colorGrading || s.antialias === "smaa" || s.antialias === "msaa")) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: s.antialias === "msaa" ? 4 : 0 });
    const c = (this.composer = new EffectComposer(this.renderer, rt));
    c.addPass(new RenderPass(this.scene, this.camera));
    if (s.ssao) c.addPass(new AOPass(this.scene, this.camera, size.x, size.y));
    if (s.dof) { this.bokeh = new BokehPass(this.scene, this.camera, { focus: 9, aperture: 0.00012, maxblur: 0.006 }); c.addPass(this.bokeh); }
    if (s.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.25, 0.4, 0.92));
    c.addPass(new OutputPass());
    if (s.colorGrading || s.motionBlur) { this.grade = new ShaderPass(GradeShader); this.grade.uniforms.grade.value = s.colorGrading ? 1 : 0; c.addPass(this.grade); }
    if (s.antialias === "smaa") c.addPass(new SMAAPass());
  }

  resize(w: number, h: number) { this.composer?.setPixelRatio(this.renderer.getPixelRatio()); this.composer?.setSize(w, h); }

  update(dt: number, weather: Weather, focus: THREE.Vector3, speed: number, inside: boolean) {
    const s = this.settings, v = weather.v;
    this.hour = (this.hour + dt / 60) % 24; // one game hour per real minute
    const ang = ((this.hour - 6) / 12) * Math.PI;
    const elev = Math.sin(ang);
    const dir = new THREE.Vector3(Math.cos(ang), Math.max(elev, -0.3), 0.45).normalize();
    this.night = THREE.MathUtils.clamp((0.12 - elev) / 0.24, 0, 1);
    const dusk = THREE.MathUtils.clamp(1 - Math.abs(elev) / 0.35, 0, 1) * (1 - v.cloud);
    const grey = Math.max(v.cloud * 0.8, v.fog);
    const u = this.sky.material.uniforms;
    (u.top.value as THREE.Color).set(0x2f6fc4).lerp(new THREE.Color(0x6c7785), grey).lerp(new THREE.Color(0x050a18), this.night);
    (u.horizon.value as THREE.Color).set(0xbcd7ee).lerp(new THREE.Color(0xf0a368), dusk).lerp(new THREE.Color(0x9aa2ab), grey).lerp(new THREE.Color(0xc7a474), v.dust * 0.85).lerp(new THREE.Color(0x0e1526), this.night);
    (u.sunDir.value as THREE.Vector3).copy(dir);
    u.cloud.value = v.cloud; u.night.value = this.night;
    if (weather.id === "storm" && Math.random() < dt / 9) { this.flash = 1; this.onThunder?.(); }
    this.flash = Math.max(0, this.flash - dt * 5);
    u.flash.value = this.flash;
    this.sky.position.copy(this.camera.position);

    this.sun.intensity = 2.8 * (1 - this.night) * (1 - v.cloud * 0.75) + this.night * 0.25;
    this.sun.color.set(0xfff2dd).lerp(new THREE.Color(0xff9a55), dusk).lerp(new THREE.Color(0x8fa8e0), this.night);
    const lightDir = this.night > 0.5 ? new THREE.Vector3(-0.3, 0.8, 0.4).normalize() : dir;
    this.sun.position.copy(focus).addScaledVector(lightDir, 220);
    this.sun.target.position.copy(focus);
    this.hemi.intensity = inside ? 1.6 : 1.25 - this.night * 0.6 + this.flash * 3 - v.cloud * 0.15;

    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(u.horizon.value as THREE.Color);
    // Density chosen so clear-day geometry fades out around the configured view distance.
    const base = 1.1 / s.viewDistance;
    fog.density = s.fog && !inside ? base * 0.6 + v.fog * 0.022 + v.rain * 0.004 + v.dust * 0.008 + v.snow * 0.006 : base * 0.6;

    shared.uTime.value += dt;
    shared.uWind.value = v.wind;
    shared.uWet.value = s.wetRoads ? weather.wetness : 0;
    shared.uSnow.value = weather.snowCover;

    const wind = weather.windVector();
    const cam = this.camera.position;
    this.rain.visible = v.rain > 0.02 && !inside;
    if (this.rain.visible) {
      const a = this.rainPos, count = Math.floor((a.length / 6) * v.rain);
      this.rain.geometry.setDrawRange(0, count * 2);
      for (let i = 0; i < count; i++) {
        const o = i * 6;
        a[o] += wind.x * dt * 0.5; a[o + 1] -= 17 * dt; a[o + 2] += wind.z * dt * 0.5;
        if (a[o + 1] < 0) a[o + 1] += 22;
        a[o] = ((a[o] + 25) % 50 + 50) % 50 - 25; a[o + 2] = ((a[o + 2] + 25) % 50 + 50) % 50 - 25;
        a[o + 3] = a[o] - wind.x * 0.025; a[o + 4] = a[o + 1] + 0.6; a[o + 5] = a[o + 2] - wind.z * 0.025;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
      this.rain.position.set(cam.x, cam.y - 10, cam.z);
    }
    const drift = (p: THREE.Points, on: boolean, fall: number, windK: number) => {
      p.visible = on && !inside;
      if (!p.visible) return;
      const a = p.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) {
        let x = a.getX(i) + wind.x * windK * dt, y = a.getY(i) - fall * dt, z = a.getZ(i) + wind.z * windK * dt;
        if (y < 0) y += 18;
        x = ((x + 30) % 60 + 60) % 60 - 30; z = ((z + 30) % 60 + 60) % 60 - 30;
        a.setXYZ(i, x + Math.sin(y * 3 + i) * dt * 0.4, y, z);
      }
      a.needsUpdate = true;
      p.position.set(cam.x, cam.y - 7, cam.z);
    };
    drift(this.snow, v.snow > 0.1, 1.4, 0.4);
    drift(this.dust, v.dust > 0.1, 0.2, 1);
    this.spray.update(dt, 9);
    this.dustKick.update(dt, -0.4);

    // Image-based lighting for reflections, refreshed only when the sky changes noticeably.
    const key = s.reflections ? `${Math.round(this.hour * (s.reflections === 2 ? 4 : 1))}-${Math.round(v.cloud * 4)}` : "";
    if (key && key !== this.envKey) {
      this.envKey = key;
      const sky = this.sky.clone();
      sky.position.set(0, 0, 0);
      sky.scale.setScalar(50);
      this.envScene.add(sky);
      this.envRT?.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0.02);
      this.envScene.remove(sky);
      this.scene.environment = this.envRT.texture;
    }
    if (s.reflections) this.scene.environmentIntensity = 0.55 * (1 - this.night * 0.7);
    this.renderer.toneMappingExposure = 1 + this.night * 0.35;
    if (this.grade) this.grade.uniforms.blur.value = s.motionBlur ? THREE.MathUtils.clamp((Math.abs(speed) - 12) / 30, 0, 1) : 0;
  }

  setFocus(d: number) { if (this.bokeh) (this.bokeh.uniforms as Record<string, THREE.IUniform>).focus.value = d; }
  render() { if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera); }
  dispose() { this.composer?.dispose(); this.envRT?.dispose(); this.pmrem.dispose(); }
}
