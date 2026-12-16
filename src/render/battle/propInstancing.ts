// Weapons/shields/props carried by battle units drawn as instanced meshes: one draw call per distinct
// (prop part, material) for ALL units instead of one per unit (75 -> ~13 calls at 40 troops, Dec 16 report).
// Each unit keeps an Object3D proxy on its hand socket (so the prop follows its own skeleton/animation exactly);
// the batch copies proxy world matrices once per frame. Outlines are instanced the same way.
// Only active inside battles (setPropParent); portraits and labs keep ordinary meshes.
import * as THREE from 'three';
import { ProxyBatch } from './instancedProxies';

let parent: THREE.Object3D | null = null;
let castShadows = false;
const batches = new Map<string, ProxyBatch>();

export function setPropParent(p: THREE.Object3D | null) {
  if (p === parent) return;
  for (const b of batches.values()) b.dispose();
  batches.clear(); parent = p;
}
export function propInstancingActive() { return parent !== null; }
export function setPropShadows(on: boolean) { castShadows = on; for (const b of batches.values()) if (!b.mesh.userData.outline) b.mesh.castShadow = on; }

/** register `proxy` to be drawn with (geo, mat) under `key` */
export function addPropInstance(key: string, geo: THREE.BufferGeometry, mat: THREE.Material, proxy: THREE.Object3D, renderOrder = 0, outline = false) {
  if (!parent) return;
  let b = batches.get(key);
  if (!b) {
    b = new ProxyBatch(parent, geo, mat, renderOrder);
    b.mesh.userData.outline = outline;
    b.mesh.castShadow = outline ? false : castShadows; b.mesh.receiveShadow = !outline;
    batches.set(key, b);
  }
  b.add(proxy);
  (proxy.userData.propBatches ??= []).push(key);
}
export function releasePropInstances(root: THREE.Object3D) {
  root.traverse((o) => { const keys = o.userData.propBatches as string[] | undefined; if (keys) for (const k of keys) batches.get(k)?.release(o); });
}
export function syncProps() { for (const b of batches.values()) b.sync(); }
