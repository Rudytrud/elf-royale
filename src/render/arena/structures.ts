import { renderSettings } from '../renderSettings';
// Bridges (wooden planks, rope rails, lantern posts) and perimeter walls (garlands + fairy lights).
import * as THREE from 'three';
import { StaticBatcher, rbox, cyl, sphere, mat, mul } from '../batcher';
import type { Mats } from '../materials';
import { mulberry32 } from '../textures';
import type { GlowSpot } from './props';
import { RIVER } from './river';

const SNOW = 0xf6f9ff;

export function bridgeDeckY(z: number): number {
  const half = 2.1;
  if (Math.abs(z) > half) return 0;
  return 0.06 + 0.12 * Math.cos((z / half) * Math.PI / 2);
}

let woodGrain: THREE.MeshStandardMaterial | null = null;
/** Baked plank grain (public/tex/wood_grain.webp): warm but restrained wood, grain running along each plank. */
function plankMaterial(): THREE.MeshStandardMaterial {
  if (woodGrain) return woodGrain;
  const t = new THREE.TextureLoader().load('/tex/wood_grain.webp', () => { woodGrain!.needsUpdate = true; });
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderSettings.anisotropy;
  woodGrain = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.82 });
  return woodGrain;
}

export function buildBridge(b: StaticBatcher, M: Mats, cx: number, halfWidth: number, seed: number): GlowSpot[] {
  const r = mulberry32(seed);
  const w = halfWidth * 2 + 0.7;
  const half = 2.1;
  // support beams
  for (const sx of [-1, 1]) {
    b.add(rbox(0.28, 0.32, half * 2 + 0.6, 0.08), mat(cx + sx * (w / 2 - 0.1), -0.08, 0), M.wood, { color: 0x4f3a2c, worldUV: 0.6 });
  }
  b.add(rbox(w, 0.3, 0.3, 0.08), mat(cx, -0.45, 0), M.wood, { color: 0x45332a });
  // planks
  const n = 15;
  for (let i = 0; i < n; i++) {
    const z = -half + (i + 0.5) * (half * 2) / n;
    const y = bridgeDeckY(z) - 0.06;
    const slope = Math.atan2(bridgeDeckY(z + 0.05) - bridgeDeckY(z - 0.05), 0.1);
    const pw = w + 0.2 + (r() - 0.5) * 0.22;
    b.add(rbox(pw, 0.14, (half * 2) / n - 0.045, 0.04), mat(cx + (r() - 0.5) * 0.08, y, z, -slope + (r() - 0.5) * 0.02, (r() - 0.5) * 0.04, (r() - 0.5) * 0.03), plankMaterial(), { color: [0xd8c4b0, 0xcbb6a2, 0xe2cdb8, 0xd0bca8][Math.floor(r() * 4)], worldUV: 0.45 });
    // snow caught along both edges of the deck (inside the rails), never across the walkway
    for (const sx of [-1, 1]) if (r() < 0.7) b.add(rbox(0.16 + r() * 0.1, 0.045, (half * 2) / n + 0.02, 0.022, 2), mat(cx + sx * (w / 2 - 0.08), y + 0.07, z, -slope, 0, 0), M.snow, { color: SNOW, castShadow: false });
  }
  // stone abutments where the bridge meets each bank
  for (const sz of [-1, 1]) {
    b.add(rbox(w + 0.6, 0.9, 0.7, 0.08), mat(cx, -0.38, sz * (half + 0.2)), M.stone, { color: 0xb3b5c2, worldUV: 1.0, castShadow: false });
    b.add(rbox(w + 0.7, 0.12, 0.5, 0.05, 2), mat(cx, 0.03, sz * (half + 0.35)), M.snow, { color: SNOW, castShadow: false });
  }
  // posts + ropes + lanterns
  const glows: GlowSpot[] = [];
  const postZ = [-half - 0.1, 0, half + 0.1];
  for (const sx of [-1, 1]) {
    const x = cx + sx * (w / 2 + 0.05);
    const tops: THREE.Vector3[] = [];
    for (const z of postZ) {
      const hgt = z === 0 ? 0.85 : 1.15;
      const y0 = bridgeDeckY(z) - 0.1;
      b.add(rbox(0.24, hgt, 0.24, 0.06), mat(x, y0 + hgt / 2, z), M.wood, { color: 0x8a6a50 });
      b.add(rbox(0.3, 0.1, 0.3, 0.05), mat(x, y0 + hgt + 0.03, z), M.snow, { color: SNOW, castShadow: false });
      tops.push(new THREE.Vector3(x, y0 + hgt - 0.12, z));
      if (z !== 0) {
        // little lantern on the corner posts
        b.add(rbox(0.2, 0.24, 0.2, 0.04), mat(x, y0 + hgt + 0.22, z), M.glowWarm, { castShadow: false });
        b.add(cyl(0.001, 0.17, 0.14, 4), mat(x, y0 + hgt + 0.41, z, 0, Math.PI / 4), M.paint, { color: 0x2a2c38, castShadow: false });
        glows.push({ pos: new THREE.Vector3(x, y0 + hgt + 0.22, z), size: 1.2, pool: 1.8 });
      }
    }
    for (let k = 0; k < tops.length - 1; k++) {
      const a = tops[k], c = tops[k + 1];
      const mid = a.clone().lerp(c, 0.5);
      const len = a.distanceTo(c);
      const tilt = Math.atan2(c.y - a.y, c.z - a.z);
      for (const dy of [0, -0.38]) b.add(rbox(0.13, 0.11, len + 0.1, 0.04), mat(mid.x, mid.y + dy, mid.z, -tilt, 0, 0), M.wood, { color: dy ? 0x8a6a50 : 0x9c7a5c });
      b.add(rbox(0.16, 0.05, len, 0.025), mat(mid.x, mid.y + 0.08, mid.z, -tilt, 0, 0), M.snow, { color: SNOW, castShadow: false });
    }
  }
  return glows;
}

/** Garland (catenary tube) with fairy bulbs between two points. */
export function garland(b: StaticBatcher, M: Mats, a: THREE.Vector3, c: THREE.Vector3, sag: number, seed: number, thick = 1) {
  const r = mulberry32(seed);
  const mid = a.clone().lerp(c, 0.5); mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, c);
  b.add(new THREE.TubeGeometry(curve, 14, 0.1 * thick, 6), new THREE.Matrix4(), M.foliage, { color: 0x2c7a44, castShadow: false });
  const n = Math.max(3, Math.round(a.distanceTo(c) * 2.4));
  const cols = [0xffd27a, 0xff6a5a, 0x8fe0ff, 0xfff2b8, 0x9dff8a];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPoint(i / n);
    b.add(sphere(0.055 * Math.sqrt(thick), 6, 5), mat(p.x + (r() - 0.5) * 0.05, p.y - 0.09 * thick, p.z + 0.03), M.fairy, { color: cols[Math.floor(r() * cols.length)], castShadow: false });
  }
}

export interface WallSpec { x0: number; z0: number; x1: number; z1: number; inward: [number, number] }

/** Low stone perimeter wall with pillars, snow caps, garlands and fairy lights. */
export function buildWall(b: StaticBatcher, M: Mats, s: WallSpec, seed: number, glowsOut: GlowSpot[], lanternEvery = 0) {
  const r = mulberry32(seed);
  const dx = s.x1 - s.x0, dz = s.z1 - s.z0;
  const len = Math.hypot(dx, dz);
  const ry = Math.atan2(-dz, dx);
  const H = 0.95, T = 0.75;
  const blocks = Math.max(1, Math.round(len / 0.95));
  const bl = len / blocks;
  for (let i = 0; i < blocks; i++) {
    const t = (i + 0.5) / blocks;
    const x = s.x0 + dx * t, z = s.z0 + dz * t;
    const hh = H + (r() - 0.5) * 0.08;
    b.add(rbox(bl - 0.04, hh, T, 0.1), mat(x, hh / 2, z, 0, ry, 0), M.stone, { color: [0xf2ebe2, 0xe6e0da, 0xfbf4ea][i % 3], worldUV: 1.1 });
    b.add(rbox(bl + 0.02, 0.2, T + 0.16, 0.09, 3), mat(x, hh + 0.06, z, 0, ry, 0), M.snow, { color: SNOW, castShadow: false });
  }
  // pillars
  const nP = Math.max(1, Math.round(len / 3.2));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= nP; i++) {
    const t = i / nP;
    const x = s.x0 + dx * t, z = s.z0 + dz * t;
    b.add(rbox(0.95, 1.45, 0.95, 0.12), mat(x, 0.72, z, 0, ry, 0), M.stone, { color: 0xe8e0d6, worldUV: 1.1 });
    b.add(rbox(1.08, 0.16, 1.08, 0.06), mat(x, 1.47, z, 0, ry, 0), M.stoneSmooth, { color: 0xaeb2c2 });
    b.add(rbox(1.0, 0.26, 1.0, 0.13, 3), mat(x, 1.62, z, 0, ry, 0), M.snow, { color: SNOW, castShadow: false });
    pts.push(new THREE.Vector3(x + s.inward[0] * 0.5, 1.25, z + s.inward[1] * 0.5));
    if (lanternEvery && i % lanternEvery === 0) {
      const lp = new THREE.Vector3(x, 1.92, z);
      b.add(rbox(0.3, 0.38, 0.3, 0.05), mat(lp.x, lp.y, lp.z), M.glowWarm, { castShadow: false });
      b.add(cyl(0.001, 0.25, 0.22, 4), mat(lp.x, lp.y + 0.3, lp.z, 0, Math.PI / 4), M.paint, { color: 0x2a2c38 });
      glowsOut.push({ pos: lp, size: 1.5, pool: 2.2 });
    }
    // red bow on pillar
    b.add(sphere(0.12, 8, 6), mat(x + s.inward[0] * 0.5, 1.28, z + s.inward[1] * 0.5, 0, 0, 0, 1.6, 0.9, 0.6), M.cloth, { color: 0xc4241f, castShadow: false });
  }
  for (let i = 0; i < pts.length - 1; i++) garland(b, M, pts[i], pts[i + 1], 0.38, seed * 31 + i);
}

export function riverGapOK(z: number) { return z < RIVER.z0 - 0.3 || z > RIVER.z1 + 0.3; }
