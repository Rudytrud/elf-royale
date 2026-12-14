// GLB loading with a process-wide cache. Each GLB is fetched/parsed once;
// instances are produced with SkeletonUtils.clone. Animation clips are loaded
// once from public/models/anims.glb and shared by every humanoid rig.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skelClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { KayKitMesh } from './parts';

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();
export const MODEL_BASE = '/models/';

export function loadGLB(path: string): Promise<GLTF> {
  let p = cache.get(path);
  if (!p) { p = loader.loadAsync(MODEL_BASE + path); cache.set(path, p); }
  return p;
}

let clipsP: Promise<Map<string, THREE.AnimationClip>> | null = null;
/** Shared clip library (Rig_Medium bone names). Scale tracks stripped; root motion removed. */
export function loadClips(): Promise<Map<string, THREE.AnimationClip>> {
  if (!clipsP) clipsP = loadGLB('anims.glb').then((g) => {
    const m = new Map<string, THREE.AnimationClip>();
    for (const c of g.animations) {
      const clip = c.clone();
      // keep only rotations + hips translation, so per-character bone offsets/scales (proportion tweaks) survive playback
      clip.tracks = clip.tracks.filter((t) => !t.name.endsWith('.scale') && (!t.name.endsWith('.position') || t.name === 'hips.position'));
      // keep hips position (bounce) but remove horizontal drift
      for (const t of clip.tracks) if (t.name === 'hips.position') {
        const v = t.values; for (let i = 0; i < v.length; i += 3) { v[i] = 0; v[i + 2] = 0; }
      }
      m.set(c.name, clip);
    }
    return m;
  });
  return clipsP;
}

export interface KayKitInstance {
  scene: THREE.Object3D;
  bones: Map<string, THREE.Object3D>;
  meshes: Map<string, THREE.Mesh>;
  baseMaterial: THREE.MeshStandardMaterial;
}

export async function instanceKayKit(kind: KayKitMesh): Promise<KayKitInstance> {
  const g = await loadGLB(`chars/${kind}.glb`);
  const scene = skelClone(g.scene);
  const bones = new Map<string, THREE.Object3D>();
  const meshes = new Map<string, THREE.Mesh>();
  let baseMaterial: THREE.MeshStandardMaterial | null = null;
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh; meshes.set(o.name, m);
      m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false;
      baseMaterial ??= m.material as THREE.MeshStandardMaterial;
    } else bones.set(o.name, o);
  });
  // GLTFLoader sanitises node names ('hand.l' -> 'handl'); accept the KayKit spelling too.
  const rawGet = bones.get.bind(bones);
  bones.get = (n: string) => rawGet(n) ?? rawGet(n.replace(/\./g, ''));
  return { scene, bones, meshes, baseMaterial: baseMaterial! };
}

/** Local transforms of KayKit's embedded hand props relative to their handslot, so code-built
 *  weapons sit exactly where KayKit's own weapons sit and follow the same animation grips. */
export interface Grip { slot: 'handslot.r' | 'handslot.l'; matrix: THREE.Matrix4 }
let gripsP: Promise<Record<string, Grip>> | null = null;
export function loadGrips(): Promise<Record<string, Grip>> {
  if (!gripsP) gripsP = (async () => {
    const out: Record<string, Grip> = {};
    const src: [KayKitMesh, string, string][] = [
      ['knight', '1H_Sword', 'r1h'], ['knight', '1H_Sword_Offhand', 'l1h'], ['knight', 'Badge_Shield', 'shield'], ['knight', '2H_Sword', 'r2hsword'],
      ['barbarian', '2H_Axe', 'r2h'], ['barbarian', '1H_Axe', 'r1haxe'], ['mage', '2H_Staff', 'staff'], ['mage', '1H_Wand', 'wand'],
      ['rogue', 'Knife', 'knife'], ['rogue', 'Knife_Offhand', 'knife_l'], ['rogue', '1H_Crossbow', 'xbow1h'], ['rogue', '2H_Crossbow', 'xbow2h'], ['rogue', 'Throwable', 'throw'],
    ];
    for (const [k, node, id] of src) {
      const g = await loadGLB(`chars/${k}.glb`);
      const n = g.scene.getObjectByName(node);
      if (!n || !n.parent) continue;
      n.updateMatrix();
      out[id] = { slot: n.parent.name as Grip['slot'], matrix: n.matrix.clone() };
    }
    return out;
  })();
  return gripsP;
}
