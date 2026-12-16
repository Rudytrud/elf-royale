// Overhaul lighting/rendering pipeline: one consistent look for characters, props and environment.
// - ACES filmic tone mapping, sRGB output
// - image-based ambient from a procedural winter-sky environment (PMREM), so PBR materials read the same everywhere
// - warm low "golden hour" key light with soft PCF shadows fitted to the play area
// - cool sky/ground hemisphere fill + rim light for character silhouettes
// - exponential distance fog for depth
import * as THREE from 'three';

export interface Lighting2Opts { shadowSize?: number; shadowArea?: number; quality?: 'high' | 'medium' | 'low' }

function skyEnvScene(): THREE.Scene {
  const s = new THREE.Scene();
  const g = new THREE.SphereGeometry(50, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color('#9cc6ff') }, mid: { value: new THREE.Color('#fdeedd') }, bot: { value: new THREE.Color('#8c9bb4') }, sun: { value: new THREE.Vector3(0.55, 0.45, 0.7).normalize() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform vec3 top, mid, bot, sun;
      void main(){ float y=vP.y; vec3 c = y>0. ? mix(mid, top, smoothstep(0.,0.6,y)) : mix(mid, bot, smoothstep(0.,0.35,-y));
        float s = max(dot(normalize(vP), sun), 0.); c += vec3(1.,.85,.6)*pow(s, 64.)*2. + vec3(1.,.8,.6)*pow(s,6.)*.35;
        gl_FragColor = vec4(c,1.); }`,
  });
  s.add(new THREE.Mesh(g, m));
  return s;
}

const envCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
/** PMREM image-based ambient from the procedural winter sky (shared by battle + lab). */
let sharedEnv: THREE.Texture | null = null;
/** Env map for generated-model materials only (legacy materials were tuned without IBL). */
export function getSharedEnv() { return sharedEnv; }
export function skyEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  if (sharedEnv && envCache.get(renderer)) return sharedEnv;
  let t = envCache.get(renderer);
  if (!t) { const pm = new THREE.PMREMGenerator(renderer); t = pm.fromScene(skyEnvScene(), 0.02).texture; pm.dispose(); envCache.set(renderer, t); }
  sharedEnv = t;
  return t;
}

export class Lighting2 {
  key: THREE.DirectionalLight; fill: THREE.HemisphereLight; rim: THREE.DirectionalLight;
  envMap: THREE.Texture;
  constructor(public renderer: THREE.WebGLRenderer, public scene: THREE.Scene, o: Lighting2Opts = {}) {
    const q = o.quality ?? 'high';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = q !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const pm = new THREE.PMREMGenerator(renderer);
    this.envMap = pm.fromScene(skyEnvScene(), 0.02).texture; pm.dispose();
    scene.environment = this.envMap;
    scene.background = new THREE.Color('#a9c7ec');
    scene.fog = new THREE.FogExp2(0xb9d0ee, 0.012);

    this.fill = new THREE.HemisphereLight(0xcfe2ff, 0x6c6a80, 0.55); scene.add(this.fill);
    const key = new THREE.DirectionalLight(0xffe0b8, 2.4);
    key.position.set(9, 14, 7); key.castShadow = q !== 'low';
    const area = o.shadowArea ?? 18; const sz = o.shadowSize ?? (q === 'high' ? 2048 : 1024);
    key.shadow.mapSize.set(sz, sz);
    Object.assign(key.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: 1, far: 60 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025; key.shadow.radius = 3;
    scene.add(key, key.target); this.key = key;
    this.rim = new THREE.DirectionalLight(0xb9d6ff, 0.9); this.rim.position.set(-8, 6, -10); scene.add(this.rim);
  }
}

/** Snowy stage ground used by the character lab (NOT the battlefield; the battlefield is rebuilt in the environment pass). */
export function labGround(size = 40): THREE.Mesh {
  const g = new THREE.CircleGeometry(size / 2, 96); g.rotateX(-Math.PI / 2);
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d')!;
  const grd = c.createRadialGradient(256, 256, 30, 256, 256, 256); grd.addColorStop(0, '#f4f7fc'); grd.addColorStop(1, '#d9e3f0');
  c.fillStyle = grd; c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) { c.fillStyle = `rgba(${200 + Math.random() * 55 | 0},${215 + Math.random() * 40 | 0},255,${Math.random() * 0.25})`; c.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, metalness: 0 });
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; return mesh;
}
