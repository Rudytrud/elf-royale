import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { renderSettings } from '../render/renderSettings';
// Generated-model characters (overhaul pipeline).
// Each base ships one GLB produced by tools/assets/rig_biped.py:
//   - "Rig" armature (bones: hips, spine, neck, head, hat1/2, clav/upper_arm/forearm/hand/prop .L/.R, thigh/shin/foot .L/.R)
//   - LOD0/LOD1/LOD2 skinned meshes bound to that one skeleton
//   - clips: idle, walk, run, attack, hit, death, victory
// Props (weapons, shields, accessories) are separate GLBs attached to prop.L / prop.R sockets,
// so they can be swapped per CharacterLook without touching the body.
// Implements the same CharacterRig interface as the legacy factory, so battle/UI code is unchanged.
import * as THREE from 'three';
import { propInstancingActive, addPropInstance, releasePropInstances } from '../render/battle/propInstancing';
import { clone as skelClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadGLB } from './loader';
import { getSharedEnv } from '../render/lighting2';
import type { CharacterRig, RigAction, PlayOpts } from './characterFactory';
import type { CharacterConfig } from '../game/characterConfig';
import type { AnimSet } from './parts';

export interface PropSpec { file: string; socket: 'prop.L' | 'prop.R'; pos?: [number, number, number]; rot?: [number, number, number]; scale?: number }
export interface ModelBaseSpec {
  file: string;            // e.g. 'chars2/elf.glb' under /models/
  heightTiles: number;     // world height in tiles (game scale)
  ringRadius: number;
  /** dominant outfit hue of the texture (0..1) that outfitColor recolours; omit to disable recolouring */
  outfitHue?: number; outfitHueWidth?: number;
  props: Record<string, PropSpec | PropSpec[]>;     // weapon/armor/accessory id → prop(s)
  defaultProps: string[];
  clipMap?: Partial<Record<RigAction, string>>;
  /** distance thresholds (world units) for LOD1/LOD2 */
  lodDist?: [number, number];
}

export const MODEL_BASES: Partial<Record<string, ModelBaseSpec>> = {};
let lodCamera: THREE.Camera | null = null;
/** Camera used for distance-based LOD selection by every generated-model character. */
export function setModelLodCamera(c: THREE.Camera | null) { lodCamera = c; }
export function registerModelBase(base: string, spec: ModelBaseSpec) { MODEL_BASES[base] = spec; }
export const hasModelBase = (base: string) => !!MODEL_BASES[base];

const DEFAULT_CLIPS: Record<RigAction, string> = { idle: 'idle', run: 'run', attack: 'attack', hit: 'hit', death: 'death', cheer: 'victory', spawn: 'idle' };
const ONCE = new Set<RigAction>(['attack', 'hit', 'death', 'cheer', 'spawn']);
const FADE: Partial<Record<RigAction, number>> = { attack: 0.08, hit: 0.06, death: 0.12, run: 0.18, idle: 0.25, cheer: 0.2 };

// ---------------------------------------------------------------- outfit recolour (hue band replace in shader)
function applyOutfitColor(mat: THREE.MeshStandardMaterial, spec: ModelBaseSpec, hex: string | null) {
  if (spec.outfitHue === undefined) return;
  const target = new THREE.Color(hex ?? '#000000'); const hsl = { h: 0, s: 0, l: 0 }; target.getHSL(hsl);
  const u = { uOutfitHue: { value: spec.outfitHue }, uOutfitWidth: { value: spec.outfitHueWidth ?? 0.07 }, uTargetHue: { value: hsl.h }, uTargetSat: { value: hsl.s }, uEnable: { value: hex ? 1 : 0 } };
  mat.userData.outfit = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uOutfitHue, uOutfitWidth, uTargetHue, uTargetSat, uEnable;
vec3 rgb2hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);float e=1.0e-10;return vec3(abs(q.z+(q.w-q.y)/(6.*d+e)),d/(q.x+e),q.x);}
vec3 hsv2rgb(vec3 c){vec4 K=vec4(1.,2./3.,1./3.,3.);vec3 p=abs(fract(c.xxx+K.xyz)*6.-K.www);return c.z*mix(K.xxx,clamp(p-K.xxx,0.,1.),c.y);}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
if (uEnable > 0.5) {
  vec3 hsv = rgb2hsv(diffuseColor.rgb);
  float dh = abs(fract(hsv.x - uOutfitHue + 0.5) - 0.5);
  float m = (1.0 - smoothstep(uOutfitWidth * 0.6, uOutfitWidth, dh)) * smoothstep(0.18, 0.32, hsv.y);
  vec3 nh = hsv2rgb(vec3(uTargetHue, mix(hsv.y, max(hsv.y, uTargetSat), 0.6), hsv.z));
  diffuseColor.rgb = mix(diffuseColor.rgb, nh, m);
}`);
  };
  mat.customProgramCacheKey = () => `outfit${spec.outfitHue}`;
  mat.needsUpdate = true;
}

function teamRing(radius: number): THREE.Mesh {
  const g = new THREE.RingGeometry(0.78, 1, 48); g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({ color: '#3b8cff', transparent: true, opacity: 0.55, depthWrite: false });
  const ring = new THREE.Mesh(g, m); ring.scale.setScalar(radius); ring.position.y = 0.01; ring.visible = false; ring.renderOrder = -1;
  return ring;
}

/** Shared material treatment so every generated model sits in the same lighting/shading language. */
function harmonise(m: THREE.MeshStandardMaterial) {
  m.metalness = Math.min(m.metalness, 0.65);
  m.roughness = Math.max(m.roughness, 0.38);
  m.envMap = null; // lit by scene.environment like everything else (one coherent IBL)
  if (!m.metalnessMap) m.roughness = Math.max(m.roughness, 0.45);
  m.side = THREE.DoubleSide; // generated meshes have mixed winding; Blender renders them double-sided too
  if (m.map) { m.map.anisotropy = renderSettings.anisotropy; m.map.colorSpace = THREE.SRGBColorSpace; }
  if (m.normalMap) m.normalMap.anisotropy = renderSettings.anisotropy;
}

/** Props are merged once per file into one mesh per material and shared by every unit that carries them
 *  (perf: hand-built props were up to ~35 meshes each, e.g. the snowflake staff). */
/**
 * Remove animation tracks that never move AND equal the bone's rest value (74–83% of channels in our rigs).
 * Lossless: the mixer fills any unanimated channel with the original (rest) value, also during cross-fades.
 * Done once per loaded GLB (clips are shared by every instance).
 */
const strippedGltfs = new WeakSet<object>();
function stripRestTracks(gltf: { scene: THREE.Object3D; animations: THREE.AnimationClip[] }) {
  if (strippedGltfs.has(gltf)) return; strippedGltfs.add(gltf);
  const nodes = new Map<string, THREE.Object3D>(); gltf.scene.traverse((o) => nodes.set(o.name, o));
  for (const clip of gltf.animations) {
    clip.tracks = clip.tracks.filter((t) => {
      const dot = t.name.lastIndexOf('.'); const node = nodes.get(t.name.slice(0, dot)); const prop = t.name.slice(dot + 1);
      const rest = node && (prop === 'quaternion' ? node.quaternion.toArray() : prop === 'position' ? node.position.toArray() : prop === 'scale' ? node.scale.toArray() : null);
      if (!rest) return true;
      const v = t.values, n = rest.length;
      let sign = 1; // q and -q are the same rotation
      if (prop === 'quaternion') { let d = 0; for (let i = 0; i < 4; i++) d += v[i] * rest[i]; sign = d < 0 ? -1 : 1; }
      for (let i = 0; i < v.length; i++) if (Math.abs(v[i] * sign - rest[i % n]) > 1e-4) return true;
      return false;
    });
  }
}

const propCache = new Map<string, Promise<{ geo: THREE.BufferGeometry; mat: THREE.Material }[]>>();
async function mergedProp(file: string, instanced = false): Promise<THREE.Group> {
  let pr = propCache.get(file);
  if (!pr) {
    pr = loadGLB(file).then((pg) => {
      pg.scene.updateMatrixWorld(true);
      const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
      pg.scene.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!g.attributes.normal) g.computeVertexNormals();
        const mat = m.material as THREE.Material;
        (byMat.get(mat) ?? byMat.set(mat, []).get(mat)!).push(g.index ? g.toNonIndexed() : g);
      });
      // untextured multi-material props (bow, staff, lance, daggers): bake each part's colour into vertex colours and draw
      // the prop with ONE material (1 draw call instead of 2–3). Roughness/metalness are vertex-count weighted.
      const mats = [...byMat.keys()] as THREE.MeshStandardMaterial[];
      if (mats.length > 1 && mats.every((m) => !m.map && !m.emissiveMap && !m.transparent && (m.emissive?.getHex() ?? 0) === 0)) {
        const all: THREE.BufferGeometry[] = []; let rough = 0, metal = 0, cnt = 0;
        for (const [mat, gs] of byMat) {
          const sm = mat as THREE.MeshStandardMaterial; const c = sm.color ?? new THREE.Color(1, 1, 1);
          for (const g of gs) {
            const n = g.attributes.position.count; const col = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
            g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); all.push(g);
            rough += (sm.roughness ?? 0.6) * n; metal += (sm.metalness ?? 0) * n; cnt += n;
          }
        }
        const geo = mergeGeometries(all, false);
        if (geo) {
          const mm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough / cnt, metalness: metal / cnt, side: THREE.DoubleSide });
          harmonise(mm); mm.userData.shared = true;
          return [{ geo, mat: mm as THREE.Material }];
        }
      }
      return [...byMat.entries()].map(([mat, gs]) => {
        const geo = gs.length === 1 ? gs[0] : (mergeGeometries(gs, false) ?? gs[0]);
        const mm = (mat as THREE.MeshStandardMaterial).clone(); harmonise(mm); mm.userData.shared = true;
        return { geo, mat: mm };
      });
    });
    propCache.set(file, pr);
  }
  const parts = await pr;
  const g = new THREE.Group();
  if (instanced && propInstancingActive()) {
    // battle: an instanced draw per prop part for all units; this unit only carries a proxy transform
    parts.forEach(({ geo, mat }, i) => {
      const proxy = new THREE.Object3D(); const key = `${file}#${i}`;
      proxy.userData.propPart = { key, geo };
      addPropInstance(key, geo, mat, proxy);
      g.add(proxy);
    });
    return g;
  }
  for (const { geo, mat } of parts) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); }
  return g;
}

export async function buildModelCharacter(config: CharacterConfig, spec: ModelBaseSpec, opts: { lodBias?: number; instanceProps?: boolean } = {}): Promise<CharacterRig> {
  const gltf = await loadGLB(spec.file);
  const inst = skelClone(gltf.scene);
  const root = new THREE.Group(); root.name = `char2:${config.id}`;
  const scaler = new THREE.Group(); root.add(scaler); scaler.add(inst);
  // normalize: generated models are 1 unit tall, feet at 0, facing -Z after glTF Y-up conversion → face +Z like the legacy rigs
  scaler.scale.setScalar(spec.heightTiles);
  // Blender -Y forward exports as glTF +Z forward (same as legacy rigs): no rotation needed

  const bones = new Map<string, THREE.Bone>();
  const lods: THREE.SkinnedMesh[][] = [[], [], []];
  inst.traverse((o) => {
    const b = o as THREE.Bone; if (b.isBone) bones.set(b.name.replace(/_/g, '.').replace(/\.(L|R)$/, '.$1'), b);
    const sm = o as THREE.SkinnedMesh;
    // rig exports carry a stray unskinned helper sphere: never render it
    if ((o as THREE.Mesh).isMesh && !sm.isSkinnedMesh) { o.visible = false; return; }
    if (sm.isSkinnedMesh) {
      const lv = /LOD(\d)/.exec(sm.name)?.[1] ?? /LOD(\d)/.exec(sm.parent?.name ?? '')?.[1];
      lods[Math.min(2, Number(lv ?? 0))].push(sm);
      sm.frustumCulled = false; sm.castShadow = true;
      const mat = (sm.material as THREE.MeshStandardMaterial).clone(); harmonise(mat); sm.material = mat;
      applyOutfitColor(mat, spec, config.look.outfitColor || null);
    }
  });
  const boneOf = (n: string) => bones.get(n) ?? bones.get(n.replace('.', '_')) ?? [...bones.values()].find((b) => b.name.replace(/[._]/g, '') === n.replace(/[._]/g, ''));

  // props on sockets
  const looks = [config.look.weapon, config.look.armor, config.look.accessory].filter((x) => x && x !== 'none');
  const propIds = looks.filter((id) => spec.props[id]).length ? looks.filter((id) => spec.props[id]) : spec.defaultProps;
  let muzzle: THREE.Object3D | undefined;
  const propList = propIds.flatMap((id) => { const v = spec.props[id]; return v ? (Array.isArray(v) ? v : [v]).map((ps) => ({ id, ps })) : []; });
  for (const { id, ps } of propList) {
    const sock = boneOf(ps.socket); if (!sock) continue;
    const p = await mergedProp(ps.file, !!opts.instanceProps);
    const holder = new THREE.Group(); holder.name = `prop:${id}`; holder.add(p);
    if (ps.pos) holder.position.fromArray(ps.pos); if (ps.rot) holder.rotation.set(...ps.rot); if (ps.scale) holder.scale.setScalar(ps.scale);
    sock.add(holder);
    if (ps.socket === 'prop.R' && !muzzle) { muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.25, 0); holder.add(muzzle); }
  }

  const ring = teamRing(spec.ringRadius); root.add(ring);
  const mixer = new THREE.AnimationMixer(inst);
  stripRestTracks(gltf);
  const clips = new Map(gltf.animations.map((c) => [c.name, c]));
  const map = { ...DEFAULT_CLIPS, ...(spec.clipMap ?? {}) };
  let current: THREE.AnimationAction | null = null; let currentName: RigAction | null = null;
  const actionCache = new Map<string, THREE.AnimationAction>();
  const actionFor = (name: string) => {
    let a = actionCache.get(name); if (a) return a;
    const clip = clips.get(name); if (!clip) return null;
    a = mixer.clipAction(clip); actionCache.set(name, a); return a;
  };
  mixer.addEventListener('finished', (e) => {
    if (e.action === current && currentName && currentName !== 'death' && currentName !== 'cheer') rig.play('idle');
  });

  // LOD switching by camera distance (cheap: decided per frame from root world pos vs last camera)
  const [d1, d2] = spec.lodDist ?? [14, 26];
  let lodLevel = -1;
  const setLod = (lv: number) => {
    if (lv === lodLevel) return; lodLevel = lv;
    lods.forEach((ms, i) => ms.forEach((m) => { m.visible = i === lv || (lods[lv].length === 0 && i === 0); }));
  };
  setLod(0);
  const wp = new THREE.Vector3();

  const rig: CharacterRig & { fromFactory: boolean; setCamera(c: THREE.Camera): void; bones: Map<string, THREE.Bone>; _cam?: THREE.Camera; setOutfitColor(hex: string | null): void } = {
    root, mixer, height: spec.heightTiles, muzzle, animSet: '1h' as AnimSet, fromFactory: true, bones,
    play(action: RigAction, o: PlayOpts = {}) {
      const name = map[action]; const next = actionFor(name) ?? actionFor('idle'); if (!next) return;
      if (current === next && !ONCE.has(action)) return;
      next.reset();
      next.setLoop(ONCE.has(action) && !o.loop ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = action === 'death' || action === 'cheer';
      next.timeScale = o.speed ?? 1;
      next.enabled = true; next.setEffectiveWeight(1);
      const f = FADE[action] ?? 0.15;
      if (current && current !== next) next.crossFadeFrom(current, f, true); else next.fadeIn(f);
      next.play(); current = next; currentName = action;
    },
    update(dt: number) {
      mixer.update(dt);
      const cam = rig._cam ?? lodCamera;
      if (cam) { root.getWorldPosition(wp); const d = wp.distanceTo(cam.position) * (opts.lodBias ?? 1) / renderSettings.lodScale; setLod(d > d2 ? 2 : d > d1 ? 1 : 0); }
    },
    setCamera(c: THREE.Camera) { rig._cam = c; },
    setTeamTint(team: 0 | 1 | null) { ring.visible = team !== null; if (team !== null) (ring.material as THREE.MeshBasicMaterial).color.set(team === 0 ? '#3b8cff' : '#ff3b3b'); },
    setOutfitColor(hex: string | null) {
      root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; const u = m?.userData?.outfit; if (u) { const c = new THREE.Color(hex ?? '#000'); const h = { h: 0, s: 0, l: 0 }; c.getHSL(h); u.uTargetHue.value = h.h; u.uTargetSat.value = h.s; u.uEnable.value = hex ? 1 : 0; } });
    },
    dispose() {
      releasePropInstances(root);
      mixer.stopAllAction();
      root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const mm = m.material as THREE.Material; if (!mm.userData.shared) mm.dispose(); } });
      (ring.material as THREE.Material).dispose(); ring.geometry.dispose();
    },
  } as any;
  rig.play('idle'); rig.update(0);
  return rig;
}
