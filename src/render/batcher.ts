// Static geometry batcher: collects transformed geometries per material and merges
// them into one mesh per material (few draw calls for the whole arena dressing).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export interface BatchItemOpts {
  color?: THREE.ColorRepresentation;
  /** Replace uv with world-space box-projected UVs at this scale (tiles per unit). */
  worldUV?: number;
  castShadow?: boolean;
}

interface Bucket { geos: THREE.BufferGeometry[]; cast: boolean }

export class StaticBatcher {
  private buckets = new Map<THREE.Material, { cast: Bucket; nocast: Bucket }>();
  private tmpN = new THREE.Vector3();

  add(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, mat: THREE.Material, o: BatchItemOpts = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(matrix);
    const n = g.attributes.position.count;
    const c = new THREE.Color(o.color ?? 0xffffff);
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    if (o.worldUV) {
      const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv;
      const s = o.worldUV;
      for (let i = 0; i < n; i++) {
        this.tmpN.set(nr.getX(i), nr.getY(i), nr.getZ(i));
        const ax = Math.abs(this.tmpN.x), ay = Math.abs(this.tmpN.y), az = Math.abs(this.tmpN.z);
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (ay >= ax && ay >= az) uv.setXY(i, x * s, z * s);
        else if (ax >= az) uv.setXY(i, z * s, y * s);
        else uv.setXY(i, x * s, y * s);
      }
    }
    let b = this.buckets.get(mat);
    if (!b) { b = { cast: { geos: [], cast: true }, nocast: { geos: [], cast: false } }; this.buckets.set(mat, b); }
    (o.castShadow === false ? b.nocast : b.cast).geos.push(g);
    if (g !== geo && geo !== g) { /* source geometry kept by caller (often shared) */ }
  }

  build(parent: THREE.Object3D) {
    for (const [mat, b] of this.buckets) {
      for (const bucket of [b.cast, b.nocast]) {
        if (!bucket.geos.length) continue;
        const merged = mergeGeometries(bucket.geos, false);
        bucket.geos.forEach((g) => g.dispose());
        if (!merged) continue;
        merged.computeBoundingSphere();
        const m = new THREE.Mesh(merged, mat);
        m.castShadow = bucket.cast;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        parent.add(m);
      }
    }
    this.buckets.clear();
  }
}

// ---- shared geometry helpers (cached) ----
const gcache = new Map<string, THREE.BufferGeometry>();
export function rbox(w: number, h: number, d: number, r = 0.08, seg = 2): THREE.BufferGeometry {
  // Perf (Dec 16 breakdown: snow batch alone was 261k tris): bevel subdivisions are invisible on small pieces at
  // gameplay distance, so pieces whose smaller extent is under 0.6 units use a single bevel step (108 vs 300-588 tris).
  if (Math.min(w, h, d) < 0.6 && Math.max(w, h, d) < 2.5) seg = 1;
  const k = `rb${w},${h},${d},${r},${seg}`;
  if (!gcache.has(k)) gcache.set(k, new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)));
  return gcache.get(k)!;
}
export function cyl(rt: number, rb: number, h: number, seg = 16): THREE.BufferGeometry {
  const k = `cy${rt},${rb},${h},${seg}`;
  if (!gcache.has(k)) gcache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return gcache.get(k)!;
}
export function sphere(r: number, ws = 16, hs = 12): THREE.BufferGeometry {
  const k = `sp${r},${ws},${hs}`;
  if (!gcache.has(k)) gcache.set(k, new THREE.SphereGeometry(r, ws, hs));
  return gcache.get(k)!;
}
export function lathe(key: string, pts: [number, number][], seg = 18): THREE.BufferGeometry {
  if (!gcache.has(key)) gcache.set(key, new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg));
  return gcache.get(key)!;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
/** Compose a matrix from position, euler rotation (x,y,z) and scale. */
export function mat(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}
/** parent * child */
export function mul(a: THREE.Matrix4, b: THREE.Matrix4) { return _m.multiplyMatrices(a, b).clone(); }

/**
 * A soft snow pillow (replaces boxy rbox snow strips): a grid over w×d whose height falls off smoothly toward the
 * edges, with low-frequency deterministic noise so drifts look piled rather than extruded, a slight overhang lip and
 * no hard corners. Origin at the bottom centre like rbox's centre-height convention: y in [-h/2, h/2 + noise].
 * ~ (nx+1)(nz+1) verts; nx scales with length so long strips don't facet. Same seed -> same shape.
 */
export function snowPillow(w: number, h: number, d: number, seed = 1): THREE.BufferGeometry {
  const nx = Math.max(4, Math.min(28, Math.round(w / 0.28))), nz = Math.max(3, Math.min(10, Math.round(d / 0.22)));
  const pos: number[] = [], idx: number[] = [];
  const n1 = (x: number, z: number) => Math.sin(x * 2.1 + seed * 1.7) * Math.cos(z * 2.7 + seed * 0.9) * 0.5 + Math.sin(x * 4.3 - z * 3.1 + seed * 3.3) * 0.25;
  const ss = (t: number) => t * t * (3 - 2 * t);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / nz;
    const ex = Math.min(u, 1 - u) * 2, ez = Math.min(v, 1 - v) * 2; // 0 at edge, 1 at centre
    const fall = ss(Math.min(1, ex * Math.max(1.6, w / d * 0.9))) * ss(Math.min(1, ez * 1.4));
    const x = (u - 0.5) * w * (1 + 0.04 * (1 - ez)), z = (v - 0.5) * d * (1 + 0.06 * (1 - ez)); // slight overhang lip
    const y = -h / 2 + h * (0.12 + 0.88 * fall) * (0.82 + 0.3 * n1(x, z));
    pos.push(x, y, z);
  }
  const row = nx + 1;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * row + i, b = a + 1, c = a + row, e = c + 1;
    idx.push(a, c, b, b, c, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}
