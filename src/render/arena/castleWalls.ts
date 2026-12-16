// Substantial crenellated castle walls for the generated arena: varied wall sections, corner towers with
import { renderSettings } from '../renderSettings';
// shingle roofs, gate towers at the river, lantern pillars, garlands with fairy lights and wreaths.
// Everything sits outside the playfield (inner wall face at |x| = HALF_W + 0.1, |z| = HALF_H + 0.1).
import * as THREE from 'three';
import { StaticBatcher, rbox, mat, cyl, sphere, snowPillow } from '../batcher';
import type { Mats } from '../materials';
import { mulberry32 } from '../textures';
import { HALF_W, HALF_H } from '../coords';
import { RIVER } from './river';
import { garland } from './structures';
import type { GlowSpot } from './props';

const SNOW = 0xf6f9ff;
const T = 1.3; // wall thickness

let castleStone: THREE.MeshStandardMaterial | null = null;
export function castleStoneMaterial(): THREE.MeshStandardMaterial {
  if (castleStone) return castleStone;
  const tl = new THREE.TextureLoader();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, normalScale: new THREE.Vector2(1.2, 1.2) });
  const a = tl.load('/tex/wall_albedo.webp', () => { m.needsUpdate = true; });
  a.colorSpace = THREE.SRGBColorSpace; a.wrapS = a.wrapT = THREE.RepeatWrapping; a.anisotropy = renderSettings.anisotropy;
  const n = tl.load('/tex/wall_normal.webp', () => { m.needsUpdate = true; });
  n.wrapS = n.wrapT = THREE.RepeatWrapping; n.anisotropy = renderSettings.anisotropy;
  m.map = a; m.normalMap = n;
  castleStone = m;
  return m;
}

interface Run { x0: number; z0: number; x1: number; z1: number; inward: [number, number] }

/** One straight wall run between two towers: sections of varied height, merlons on the outer parapet. */
function wallRun(b: StaticBatcher, M: Mats, S: THREE.Material, w: Run, seed: number, garlandPts: THREE.Vector3[][], glowsOut: GlowSpot[]) {
  const r = mulberry32(seed);
  const dx = w.x1 - w.x0, dz = w.z1 - w.z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.3) return;
  const ry = Math.atan2(-dz, dx);
  const ux = dx / len, uz = dz / len; // along the run
  const [ix, iz] = w.inward;
  const nSec = Math.max(1, Math.round(len / 3.4));
  const secLen = len / nSec;
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k < nSec; k++) {
    const t0 = k * secLen, tc = t0 + secLen / 2;
    const cx = w.x0 + ux * tc, cz = w.z0 + uz * tc;
    const h = 1.3 + [0, 0.22, 0.1, 0.3, 0.05][Math.floor(r() * 5)];
    const col = [0xd9cfc4, 0xcfc6be, 0xe0d6c9, 0xc8c2bf, 0xd4ccc6][Math.floor(r() * 5)];
    // plinth + body
    b.add(rbox(secLen + 0.02, 0.32, T + 0.18, 0.06), mat(cx, 0.16, cz, 0, ry, 0), S, { color: 0xb9bac6, worldUV: 0.6 });
    b.add(rbox(secLen - 0.02, h, T, 0.07), mat(cx, h / 2, cz, 0, ry, 0), S, { color: col, worldUV: 0.6 });
    // walkway snow on the inner half, string course on the outer face
    b.add(snowPillow(secLen, 0.22, T * 0.6, cx * 3.1 + cz), mat(cx + ix * T * 0.2, h + 0.08, cz + iz * T * 0.2, 0, ry, 0), M.snow, { color: SNOW, castShadow: false });
    b.add(rbox(secLen + 0.04, 0.1, T + 0.1, 0.03), mat(cx, h - 0.05, cz, 0, ry, 0), S, { color: 0xc7c8d3, worldUV: 0.6 });
    // merlons on the outer parapet
    const mN = Math.max(2, Math.round(secLen / 0.85));
    for (let m = 0; m < mN; m++) {
      const tm = t0 + (m + 0.5) * secLen / mN;
      const mx = w.x0 + ux * tm - ix * T * 0.3, mz = w.z0 + uz * tm - iz * T * 0.3;
      const mh = 0.48 + r() * 0.06;
      b.add(rbox(secLen / mN * 0.58, mh, T * 0.42, 0.06), mat(mx, h + mh / 2, mz, 0, ry, 0), S, { color: col, worldUV: 0.6 });
      b.add(snowPillow(secLen / mN * 0.7, 0.18, T * 0.52, mx * 2.3 + mz), mat(mx, h + mh + 0.05, mz, 0, ry, 0), M.snow, { color: SNOW, castShadow: false });
    }
    pts.push(new THREE.Vector3(w.x0 + ux * t0 + ix * (T / 2 + 0.05), h - 0.25, w.z0 + uz * t0 + iz * (T / 2 + 0.05)));
    if (k > 0) {
      const lx = w.x0 + ux * t0 + ix * (T / 2 + 0.16), lz = w.z0 + uz * t0 + iz * (T / 2 + 0.16), ly = h * 0.72;
      b.add(rbox(0.2, 0.26, 0.2, 0.04), mat(lx, ly, lz), M.glowWarm, { castShadow: false });
      b.add(cyl(0.001, 0.17, 0.14, 4), mat(lx, ly + 0.2, lz, 0, Math.PI / 4, 0), M.paint, { color: 0x2a2c38, castShadow: false });
      glowsOut.push({ pos: new THREE.Vector3(lx, ly, lz), size: 1.35, pool: 1.6 });
    }
  }
  pts.push(new THREE.Vector3(w.x1 + ix * (T / 2 + 0.05), 1.3, w.z1 + iz * (T / 2 + 0.05)));
  garlandPts.push(pts);
}

/** Square corner/gate tower with crenellated top and (optionally) a snowy shingle roof. */
function tower(b: StaticBatcher, M: Mats, S: THREE.Material, x: number, z: number, size: number, h: number, roof: boolean, inward: [number, number], glows: GlowSpot[]) {
  b.add(rbox(size + 0.25, 0.4, size + 0.25, 0.06), mat(x, 0.2, z), S, { color: 0xb5b6c3, worldUV: 0.6 });
  b.add(rbox(size, h, size, 0.08), mat(x, h / 2, z), S, { color: 0xd6cdc4, worldUV: 0.6 });
  b.add(rbox(size + 0.22, 0.22, size + 0.22, 0.05), mat(x, h + 0.05, z), S, { color: 0xc9cad6, worldUV: 0.6 });
  // crenellations around the top
  const n = 3;
  for (let i = 0; i < n; i++) for (const [sx, sz, rot] of [[1, 0, Math.PI / 2], [-1, 0, Math.PI / 2], [0, 1, 0], [0, -1, 0]] as [number, number, number][]) {
    const o = (i - (n - 1) / 2) * (size / n);
    const px = x + sx * (size / 2) + (sz ? o : 0), pz = z + sz * (size / 2) + (sx ? o : 0);
    b.add(rbox(size / n * 0.55, 0.5, 0.34, 0.05), mat(px, h + 0.41, pz, 0, rot, 0), S, { color: 0xd6cdc4, worldUV: 0.6 });
    b.add(snowPillow(size / n * 0.68, 0.16, 0.44, px * 2 + pz), mat(px, h + 0.72, pz, 0, rot, 0), M.snow, { color: SNOW, castShadow: false });
  }
  b.add(snowPillow(size - 0.2, 0.2, size - 0.2, x + z * 1.3), mat(x, h + 0.22, z), M.snow, { color: SNOW, castShadow: false });
  if (roof) {
    const rh = size * 0.95;
    b.add(cyl(0.02, size * 0.78, rh, 4), mat(x, h + 0.25 + rh / 2, z, 0, Math.PI / 4, 0), M.roof, { color: 0xffffff });
    b.add(cyl(0.02, size * 0.5, rh * 0.62, 4), mat(x, h + 0.27 + rh * 0.69, z, 0, Math.PI / 4, 0), M.snow, { color: SNOW, castShadow: false });
    b.add(sphere(0.12, 10, 8), mat(x, h + 0.3 + rh, z), M.gold, { color: 0xffd04a });
  } else {
    // brazier lantern on the open top
    const lp = new THREE.Vector3(x, h + 0.62, z);
    b.add(cyl(0.22, 0.16, 0.2, 10), mat(lp.x, lp.y - 0.25, lp.z), M.paint, { color: 0x2a2c38 });
    b.add(rbox(0.3, 0.36, 0.3, 0.05), mat(lp.x, lp.y, lp.z), M.glowWarm, { castShadow: false });
    b.add(cyl(0.001, 0.26, 0.24, 4), mat(lp.x, lp.y + 0.3, lp.z, 0, Math.PI / 4, 0), M.paint, { color: 0x2a2c38 });
    glows.push({ pos: lp, size: 1.7, pool: 2.6 });
  }
  // window slit facing the arena, warm-lit
  const [ix, iz] = inward;
  const wx = x + ix * (size / 2 + 0.01), wz = z + iz * (size / 2 + 0.01);
  const wry = ix ? Math.PI / 2 : 0;
  b.add(rbox(0.28, 0.55, 0.06, 0.03), mat(wx, h * 0.62, wz, 0, wry, 0), M.glowWindow, { castShadow: false });
  glows.push({ pos: new THREE.Vector3(wx + ix * 0.2, h * 0.62, wz + iz * 0.2), size: 0.9, pool: 0 });
  // wreath on the inner face
  const wy = h * 0.32;
  b.add(new THREE.TorusGeometry(0.3, 0.1, 8, 18), mat(wx + ix * 0.06, wy, wz + iz * 0.06, 0, wry, 0), M.foliage, { color: 0x2c7a44, castShadow: false });
  b.add(sphere(0.1, 8, 6), mat(wx + ix * 0.12, wy - 0.26, wz + iz * 0.12, 0, 0, 0, 1.5, 0.8, 0.6), M.cloth, { color: 0xc4241f, castShadow: false });
}

export function buildCastleWalls(b: StaticBatcher, M: Mats, glows: GlowSpot[]) {
  const S = castleStoneMaterial();
  const X = HALF_W + 0.1 + T / 2, Z = HALF_H + 0.1 + T / 2;
  const C = 1.25; // corner tower half-size
  const gz0 = RIVER.z0 - 0.45, gz1 = RIVER.z1 + 0.45; // river gap in the side walls
  const G = 0.85; // gate tower half-size
  const runs: Run[] = [
    { x0: -X + C, z0: -Z, x1: X - C, z1: -Z, inward: [0, 1] },
    { x0: -X + C, z0: Z, x1: X - C, z1: Z, inward: [0, -1] },
  ];
  for (const sx of [-1, 1]) {
    const inw: [number, number] = [-sx, 0];
    runs.push({ x0: sx * X, z0: -Z + C, x1: sx * X, z1: gz0 - G * 2, inward: inw });
    runs.push({ x0: sx * X, z0: gz1 + G * 2, x1: sx * X, z1: Z - C, inward: inw });
  }
  const gl: THREE.Vector3[][] = [];
  runs.forEach((w, i) => wallRun(b, M, S, w, 101 + i * 7, gl, glows));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tower(b, M, S, sx * X, sz * Z, C * 2, 3.0, true, [-sx, 0], glows);
  for (const sx of [-1, 1]) for (const gz of [gz0 - G, gz1 + G]) tower(b, M, S, sx * X, gz, G * 2, 2.3, false, [-sx, 0], glows);
  // garlands + fairy lights along the inner face of every run
  gl.forEach((pts, j) => { for (let i = 0; i < pts.length - 1; i++) garland(b, M, pts[i], pts[i + 1], 0.32, 500 + j * 37 + i, 1.7); });
}
