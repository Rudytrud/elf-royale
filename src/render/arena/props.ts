// Sculpted, code-built set dressing. Every prop is assembled from bevelled/lathed
// pieces and merged into the static batcher (no raw boxes).
import * as THREE from 'three';
import { StaticBatcher, rbox, cyl, sphere, lathe, mat, mul } from '../batcher';
import type { Mats } from '../materials';
import { mulberry32 } from '../textures';

export interface GlowSpot { pos: THREE.Vector3; size: number; color?: number; pool?: number }

const GREEN_DARK = 0x1f5a3a, GREEN = 0x2e7a45, SNOW = 0xf6f9ff, BARK = 0x5a3a22, IRON = 0x2a2c38;

let starGeo: THREE.BufferGeometry | null = null;
function star(): THREE.BufferGeometry {
  if (starGeo) return starGeo;
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.42 : 1, a = Math.PI / 2 + (i / 10) * Math.PI * 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  starGeo = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2 });
  starGeo.translate(0, 0, -0.125);
  return starGeo;
}

/** Snow-laden pine: layered drooping branch tiers (jagged 7-point silhouette) with snow resting on top. */
export function pine(b: StaticBatcher, M: Mats, x: number, z: number, s = 1, seed = 1, y0 = 0, shadow = false) {
  const r = mulberry32(seed);
  const base = mat(x, y0, z, 0, r() * 6.28, 0, s);
  b.add(cyl(0.12, 0.2, 0.8, 7), mul(base, mat(0, 0.4, 0)), M.wood, { color: 0x6e4a2e, castShadow: shadow });
  const variant = seed % 3; // 0 slim, 1 standard, 2 bushy
  const tiers = [7, 6, 5][variant];
  const wide = [0.85, 1.0, 1.2][variant];
  const greens = [[0x173f2a, 0x1b4a31, 0x1f5537, 0x23603d, 0x286a43, 0x2d7448, 0x317c4d], [0x1a4630, 0x1e5136, 0x225c3c, 0x276842, 0x2c7248, 0x307a4c, 0x33804f], [0x143826, 0x18422c, 0x1c4c32, 0x205838, 0x24623e, 0x286a42, 0x2c7046]][variant];
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const rad = 1.25 * wide * (1 - t * 0.78) * (0.92 + r() * 0.16), h = 0.95 - t * 0.3, y = 0.5 + i * (2.7 / tiers);
    // drooping profile: rises to the trunk, tips curl down below the attachment height
    const g = lathe(`pt${i}`, [[0.001, h], [rad * 0.3, h * 0.62], [rad * 0.72, h * 0.2], [rad, -0.12], [rad * 0.86, -0.2], [rad * 0.4, -0.02], [0.001, 0.02]], 7);
    const rot = mat(0, y, 0, (r() - 0.5) * 0.06, i * 0.45 + r(), (r() - 0.5) * 0.06);
    b.add(g, mul(base, rot), M.foliage, { color: greens[i], castShadow: shadow });
    const sg = lathe(`ps${i}`, [[0.001, h + 0.03], [rad * 0.28, h * 0.66 + 0.04], [rad * 0.62, h * 0.3 + 0.02], [rad * 0.7, h * 0.18], [rad * 0.45, h * 0.3], [0.001, h * 0.5]], 7);
    b.add(sg, mul(base, rot), M.snow, { color: SNOW, castShadow: false });
  }
}

/** Decorated Christmas tree: ornaments, tinsel lights, gold star. Returns glow spots. */
export function xmasTree(b: StaticBatcher, M: Mats, x: number, z: number, s = 1, seed = 3): GlowSpot[] {
  const r = mulberry32(seed);
  const base = mat(x, 0, z, 0, r() * 6.28, 0, s);
  b.add(cyl(0.14, 0.2, 0.6, 8), mul(base, mat(0, 0.3, 0)), M.wood, { color: 0x8a6040 });
  b.add(cyl(0.38, 0.3, 0.35, 12), mul(base, mat(0, 0.18, 0)), M.paint, { color: 0xb8262a });
  const tiers = 4, glows: GlowSpot[] = [];
  const ornCols = [0xd7262e, 0xf2c34a, 0x2a6fd6, 0xe8e8f2, 0xd7262e];
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, rad = 1.0 * (1 - t * 0.6), h = 1.0 - t * 0.15, y = 0.45 + i * 0.58;
    const g = lathe(`xtier${i}`, [[0.001, h], [rad * 0.4, h * 0.6], [rad * 0.9, h * 0.15], [rad, 0], [rad * 0.55, -0.06], [0.001, -0.06]], 12);
    b.add(g, mul(base, mat(0, y, 0, 0, i)), M.foliage, { color: 0x2f8a4c });
    const sg = lathe(`xsnow${i}`, [[0.001, h * 0.96], [rad * 0.3, h * 0.66], [rad * 0.55, h * 0.45], [0.001, h * 0.5]], 12);
    b.add(sg, mul(base, mat(0, y + 0.04, 0)), M.snow, { color: SNOW, castShadow: false });
    const n = 5 - i;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i, rr = rad * 0.88;
      b.add(sphere(0.09, 10, 8), mul(base, mat(Math.cos(a) * rr, y + 0.12, Math.sin(a) * rr)), M.shiny, { color: ornCols[(k + i) % ornCols.length], castShadow: false });
      const a2 = a + Math.PI / n;
      b.add(sphere(0.045, 6, 5), mul(base, mat(Math.cos(a2) * rad * 0.7, y + 0.32, Math.sin(a2) * rad * 0.7)), M.fairy, { color: [0xffd27a, 0xff7a6a, 0x9fe0ff, 0xfff1b0][(k + i) % 4], castShadow: false });
    }
  }
  const top = mul(base, mat(0, 0.45 + tiers * 0.58 + 0.25, 0, 0, 0, 0, 0.26));
  b.add(star(), top, M.gold, { color: 0xffd04a });
  const p = new THREE.Vector3().setFromMatrixPosition(top);
  glows.push({ pos: p, size: 1.4 * s, color: 0xffd36a });
  return glows;
}

/** Wrapped present with ribbon and bow. */
export function present(b: StaticBatcher, M: Mats, x: number, z: number, w: number, h: number, color: number, ribbon: number, ry = 0) {
  const base = mat(x, 0, z, 0, ry, 0);
  b.add(rbox(w, h, w, 0.05), mul(base, mat(0, h / 2, 0)), M.paint, { color });
  b.add(rbox(w * 0.2, h + 0.02, w + 0.02, 0.02), mul(base, mat(0, h / 2, 0)), M.shiny, { color: ribbon, castShadow: false });
  b.add(rbox(w + 0.02, h + 0.02, w * 0.2, 0.02), mul(base, mat(0, h / 2, 0)), M.shiny, { color: ribbon, castShadow: false });
  const t = torus(w * 0.16, w * 0.05);
  b.add(t, mul(base, mat(-w * 0.12, h + w * 0.08, 0, 0, 0.3, 0.6)), M.shiny, { color: ribbon });
  b.add(t, mul(base, mat(w * 0.12, h + w * 0.08, 0, 0, -0.3, -0.6)), M.shiny, { color: ribbon });
  // snow dusting
  b.add(rbox(w * 0.9, 0.05, w * 0.9, 0.025), mul(base, mat(w * 0.03, h + 0.02, -w * 0.05)), M.snow, { color: SNOW, castShadow: false });
}
const torusCache = new Map<string, THREE.BufferGeometry>();
function torus(r: number, t: number) {
  const k = `${r},${t}`;
  if (!torusCache.has(k)) torusCache.set(k, new THREE.TorusGeometry(r, t, 6, 14));
  return torusCache.get(k)!;
}

export function presentPile(b: StaticBatcher, M: Mats, x: number, z: number, seed = 1) {
  const r = mulberry32(seed);
  const combos: [number, number][] = [[0xc4241f, 0xf2c94a], [0x2a9d3f, 0xd23a33], [0x2a5fc4, 0xf6f6ff], [0xf2c94a, 0xc4241f], [0x8f3ab8, 0xf2c94a]];
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const [c, rb] = combos[Math.floor(r() * combos.length)];
    const w = 0.35 + r() * 0.3, h = 0.3 + r() * 0.3;
    present(b, M, x + (r() - 0.5) * 0.9, z + (r() - 0.5) * 0.9, w, h, c, rb, r() * 3);
  }
}

let caneGeo: THREE.BufferGeometry | null = null;
export function candyCane(b: StaticBatcher, candy: THREE.Material, x: number, z: number, s = 1, ry = 0) {
  if (!caneGeo) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector3(0, i * 0.17, 0));
    for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI; pts.push(new THREE.Vector3(0.28 - Math.cos(a) * 0.28, 1.7 + Math.sin(a) * 0.28, 0)); }
    caneGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.085, 10, false);
  }
  b.add(caneGeo, mat(x, 0, z, 0, ry, 0, s), candy);
}

/** Iron lantern post with a warm glass lantern. Returns the glow spot. */
export function lanternPost(b: StaticBatcher, M: Mats, x: number, z: number, h = 2.0, s = 1): GlowSpot {
  const base = mat(x, 0, z, 0, 0, 0, s);
  b.add(cyl(0.22, 0.28, 0.22, 10), mul(base, mat(0, 0.11, 0)), M.stoneSmooth, { color: 0x9aa0b2 });
  b.add(cyl(0.06, 0.08, h, 8), mul(base, mat(0, h / 2, 0)), M.paint, { color: IRON });
  b.add(cyl(0.12, 0.06, 0.12, 8), mul(base, mat(0, h, 0)), M.paint, { color: IRON });
  // lantern body
  b.add(rbox(0.32, 0.4, 0.32, 0.05), mul(base, mat(0, h + 0.27, 0)), M.glowWarm, { color: 0xffffff, castShadow: false });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(rbox(0.05, 0.44, 0.05, 0.015), mul(base, mat(dx * 0.17, h + 0.27, dz * 0.17)), M.paint, { color: IRON, castShadow: false });
  b.add(lathe('lanterncap', [[0.001, 0.32], [0.07, 0.28], [0.26, 0.04], [0.27, 0], [0.001, 0]], 4), mul(base, mat(0, h + 0.48, 0, 0, Math.PI / 4)), M.paint, { color: IRON });
  b.add(sphere(0.06, 8, 6), mul(base, mat(0, h + 0.82, 0)), M.gold, { color: 0xe0a93b, castShadow: false });
  b.add(lathe('lanternsnow', [[0.001, 0.2], [0.14, 0.14], [0.24, 0.02], [0.001, 0.02]], 8), mul(base, mat(0, h + 0.52, 0)), M.snow, { color: SNOW, castShadow: false });
  return { pos: new THREE.Vector3(x, (h + 0.27) * s, z), size: 1.6 * s, pool: 2.6 * s };
}

/** Snowman decoration. */
export function snowman(b: StaticBatcher, M: Mats, x: number, z: number, s = 1, ry = 0) {
  const base = mat(x, 0, z, 0, ry, 0, s);
  b.add(sphere(0.6, 20, 14), mul(base, mat(0, 0.5, 0, 0, 0, 0, 1, 0.9, 1)), M.snow, { color: SNOW });
  b.add(sphere(0.44, 20, 14), mul(base, mat(0, 1.2, 0)), M.snow, { color: SNOW });
  b.add(sphere(0.32, 20, 14), mul(base, mat(0, 1.75, 0)), M.snow, { color: SNOW });
  b.add(torus(0.3, 0.09), mul(base, mat(0, 1.5, 0, Math.PI / 2)), M.cloth, { color: 0xc4241f });
  b.add(rbox(0.16, 0.42, 0.06, 0.03), mul(base, mat(0.18, 1.3, 0.32, 0.2, 0, 0.2)), M.cloth, { color: 0xc4241f });
  b.add(cyl(0.001, 0.06, 0.3, 8), mul(base, mat(0, 1.76, 0.42, Math.PI / 2)), M.paint, { color: 0xf07a1a });
  for (const dx of [-0.11, 0.11]) b.add(sphere(0.04, 8, 6), mul(base, mat(dx, 1.86, 0.28)), M.dark, { color: 0x14151c });
  for (let i = 0; i < 3; i++) b.add(sphere(0.045, 8, 6), mul(base, mat(0, 1.0 + i * 0.17, 0.42 - Math.abs(i - 1) * 0.02)), M.dark, { color: 0x14151c });
  b.add(cyl(0.34, 0.34, 0.04, 16), mul(base, mat(0, 2.02, 0)), M.paint, { color: 0x1b1c26 });
  b.add(cyl(0.22, 0.22, 0.36, 16), mul(base, mat(0, 2.22, 0)), M.paint, { color: 0x1b1c26 });
  b.add(cyl(0.225, 0.225, 0.07, 16), mul(base, mat(0, 2.08, 0)), M.paint, { color: 0xc4241f });
  for (const d of [-1, 1]) b.add(cyl(0.025, 0.035, 0.8, 5), mul(base, mat(d * 0.6, 1.4, 0, 0, 0, d * -1.0)), M.wood, { color: 0x6a4228 });
}

/** Log cabin with snowy roof, lit windows, wreath and chimney. */
export function cabin(b: StaticBatcher, M: Mats, x: number, z: number, ry = 0, s = 1, w = 3, d = 2.6): GlowSpot[] {
  const base = mat(x, 0, z, 0, ry, 0, s);
  const h = 1.7;
  b.add(rbox(w + 0.3, 0.4, d + 0.3, 0.1), mul(base, mat(0, 0.2, 0)), M.stone, { color: 0xbfc3d2, worldUV: 0.8 });
  // log walls: stacked round logs
  for (let i = 0; i < 5; i++) {
    const y = 0.5 + i * 0.3;
    b.add(rbox(w, 0.3, 0.3, 0.13, 3), mul(base, mat(0, y, d / 2 - 0.15)), M.wood, { color: 0xc89a6a });
    b.add(rbox(w, 0.3, 0.3, 0.13, 3), mul(base, mat(0, y, -d / 2 + 0.15)), M.wood, { color: 0xc89a6a });
    b.add(rbox(0.3, 0.3, d, 0.13, 3), mul(base, mat(w / 2 - 0.15, y + 0.15, 0)), M.wood, { color: 0xb88a5a });
    b.add(rbox(0.3, 0.3, d, 0.13, 3), mul(base, mat(-w / 2 + 0.15, y + 0.15, 0)), M.wood, { color: 0xb88a5a });
  }
  b.add(rbox(w - 0.4, h - 0.1, d - 0.4, 0.05), mul(base, mat(0, 0.4 + h / 2, 0)), M.wood, { color: 0x9a6c44 });
  // gable fill
  const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, 1.1)]), { depth: d - 0.3, bevelEnabled: false });
  gable.translate(0, 0, -(d - 0.3) / 2);
  b.add(gable, mul(base, mat(0, 0.35 + h, 0)), M.wood, { color: 0xa87a4e });
  // roof slabs (shingles) + snow blanket
  const roofLen = Math.hypot(w / 2, 1.1) + 0.45, ang = Math.atan2(1.1, w / 2);
  for (const sd of [-1, 1]) {
    const m = mul(base, mat(sd * (w / 4 + 0.08), 0.35 + h + 0.6, 0, 0, 0, -sd * ang));
    b.add(rbox(roofLen, 0.16, d + 0.6, 0.06), m, M.roof, { color: 0xffffff });
    b.add(rbox(roofLen * 0.72, 0.2, d + 0.5, 0.1, 3), mul(m, mat(-sd * roofLen * 0.14, 0.15, 0)), M.snow, { color: SNOW });
    // snow overhang lip
  }
  // chimney
  b.add(rbox(0.5, 1.3, 0.5, 0.06), mul(base, mat(w * 0.25, 0.35 + h + 1.0, -d * 0.15)), M.stone, { color: 0xb0a9a6, worldUV: 1.5 });
  b.add(rbox(0.6, 0.18, 0.6, 0.08), mul(base, mat(w * 0.25, 0.35 + h + 1.7, -d * 0.15)), M.snow, { color: SNOW });
  // windows + door (front face +z)
  const glows: GlowSpot[] = [];
  const wins = [-w * 0.28, w * 0.28];
  for (const wx of wins) {
    b.add(rbox(0.62, 0.6, 0.12, 0.04), mul(base, mat(wx, 1.15, d / 2 + 0.02)), M.wood, { color: 0x6a4228 });
    b.add(rbox(0.48, 0.46, 0.1, 0.03), mul(base, mat(wx, 1.15, d / 2 + 0.05)), M.glowWindow, { castShadow: false });
    b.add(rbox(0.05, 0.46, 0.12, 0.01), mul(base, mat(wx, 1.15, d / 2 + 0.07)), M.wood, { color: 0x4a2e1a, castShadow: false });
    b.add(rbox(0.48, 0.05, 0.12, 0.01), mul(base, mat(wx, 1.15, d / 2 + 0.07)), M.wood, { color: 0x4a2e1a, castShadow: false });
    b.add(rbox(0.72, 0.12, 0.25, 0.05), mul(base, mat(wx, 0.82, d / 2 + 0.08)), M.snow, { color: SNOW, castShadow: false });
    glows.push({ pos: new THREE.Vector3(wx, 1.15, d / 2 + 0.25).applyMatrix4(base), size: 1.3 * s, pool: 1.8 * s });
  }
  b.add(rbox(0.65, 1.05, 0.12, 0.05), mul(base, mat(0, 0.9, d / 2 + 0.03)), M.wood, { color: 0x7a2a22 });
  b.add(torus(0.18, 0.07), mul(base, mat(0, 1.15, d / 2 + 0.12)), M.foliage, { color: 0x2a7a40, castShadow: false });
  b.add(sphere(0.05, 6, 5), mul(base, mat(0, 0.98, d / 2 + 0.17)), M.paint, { color: 0xd02a2a, castShadow: false });
  // icicles
  for (let i = 0; i < 7; i++) b.add(cyl(0.035, 0.001, 0.22 + (i % 3) * 0.08, 5), mul(base, mat(-w / 2 + 0.3 + i * (w - 0.6) / 6, 0.35 + h - 0.1, d / 2 + 0.45)), M.ice, { castShadow: false });
  return glows;
}

/** Wooden market stall with a red/white striped awning and wares. */
export function marketStall(b: StaticBatcher, M: Mats, x: number, z: number, ry = 0, s = 1): GlowSpot[] {
  const base = mat(x, 0, z, 0, ry, 0, s);
  const w = 2.6, d = 1.4;
  b.add(rbox(w, 0.9, d, 0.06), mul(base, mat(0, 0.45, 0)), M.wood, { color: 0xc08a58 });
  b.add(rbox(w + 0.2, 0.12, d + 0.2, 0.05), mul(base, mat(0, 0.95, 0)), M.wood, { color: 0x8a5a34 });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(rbox(0.14, 2.2, 0.14, 0.04), mul(base, mat(dx * (w / 2), 1.1, dz * (d / 2))), M.wood, { color: 0x7a4a2a });
  const aw = new THREE.PlaneGeometry(w + 0.5, d + 0.8, 1, 1);
  b.add(aw, mul(base, mat(0, 2.35, 0.15, -Math.PI / 2 + 0.38, 0, 0)), M.awning, { castShadow: true });
  // scalloped valance
  for (let i = 0; i < 9; i++) b.add(cyl(0.16, 0.16, 0.04, 10, ), mul(base, mat(-w / 2 - 0.1 + i * (w + 0.2) / 8, 2.08, d / 2 + 0.55, Math.PI / 2)), M.cloth, { color: i % 2 ? 0xfbf3e6 : 0xd8262c, castShadow: false });
  b.add(rbox(w + 0.5, 0.18, 0.5, 0.08), mul(base, mat(0, 2.58, -0.2, 0.38, 0, 0)), M.snow, { color: SNOW, castShadow: false });
  // wares
  const pp = new THREE.Vector3(-w / 2 - 0.5, 0, d / 2 + 0.5).applyMatrix4(base);
  presentPile(b, M, pp.x, pp.z, 7);
  for (let i = 0; i < 3; i++) b.add(rbox(0.3, 0.26, 0.3, 0.04), mul(base, mat(-0.8 + i * 0.34, 1.14, 0.1, 0, i, 0)), M.paint, { color: [0x2a5fc4, 0xc4241f, 0x2a9d3f][i] });
  const glows: GlowSpot[] = [];
  for (let i = 0; i < 3; i++) b.add(sphere(0.18, 10, 8), mul(base, mat(0.4 + i * 0.32, 1.15, 0.2)), M.paint, { color: [0xd8262c, 0xf2c34a, 0x2a9d3f][i] });
  // hanging lantern
  b.add(rbox(0.24, 0.3, 0.24, 0.05), mul(base, mat(0, 1.85, d / 2 + 0.2)), M.glowWarm, { castShadow: false });
  glows.push({ pos: new THREE.Vector3(0, 1.85, d / 2 + 0.2).applyMatrix4(base), size: 1.6 * s, pool: 2.4 * s });
  // move present pile onto the counter
  return glows;
}

export function rock(b: StaticBatcher, M: Mats, x: number, z: number, s = 1, seed = 1, y0 = 0) {
  const r = mulberry32(seed);
  const g = rockGeo();
  const m = mat(x, y0 + s * 0.25, z, r(), r() * 6, r(), s, s * 0.6, s * 0.9);
  b.add(g, m, M.stoneSmooth, { color: 0x8d93a8 });
  b.add(sphere(0.62, 12, 6), mul(mat(x, y0 + s * 0.42, z, 0, 0, 0, s, s * 0.25, s * 0.85), mat(0, 0, 0)), M.snow, { color: SNOW, castShadow: false });
}
let rg: THREE.BufferGeometry | null = null;
function rockGeo() {
  if (rg) return rg;
  const g = new THREE.DodecahedronGeometry(0.6, 1);
  const p = g.attributes.position, r = mulberry32(9);
  for (let i = 0; i < p.count; i++) { const k = 0.85 + r() * 0.3; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  g.computeVertexNormals();
  rg = g;
  return g;
}

/** Barrel + crate cluster (market clutter). */
export function barrel(b: StaticBatcher, M: Mats, x: number, z: number, s = 1) {
  const base = mat(x, 0, z, 0, 0, 0, s);
  b.add(lathe('barrel', [[0.001, 0], [0.32, 0], [0.38, 0.2], [0.4, 0.4], [0.38, 0.6], [0.32, 0.8], [0.001, 0.8]], 14), base, M.wood, { color: 0xb07a48 });
  for (const y of [0.15, 0.65]) b.add(torus(0.37, 0.025), mul(base, mat(0, y, 0, Math.PI / 2)), M.paint, { color: IRON, castShadow: false });
  b.add(cyl(0.3, 0.3, 0.08, 14), mul(base, mat(0, 0.84, 0)), M.snow, { color: SNOW, castShadow: false });
}

/** Snowy wooden picket fence segment from (x0,z0) to (x1,z1). */
export function fence(b: StaticBatcher, M: Mats, x0: number, z0: number, x1: number, z1: number) {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
  const n = Math.max(2, Math.round(len / 0.45));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    b.add(rbox(0.12, 0.8, 0.08, 0.03), mat(x, 0.4, z, 0, ry, (i % 2 ? 0.03 : -0.02)), M.wood, { color: 0xb98a5a });
    b.add(sphere(0.08, 6, 5), mat(x, 0.82, z, 0, 0, 0, 1, 0.6, 1), M.snow, { color: SNOW, castShadow: false });
  }
  for (const y of [0.3, 0.6]) b.add(rbox(len, 0.08, 0.05, 0.02), mat((x0 + x1) / 2, y, (z0 + z1) / 2, 0, ry, 0), M.wood, { color: 0x9a6c44 });
}

/** Stacked firewood under a little snow blanket. */
export function woodpile(b: StaticBatcher, M: Mats, x: number, z: number, ry = 0) {
  const base = mat(x, 0, z, 0, ry, 0);
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
    b.add(cyl(0.13, 0.13, 1.1, 10), mul(base, mat(-0.4 + i * 0.27 + row * 0.135, 0.13 + row * 0.23, 0, Math.PI / 2, 0, 0)), M.wood, { color: [0xa8763f, 0x94653a, 0xb5834c][(i + row) % 3] });
  }
  b.add(rbox(1.1, 0.12, 1.15, 0.06, 3), mul(base, mat(0.0, 0.72, 0)), M.snow, { color: SNOW, castShadow: false });
}

/** Little red sled loaded with a present. */
export function sled(b: StaticBatcher, M: Mats, x: number, z: number, ry = 0) {
  const base = mat(x, 0, z, 0, ry, 0);
  b.add(rbox(0.7, 0.12, 1.3, 0.05), mul(base, mat(0, 0.32, 0)), M.paint, { color: 0xc4241f });
  for (const dx of [-0.3, 0.3]) {
    b.add(rbox(0.06, 0.06, 1.4, 0.02), mul(base, mat(dx, 0.07, 0.02)), M.gold, { color: 0xe0a93b });
    b.add(new THREE.TorusGeometry(0.16, 0.03, 6, 12, Math.PI), mul(base, mat(dx, 0.22, 0.72, 0, Math.PI / 2, 0)), M.gold, { color: 0xe0a93b });
    for (const dz of [-0.4, 0.4]) b.add(cyl(0.025, 0.025, 0.26, 6), mul(base, mat(dx, 0.19, dz)), M.gold, { color: 0xe0a93b });
  }
  present(b, M, x, z, 0.4, 0.34, 0x2a9d3f, 0xf2c94a, ry);
}

/** Sculpted reindeer (lathe/capsule body, antlers, red nose). */
export function reindeer(b: StaticBatcher, M: Mats, x: number, z: number, ry = 0, s = 1) {
  const base = mat(x, 0, z, 0, ry, 0, s);
  const brown = 0x8a5a34, light = 0xd9b48a;
  b.add(new THREE.CapsuleGeometry(0.3, 0.7, 4, 10), mul(base, mat(0, 0.95, 0, Math.PI / 2, 0, 0)), M.paint, { color: brown });
  b.add(new THREE.CapsuleGeometry(0.22, 0.4, 4, 8), mul(base, mat(0, 0.98, 0.18, Math.PI / 2, 0, 0, 1.05, 1, 0.9)), M.paint, { color: light });
  b.add(new THREE.CapsuleGeometry(0.11, 0.35, 4, 8), mul(base, mat(0, 1.3, 0.55, 0.5, 0, 0)), M.paint, { color: brown });
  b.add(sphere(0.2, 12, 10), mul(base, mat(0, 1.55, 0.72, 0, 0, 0, 0.9, 0.85, 1.25)), M.paint, { color: brown });
  b.add(sphere(0.07, 8, 6), mul(base, mat(0, 1.52, 0.97)), M.glowWarm, { color: 0xff3020, castShadow: false });
  for (const dx of [-1, 1]) {
    b.add(sphere(0.035, 6, 5), mul(base, mat(dx * 0.1, 1.62, 0.86)), M.dark, { color: 0x111111, castShadow: false });
    const ant = new THREE.TorusGeometry(0.22, 0.03, 5, 10, Math.PI * 0.9);
    b.add(ant, mul(base, mat(dx * 0.14, 1.85, 0.62, 0, Math.PI / 2, dx * 0.5)), M.wood, { color: 0xe8d6b0 });
    for (const dz of [-0.35, 0.35]) b.add(new THREE.CapsuleGeometry(0.06, 0.6, 3, 6), mul(base, mat(dx * 0.16, 0.38, dz)), M.paint, { color: brown });
  }
  b.add(new THREE.TorusGeometry(0.16, 0.04, 6, 12), mul(base, mat(0, 1.2, 0.5, 1.1, 0, 0)), M.cloth, { color: 0xc4241f });
  b.add(sphere(0.05, 6, 5), mul(base, mat(0, 1.08, 0.6)), M.gold, { color: 0xffd04a });
}

/** Open reindeer stable: timber posts, shingled roof with snow, hay bales and two reindeer. */
export function stable(b: StaticBatcher, M: Mats, x: number, z: number, ry = 0, s = 1): GlowSpot[] {
  const base = mat(x, 0, z, 0, ry, 0, s);
  const w = 3.6, d = 2.2;
  b.add(rbox(w + 0.4, 0.2, d + 0.4, 0.06), mul(base, mat(0, 0.1, 0)), M.wood, { color: 0x8a5a34 });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1]]) b.add(rbox(0.2, 2.1, 0.2, 0.05), mul(base, mat(dx * w / 2, 1.05, dz * d / 2)), M.wood, { color: 0x6e4428 });
  b.add(rbox(w, 1.2, 0.15, 0.04), mul(base, mat(0, 0.8, -d / 2)), M.wood, { color: 0x9a6a40 });
  b.add(rbox(w + 0.8, 0.16, d + 1.0, 0.06), mul(base, mat(0, 2.25, 0.1, -0.22, 0, 0)), M.roof, { color: 0xffffff });
  b.add(rbox(w + 0.7, 0.2, d + 0.6, 0.1, 3), mul(base, mat(0, 2.4, -0.05, -0.22, 0, 0)), M.snow, { color: 0xf6f9ff, castShadow: false });
  for (let i = 0; i < 3; i++) b.add(rbox(0.7, 0.4, 0.45, 0.08), mul(base, mat(-1.2 + i * 0.25, 0.3 + (i === 1 ? 0.4 : 0), -0.6, 0, i * 0.3, 0)), M.paint, { color: 0xd8b35a });
  reindeer(b, M, ...(new THREE.Vector3(0.2, 0, 0.1).applyMatrix4(base).toArray().filter((_, i) => i !== 1) as [number, number]), ry + 0.3, s * 0.9);
  reindeer(b, M, ...(new THREE.Vector3(1.2, 0, 0.3).applyMatrix4(base).toArray().filter((_, i) => i !== 1) as [number, number]), ry - 0.4, s * 0.8);
  b.add(rbox(0.26, 0.32, 0.26, 0.04), mul(base, mat(-w / 2, 1.8, d / 2 + 0.2)), M.glowWarm, { castShadow: false });
  return [{ pos: new THREE.Vector3(-w / 2, 1.8, d / 2 + 0.2).applyMatrix4(base), size: 1.4 * s, pool: 2.2 * s }];
}

/** Cluster of tall ice crystals. */
export function iceCrystals(b: StaticBatcher, M: Mats, x: number, z: number, seed = 1) {
  const r = mulberry32(seed);
  for (let i = 0; i < 5; i++) {
    const h = 0.6 + r() * 1.1;
    b.add(new THREE.OctahedronGeometry(0.3, 0), mat(x + (r() - 0.5) * 1.0, h * 0.45, z + (r() - 0.5) * 1.0, (r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5, 0.5, h * 1.6, 0.5), M.ice, { castShadow: false });
  }
}
