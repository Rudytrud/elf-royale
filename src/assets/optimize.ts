// Draw-call reduction + battle readability.
//  mergeStatic(root): every "joint" (THREE.Bone, or any Object3D with userData.joint) gets its rigid
//    descendant meshes (down to the next joint) baked into one mesh per material.
//  addOutlines(root, t): inverted-hull navy outline (back faces pushed out along normals) for skinned
//    meshes and merged rigid meshes; works with skinning because the push happens before skinning.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const isJoint = (o: THREE.Object3D) => (o as THREE.Bone).isBone || !!o.userData.joint || !!o.userData.keep;

function collect(joint: THREE.Object3D, out: THREE.Mesh[]) {
  const walk = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (isJoint(c)) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && m.visible && !m.userData.noMerge) out.push(m);
      walk(c);
    }
  };
  walk(joint);
}

function prepGeo(m: THREE.Mesh, rel: THREE.Matrix4, mat: THREE.MeshStandardMaterial): THREE.BufferGeometry {
  let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
  const keep = new Set(['position', 'normal']); if (mat.map) keep.add('uv'); if (mat.vertexColors) keep.add('color');
  for (const k of Object.keys(g.attributes)) if (!keep.has(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (mat.map && !g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (mat.vertexColors && !g.attributes.color) { const a = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
  g.morphAttributes = {};
  g.applyMatrix4(rel);
  if (rel.determinant() < 0) { // mirrored part: restore winding
    for (const k of Object.keys(g.attributes)) {
      const a = g.attributes[k] as THREE.BufferAttribute; const n = a.itemSize;
      for (let t = 0; t < a.count; t += 3) for (let c = 0; c < n; c++) { const i1 = (t + 1) * n + c, i2 = (t + 2) * n + c; const v = a.array[i1]; (a.array as any)[i1] = a.array[i2]; (a.array as any)[i2] = v; }
    }
  }
  return g;
}

export function mergeStatic(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const joints: THREE.Object3D[] = [root];
  root.traverse((o) => { if (o !== root && isJoint(o)) joints.push(o); });
  let merged = 0;
  for (const j of joints) {
    const meshes: THREE.Mesh[] = []; collect(j, meshes);
    if (meshes.length < 2) continue;
    const inv = new THREE.Matrix4().copy(j.matrixWorld).invert();
    const groups = new Map<string, { mat: THREE.MeshStandardMaterial; noOutline: boolean; geos: THREE.BufferGeometry[]; shadow: boolean }>();
    for (const m of meshes) {
      const mat = m.material as THREE.MeshStandardMaterial; if (Array.isArray(mat)) continue;
      let no = false; for (let o: THREE.Object3D | null = m; o && o !== j; o = o.parent) if (o.userData.noOutline) { no = true; break; }
      const key = mat.uuid + (no ? '|no' : '');
      const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      const e = groups.get(key) ?? { mat, noOutline: no, geos: [], shadow: m.castShadow }; e.geos.push(prepGeo(m, rel, mat)); groups.set(key, e);
    }
    for (const m of meshes) m.removeFromParent();
    // drop now-empty plain groups
    const prune = (o: THREE.Object3D) => { for (const c of [...o.children]) { if (isJoint(c)) continue; prune(c); if (!(c as THREE.Mesh).isMesh && c.children.length === 0 && c.type === 'Group') c.removeFromParent(); } };
    prune(j);
    for (const e of groups.values()) {
      const g = mergeGeometries(e.geos, false); if (!g) continue;
      g.computeBoundingSphere(); g.computeBoundingBox();
      const mesh = new THREE.Mesh(g, e.mat); mesh.castShadow = e.shadow; mesh.userData.merged = true; mesh.userData.noOutline = e.noOutline; mesh.frustumCulled = false;
      j.add(mesh); merged++;
    }
  }
  return merged;
}

const outlineMats = new Map<string, THREE.MeshBasicMaterial>();
function outlineMat(t: number, color: string): THREE.MeshBasicMaterial {
  const k = t.toFixed(4) + color; let m = outlineMats.get(k);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(normal) * ${t.toFixed(4)};`); };
    m.customProgramCacheKey = () => 'outline' + t.toFixed(4);
    outlineMats.set(k, m);
  }
  return m;
}

/** Inverted-hull outline with a constant WORLD width `tw` (tiles, at root scale 1) across all characters.
 *  Meshes thinner than `minThick` (world units) or transparent are skipped (avoids dashed outlines on thin parts). */
export function addOutlines(root: THREE.Object3D, tw = 0.011, color = '#0b1530', minThick = 0.03): void {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const targets: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || m.userData.outline || !m.visible) return; for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p.userData.noOutline) return; targets.push(m); });
  const sv = new THREE.Vector3(), q = new THREE.Quaternion(), pv = new THREE.Vector3(), rel = new THREE.Matrix4();
  for (const m of targets) {
    const g = m.geometry; if (!g.attributes.normal) continue;
    const mat = (m.material as THREE.MeshStandardMaterial); if (mat.transparent || (mat as any).transmission > 0) continue;
    rel.multiplyMatrices(rootInv, m.matrixWorld).decompose(pv, q, sv);
    const isSkinned = (m as THREE.SkinnedMesh).isSkinnedMesh;
    const scale = isSkinned ? (m.parent ? new THREE.Vector3().setFromMatrixScale(new THREE.Matrix4().multiplyMatrices(rootInv, m.parent.matrixWorld)).x : 1) : (Math.abs(sv.x) + Math.abs(sv.y) + Math.abs(sv.z)) / 3;
    if (!g.boundingBox) g.computeBoundingBox();
    const size = g.boundingBox!.getSize(new THREE.Vector3()); const thin = Math.min(size.x, size.y, size.z) * scale;
    if (!isSkinned && thin < minThick) continue;
    const t = Math.round((tw / Math.max(scale, 1e-3)) * 2000) / 2000;
    let o: THREE.Mesh;
    if (isSkinned) { const sm = m as THREE.SkinnedMesh; const s2 = new THREE.SkinnedMesh(g, outlineMat(t, color)); s2.bind(sm.skeleton, sm.bindMatrix); o = s2; m.parent!.add(s2); }
    else { o = new THREE.Mesh(g, outlineMat(t, color)); m.add(o); }
    o.userData.outline = true; o.castShadow = false; o.frustumCulled = false; o.raycast = () => {};
  }
}
