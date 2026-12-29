// Compact screen-space ambient occlusion: depth pre-pass + 12-sample hemisphere-free estimator.
import * as THREE from "three";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

export class AOPass extends Pass {
  private target: THREE.WebGLRenderTarget;
  private quad: FullScreenQuad;
  private material: THREE.ShaderMaterial;

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, w: number, h: number) {
    super();
    this.target = new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h) });
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: this.target.depthTexture }, near: { value: 0.1 }, far: { value: 2000 }, res: { value: new THREE.Vector2(w, h) } },
      vertexShader: "varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform float near; uniform float far; uniform vec2 res; varying vec2 vUv;
        float lin(vec2 u){float d=texture2D(tDepth,u).x; return near*far/(far-d*(far-near));}
        void main(){
          vec4 c=texture2D(tDiffuse,vUv); float z=lin(vUv); float occ=0.;
          float rad=clamp(res.y*.5/z,3.,40.);
          float a=fract(sin(dot(vUv,vec2(12.9,78.2)))*43758.5)*6.28;
          for(int i=0;i<12;i++){
            float r=rad*(float(i)+1.)/12.; a+=2.4;
            vec2 o=vec2(cos(a),sin(a))*r/res;
            float d1=z-lin(vUv+o), d2=z-lin(vUv-o);
            occ+=clamp((d1+d2)*3./(1.+z*.02),0.,1.)*step(max(abs(d1),abs(d2)),1.5);
          }
          c.rgb*=1.-clamp(occ/12.*1.4,0.,.6)*(1.-smoothstep(60.,140.,z));
          gl_FragColor=c;
        }`,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setSize(w: number, h: number) {
    this.target.setSize(w, h);
    this.material.uniforms.res.value.set(w, h);
  }

  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    this.material.uniforms.tDiffuse.value = read.texture;
    this.material.uniforms.near.value = this.camera.near;
    this.material.uniforms.far.value = this.camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
