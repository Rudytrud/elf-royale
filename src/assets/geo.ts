// Sculpting helpers for code-built character parts. Everything here produces
// smooth-shaded, bevelled / lathed / displaced geometry so that attachments
// never read as raw boxes or cylinders. All geometry is cached by key so the
// same part is shared between every instance of a look.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const geoCache = new Map<string, THREE.BufferGeometry>();
/** Geometry detail factor: 1 = full (portraits/creator), 0.5 = battle LOD. Set by the factory around each build. */
let DETAIL = 1;
export function setDetail(d: number) { DETAIL = d; }
export function getDetail() { return DETAIL; }
/** Scale a segment count by the current detail factor. */
export const L = (n: number, min = 3) => Math.max(min, Math.round(n * DETAIL));
export const sph = (r: number, ws = 32, hs = 16, ...rest: number[]) => new THREE.SphereGeometry(r, L(ws, 6), L(hs, 4), ...rest);
export const tor = (R: number, r: number, rs = 12, ts = 48, arc?: number) => new THREE.TorusGeometry(R, r, L(rs, 4), L(ts, 8), arc);
export const ico = (r: number, detail = 0) => new THREE.IcosahedronGeometry(r, DETAIL < 1 ? Math.max(0, Math.round(detail * DETAIL + 0.49) - (detail >= 4 ? 1 : 0)) : detail);
export const cone = (r: number, h: number, rs = 8, hs = 1) => new THREE.ConeGeometry(r, h, L(rs, 4), hs);
/** Cache a geometry builder result by key + detail (geometry is shared, never disposed per instance). */
export function cached(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  key = key + '|d' + DETAIL;
  let g = geoCache.get(key);
  if (!g) { g = build(); g.computeBoundingSphere(); geoCache.set(key, g); }
  return g;
}

// ---------- deterministic value noise (for organic irregularity) ----------
function hash3(x: number, y: number, z: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144665) | 0;
  h = (h ^ (h >>> 13)) * 1274126177; h = h ^ (h >>> 16);
  return ((h >>> 0) % 100000) / 100000;
}
function smooth(t: number) { return t * t * (3 - 2 * t); }
export function noise3(x: number, y: number, z: number, seed = 1): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
  let v = 0;
  for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++) {
    const w = (dx ? xf : 1 - xf) * (dy ? yf : 1 - yf) * (dz ? zf : 1 - zf);
    v += w * hash3(xi + dx, yi + dy, zi + dz, seed);
  }
  return v * 2 - 1;
}
export function fbm(x: number, y: number, z: number, seed = 1, oct = 3): number {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f, seed + i * 17); a *= 0.5; f *= 2.03; }
  return s;
}

/** Displace vertices along their normals with fbm noise (welds first so no cracks). */
export function displace(g: THREE.BufferGeometry, amp: number, freq: number, seed = 1, oct = 3): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  let m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  const p = m.attributes.position as THREE.BufferAttribute, n = m.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = fbm(x * freq, y * freq, z * freq, seed, oct) * amp;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  m.computeVertexNormals();
  return m;
}

/** Smooth-shaded sphere-ish blob with per-axis scale. */
export function blob(r: number, sx = 1, sy = 1, sz = 1, seg = 28): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, L(seg, 8), L(Math.round(seg * 0.75), 6));
  g.scale(sx, sy, sz);
  return g;
}

/** Lathe from a list of [radius, y] points, smooth normals. */
export function lathe(pts: [number, number][], seg = 32): THREE.BufferGeometry {
  // LatheGeometry faces outward when the profile runs bottom → top; normalise authoring order.
  const P = pts[0][1] > pts[pts.length - 1][1] ? [...pts].reverse() : pts;
  const g = new THREE.LatheGeometry(P.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), L(seg, 6));
  g.computeVertexNormals();
  return g;
}

/** Smooth a profile: Catmull-Rom resample of [r,y] control points. */
export function smoothProfile(pts: [number, number][], n = 24): [number, number][] {
  n = L(n, 6);
  const c = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y)));
  return c.getPoints(n).map((v) => [v.x, v.y] as [number, number]);
}

/** Tube along a curve whose radius follows radius(t), closed with rounded caps. */
export function taperedTube(points: THREE.Vector3[], radius: (t: number) => number, tubular = 24, radial = 10, cap = true): THREE.BufferGeometry {
  tubular = L(tubular, 3); radial = L(radial, 5);
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos: number[] = [], idx: number[] = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular; curve.getPointAt(t, P); const r = radius(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      N.copy(frames.normals[i]).multiplyScalar(-Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a)); // same handedness as THREE.TubeGeometry (outward winding)
      pos.push(P.x + N.x * r, P.y + N.y * r, P.z + N.z * r);
    }
  }
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = (i + 1) * (radial + 1) + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (cap) {
    for (const end of [0, 1]) {
      curve.getPointAt(end, P); const ci = pos.length / 3; pos.push(P.x, P.y, P.z);
      const row = end ? tubular * (radial + 1) : 0;
      for (let j = 0; j < radial; j++) end ? idx.push(row + j, row + j + 1, ci) : idx.push(row + j + 1, row + j, ci);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = mergeVertices(g, 1e-5); m.computeVertexNormals();
  return m;
}

export function rbox(w: number, h: number, d: number, r: number, seg = 3): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, L(seg, 1), Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
}

/** Torus helper (rounded ring), e.g. fur trims, bands, rims. */
export function ring(R: number, r: number, radialSeg = 12, tubeSeg = 40, arc = Math.PI * 2): THREE.BufferGeometry {
  return tor(R, r, radialSeg, tubeSeg, arc);
}

/** Fluffy fur ring: torus displaced by noise so it reads as soft fur. */
export function furRing(R: number, r: number, seed = 3, sx = 1, sz = 1): THREE.BufferGeometry {
  const g = tor(R, r, 14, 56);
  g.rotateX(Math.PI / 2); g.scale(sx, 1, sz);
  return displace(g, r * 0.35, 6 / Math.max(r, 0.02) * 0.06, seed, 3);
}

/** Extrude a 2D shape with bevel (smooth-looking flat parts: emblems, leaves, plates). */
export function extrudeShape(shape: THREE.Shape, depth: number, bevel: number, curveSeg = 8): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: L(3, 1), curveSegments: L(curveSeg, 3) });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** Six-armed snowflake emblem shape. */
export function snowflakeShape(R: number, w: number): THREE.Shape[] {
  const shapes: THREE.Shape[] = [];
  const arm = (ang: number) => {
    const s = new THREE.Shape(); const c = Math.cos(ang), sn = Math.sin(ang);
    const P = (x: number, y: number) => new THREE.Vector2(x * c - y * sn, x * sn + y * c);
    const pts = [P(0, -w / 2), P(R, -w / 2), P(R + w * 0.6, 0), P(R, w / 2), P(0, w / 2)];
    s.setFromPoints(pts); shapes.push(s);
    // side barbs
    for (const k of [0.55, 0.8]) for (const side of [-1, 1]) {
      const b = new THREE.Shape(); const L = R * 0.32 * (k === 0.55 ? 1 : 0.7), bx = R * k;
      const q = [P(bx, 0), P(bx + L * 0.7, side * L * 0.75), P(bx + L * 0.7 + w * 0.5 * 0.7, side * (L * 0.75 - w * 0.5)), P(bx + w * 0.6, 0)];
      b.setFromPoints(q); shapes.push(b);
    }
  };
  for (let i = 0; i < 6; i++) arm((i / 6) * Math.PI * 2 + Math.PI / 2);
  const hub = new THREE.Shape(); hub.absarc(0, 0, w * 1.1, 0, Math.PI * 2, false); shapes.push(hub);
  return shapes;
}

/** Heater-shield outline (flat top, pointed bottom) */
export function heaterShape(w: number, h: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, h * 0.42);
  s.quadraticCurveTo(0, h * 0.55, w / 2, h * 0.42);
  s.bezierCurveTo(w / 2, -h * 0.05, w * 0.32, -h * 0.35, 0, -h * 0.5);
  s.bezierCurveTo(-w * 0.32, -h * 0.35, -w / 2, -h * 0.05, -w / 2, h * 0.42);
  return s;
}

/** Holly leaf shape (spiky ellipse). */
export function hollyShape(L: number, W: number): THREE.Shape {
  const s = new THREE.Shape(); const n = 4;
  s.moveTo(0, 0);
  for (let i = 1; i <= n; i++) { const t = i / n; const x = t * L; const y = Math.sin(t * Math.PI) * W * 0.5; s.quadraticCurveTo(x - L / n * 0.5, y * 0.55, x, i === n ? 0 : y); }
  for (let i = n - 1; i >= 0; i--) { const t = i / n; const x = t * L; const y = -Math.sin(t * Math.PI) * W * 0.5; s.quadraticCurveTo(x + L / n * 0.5, -Math.abs(Math.sin((t + 0.5 / n) * Math.PI) * W * 0.28), x, i === 0 ? 0 : y); }
  return s;
}

export function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = geos.map((g) => { const c = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k); if (!c.attributes.normal) c.computeVertexNormals(); return c; });
  return mergeGeometries(clean, false)!;
}

export function xf(g: THREE.BufferGeometry, o: { p?: [number, number, number]; r?: [number, number, number]; s?: number | [number, number, number] }): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? [0, 0, 0])));
  const s = typeof o.s === 'number' ? new THREE.Vector3(o.s, o.s, o.s) : new THREE.Vector3(...(o.s ?? [1, 1, 1]));
  m.compose(new THREE.Vector3(...(o.p ?? [0, 0, 0])), q, s);
  return g.applyMatrix4(m);
}
