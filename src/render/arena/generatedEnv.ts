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
export const LANTERN_SPOTS: [number, number][] = (() => {
  const W = HALF_W, H = HALF_H;
  return [[-W - 2.0, -5.2], [W + 2.0, 5.2], [-W - 2.0, 11.4], [W + 2.0, -11.6], [-3.6, H + 2.2], [3.6, H + 2.2], [-3.6, -H - 2.2], [3.6, -H - 2.2]];
})();

export const GEN_TOWER_HEIGHT = { castle: 5.9, tower: 4.1 };

/** Fill each TowerView body with the generated tower model (team 0 banners recoloured blue). */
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
      tv.figureAnchor.position.set(0, h - 0.05, 0);
      tv.barAnchor.position.set(0, h + 0.75, 0);
      tv.muzzle.position.set(0, h * 0.92, 0.2);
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
  for (const [x, z, r] of [[-3.4, -H - 0.14, 0], [3.4, -H - 0.14, 0], [-3.4, H + 0.14, Math.PI], [3.4, H + 0.14, Math.PI]] as [number, number, number][]) jobs.push(place(g, 'banner', x, z, 1.7, r, 0.3));
  await Promise.all(jobs);
  return g;
}

export const GENERATED_ENV_ASSETS = ['king_tower', 'arena_tower', 'bridge', 'wall', 'pine', 'lantern', 'market_stall', 'presents', 'banner', 'candy_cane', 'snow_rock'];
void TOWERS;

/** Many copies of one generated model as InstancedMeshes (one per sub-mesh): forests, rock fields. */
export async function placeInstanced(parent: THREE.Object3D, name: string, items: { x: number; y: number; z: number; h: number; ry: number }[], castShadow = false) {
  if (!items.length) return;
  const src = await model(name);
  src.updateMatrixWorld(true);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  src.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
    const im = new THREE.InstancedMesh(geo, mesh.material, items.length);
    items.forEach((it, i) => { q.setFromAxisAngle(up, it.ry); m4.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.h, it.h, it.h)); im.setMatrixAt(i, m4); });
    im.castShadow = castShadow; im.receiveShadow = true;
    im.computeBoundingSphere();
    parent.add(im);
  });
}
