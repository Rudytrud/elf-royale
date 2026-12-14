// Destructible crown towers + castles (sculpted stone, team banners, snow caps).
import * as THREE from 'three';
import { StaticBatcher, rbox, cyl, sphere, lathe, mat, mul } from '../batcher';
import type { Mats } from '../materials';
import { bannerTexture, mulberry32 } from '../textures';
import type { Team } from '../../sim/types';
import type { TowerKind } from '../../sim/config';

export const TEAM_COLORS = {
  0: { main: 0x2f6fd8, dark: 0x1b3f8a, light: 0x7fb0ff, css: '#3f7fe8' },
  1: { main: 0xc4241f, dark: 0x7a1412, light: 0xff7a6a, css: '#e8463f' },
} as const;
const GOLD = 0xe0a93b, SNOW = 0xf6f9ff;

export class TowerView {
  group = new THREE.Group();
  body = new THREE.Group(); // the standing structure (collapses)
  rubble = new THREE.Group();
  figureAnchor = new THREE.Object3D();
  barAnchor = new THREE.Object3D();
  muzzle = new THREE.Object3D();
  private collapseT = -1;
  destroyed = false;
  constructor(public kind: TowerKind, public team: Team) {
    this.group.add(this.body, this.rubble, this.figureAnchor, this.barAnchor);
    this.rubble.visible = false;
  }
  collapse() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.collapseT = 0;
  }
  /** Instantly show destroyed state (e.g. when joining late). */
  setDestroyed() { this.destroyed = true; this.collapseT = 99; this.update(0); }
  update(dt: number) {
    if (this.collapseT < 0) return;
    this.collapseT += dt;
    const t = Math.min(1, this.collapseT / 0.9);
    const e = t * t;
    this.body.position.y = -e * (this.kind === 'castle' ? 2.6 : 2.2);
    this.body.rotation.z = Math.sin(t * 9) * 0.04 * (1 - t) + e * 0.12;
    this.body.rotation.x = e * -0.08;
    this.body.scale.y = 1 - e * 0.35;
    this.figureAnchor.visible = t < 0.25;
    if (t > 0.35) this.rubble.visible = true;
    this.rubble.scale.setScalar(Math.min(1, (t - 0.35) / 0.4 + 0.2));
    if (t >= 1) { this.body.visible = false; this.collapseT = -1; this.rubble.scale.setScalar(1); }
  }
}

function crenellate(b: StaticBatcher, M: Mats, w: number, y: number, per: number, base: THREE.Matrix4, trim = 0) {
  const step = w / per;
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < per; i++) {
      const u = -w / 2 + step * (i + 0.5);
      const [x, z] = side === 0 ? [u, w / 2] : side === 1 ? [u, -w / 2] : side === 2 ? [w / 2, u] : [-w / 2, u];
      if (Math.abs(x) > w / 2 - 0.01 && Math.abs(z) > w / 2 - 0.01) continue;
      const mw = step * 0.62;
      const m = mul(base, mat(x, y, z, 0, side >= 2 ? Math.PI / 2 : 0, 0));
      b.add(rbox(mw, 0.55, 0.42, 0.07), mul(m, mat(0, 0.27, 0)), M.stone, { color: 0xf4f6fa, worldUV: 1.2 });
      b.add(rbox(mw + 0.06, 0.08, 0.48, 0.03), mul(m, mat(0, 0.55, 0)), M.gold, { color: GOLD, castShadow: false });
      b.add(rbox(mw + 0.02, 0.14, 0.44, 0.07, 3), mul(m, mat(0, 0.61, 0)), M.snow, { color: SNOW, castShadow: false });
      if (trim) b.add(rbox(mw + 0.03, 0.13, 0.45, 0.03), mul(m, mat(0, 0.1, 0)), M.paint, { color: trim, castShadow: false });
    }
  }
}

function wreath(b: StaticBatcher, M: Mats, m: THREE.Matrix4, r = 0.32) {
  const t = new THREE.TorusGeometry(r, r * 0.32, 8, 18);
  b.add(t, m, M.foliage, { color: 0x2a7a40, castShadow: false });
  const rr = mulberry32(3);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28; b.add(sphere(0.045, 6, 5), mul(m, mat(Math.cos(a) * r, Math.sin(a) * r, 0.09)), M.shiny, { color: rr() > 0.5 ? 0xd02a2a : 0xf2c34a, castShadow: false }); }
  b.add(sphere(0.09, 8, 6), mul(m, mat(0, -r, 0.08, 0, 0, 0, 1.4, 0.8, 0.6)), M.cloth, { color: 0xc4241f, castShadow: false });
}

let shieldGeo: THREE.BufferGeometry | null = null;
/** Team crest shield (gold rim + team field + gold crown) mounted on a tower face. */
function crestShield(b: StaticBatcher, M: Mats, m: THREE.Matrix4, team: number) {
  if (!shieldGeo) {
    const sh = new THREE.Shape();
    sh.moveTo(-1, 1); sh.lineTo(1, 1); sh.lineTo(1, 0); sh.quadraticCurveTo(0.9, -0.9, 0, -1.35); sh.quadraticCurveTo(-0.9, -0.9, -1, 0); sh.closePath();
    shieldGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.1, bevelSegments: 2 });
  }
  b.add(shieldGeo, m, M.gold, { color: GOLD, castShadow: false });
  b.add(shieldGeo, mul(m, mat(0, 0.02, 0.12, 0, 0, 0, 0.8, 0.8, 1)), M.paint, { color: team, castShadow: false });
  crownPlaque(b, M, mul(m, mat(0, 0.1, 0.25, 0, 0, 0, 0.42)));
}

function rubblePile(M: Mats, w: number, team: Team, seed: number): THREE.Group {
  const g = new THREE.Group();
  const b = new StaticBatcher();
  const r = mulberry32(seed);
  // broken stump built from the tower's own stone pieces (same textured material + tints), team trim, snow
  b.add(rbox(w * 0.95, 0.5, w * 0.95, 0.12), mat(0, 0.25, 0), M.stone, { color: 0xc9cdd8, worldUV: 1.1 });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const hh = 0.7 + r() * 0.9;
    b.add(rbox(0.62, hh, 0.62, 0.1), mat(dx * (w / 2 - 0.35), 0.5 + hh / 2, dz * (w / 2 - 0.35), (r() - 0.5) * 0.1, 0, (r() - 0.5) * 0.1), M.stone, { color: 0xe2e6ee, worldUV: 1.1 });
    b.add(rbox(0.66, 0.12, 0.66, 0.05, 3), mat(dx * (w / 2 - 0.35), 0.52 + hh, dz * (w / 2 - 0.35)), M.snow, { color: SNOW, castShadow: false });
  }
  for (const sz of [-1, 1]) {
    const hh = 0.45 + r() * 0.4;
    b.add(rbox(w * 0.55, hh, 0.45, 0.08), mat((r() - 0.5) * 0.4, 0.5 + hh / 2, sz * (w / 2 - 0.25), 0, 0, (r() - 0.5) * 0.15), M.stone, { color: 0xeef1f6, worldUV: 1.1 });
    b.add(rbox(w * 0.5, 0.1, 0.42, 0.03), mat(0, 0.55 + hh, sz * (w / 2 - 0.25)), M.paint, { color: TEAM_COLORS[team].main, castShadow: false });
  }
  for (let i = 0; i < 10; i++) {
    const s = 0.25 + r() * 0.25;
    b.add(rbox(s * 1.4, s, s, 0.06), mat((r() - 0.5) * w * 0.8, 0.5 + s / 2, (r() - 0.5) * w * 0.8, r() * 0.5, r() * 3, r() * 0.5), M.stone, { color: r() > 0.5 ? 0xe2e6ee : 0xc9cdd8, worldUV: 1.2 });
  }
  for (let i = 0; i < 4; i++) b.add(rbox(0.45, 0.14, 0.26, 0.05), mat((r() - 0.5) * w * 0.7, 0.62, (r() - 0.5) * w * 0.7, r(), r() * 3, r()), M.paint, { color: TEAM_COLORS[team].main });
  for (let i = 0; i < 2; i++) b.add(rbox(0.6, 0.03, 0.9, 0.01), mat((r() - 0.5) * w * 0.6, 0.62, (r() - 0.5) * w * 0.6, (r() - 0.5) * 0.4, r() * 3, 0), M.cloth, { color: TEAM_COLORS[team].main });
  for (let i = 0; i < 3; i++) b.add(rbox(0.32, 0.08, 0.2, 0.03), mat((r() - 0.5) * w * 0.7, 0.58, (r() - 0.5) * w * 0.7, r(), r() * 3, r()), M.gold, { color: GOLD });
  b.build(g);
  // scorch decal
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: scorchTex(), transparent: true, opacity: 0.55, depthWrite: false }));
  sc.scale.setScalar(w * 2.0); sc.position.y = 0.03; sc.renderOrder = 2;
  g.add(sc);
  return g;
}
let _scorch: THREE.Texture | null = null;
function scorchTex() {
  if (_scorch) return _scorch;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(20,16,18,0.9)'); gr.addColorStop(0.6, 'rgba(30,24,26,0.5)'); gr.addColorStop(1, 'rgba(30,24,26,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  _scorch = new THREE.CanvasTexture(c); _scorch.colorSpace = THREE.SRGBColorSpace;
  return _scorch;
}

let crownGeo: THREE.BufferGeometry | null = null;
/** Gold crown plaque mounted on a tower face. */
function crownPlaque(b: StaticBatcher, M: Mats, m: THREE.Matrix4) {
  if (!crownGeo) {
    const sh = new THREE.Shape();
    sh.moveTo(-1, -0.6); sh.lineTo(-1.1, 0.7); sh.lineTo(-0.5, 0.15); sh.lineTo(0, 0.95); sh.lineTo(0.5, 0.15); sh.lineTo(1.1, 0.7); sh.lineTo(1, -0.6); sh.closePath();
    crownGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
  }
  b.add(crownGeo, m, M.gold, { color: 0xffc83a, castShadow: false });
  b.add(sphere(0.2, 10, 8), mul(m, mat(0, -0.1, 0.3)), M.shiny, { color: 0xd8262c, castShadow: false });
}

export function buildTower(M: Mats, kind: TowerKind, team: Team): TowerView {
  const v = new TowerView(kind, team);
  const b = new StaticBatcher();
  const tc = TEAM_COLORS[team];
  const I = new THREE.Matrix4();
  if (kind === 'tower') {
    const W = 3.0, H = 1.65;
    b.add(rbox(W + 0.5, 0.35, W + 0.5, 0.12), mat(0, 0.17, 0), M.stone, { color: 0xc9cdd8, worldUV: 1 });
    b.add(rbox(W, H, W, 0.1), mat(0, 0.3 + H / 2, 0), M.stone, { color: 0xeef1f6, worldUV: 1.1 });
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(rbox(0.62, H + 0.15, 0.62, 0.1), mat(dx * (W / 2 - 0.12), 0.3 + (H + 0.15) / 2, dz * (W / 2 - 0.12)), M.stone, { color: 0xe2e6ee, worldUV: 1.1 });
    const top = 0.3 + H;
    b.add(rbox(W + 0.45, 0.28, W + 0.45, 0.08), mat(0, top + 0.05, 0), M.paint, { color: tc.main });
    b.add(rbox(W + 0.5, 0.09, W + 0.5, 0.04), mat(0, top - 0.12, 0), M.gold, { color: GOLD });
    b.add(rbox(W + 0.5, 0.09, W + 0.5, 0.04), mat(0, top + 0.22, 0), M.gold, { color: GOLD });
    b.add(rbox(W + 0.3, 0.2, W + 0.3, 0.06), mat(0, top + 0.3, 0), M.stone, { color: 0xdcdfea, worldUV: 1.3 });
    crenellate(b, M, W + 0.3, top + 0.38, 3, I, tc.main);
    crestShield(b, M, mat(0, top - 0.62, W / 2 + 0.06, 0, 0, 0, 0.42), tc.main);
    wreath(b, M, mat(0, 1.25, W / 2 + 0.12), 0.22);
    // team pennants on gold poles at the back corners (cloth canopy accents, never over the defender)
    for (const dx of [-1, 1]) {
      const px = dx * (W / 2 + 0.05), pz = -W / 2 - 0.05;
      b.add(cyl(0.04, 0.05, 1.5, 8), mat(px, top + 0.9, pz), M.gold, { color: GOLD });
      b.add(sphere(0.08, 8, 6), mat(px, top + 1.68, pz), M.gold, { color: 0xffd04a });
      const flag = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.75, -0.18), new THREE.Vector2(0, -0.42)]);
      b.add(new THREE.ShapeGeometry(flag), mat(px, top + 1.6, pz, 0, dx > 0 ? Math.PI : 0, 0), M.cloth, { color: tc.main });
    }
    // door + wreath on the camera-facing side
    b.add(rbox(0.8, 1.1, 0.14, 0.12), mat(0, 0.85, W / 2 + 0.02), M.wood, { color: 0x6a3a22 });
    b.add(rbox(0.95, 0.12, 0.18, 0.04), mat(0, 1.45, W / 2 + 0.04), M.gold, { color: GOLD });

    // side banners
    const tex = bannerTexture(team === 0 ? 'crown' : 'snowflake', team === 0 ? '#2f6fd8' : '#c4241f', '#ffe08a');
    const bm = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
    for (const dx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.15), bm);
      p.position.set(dx * 0.92, top - 0.7, W / 2 + 0.06);
      p.castShadow = true;
      v.body.add(p);
    }
    v.figureAnchor.position.set(0, top + 0.42, 0);
    v.barAnchor.position.set(0, top + 3.1, 0);
    v.muzzle.position.set(0, top + 1.1, 0);
  } else {
    const W = 3.8, H = 2.0;
    b.add(rbox(W + 0.7, 0.4, W + 0.7, 0.14), mat(0, 0.2, 0), M.stone, { color: 0xc9cdd8, worldUV: 1 });
    b.add(rbox(W, H, W, 0.12), mat(0, 0.35 + H / 2, 0), M.stone, { color: 0xeef1f6, worldUV: 1.0 });
    const top = 0.35 + H;
    b.add(rbox(W + 0.5, 0.32, W + 0.5, 0.1), mat(0, top + 0.05, 0), M.paint, { color: tc.main });
    b.add(rbox(W + 0.56, 0.1, W + 0.56, 0.04), mat(0, top - 0.14, 0), M.gold, { color: GOLD });
    b.add(rbox(W + 0.56, 0.1, W + 0.56, 0.04), mat(0, top + 0.24, 0), M.gold, { color: GOLD });
    b.add(rbox(W + 0.3, 0.22, W + 0.3, 0.06), mat(0, top + 0.33, 0), M.stone, { color: 0xdcdfea, worldUV: 1.3 });
    crenellate(b, M, W + 0.3, top + 0.42, 4, I, tc.main);
    // square corner bastions (squat fortress silhouette)
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = dx * (W / 2 - 0.1), z = dz * (W / 2 - 0.1);
      const bh = top + 0.75;
      const bm = mat(x, 0, z);
      b.add(rbox(1.35, bh, 1.35, 0.12), mul(bm, mat(0, bh / 2, 0)), M.stone, { color: 0xe6e9f0, worldUV: 1.1 });
      b.add(rbox(1.55, 0.26, 1.55, 0.08), mul(bm, mat(0, bh + 0.05, 0)), M.paint, { color: tc.main });
      b.add(rbox(1.6, 0.08, 1.6, 0.03), mul(bm, mat(0, bh - 0.12, 0)), M.gold, { color: GOLD });
      crenellate(b, M, 1.45, bh + 0.18, 2, bm, tc.main);
    }
    crestShield(b, M, mat(0, top - 0.2, W / 2 + 0.12, 0, 0, 0, 0.5), tc.main);
    // gate
    b.add(rbox(1.3, 1.5, 0.2, 0.3), mat(0, 1.1, W / 2 + 0.03), M.wood, { color: 0x5e3420 });
    b.add(rbox(1.5, 0.14, 0.26, 0.05), mat(0, 1.88, W / 2 + 0.05), M.gold, { color: GOLD });
    for (const dx of [-0.32, 0.32]) b.add(rbox(0.06, 1.3, 0.24, 0.02), mat(dx, 1.05, W / 2 + 0.06), M.gold, { color: 0xb77d1f, castShadow: false });
    // big centre banner
    const tex = bannerTexture(team === 0 ? 'crown' : 'snowflake', team === 0 ? '#2f6fd8' : '#c4241f', '#ffe08a');
    const bm = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.5), bm);
    p.position.set(0, top - 1.35, W / 2 + 0.12);
    p.castShadow = true;
    v.body.add(p);
    b.add(cyl(0.05, 0.05, 1.25, 8), mat(0, top - 0.48, W / 2 + 0.16, 0, 0, Math.PI / 2), M.gold, { color: GOLD });
    for (const dx of [-1, 1]) wreath(b, M, mat(dx * 1.15, top - 0.75, W / 2 + 0.08), 0.3);
    v.figureAnchor.position.set(0, top + 0.45, 0);
    v.barAnchor.position.set(0, top + 3.9, 0);
    v.muzzle.position.set(0, top + 1.4, 0);
  }
  b.build(v.body);
  const rub = rubblePile(M, kind === 'castle' ? 3.6 : 2.6, team, kind === 'castle' ? 5 : 9 + team);
  v.rubble.add(rub);
  v.group.add(v.muzzle);
  v.body.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return v;
}

/** A crowned king (castle) / sentry (tower) figure, code-sculpted, used until/unless the
 *  character factory provides one. Team-tinted robe. */
export function buildKingFigure(M: Mats, team: Team, king: boolean): THREE.Group {
  const g = new THREE.Group();
  const b = new StaticBatcher();
  const tc = TEAM_COLORS[team];
  const s = king ? 1.25 : 0.9;
  const base = mat(0, 0, 0, 0, 0, 0, s);
  b.add(lathe('kingRobe', [[0.001, 0], [0.42, 0], [0.44, 0.1], [0.38, 0.45], [0.3, 0.75], [0.22, 0.9], [0.001, 0.92]], 18), base, M.cloth, { color: tc.main });
  b.add(torus2(0.4, 0.06), mul(base, mat(0, 0.06, 0, Math.PI / 2)), M.snow, { color: 0xffffff });
  b.add(cyl(0.3, 0.3, 0.08, 16), mul(base, mat(0, 0.48, 0)), M.gold, { color: GOLD });
  b.add(sphere(0.25, 18, 14), mul(base, mat(0, 1.12, 0)), M.paint, { color: 0xf1c6a2 });
  b.add(sphere(0.05, 8, 6), mul(base, mat(0, 1.1, 0.25)), M.paint, { color: 0xe39a80 });
  for (const dx of [-0.085, 0.085]) b.add(sphere(0.032, 8, 6), mul(base, mat(dx, 1.17, 0.22)), M.dark, { color: 0x1a1a22 });
  // beard
  b.add(sphere(0.22, 14, 10), mul(base, mat(0, 0.95, 0.1, 0, 0, 0, 1.05, 0.9, 0.8)), M.paint, { color: king ? 0xece7e2 : 0x6a4026 });
  // shoulders / arms
  for (const dx of [-1, 1]) {
    b.add(sphere(0.13, 12, 10), mul(base, mat(dx * 0.3, 0.8, 0)), M.cloth, { color: tc.main });
    b.add(cyl(0.08, 0.1, 0.42, 10), mul(base, mat(dx * 0.36, 0.6, 0.12, 0.7, 0, dx * 0.25)), M.cloth, { color: tc.main });
    b.add(sphere(0.08, 10, 8), mul(base, mat(dx * 0.36, 0.45, 0.3)), M.paint, { color: 0xf1c6a2 });
  }
  // fur collar
  b.add(torus2(0.24, 0.08), mul(base, mat(0, 0.86, 0, Math.PI / 2)), M.snow, { color: 0xffffff });
  if (king) {
    // crown
    b.add(cyl(0.2, 0.18, 0.14, 16), mul(base, mat(0, 1.36, 0)), M.gold, { color: 0xffc83a });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; b.add(cyl(0.001, 0.05, 0.16, 6), mul(base, mat(Math.cos(a) * 0.17, 1.5, Math.sin(a) * 0.17)), M.gold, { color: 0xffc83a }); }
    b.add(sphere(0.05, 8, 6), mul(base, mat(0, 1.37, 0.19)), M.shiny, { color: team === 0 ? 0x3a7fff : 0xff2a2a });
  } else {
    // helmet + bow
    b.add(sphere(0.27, 16, 10, ), mul(base, mat(0, 1.2, -0.02, 0, 0, 0, 1, 0.75, 1)), M.paint, { color: tc.dark });
    b.add(cyl(0.001, 0.06, 0.2, 8), mul(base, mat(0, 1.45, 0)), M.gold, { color: GOLD });
    const bow = new THREE.TorusGeometry(0.4, 0.025, 6, 16, Math.PI);
    b.add(bow, mul(base, mat(0.42, 0.65, 0.3, 0, Math.PI / 2, Math.PI / 2)), M.wood, { color: 0x8a5a34 });
  }
  b.build(g);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}
const t2 = new Map<string, THREE.BufferGeometry>();
function torus2(r: number, t: number) { const k = r + ',' + t; if (!t2.has(k)) t2.set(k, new THREE.TorusGeometry(r, t, 8, 20)); return t2.get(k)!; }
