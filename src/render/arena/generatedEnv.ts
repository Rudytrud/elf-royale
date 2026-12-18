// Overhaul battlefield dressing from generated (TRELLIS.2) environment models.
// Replaces the procedural towers / bridges / perimeter walls / set dressing when ArenaOptions.generated is on.
// Every asset is a GLB in public/models/env/ normalized to height 1 (base at y=0, centred).
import * as THREE from 'three';
import { loadGLB } from '../../assets/loader';
import { ARENA, TOWERS } from '../../sim/config';
import { HALF_W, HALF_H } from '../coords';
import { RIVER } from './river';
import type { TowerView } from './towers';
import { getSharedEnv } from '../lighting2';

type Team = 0 | 1;
let envDir = 'env';
/** diagnostics: load the untouched generator output (env_orig) instead of the texture-fixed set */
export function setEnvDir(d: 'env' | 'env_orig') { envDir = d; }
const ENV = (n: string) => `${envDir}/${n}.glb`;
const cache = new Map<string, Promise<THREE.Object3D>>();
function model(name: string): Promise<THREE.Object3D> {
  let p = cache.get(name);
  if (!p) {
    p = loadGLB(ENV(name)).then((g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true; m.receiveShadow = true;
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.side = THREE.DoubleSide; // generated meshes have mixed winding
          mat.roughness = Math.max(mat.roughness, 0.45); mat.metalness = Math.min(mat.metalness, 0.6); mat.envMap = null;
          if (mat.map) { mat.map.colorSpace = THREE.SRGBColorSpace; mat.map.anisotropy = 4; }
        }
      });
      return g.scene;
    });
    cache.set(name, p);
  }
  return p;
}

/** Recolour a hue band (e.g. red banners → team blue) in a cloned material. */
function hueSwap(root: THREE.Object3D, fromHue: number, toHue: number, width = 0.06) {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const mat = (m.material as THREE.MeshStandardMaterial).clone(); m.material = mat;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uFrom = { value: fromHue }; sh.uniforms.uTo = { value: toHue }; sh.uniforms.uW = { value: width };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uFrom, uTo, uW;
vec3 _rgb2hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);}
vec3 _hsv2rgb(vec3 c){vec4 K=vec4(1.,2./3.,1./3.,3.);vec3 p=abs(fract(c.xxx+K.xyz)*6.-K.www);return c.z*mix(K.xxx,clamp(p-K.xxx,0.,1.),c.y);}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 h=_rgb2hsv(diffuseColor.rgb); float dh=abs(fract(h.x-uFrom+0.5)-0.5);
  float k=(1.-smoothstep(uW*0.6,uW,dh))*smoothstep(0.35,0.5,h.y);
  diffuseColor.rgb=mix(diffuseColor.rgb,_hsv2rgb(vec3(uTo,h.y,h.z*1.05)),k); }`);
    };
    mat.customProgramCacheKey = () => `hue${fromHue}_${toHue}`;
  });
}

async function place(parent: THREE.Object3D, name: string, x: number, z: number, height: number, rotY = 0, y = 0) {
  const src = await model(name);
  const o = src.clone(true);
  o.scale.setScalar(height); o.position.set(x, y, z); o.rotation.y = rotY;
  parent.add(o);
  return o;
}

export const LANTERN_H = 1.7;
/** [x, z, rotY, height]: same spots and sizes as the procedural cabins they replace (model footprint 0.88 x 0.8 per unit height) */
export const COTTAGE_SPOTS: [number, number, number, number][] = [
  [-13.0, -9.5, Math.PI / 2, 4.0], [-13.0, 8.5, Math.PI / 2, 4.0], [13.0, -7.8, -Math.PI / 2, 4.0],
  [13.2, 16.9, -Math.PI / 2, 3.7], [-13.0, -16.6, Math.PI / 2, 4.7]];
export const LANTERN_SPOTS: [number, number][] = (() => {
  const W = HALF_W, H = HALF_H;
  return [[-W - 2.0, -5.2], [W + 2.0, 5.2], [-W - 2.0, 11.4], [W + 2.0, -11.6], [-3.6, H + 2.2], [3.6, H + 2.2], [-3.6, -H - 2.2], [3.6, -H - 2.2],
    // village band behind the far wall + river-side lamps (CD review #1: empty top band and bare sides)
    [-8.2, -H - 4.0], [8.2, -H - 4.0], [0, -H - 6.4], [-W - 2.4, 1.6], [W + 2.4, -1.6]];
})();

/** Visual tower heights. Models are normalised to height 1; footprint = height x model aspect
 *  (king_tower 0.86 wide, arena_tower 1.2 wide). Gameplay hitboxes: castle radius 2.0, tower radius 1.5. */
const BASE_TOWER_HEIGHT = { castle: 5.9, tower: 4.1 };
/** Castle-proportion candidates (owner directive Dec 16): multipliers on BASE_TOWER_HEIGHT. */
export const TOWER_SCALE_CANDIDATES: Record<string, { castle: number; tower: number }> = {
  current: { castle: 1, tower: 1 },
  A: { castle: 0.8, tower: 0.8 },
  B: { castle: 0.65, tower: 0.75 },
  C: { castle: 0.6, tower: 0.7 },
  // D: critics' hybrid (visual + gameplay + mobile UX, Dec 16): side towers -30% (C), king -28% on a plinth that
  // exactly covers its 4x4-tile hitbox, so the king stays the widest building and there is no invisible wall.
  D: { castle: 0.72, tower: 0.7 },
};
export const DEFAULT_TOWER_SCALE = 'D';
export function towerScaleId(): string {
  try { const q = new URLSearchParams(location.search).get('towers'); if (q && q in TOWER_SCALE_CANDIDATES) return q; } catch { /* ssr */ }
  return DEFAULT_TOWER_SCALE;
}
const TS = TOWER_SCALE_CANDIDATES[towerScaleId()];
export const TOWER_SCALE = TS;
export const GEN_TOWER_HEIGHT = { castle: BASE_TOWER_HEIGHT.castle * TS.castle, tower: BASE_TOWER_HEIGHT.tower * TS.tower };

/** Fill each TowerView body with the generated tower model (team 0 banners recoloured blue). */
const PLINTH_H = 0.28;
let plinthProto: THREE.Group | null = null;
function plinth(): THREE.Group {
  if (!plinthProto) {
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0x9c9aa6, roughness: 0.88 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.4, metalness: 0.6 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xdbe4f1, roughness: 0.93 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, PLINTH_H, 4.0), stone); base.position.y = PLINTH_H / 2;
    const lip = new THREE.Mesh(new THREE.BoxGeometry(4.06, 0.05, 4.06), trim); lip.position.y = PLINTH_H - 0.02;
    const drift = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.04, 3.7), snow); drift.position.y = PLINTH_H + 0.02;
    for (const m of [base, lip, drift]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    plinthProto = g;
  }
  return plinthProto.clone(true);
}

export async function dressTowers(towers: Map<string, TowerView>) {
  const jobs: Promise<void>[] = [];
  for (const tv of towers.values()) {
    jobs.push((async () => {
      const name = tv.kind === 'castle' ? 'king_tower' : 'arena_tower';
      const h = GEN_TOWER_HEIGHT[tv.kind];
      const src = await model(name);
      const o = src.clone(true); o.scale.setScalar(h);
      // banners face the camera (player sits at +z): models face +z already
      if (tv.team === 0) hueSwap(o, 0.995, 0.6, 0.07);
      for (const c of [...tv.body.children]) tv.body.remove(c);
      tv.body.add(o);
      if (tv.kind === 'castle') {
        // king plinth = gameplay footprint (TOWERS.castle.radius 2.0 -> 4x4 tiles): troops visibly stop at its edge
        const pl = plinth(); o.position.y = PLINTH_H; tv.body.add(pl);
      }
      const top = h + (tv.kind === 'castle' ? PLINTH_H : 0);
      tv.figureAnchor.position.set(0, top - 0.05, 0);
      tv.barAnchor.position.set(0, top + (tv.kind === 'castle' ? 1.55 : 0.5), 0); // king bar clears the king figure
      tv.muzzle.position.set(0, top * 0.92, 0.2);
    })());
  }
  await Promise.all(jobs);
}

/** Bridges, perimeter walls, trees, lanterns, market, presents… laid out after the approved battlefield mockup. */
export async function dressArena(scene: THREE.Scene) {
  const g = new THREE.Group(); g.name = 'generated-dressing'; scene.add(g);
  const W = HALF_W, H = HALF_H;
  const jobs: Promise<unknown>[] = [];
  // bridges span the river along z
  // bridges: procedural plank bridges (structures.ts) read better than the generated mesh at gameplay distance
  let s = 12345; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // perimeter walls + corner/gate towers are built in castleWalls.ts; lanterns line the outer walkway
  for (const [x, z] of LANTERN_SPOTS) jobs.push(place(g, 'lantern', x, z, LANTERN_H));
  // set dressing: market, presents, candy canes, rocks, banners
  jobs.push(place(g, 'market_stall', W + 3.2, 7.5, 2.4, -Math.PI / 2));
  jobs.push(place(g, 'market_stall', -W - 3.2, -8.5, 2.4, Math.PI / 2));
  for (const [x, z, h] of [[W + 2.2, 11.2, 0.8], [-W - 2.1, 5.2, 0.75], [W + 2.0, -6.4, 0.7], [-W - 2.3, -12.5, 0.8], [-4.5, -H - 1.8, 0.75], [4.8, H + 1.8, 0.75]]) jobs.push(place(g, 'presents', x, z, h, rnd() * 6));
  for (const [x, z] of [[W + 1.6, 3.2], [-W - 1.6, -3.4], [W + 1.7, -12.8], [-W - 1.7, 12.6]]) jobs.push(place(g, 'candy_cane', x, z, 1.4, rnd() * 6));
  for (const [x, z] of [[-W - 3.6, 1.8], [W + 3.8, -2.2], [-W - 4.6, 14.5], [W + 4.2, -15.2]]) jobs.push(place(g, 'snow_rock', x, z, 0.9 + rnd() * 0.5, rnd() * 6));
  // village band behind the far wall: stalls facing the arena, gift piles, candy canes, rocks
  jobs.push(place(g, 'market_stall', -5.6, -H - 5.2, 2.5, 0));
  jobs.push(place(g, 'market_stall', 5.8, -H - 5.4, 2.5, 0.15));
  for (const [x, z, h] of [[-2.2, -H - 4.0, 0.8], [2.4, -H - 4.4, 0.85], [-10.4, -H - 3.0, 0.75], [10.6, -H - 3.2, 0.8], [0.4, -H - 8.2, 0.9]]) jobs.push(place(g, 'presents', x, z, h, rnd() * 6));
  for (const [x, z] of [[-7.2, -H - 3.2], [7.0, -H - 3.0], [-3.8, -H - 7.0], [3.9, -H - 7.2]]) jobs.push(place(g, 'candy_cane', x, z, 1.5, rnd() * 6));
  for (const [x, z] of [[-11.8, -H - 6.0], [12.2, -H - 6.4]]) jobs.push(place(g, 'snow_rock', x, z, 1.1 + rnd() * 0.5, rnd() * 6));
  // village cottages (generated, Dec 18) in the old placeholder-cabin spots; the door (+Z in the model) faces the arena
  for (const [x, z, ry, h] of COTTAGE_SPOTS) jobs.push(place(g, 'cottage', x, z, h, ry));
  // river-side props on both outer walkways
  jobs.push(place(g, 'presents', -W - 3.0, 2.6, 0.75, rnd() * 6), place(g, 'presents', W + 3.0, -2.8, 0.75, rnd() * 6));
  for (const [x, z, r] of [[-3.4, -H - 0.14, 0], [3.4, -H - 0.14, 0], [-3.4, H + 0.14, Math.PI], [3.4, H + 0.14, Math.PI]] as [number, number, number][]) jobs.push(place(g, 'banner', x, z, 1.7, r, 0.3));
  await Promise.all(jobs);
  return g;
}

export const GENERATED_ENV_ASSETS = ['king_tower', 'arena_tower', 'bridge', 'wall', 'pine', 'lantern', 'market_stall', 'presents', 'banner', 'candy_cane', 'snow_rock', 'cottage'];
void TOWERS;

/** Many copies of one generated model as InstancedMeshes (one per sub-mesh): forests, rock fields. */
export async function placeInstanced(parent: THREE.Object3D, name: string, items: { x: number; y: number; z: number; h: number; ry: number }[], castShadow = false) {
  if (!items.length) return;
  const src = await model(name);
  src.updateMatrixWorld(true);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  // split into spatial chunks so off-screen groups are frustum-culled (one instanced mesh never culls)
  const chunks = new Map<string, typeof items>();
  for (const it of items) { const k = `${Math.floor(it.x / 26)},${Math.floor(it.z / 26)}`; (chunks.get(k) ?? chunks.set(k, []).get(k)!).push(it); }
  for (const list of chunks.values()) {
    src.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
      const im = new THREE.InstancedMesh(geo, mesh.material, list.length);
      list.forEach((it, i) => { q.setFromAxisAngle(up, it.ry); m4.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.h, it.h, it.h)); im.setMatrixAt(i, m4); });
      im.castShadow = castShadow; im.receiveShadow = true; im.name = `inst:${name}`;
      im.computeBoundingSphere();
      parent.add(im);
    });
  }
}
