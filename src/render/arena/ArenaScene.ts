// North Pole Kingdom arena: assembles floor, river, bridges, walls, towers, set dressing,
// lighting, glow decals, snowfall and the adaptive camera frame.
import * as THREE from 'three';
import { renderSettings } from '../renderSettings';
import { ARENA, TOWERS } from '../../sim/config';
import type { Team } from '../../sim/types';
import { StaticBatcher, rbox, sphere, cyl, mat, snowPillow } from '../batcher';
import { materials, type Mats } from '../materials';
import { floorTextures, glowTexture, dotTexture, snowTextures, mulberry32, stripeTexture } from '../textures';
import { simToWorld, vt, HALF_W, HALF_H } from '../coords';
import { buildRiver, RIVER } from './river';
import { buildBridge, buildWall, bridgeDeckY } from './structures';
import { buildTower, buildKingFigure, TowerView } from './towers';
import { buildCastleWalls } from './castleWalls';
import { placeInstanced, dressTowers, dressArena, LANTERN_SPOTS, LANTERN_H } from './generatedEnv';
import { skyEnvMap } from '../lighting2';
import { pine, xmasTree, presentPile, candyCane, lanternPost, snowman, cabin, marketStall, rock, barrel, woodpile, sled, stable, iceCrystals, type GlowSpot } from './props';
import type { QualityTier } from '../quality';

export interface ArenaOptions { quality: QualityTier; /** overhaul: generated-model towers, bridges, walls and dressing */ generated?: boolean }

/** Raised terrace the arena sits on (world units). */
export const PLATEAU = { x: 15.8, z: 21.5, drop: 3.0 };

export type LightingPreset = 'evening' | 'neutral' | 'balanced';
interface LightRig { bg: number; fog: number; sky: number; ground: number; hemi: number; key: number; keyI: number; keyPos: [number, number, number]; rim: number; rimI: number }
export const LIGHTING: Record<LightingPreset, LightRig> = {
  // previous pass: dusk with low ambient (critics: crushed stone/foliage, harsh contrast)
  evening: { bg: 0x1f2c4f, fog: 0x2a3a62, sky: 0xa2bbe6, ground: 0x414a60, hemi: 0.72, key: 0xffcfa0, keyI: 1.8, keyPos: [-15, 19, 10], rim: 0x8fb0ff, rimI: 0.8 },
  // neutral white studio light for asset inspection
  neutral: { bg: 0x8a96aa, fog: 0x8a96aa, sky: 0xffffff, ground: 0x8a8a8a, hemi: 1.1, key: 0xffffff, keyI: 2.2, keyPos: [-15, 22, 10], rim: 0xffffff, rimI: 0 },
  // bright festive Christmas evening: soft winter ambient carries the shadows, balanced warm key, gentle cool rim
  balanced: { bg: 0x1f2d55, fog: 0x2a3b66, sky: 0xa3b8e6, ground: 0x544a58, hemi: 0.48, key: 0xffc88e, keyI: 2.0, keyPos: [-15, 19, 11], rim: 0x9fb8ff, rimI: 0.85 },
};
export function lightingPresetFromUrl(): LightingPreset {
  try { const q = new URLSearchParams(location.search).get('light'); if (q === 'evening' || q === 'neutral' || q === 'balanced') return q; } catch { /* ssr */ }
  return 'balanced';
}

export class ArenaScene {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  hemi!: THREE.HemisphereLight;
  rim!: THREE.DirectionalLight;
  /** One lighting system for the whole battlefield; presets exist for controlled comparisons (lab ?light=). */
  setLighting(name: LightingPreset) {
    const L = LIGHTING[name], s = this.scene;
    (s.background as THREE.Color | null) instanceof THREE.Color ? (s.background as THREE.Color).set(L.bg) : (s.background = new THREE.Color(L.bg));
    (s.fog as THREE.Fog).color.set(L.fog);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemi;
    this.key.color.set(L.key); this.key.intensity = L.keyI; this.key.position.set(...L.keyPos);
    this.rim.color.set(L.rim); this.rim.intensity = L.rimI;
    this.lighting = name;
  }
  lighting: LightingPreset = 'balanced';
  private pineJob: Promise<void> = Promise.resolve();
  towers = new Map<string, TowerView>(); // key `${team}${slot}`
  key: THREE.DirectionalLight;
  private river!: { update: (t: number) => void };
  private snow!: THREE.Points;
  private snowMat!: THREE.ShaderMaterial;
  private glowMat!: THREE.ShaderMaterial;
  private time = 0;
  private treeBlobs: [number, number, number, number][] = [];
  readonly cameraTarget = new THREE.Vector3();
  private baseCam = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  private push: { to: THREE.Vector3; t: number } | null = null;
  M: Mats;
  /** resolves when generated models are placed (immediately for the procedural arena) */
  ready: Promise<void> = Promise.resolve();
  /** image-based ambient for PBR models (needs the renderer, so it is applied by the controller) */
  /** one image-based light for every material in the battlefield (legacy and generated alike) */
  useEnvironment(renderer: THREE.WebGLRenderer) { const env = skyEnvMap(renderer); if (this.opts.generated && env) { this.scene.environment = env; this.scene.environmentIntensity = 0.5; } }

  constructor(private opts: ArenaOptions) {
    this.M = materials();
    const s = this.scene;
    s.background = new THREE.Color(0x9fb3d1);
    s.fog = new THREE.Fog(0x9fb3d1, 46, 95);
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 1, 250);

    // ---- lights: warm low key light (soft shadows), cool sky fill
    const hemi = new THREE.HemisphereLight(0x9fc4ff, 0x5a6b8a, 0.8);
    s.add(hemi);
    const key = new THREE.DirectionalLight(0xffe2b8, 2.6);
    key.position.set(-17, 24, 7);
    key.target.position.set(0, 0, 0);
    key.castShadow = opts.quality.shadows;
    const sm = opts.quality.shadowMapSize;
    key.shadow.mapSize.set(sm, sm);
    const sc = key.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 19.5; sc.bottom = -19.5; sc.near = 8; sc.far = 70;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = opts.quality.shadowRadius * opts.quality.shadowMapSize / 2048; // world-constant penumbra
    key.shadow.intensity = 0.75; // cool, soft shadows (ambient fills them)
    s.add(key, key.target);
    this.key = key;
    const rim = new THREE.DirectionalLight(0xb8d4ff, 0.5);
    rim.position.set(12, 14, -20);
    s.add(rim);

    this.hemi = hemi; this.rim = rim;
    if (opts.generated) this.setLighting(lightingPresetFromUrl());
    this.build();
    if (opts.generated) this.ready = Promise.all([dressTowers(this.towers), dressArena(this.scene), this.pineJob]).then(() => undefined);
  }

  private build() {
    const M = this.M, s = this.scene;
    const b = new StaticBatcher();
    const glows: GlowSpot[] = [];
    const W = ARENA.width, H = ARENA.height;

    // ---- playfield floor (two halves either side of the river)
    const lanes = ARENA.bridges.map((br) => ({ x0: br.x - 1.0, x1: br.x + 1.0, y0: 7.6, y1: H - 7.6 }));
    const ft = floorTextures({ cols: W, rows: H, px: 48, lanes, riverY0: ARENA.riverY0 - 0.45, riverY1: ARENA.riverY1 + 0.45 });
    const floorMat = new THREE.MeshStandardMaterial({ map: ft.map, normalMap: ft.normalMap, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.85 });
    if (this.opts.generated) {
      // baked cobblestone (tools/assets/bake/floor.c): unique over the whole arena, snow in the joints and along the walls
      const tl = new THREE.TextureLoader();
      const lo = this.opts.quality.name === 'balanced' && this.opts.quality.pixelRatio < 1.5;
      const albedo = tl.load(`/tex/floor_albedo${lo ? '_lo' : ''}.webp`, (t) => { floorMat.map = t; floorMat.needsUpdate = true; });
      albedo.colorSpace = THREE.SRGBColorSpace; albedo.anisotropy = renderSettings.anisotropy;
      if (!lo) { const n = tl.load('/tex/floor_normal.webp', (t) => { floorMat.normalMap = t; floorMat.needsUpdate = true; }); n.anisotropy = renderSettings.anisotropy; }
      floorMat.normalScale.set(0.9, 0.9);
      floorMat.roughness = 0.82;
    }
    for (const [y0, y1] of [[0, ARENA.riverY0 - 0.45], [ARENA.riverY1 + 0.45, H]] as const) {
      const g = new THREE.PlaneGeometry(W, y1 - y0);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, (y0 + uv.getY(i) * (y1 - y0)) / H);
      const m = new THREE.Mesh(g, floorMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 0, HALF_H - (y0 + y1) / 2);
      m.receiveShadow = true;
      s.add(m);
    }
    // ---- plateau: the kingdom sits on a raised snowy terrace with stone retaining walls;
    //      the outside world drops DROP units below (forest, fog).
    const sn = snowTextures();
    const PX = PLATEAU.x, PZ = PLATEAU.z, DROP = PLATEAU.drop;
    const mkGround = (w: number, d: number, rep: number, seg: number, dunes: boolean, seed: number) => {
      const gmap = sn.map.clone(); gmap.repeat.set(rep, rep * d / w); gmap.needsUpdate = true;
      const gnorm = sn.normalMap.clone(); gnorm.repeat.set(rep, rep * d / w); gnorm.needsUpdate = true;
      const g = new THREE.PlaneGeometry(w, d, seg, Math.max(1, Math.round(seg * d / w)));
      const p = g.attributes.position;
      const r = mulberry32(seed);
      const bumps = dunes ? Array.from({ length: 40 }, () => [(r() - 0.5) * w, (r() - 0.5) * d, 2 + r() * 6, 0.3 + r() * 1.6]) : [];
      const gc = new Float32Array(p.count * 3);
      const ca = new THREE.Color(0xf4f8ff), cb = new THREE.Color(0xbcd0ee), cc = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        let hgt = 0;
        for (const [bx, by, br, bh] of bumps) { const dd = Math.hypot(x - bx, y - by); hgt += bh * Math.exp(-(dd * dd) / (br * br)); }
        p.setZ(i, hgt);
        const k = 0.5 + 0.5 * Math.sin(x * 0.23 + Math.cos(y * 0.19) * 2.0) * Math.cos(y * 0.11 + x * 0.07);
        cc.copy(ca).lerp(cb, k * 0.6 + Math.min(0.3, hgt * 0.05));
        gc.set([cc.r, cc.g, cc.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(gc, 3));
      g.computeVertexNormals();
      return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: gmap, normalMap: gnorm, roughness: 0.85, vertexColors: true }));
    };
    // plateau top (two halves around the river channel)
    for (const side of [-1, 1]) {
      const z0 = RIVER.z1 + 0.3, depth = PZ - z0;
      const m = mkGround(PX * 2, depth, 7, 8, false, side > 0 ? 3 : 4);
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, -0.04, side * (z0 + depth / 2));
      m.receiveShadow = true;
      s.add(m);
    }
    // lower world
    const low = mkGround(200, 200, 40, 70, true, 9);
    low.rotation.x = -Math.PI / 2;
    low.position.y = -DROP;
    low.receiveShadow = true;
    s.add(low);
    // retaining walls around the plateau (gap where the river falls out as an ice cascade)
    const rw = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
      const n = Math.max(1, Math.round(len / 1.5));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        b.add(rbox(len / n - 0.05, DROP + 0.2, 0.9, 0.12), mat(x, -DROP / 2 - 0.08, z, 0, ry, 0), M.stone, { color: [0xc4c9d6, 0xb7bdcc, 0xcdd2de][i % 3], worldUV: 0.9, castShadow: false });
        b.add(rbox(len / n + 0.05, 0.22, 1.05, 0.1, 3), mat(x, 0.02, z, 0, ry, 0), M.snow, { color: 0xf6f9ff, castShadow: false });
      }
    };
    rw(-PX, -PZ, PX, -PZ); rw(-PX, PZ, PX, PZ);
    for (const sx of [-1, 1]) rw(sx * PX, -PZ, sx * PX, PZ);
    // the river ends at the side walls: fill the channel outside the walls with snow terrace
    for (const sx of [-1, 1]) {
      const x0 = HALF_W + 0.9, w = PX - x0;
      const cap = mkGround(w, (RIVER.z1 + 0.35) * 2, 3, 4, false, 21);
      cap.rotation.x = -Math.PI / 2;
      cap.position.set(sx * (x0 + w / 2), -0.04, 0);
      cap.receiveShadow = true;
      s.add(cap);
    }

    // ---- river + bridges
    this.river = buildRiver(s, b, M);
    ARENA.bridges.forEach((br, i) => glows.push(...buildBridge(b, M, br.x - HALF_W, br.halfWidth, 11 + i)));

    // ---- perimeter walls (gap where the river flows out)
    const X = HALF_W + 0.5, Z = HALF_H + 0.5;
    const gz0 = RIVER.z0 - 0.45, gz1 = RIVER.z1 + 0.45;
    // stone culverts: the side walls bridge over the river (water flows out through a dark arch)
    for (const sx of [-1, 1]) {
      b.add(rbox(1.0, 1.0, gz1 - gz0 + 0.3, 0.1), mat(sx * X, 0.55, 0), M.stone, { color: 0xd8dbe4, worldUV: 1.1 });
      b.add(rbox(1.08, 0.24, gz1 - gz0 + 0.4, 0.11, 3), mat(sx * X, 1.1, 0), M.snow, { color: 0xf6f9ff, castShadow: false });
      b.add(rbox(0.2, 0.75, gz1 - gz0 - 0.3, 0.08), mat(sx * (X - 0.45), -0.12, 0), M.dark, { color: 0x10121c, castShadow: false });
    }
    if (this.opts.generated) buildCastleWalls(b, M, glows);
    if (!this.opts.generated) {
    buildWall(b, M, { x0: -X, z0: -Z, x1: X, z1: -Z, inward: [0, 1] }, 1, glows, 0);
    buildWall(b, M, { x0: -X, z0: Z, x1: X, z1: Z, inward: [0, -1] }, 2, glows, 0);
    buildWall(b, M, { x0: -X, z0: -Z, x1: -X, z1: gz0, inward: [1, 0] }, 3, glows, 2);
    buildWall(b, M, { x0: -X, z0: gz1, x1: -X, z1: Z, inward: [1, 0] }, 4, glows, 2);
    buildWall(b, M, { x0: X, z0: -Z, x1: X, z1: gz0, inward: [-1, 0] }, 5, glows, 2);
    buildWall(b, M, { x0: X, z0: gz1, x1: X, z1: Z, inward: [-1, 0] }, 6, glows, 2);
    }
    // cobbled walkway ringing the outside of the wall (material richness on desktop framing)
    for (const sx of [-1, 1]) {
      for (let z = -Z - 1.6; z < Z + 1.6; z += 2.2) {
        if (Math.abs(z + 1.1) < 2.4) continue;
        b.add(rbox(2.3, 0.12, 2.18, 0.05), mat(sx * (X + 1.75), 0.0, z + 1.1, 0, 0, 0), M.stone, { color: 0xaeb0c8, worldUV: 0.9, castShadow: false });
      }
    }
    for (const sz of [-1, 1]) for (let x = -X - 2.9; x < X + 2.9; x += 2.2) b.add(rbox(2.18, 0.12, 2.3, 0.05), mat(x + 1.1, 0.0, sz * (Z + 1.75)), M.stone, { color: 0xaeb0c8, worldUV: 0.9, castShadow: false });
    // snow drifts banked against the outside of the walls
    const rr = mulberry32(55);
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1;
      const z = -Z + (i / 26) * Z * 2 + rr();
      if (Math.abs(z) < 2) continue;
      b.add(sphere(1, 14, 8), mat(side * (X + 0.9 + rr() * 0.4), 0, z, 0, rr(), 0, 1.0 + rr() * 0.8, 0.45 + rr() * 0.25, 1.2 + rr()), M.snow, { color: 0xf4f8ff, castShadow: false });
    }
    // soft snow banks along the inside foot of the walls (outside the deploy margin, low: never blocks play)
    if (!this.opts.generated) for (let i = 0; i < 40; i++) {
      const sideX = i % 2 ? 1 : -1;
      const z = -HALF_H + 0.6 + ((i >> 1) / 20) * (H - 1.2) + rr() * 0.6;
      if (Math.abs(z) < 1.8) continue;
      b.add(sphere(1, 12, 6), mat(sideX * (HALF_W - 0.05), 0, z, 0, rr(), 0, 0.55 + rr() * 0.3, 0.22 + rr() * 0.12, 0.8 + rr() * 0.5), M.snow, { color: 0xf4f8ff, castShadow: false });
    }
    // generated arena (CD review #1): soft noise drifts piled against the inner foot of the side walls — render only,
    // low (<0.3) and narrow (0.55 tiles), so they never hide troops or change the playable area
    if (this.opts.generated) for (const sideX of [-1, 1]) for (let z = -HALF_H + 1.2; z < HALF_H - 1.2; z += 1.55) {
      if (Math.abs(z) < 2.4) continue; // river banks
      const len = 1.35 + rr() * 0.5;
      b.add(snowPillow(len, 0.26 + rr() * 0.08, 0.6, z * 1.9 + sideX), mat(sideX * (HALF_W - 0.22), 0.1, z + rr() * 0.3, 0, Math.PI / 2, 0), M.snow, { color: 0xf4f8ff, castShadow: false });
    }
    if (!this.opts.generated) for (let i = 0; i < 18; i++) for (const sz of [-1, 1]) {
      const x = -HALF_W + 0.5 + (i / 17) * (W - 1);
      b.add(sphere(1, 12, 6), mat(x + rr() * 0.4, 0, sz * (HALF_H - 0.05), 0, rr(), 0, 0.8 + rr() * 0.4, 0.2 + rr() * 0.1, 0.5 + rr() * 0.2), M.snow, { color: 0xf4f8ff, castShadow: false });
    }
    for (let i = 0; i < 12; i++) {
      for (const side of [-1, 1]) b.add(sphere(1, 14, 8), mat(-X + (i + 0.5) * (2 * X / 12) + rr() * 0.5, 0, side * (Z + 0.95), 0, rr(), 0, 1.2 + rr(), 0.4 + rr() * 0.25, 0.9), M.snow, { color: 0xf4f8ff, castShadow: false });
    }

    // ---- towers & castles
    for (const team of [0, 1] as Team[]) {
      for (const L of TOWERS.layout) {
        const tv = buildTower(M, L.kind, vt(team)); // colours by display team (you = blue), position/keys by sim team
        const y = team === 0 ? L.y : H - L.y;
        simToWorld(L.x, y, tv.group.position);
        if (team === 1) tv.group.rotation.y = 0; // banners face the camera for both teams
        if (!this.opts.generated) tv.figureAnchor.add(buildKingFigure(M, vt(team), L.kind === 'castle'));
        s.add(tv.group);
        this.towers.set(`${team}${L.id}`, tv);
      }
    }
    // enemy back-wall banners on poles flanking the castle
    const candy = new THREE.MeshStandardMaterial({ map: (() => { const t = stripeTexture('#d8262c', '#ffffff', 10).clone(); t.repeat.set(3, 1); t.needsUpdate = true; return t; })(), roughness: 0.4 });

    // ---- set dressing (outside the playfield only)
    const dress = (fn: () => void) => { fn(); };
    dress(() => {
      // left side
      // generated mode: the TRELLIS cottage replaces these placeholder cabins (generatedEnv COTTAGE_SPOTS)
      if (!this.opts.generated) {
        glows.push(...cabin(b, M, -13.0, -9.5, Math.PI / 2, 1.35));
        glows.push(...cabin(b, M, -13.0, 8.5, Math.PI / 2, 1.35, 3.2, 2.6));
      }
      snowman(b, M, -11.6, 3.6, 1.05, 0.6);
      glows.push(...xmasTree(b, M, -11.9, -3.8, 1.15, 4));
      glows.push(lanternPost(b, M, -11.2, -13.2, 2.1), lanternPost(b, M, -11.2, 13.5, 2.1), lanternPost(b, M, -11.0, 1.9, 1.9));
      presentPile(b, M, -11.3, 5.8, 3); presentPile(b, M, -11.8, -6.4, 5); presentPile(b, M, -12.6, 14.8, 9);
      candyCane(b, candy, -10.9, 10.6, 0.9, 0.4); candyCane(b, candy, -11.1, -1.8, 0.8, -0.5);
      // right side
      if (!this.opts.generated) glows.push(...cabin(b, M, 13.0, -7.8, -Math.PI / 2, 1.35), ...cabin(b, M, 13.2, 16.9, -Math.PI / 2, 1.25), ...cabin(b, M, -13.0, -16.6, Math.PI / 2, 1.6, 3.8, 2.8));
      if (!this.opts.generated) glows.push(...marketStall(b, M, 13.0, 8.2, -Math.PI / 2, 1.05));
      glows.push(...xmasTree(b, M, 11.9, 3.9, 1.05, 6));
      glows.push(lanternPost(b, M, 11.2, -13.2, 2.1), lanternPost(b, M, 11.2, 13.5, 2.1), lanternPost(b, M, 11.0, -1.9, 1.9));
      presentPile(b, M, 11.6, 12.2, 11); presentPile(b, M, 11.5, -3.6, 13); presentPile(b, M, 12.4, -14.6, 15);
      candyCane(b, candy, 11.0, 5.9, 0.9, 2.6); candyCane(b, candy, 11.2, -10.8, 0.85, 2.2);
      barrel(b, M, 12.2, 5.6, 0.9); barrel(b, M, 11.7, 10.8, 0.8);
      glows.push(...stable(b, M, 13.4, -15.6, -Math.PI / 2, 1.0));
      glows.push(...xmasTree(b, M, -13.6, 15.6, 2.0, 12));
      presentPile(b, M, -12.0, 16.9, 41); presentPile(b, M, -14.9, 13.8, 43);
      for (const [x, z] of [[-11.2, 2.4], [11.2, -2.4], [-11.4, -2.6], [11.3, 2.7]] as [number, number][]) iceCrystals(b, M, x, z, Math.round(x * 13 + z));
      woodpile(b, M, -14.6, -4.9, 0.2); woodpile(b, M, 14.7, -3.6, -0.3); snowman(b, M, 12.3, -12.6, 1.0, -0.5); 
      sled(b, M, -14.7, 12.3, 0.6); sled(b, M, 14.6, 12.9, -0.5); candyCane(b, candy, 11.1, 1.8, 0.85, 2.0); candyCane(b, candy, -11.0, -8.4, 0.9, 0.2); candyCane(b, candy, -11.3, 16.4, 0.8, 0.9); candyCane(b, candy, 11.2, -16.0, 0.8, 2.4);
      for (const [x, z] of [[-14.6, -1.9], [14.6, 2.4], [-11.4, -13.4], [11.4, 13.6], [-11.6, 9.2], [11.7, -9.0]] as [number, number][]) presentPile(b, M, x, z, Math.round(x * 7 + z));
      glows.push(lanternPost(b, M, -14.6, 3.0, 2.0), lanternPost(b, M, 14.6, -2.4, 2.0));
      // back (behind the enemy castle) & front
      glows.push(...xmasTree(b, M, -7.5, -19.0, 1.4, 8), ...xmasTree(b, M, 7.5, -19.0, 1.4, 9));
      presentPile(b, M, -4.5, -18.6, 17); presentPile(b, M, 4.6, -18.4, 19);
      presentPile(b, M, -6.5, 18.6, 21); presentPile(b, M, 6.8, 18.4, 23);
      glows.push(lanternPost(b, M, -3.4, 18.3, 1.8), lanternPost(b, M, 3.4, 18.3, 1.8));
      // forest: on the lower ground around the terrace (+ a few on the terrace corners)
      const fr = mulberry32(101);
      const D = PLATEAU.drop;
      const onPlat = (x: number, z: number) => Math.abs(x) < PLATEAU.x && Math.abs(z) < PLATEAU.z;
      const spots: [number, number][] = [];
      for (let i = 0; i < 90; i++) {
        const x = (fr() - 0.5) * 80, z = (fr() - 0.5) * 80;
        if (Math.abs(x) < PLATEAU.x + 1.2 && Math.abs(z) < PLATEAU.z + 1.2) continue;
        spots.push([x, z]);
      }
      for (let i = 0; i < 26; i++) { const sx = i % 2 ? 1 : -1; spots.push([sx * (PLATEAU.x + 1.6 + fr() * 2.2), -PLATEAU.z + (i / 26) * PLATEAU.z * 2 + fr()]); }
      for (const [x, z] of [[-13.6, -19.6], [13.7, -19.4], [-14.6, 19.8], [14.8, 20.1], [-10.6, -20.3], [10.9, -20.4]] as [number, number][]) spots.push([x, z]);
      const blobs: [number, number, number, number][] = [];
      const genPines: { x: number; y: number; z: number; h: number; ry: number }[] = [];
      spots.forEach(([x, z], i) => {
        if (Math.abs(z) < 2.6 && Math.abs(x) < PLATEAU.x + 4) return; // keep the cascades clear
        const sc = 1.1 + fr() * 1.0, y0 = onPlat(x, z) ? 0 : -D;
        if (this.opts.generated) genPines.push({ x, y: y0, z, h: 2.7 * sc, ry: fr() * 6.28 }); else pine(b, M, x, z, sc, i + 1, y0, false);
        blobs.push([x, y0, z, 2.6 * sc]);
      });
      for (let i = 0; i < 22; i++) { const x = (fr() < 0.5 ? -1 : 1) * (PLATEAU.x + 2 + fr() * 14), z = (fr() - 0.5) * 50; if (Math.abs(z) > 3) rock(b, M, x, z, 0.8 + fr() * 1.3, i, -D); }
      this.treeBlobs = blobs;
      if (this.opts.generated) this.pineJob = placeInstanced(s, 'pine_lo', genPines, false) /* forest: 1.1k-tri pine (4k original kept for close views) */;
    });
    if (this.opts.generated) for (const [x, z] of LANTERN_SPOTS) glows.push({ pos: new THREE.Vector3(x, LANTERN_H * 0.62, z), size: 1.6, color: 0xffb35a, pool: 1.6 } as GlowSpot);
    // back-wall banners (enemy red) and front (player blue)
    if (!this.opts.generated) for (const [x, z, team] of [[-3.8, -HALF_H - 0.5, 1], [3.8, -HALF_H - 0.5, 1], [-3.8, HALF_H + 0.5, 0], [3.8, HALF_H + 0.5, 0]] as [number, number, Team][]) {
      b.add(rbox(0.14, 3.4, 0.14, 0.05), mat(x, 1.7, z), M.gold, { color: 0xe0a93b });
      b.add(sphere(0.14, 10, 8), mat(x, 3.5, z), M.gold, { color: 0xffd04a });
      if (team === 1) {
        const tower = this.towers.get('1C')!;
        void tower;
      }
      const bm = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.9), new THREE.MeshStandardMaterial({ map: (team === 1 ? bannerTex(1) : bannerTex(0)), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }));
      bm.position.set(x, 2.35, z + 0.1);
      bm.castShadow = true;
      s.add(bm);
      b.add(rbox(1.2, 0.08, 0.08, 0.03), mat(x, 3.28, z + 0.1), M.gold, { color: 0xe0a93b });
    }

    b.build(s);
    this.buildContactShadows();
    this.buildGlows(glows);
    this.buildSnow();

    // a few real warm point lights (≤4) for the lantern-lit feel near the action
    if (this.opts.quality.pointLights) {
      for (const [x, z] of [[-5.5, 0], [5.5, 0], [0, 10.2], [0, -15.8]] as [number, number][]) {
        const l = new THREE.PointLight(0xffb54a, 7, 7, 1.6);
        l.position.set(x, 1.6, z);
        s.add(l);
      }
    }
  }

  /** Soft dark decals at the base of big structures (cheap ambient occlusion). */
  private buildContactShadows() {
    const spots: [number, number, number, number][] = []; // x, z, sx, sz
    for (const t of this.towers.values()) { const w = t.kind === 'castle' ? 6.6 : 5.0; spots.push([t.group.position.x, t.group.position.z, w, w]); }
    const X = HALF_W + 0.5, Z = HALF_H + 0.5;
    for (let z = -Z; z <= Z; z += 1.6) { if (Math.abs(z) < 1.6) continue; spots.push([-X + 0.7, z, 1.6, 2.2], [X - 0.7, z, 1.6, 2.2]); }
    for (let x = -X; x <= X; x += 1.6) spots.push([x, -Z + 0.7, 2.2, 1.6], [x, Z - 0.7, 2.2, 1.6]);
    for (const br of ARENA.bridges) for (const sz of [-1, 1]) spots.push([br.x - HALF_W, sz * 2.0, 3.6, 1.4]);
    const m = new THREE.MeshBasicMaterial({ map: glowTexture('rgba(40,50,80,1)', 'rgba(40,50,80,0)'), transparent: true, opacity: 0.4, depthWrite: false });
    const all = spots.map(([x, z, sx, sz]) => [x, 0.02, z, sx, sz]).concat(this.treeBlobs.map(([x, y, z, r]) => [x, y + 0.04, z, r, r]));
    const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m, all.length);
    all.forEach(([x, y, z, sx, sz], i) => inst.setMatrixAt(i, mat(x, y, z, 0, 0, 0, sx, 1, sz)));
    inst.renderOrder = 1;
    this.scene.add(inst);
  }

  private buildGlows(glows: GlowSpot[]) {
    // halos: one Points draw call with per-point size
    const n = glows.length;
    const pos = new Float32Array(n * 3), size = new Float32Array(n), col = new Float32Array(n * 3);
    glows.forEach((g, i) => {
      pos.set([g.pos.x, g.pos.y, g.pos.z], i * 3);
      size[i] = g.size;
      const c = new THREE.Color(g.color ?? 0xffb35a);
      col.set([c.r, c.g, c.b], i * 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.glowMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: glowTexture() }, uScale: { value: 400 }, uTime: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale; uniform float uTime;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          float flick = 0.92 + 0.08 * sin(uTime * 7.0 + position.x * 3.1 + position.z * 1.7);
          gl_PointSize = min(110.0, size * 0.7 * flick * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uMap; varying vec3 vC; void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb * t.a * 1.05, 1.0); }`,
    });
    const pools = glows.filter((g) => g.pool);
    const pm = new THREE.MeshBasicMaterial({ map: glowTexture('rgba(255,179,107,1)', 'rgba(255,130,40,0)'), transparent: true, opacity: this.opts.generated ? 0.62 : 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: !!this.opts.generated });
    const pinst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pm, pools.length);
    pools.forEach((g, i) => pinst.setMatrixAt(i, mat(g.pos.x, 0.04 + (Math.abs(g.pos.z) < 2.3 && Math.abs(Math.abs(g.pos.x) - 5.5) < 2 ? 0.22 : 0), g.pos.z, 0, 0, 0, g.pool! * (this.opts.generated ? 1.75 : 1.4), 1, g.pool! * (this.opts.generated ? 1.75 : 1.4))));
    pinst.renderOrder = 2;
    this.scene.add(pinst);
    const pts = new THREE.Points(geo, this.glowMat);
    pts.renderOrder = 5;
    pts.frustumCulled = false;
    this.scene.add(pts);
  }

  private buildSnow() {
    const n = this.opts.quality.snowCount;
    const r = mulberry32(9);
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos.set([(r() - 0.5) * 50, r() * 18, (r() - 0.5) * 50], i * 3); rnd[i] = r(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
    this.snowMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMap: { value: dotTexture() }, uScale: { value: 300 } },
      transparent: true, depthWrite: false,
      vertexShader: `attribute float rnd; uniform float uTime; uniform float uScale; varying float vA;
        void main(){ vec3 p = position; float fall = uTime * (0.8 + rnd * 0.7);
          p.y = mod(p.y - fall, 18.0); p.x += sin(uTime * 0.6 + rnd * 20.0) * 0.6; p.z += cos(uTime * 0.5 + rnd * 13.0) * 0.4;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(9.0, (0.06 + rnd * 0.07) * uScale / -mv.z); vA = (0.55 + rnd * 0.45) * smoothstep(6.0, 14.0, -mv.z);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uMap; varying float vA; void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(1.0, 1.0, 1.0, t.a * vA * 0.9); }`,
    });
    this.snow = new THREE.Points(g, this.snowMat);
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 10;
    this.scene.add(this.snow);
  }

  /** Fit the arena into the viewport for any aspect ratio, leaving room for HUD bands. */
  frame(width: number, height: number, insets = { top: 0.06, bottom: 0.2 }) {
    const aspect = width / height;
    const cam = this.camera;
    cam.aspect = aspect;
    const portrait = aspect < 0.9;
    // Camera candidates (Loop 1). A = moderate top-down, B = low cinematic, C = balanced competitive.
    const preset = CAMERA_PRESETS[cameraPresetId()];
    const pv = portrait ? preset.portrait : preset.landscape;
    cam.fov = pv.fov;
    const pitch = THREE.MathUtils.degToRad(pv.pitch);
    const dir = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
    const fitPts: THREE.Vector3[] = [];
    // Everything that matters must project inside the safe rect (viewport minus HUD bands):
    // the playable floor, both king towers (with their kings) and, for the looser presets, the wall tops.
    const ex = HALF_W + pv.margin, ez = HALF_H + pv.margin;
    const nearZ = portrait ? ez : HALF_H - 0.1; // landscape: the near back wall may tuck under the card bar
    for (const x of [-ex, ex]) for (const z of [-ez, nearZ]) for (const y of [0, pv.wallY]) fitPts.push(new THREE.Vector3(x, y, z));
    for (const z of [-13, 13]) for (const x of [-2.4, 2.4]) fitPts.push(new THREE.Vector3(x, 0, z + (z < 0 ? -2.4 : 2.4)), new THREE.Vector3(x, 4.6, z));
    fitPts.push(new THREE.Vector3(0, 6.6, -13));
    const yTop = 1 - insets.top * 2, yBot = -1 + insets.bottom * 2, xm = pv.xm;
    let dist = 50;
    const target = new THREE.Vector3(0, 0, 0);
    const v = new THREE.Vector3();
    const measure = (tz: number, d: number) => {
      target.z = tz;
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      let minX = 9, maxX = -9, minY = 9, maxY = -9;
      for (const p of fitPts) { v.copy(p).project(cam); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
      return { rw: (maxX - minX) / (2 * xm), rh: (maxY - minY) / (yTop - yBot), cy: (maxY + minY) / 2 };
    };
    const want = (yTop + yBot) / 2;
    let tz = 0;
    for (let it = 0; it < 30; it++) {
      // Newton step on the vertical centre, then rescale distance to fit
      const m0 = measure(tz, dist), m1 = measure(tz + 0.05, dist);
      const dcy = (m1.cy - m0.cy) / 0.05;
      if (Math.abs(dcy) > 1e-6) tz -= (m0.cy - want) / dcy;
      const m = measure(tz, dist);
      dist *= Math.max(m.rw, m.rh);
    }
    // portrait is width-bound: use part of the spare height to sit the arena lower, next to the cards
    // (thumb reach), leaving the depth band (trees, sky) above rather than an empty terrace below.
    if (portrait) {
      const m = measure(tz, dist);
      const slack = (1 - m.rh) * (yTop - yBot);
      const want2 = want - slack * 0.42;
      for (let it = 0; it < 12; it++) {
        const a = measure(tz, dist), c = measure(tz + 0.05, dist);
        const d = (c.cy - a.cy) / 0.05; if (Math.abs(d) > 1e-6) tz -= (a.cy - want2) / d;
      }
    }
    measure(tz, dist);
    // fog only past the far end of the terrace: the arena itself stays crisp
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist + 14; fog.far = dist + 70;
    this.baseCam.pos.copy(cam.position);
    this.baseCam.target.copy(target);
    this.cameraTarget.copy(target);
    const glowScale = height / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    this.glowMat.uniforms.uScale.value = glowScale;
    this.snowMat.uniforms.uScale.value = glowScale;
  }

  /** Victory/defeat: push the camera in toward a world point. */
  pushIn(to: THREE.Vector3) { this.push = { to: to.clone(), t: 0 }; }

  towerAt(team: Team, slot: string) { return this.towers.get(`${team}${slot}`); }

  update(dt: number) {
    this.time += dt;
    this.river.update(this.time);
    this.snowMat.uniforms.uTime.value = this.time;
    this.glowMat.uniforms.uTime.value = this.time;
    for (const t of this.towers.values()) t.update(dt);
    if (this.push) {
      this.push.t = Math.min(1, this.push.t + dt / 2.2);
      const e = 1 - Math.pow(1 - this.push.t, 3);
      // clamp the push-in inside the arena so the frame never fills with off-field props
      const to = this.push.to.clone();
      to.x = THREE.MathUtils.clamp(to.x, -4, 4);
      to.z = THREE.MathUtils.clamp(to.z, -9, 9);
      const tgt = this.baseCam.target.clone().lerp(to, e * 0.3);
      const off = this.baseCam.pos.clone().sub(this.baseCam.target).multiplyScalar(1 - e * 0.12);
      this.camera.position.copy(tgt).add(off);
      this.camera.lookAt(tgt);
    }
  }

  dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
}

export type CameraPresetId = 'A' | 'B' | 'C';
interface CamView { pitch: number; fov: number; margin: number; wallY: number; xm: number }
export const CAMERA_PRESETS: Record<CameraPresetId, { portrait: CamView; landscape: CamView }> = {
  // A: moderate angled top-down (close to the previous camera, tighter fit)
  A: { portrait: { pitch: 58, fov: 36, margin: 0.6, wallY: 1.2, xm: 0.98 }, landscape: { pitch: 54, fov: 32, margin: 0.8, wallY: 1.2, xm: 0.94 } },
  // B: low cinematic
  B: { portrait: { pitch: 40, fov: 40, margin: 0.0, wallY: 0, xm: 1.0 }, landscape: { pitch: 37, fov: 36, margin: 0.3, wallY: 0, xm: 0.97 } },
  // C: balanced competitive
  // C: balanced competitive (critic loop 1: blend of B's depth and C's framing; desktop framed by height like B)
  C: { portrait: { pitch: 44, fov: 36, margin: 0, wallY: 0, xm: 1.0 }, landscape: { pitch: 40, fov: 30, margin: 0.4, wallY: 0, xm: 0.96 } },
};
export const DEFAULT_CAMERA: CameraPresetId = 'C';
export function cameraPresetId(): CameraPresetId {
  try { const q = new URLSearchParams(window.location.search).get('cam')?.toUpperCase(); if (q === 'A' || q === 'B' || q === 'C') return q; } catch { /* ssr */ }
  return DEFAULT_CAMERA;
}

export function groundHeightAt(x: number, z: number): number {
  for (const br of ARENA.bridges) if (Math.abs(x - (br.x - HALF_W)) < br.halfWidth + 0.2) return bridgeDeckY(z);
  return 0;
}

import { bannerTexture } from '../textures';
function bannerTex(team: Team) { return bannerTexture(team === 0 ? 'crown' : 'snowflake', team === 0 ? '#2f6fd8' : '#c4241f', '#ffe08a'); }
