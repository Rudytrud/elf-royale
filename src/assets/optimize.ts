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

// =====================================================================================
// Whole-rig merge: every visible mesh under `top` (KayKit skinned meshes AND rigid code-built parts on
// bones/joints) is baked into ONE SkinnedMesh per material class, bound to a single skeleton whose
// "bones" are the KayKit bones plus any animated joint (jaw, upright grip holders, reindeer legs,
// snowman/cannon parts…). Rigid parts are skinned 100% to their nearest joint ancestor.
// Material classes: 'atlas' (all KayKit palette atlases packed side by side into one texture),
// 'uberS' / 'uberP' (every colour-only standard / physical material collapsed into one shared material
// driven by per-vertex albedo, roughness, metalness, rim, emissive, clearcoat, sheen), 'uberT' (same,
// transparent), plus 'orig:*' for repeat-textured or transmissive materials. One outline hull per rig.
// The baked result is cached per look+LOD; later instances only resolve their own joints by path.
// =====================================================================================
import { toonify } from './materials';

type Cls = { key: string; kind: 'atlas' | 'uber' | 'orig'; mat: THREE.Material; geos: THREE.BufferGeometry[] };
interface Baked { classes: { key: string; geo: THREE.BufferGeometry; mat: THREE.Material }[]; outline: THREE.BufferGeometry | null; bonePaths: number[][]; boneInverses: THREE.Matrix4[] }
const bakeCache = new Map<string, Baked>();

const isJ = (o: THREE.Object3D) => (o as THREE.Bone).isBone || !!o.userData.joint || !!o.userData.keep;

function pathOf(o: THREE.Object3D, top: THREE.Object3D): number[] {
  const p: number[] = []; for (let c = o; c !== top; c = c.parent!) p.unshift(c.parent!.children.indexOf(c)); return p;
}
function resolve(top: THREE.Object3D, p: number[]): THREE.Object3D { let o = top; for (const i of p) o = o.children[i]; return o; }

// ---------- shared uber materials
const uberCache = new Map<string, THREE.Material>();
function uberMaterial(physical: boolean, transparent: boolean, double: boolean): THREE.Material {
  const k = `${physical}|${transparent}|${double}`; let m = uberCache.get(k); if (m) return m;
  const base = { color: '#ffffff', vertexColors: true, roughness: 1, metalness: 1, transparent, side: double ? THREE.DoubleSide : THREE.FrontSide };
  const mm = physical ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: 1, clearcoatRoughness: 0.2, sheen: 1, sheenColor: '#ffffff', sheenRoughness: 0.6 }) : new THREE.MeshStandardMaterial(base);
  mm.onBeforeCompile = (sh) => {
    sh.uniforms.uRimColor = { value: new THREE.Color('#a9cdff') };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPBR; attribute vec3 aEmis; attribute vec3 aSheen; varying vec4 vPBR; varying vec3 vEmis; varying vec3 vSheen;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPBR = aPBR; vEmis = aEmis; vSheen = aSheen;');
    let f = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor; varying vec4 vPBR; varying vec3 vEmis; varying vec3 vSheen;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vPBR.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vPBR.y;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance = vEmis;
        { float fr = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
          totalEmissiveRadiance += uRimColor * pow(fr, 2.4) * vPBR.z * (diffuseColor.rgb * 0.9 + 0.22); }`)
      .replace('#include <opaque_fragment>', `{ float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          float band = (floor(lum * 3.0) + smoothstep(0.3, 0.7, fract(lum * 3.0))) / 3.0;
          outgoingLight *= mix(1.0, band / max(lum, 1e-3), 0.3); }
        #include <opaque_fragment>`);
    // chunks are not expanded yet at onBeforeCompile → inline the physical lights chunk with per-vertex clearcoat/sheen
    if (physical) f = f.replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * vPBR.w;').replace('material.sheenColor = sheenColor;', 'material.sheenColor = sheenColor * vSheen;'));
    sh.fragmentShader = f;
  };
  mm.customProgramCacheKey = () => 'uber' + k;
  uberCache.set(k, mm); return mm;
}

// ---------- packed atlas
const atlasCache = new Map<string, THREE.Material>();
function packedAtlas(textures: THREE.Texture[]): THREE.Material {
  const k = textures.map((t) => t.uuid).join('|'); let m = atlasCache.get(k); if (m) return m;
  const W = 1024, H = 1024; const cv = document.createElement('canvas'); cv.width = W * textures.length; cv.height = H;
  const cx = cv.getContext('2d')!; textures.forEach((t, i) => cx.drawImage(t.image as CanvasImageSource, i * W, 0, W, H));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = textures[0].flipY; tex.anisotropy = 4;
  tex.magFilter = textures[0].magFilter; tex.minFilter = textures[0].minFilter;
  const mm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0 });
  // AO gradient from the original bind-space height (attribute aoY)
  toonify(mm, 0.5, '#a9cdff', true);
  const prev = mm.onBeforeCompile;
  mm.onBeforeCompile = (sh, r) => { prev.call(mm, sh, r); sh.vertexShader = sh.vertexShader.replace('vLocalY = position.y;', 'vLocalY = aoY;').replace('varying float vLocalY;', 'varying float vLocalY; attribute float aoY;'); };
  mm.customProgramCacheKey = () => 'atlaspack-ao';
  atlasCache.set(k, mm); return mm;
}

function classify(mat: THREE.MeshStandardMaterial): { key: string; kind: Cls['kind'] } {
  if (mat.userData.atlas) return { key: 'atlas', kind: 'atlas' };
  const phys = mat as THREE.MeshPhysicalMaterial;
  if ((phys.transmission ?? 0) > 0 || mat.map) return { key: 'orig:' + mat.uuid, kind: 'orig' };
  const physical = !!(phys.isMeshPhysicalMaterial && ((phys.clearcoat ?? 0) > 0 || (phys.sheen ?? 0) > 0));
  return { key: `uber|${physical}|${mat.transparent}|${mat.side === THREE.DoubleSide}`, kind: 'uber' };
}

function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) { const n = g.attributes.position.count; const a = n > 65535 ? new Uint32Array(n) : new Uint16Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
  return g;
}

export interface MergeOpts { cacheKey: string; tilesPerUnit: number; outlineTiles: number | false; minDetailTiles: number; /** parts thinner than this (tiles) get no outline; skinned bodies always do */ outlineMinThick?: number }

/** Merge the rig under `top` (call after it is fully dressed, at rest pose, root at the origin). */
export function mergeRig(top: THREE.Object3D, opts: MergeOpts): { meshes: THREE.SkinnedMesh[]; outline: THREE.SkinnedMesh | null } {
  top.updateMatrixWorld(true);
  const sources: THREE.Mesh[] = [];
  top.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noMerge && !m.userData.outline && (m.material as THREE.Material) && !Array.isArray(m.material)) { let vis = true; for (let p: THREE.Object3D | null = m; p && p !== top.parent; p = p.parent) if (!p.visible) { vis = false; break; } if (vis) sources.push(m); } });
  let baked = bakeCache.get(opts.cacheKey);
  if (!baked) baked = bake(top, sources, opts);
  bakeCache.set(opts.cacheKey, baked);
  // instance: resolve joints, bind
  const bones = baked.bonePaths.map((p) => resolve(top, p)) as unknown as THREE.Bone[];
  const skeleton = new THREE.Skeleton(bones, baked.boneInverses.map((m) => m.clone()));
  const bindM = top.matrixWorld.clone();
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const sm = new THREE.SkinnedMesh(geo, mat); sm.frustumCulled = false; sm.castShadow = true; top.add(sm); sm.updateMatrixWorld(true); sm.bind(skeleton, bindM); sm.userData.merged = true; return sm; };
  const meshes = baked.classes.map((c) => mk(c.geo, c.mat));
  let outline: THREE.SkinnedMesh | null = null;
  if (baked.outline && opts.outlineTiles !== false) { outline = mk(baked.outline, outlineMat(+(opts.outlineTiles / opts.tilesPerUnit).toFixed(4), '#0b1530')); outline.castShadow = false; outline.userData.outline = true; outline.raycast = () => {}; }
  // drop the now-redundant source meshes (keep joints / bones / anything with kept descendants)
  const keep = new Set<THREE.Object3D>([...bones, ...meshes, ...(outline ? [outline] : [])]);
  for (const m of sources) { m.visible = false; }
  const prune = (o: THREE.Object3D): boolean => { // returns true if o must stay
    let stay = keep.has(o) || isJ(o) || !!o.userData.noMerge || (o as THREE.Mesh).isMesh && (o as THREE.Mesh).visible;
    for (const c of [...o.children]) if (prune(c)) stay = true; else c.removeFromParent();
    return stay;
  };
  for (const c of [...top.children]) if (!prune(c)) c.removeFromParent();
  return { meshes, outline };
}

function bake(top: THREE.Object3D, sources: THREE.Mesh[], opts: MergeOpts): Baked {
  const topInv = new THREE.Matrix4().copy(top.matrixWorld).invert();
  const boneList: THREE.Object3D[] = []; const boneIdx = new Map<THREE.Object3D, number>();
  const bi = (o: THREE.Object3D) => { let i = boneIdx.get(o); if (i === undefined) { i = boneList.length; boneList.push(o); boneIdx.set(o, i); } return i; };
  const classes = new Map<string, Cls>(); const outlineGeos: THREE.BufferGeometry[] = [];
  const atlasTex: THREE.Texture[] = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), M = new THREE.Matrix4(), tmp = new THREE.Matrix4(), N3 = new THREE.Matrix3();
  const dbg: [number, string][] = [];
  for (const src of sources) {
    const mat = src.material as THREE.MeshStandardMaterial;
    const g0 = src.geometry; const cnt = g0.attributes.position.count;
    if (typeof window !== 'undefined' && (window as any).__triDebug) dbg.push([(g0.index ? g0.index.count : cnt) / 3, (src.name || '') + ' #' + mat.color.getHexString() + ' r=' + (g0.boundingSphere?.radius ?? 0).toFixed(2) + ' p=' + (src.parent?.name ?? '')]);
    const skinned = (src as THREE.SkinnedMesh).isSkinnedMesh;
    const pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3);
    const sIdx = new Uint16Array(cnt * 4), sW = new Float32Array(cnt * 4);
    const P = g0.attributes.position, NN = g0.attributes.normal;
    if (skinned) {
      const sm = src as THREE.SkinnedMesh; const sk = sm.skeleton; const SI = g0.attributes.skinIndex, SW = g0.attributes.skinWeight;
      const mats = sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]));
      const gidx = sk.bones.map((b) => bi(b));
      for (let i = 0; i < cnt; i++) {
        M.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); const j = SI.getComponent(i, k); sIdx[i * 4 + k] = gidx[j]; sW[i * 4 + k] = w; if (w > 0) { const e = mats[j].elements, me = M.elements; for (let q = 0; q < 16; q++) me[q] += e[q] * w; } }
        tmp.multiplyMatrices(topInv, M).multiply(sm.bindMatrix);
        v.fromBufferAttribute(P, i).applyMatrix4(tmp); pos.set([v.x, v.y, v.z], i * 3);
        N3.getNormalMatrix(tmp); n.fromBufferAttribute(NN, i).applyMatrix3(N3).normalize(); nor.set([n.x, n.y, n.z], i * 3);
      }
    } else {
      let j: THREE.Object3D = src; if (!isJ(src)) { j = src.parent!; while (j !== top && !isJ(j)) j = j.parent!; }
      const b = bi(j);
      tmp.multiplyMatrices(topInv, src.matrixWorld); N3.getNormalMatrix(tmp);
      for (let i = 0; i < cnt; i++) { v.fromBufferAttribute(P, i).applyMatrix4(tmp); pos.set([v.x, v.y, v.z], i * 3); n.fromBufferAttribute(NN, i).applyMatrix3(N3).normalize(); nor.set([n.x, n.y, n.z], i * 3); sIdx[i * 4] = b; sW[i * 4] = 1; }
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
    if (g0.index) g.setIndex(g0.index.clone()); else indexed(g);
    if (tmp.determinant() < 0 && !skinned && g.index) { const ix = g.index.array as any; for (let t = 0; t < ix.length; t += 3) { const s = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = s; } }
    g.computeBoundingSphere();
    const tiles = g.boundingSphere!.radius * opts.tilesPerUnit;
    if (!skinned && tiles < opts.minDetailTiles) continue; // invisible at this LOD
    const cls = classify(mat);
    if (mat.flatShading) { g = g.toNonIndexed(); g.computeVertexNormals(); }
    const vc = g0.attributes.color && mat.vertexColors ? g0.attributes.color : null;
    const np = g.attributes.position.count; const flatMap = mat.flatShading && g0.index ? g0.index : null;
    const srcIdx = (i: number) => (flatMap ? flatMap.getX(i) : i);
    if (cls.kind === 'atlas') {
      let k = atlasTex.indexOf(mat.map!); if (k < 0) { atlasTex.push(mat.map!); k = atlasTex.length - 1; }
      const uv = g0.attributes.uv; const u2 = new Float32Array(np * 2), ay = new Float32Array(np);
      for (let i = 0; i < np; i++) { const s = srcIdx(i); u2[i * 2] = THREE.MathUtils.clamp(uv.getX(s), 0.001, 0.999) + k; u2[i * 2 + 1] = uv.getY(s); ay[i] = P.getY(s); }
      g.setAttribute('uv', new THREE.BufferAttribute(u2, 2)); g.setAttribute('aoY', new THREE.BufferAttribute(ay, 1));
    } else if (cls.kind === 'uber') {
      const phys = mat as THREE.MeshPhysicalMaterial; const col = new Float32Array(np * 4), pbr = new Float32Array(np * 4), em = new Float32Array(np * 3), sh = new Float32Array(np * 3);
      const c = mat.color, e = mat.emissive.clone().multiplyScalar(mat.emissiveIntensity), rim = mat.userData.rim ?? 0.35;
      const sc = phys.isMeshPhysicalMaterial ? phys.sheenColor.clone().multiplyScalar(phys.sheen ?? 0) : new THREE.Color(0, 0, 0);
      for (let i = 0; i < np; i++) { const s = srcIdx(i); const r = vc ? vc.getX(s) : 1, gg = vc ? vc.getY(s) : 1, bb = vc ? vc.getZ(s) : 1;
        col.set([c.r * r, c.g * gg, c.b * bb, mat.opacity], i * 4); pbr.set([mat.roughness, mat.metalness, rim, phys.isMeshPhysicalMaterial ? phys.clearcoat : 0], i * 4); em.set([e.r, e.g, e.b], i * 3); sh.set([sc.r, sc.g, sc.b], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('aPBR', new THREE.BufferAttribute(pbr, 4)); g.setAttribute('aEmis', new THREE.BufferAttribute(em, 3)); g.setAttribute('aSheen', new THREE.BufferAttribute(sh, 3));
    } else {
      if (mat.map && g0.attributes.uv) { const uv = g0.attributes.uv; const u2 = new Float32Array(np * 2); for (let i = 0; i < np; i++) { const s = srcIdx(i); u2[i * 2] = uv.getX(s); u2[i * 2 + 1] = uv.getY(s); } g.setAttribute('uv', new THREE.BufferAttribute(u2, 2)); }
      if (vc) { const c3 = new Float32Array(np * 3); for (let i = 0; i < np; i++) { const s = srcIdx(i); c3.set([vc.getX(s), vc.getY(s), vc.getZ(s)], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c3, 3)); }
    }
    indexed(g);
    let C = classes.get(cls.key);
    if (!C) { const ph = mat as THREE.MeshPhysicalMaterial; C = { key: cls.key, kind: cls.kind, mat: cls.kind === 'uber' ? uberMaterial(cls.key.split('|')[1] === 'true', mat.transparent, mat.side === THREE.DoubleSide) : mat, geos: [] }; void ph; classes.set(cls.key, C); }
    C.geos.push(g);
    // outline eligibility (constant world width; skip thin, transparent, transmissive and face/fur parts)
    let noOut = !!src.userData.noOutline; for (let p: THREE.Object3D | null = src; p && p !== top; p = p.parent) if (p.userData.noOutline) noOut = true;
    if (!noOut && !mat.transparent && !((mat as THREE.MeshPhysicalMaterial).transmission > 0)) {
      g.computeBoundingBox(); const s3 = g.boundingBox!.getSize(new THREE.Vector3());
      if (skinned || Math.min(s3.x, s3.y, s3.z) * opts.tilesPerUnit >= (opts.outlineMinThick ?? 0.03)) {
        const og = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'skinIndex', 'skinWeight']) og.setAttribute(a, g.attributes[a]); og.setIndex(g.index); outlineGeos.push(og);
      }
    }
  }
  if (typeof window !== 'undefined' && (window as any).__triDebug) console.log('TRIS ' + opts.cacheKey.slice(0, 40) + '\n' + dbg.sort((a, b) => b[0] - a[0]).slice(0, 14).map((d) => d[0] + ' ' + d[1]).join('\n'));
  const out: Baked['classes'] = [];
  for (const C of classes.values()) {
    const geo = mergeGeometries(C.geos, false); if (!geo) continue;
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mat = C.kind === 'atlas' ? packedAtlas(atlasTex) : C.mat;
    if (C.kind === 'atlas' && atlasTex.length > 1) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / atlasTex.length); }
    out.push({ key: C.key, geo, mat });
  }
  const outline = outlineGeos.length ? mergeGeometries(outlineGeos, false) : null;
  top.updateMatrixWorld(true);
  const boneInverses = boneList.map((b) => new THREE.Matrix4().copy(b.matrixWorld).invert());
  return { classes: out, outline, bonePaths: boneList.map((b) => pathOf(b, top)), boneInverses };
}

/** Cached merged geometry is shared across instances; call to free GPU memory (e.g. on page leave). */
export function clearMergeCache() { for (const b of bakeCache.values()) { b.classes.forEach((c) => c.geo.dispose()); b.outline?.dispose(); } bakeCache.clear(); }
