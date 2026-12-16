// Shared materials for the arena (one instance each, reused everywhere).
import * as THREE from 'three';
import { stoneBlockTextures, woodTextures, snowTextures, shingleTexture, stripeTexture } from './textures';

let M: ReturnType<typeof make> | null = null;

function make() {
  const st = stoneBlockTextures(), wd = woodTextures(), sn = snowTextures();
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...p });
  return {
    stone: std({ map: st.map, normalMap: st.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.88 }),
    stoneSmooth: std({ roughness: 0.85 }),
    snow: std({ map: sn.map, normalMap: sn.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.93, color: 0xdbe4f1 }), // soft, slightly cool; never clips to pure white
    wood: std({ map: wd.map, normalMap: wd.normalMap, roughness: 0.8 }),
    paint: std({ roughness: 0.6 }),
    cloth: std({ roughness: 0.92, side: THREE.DoubleSide }),
    gold: std({ roughness: 0.35, metalness: 0.75, color: 0xffffff }),
    foliage: std({ roughness: 0.9, flatShading: false }),
    shiny: std({ roughness: 0.2, metalness: 0.3 }),
    roof: std({ map: shingleTexture('#9b2f2a'), roughness: 0.8 }),
    awning: new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.85, side: THREE.DoubleSide }),
    // emissive bits (windows, lantern glass, fairy lights, star)
    glowWarm: new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xffa53a, emissiveIntensity: 3.2, roughness: 0.4, vertexColors: true }),
    glowWindow: new THREE.MeshStandardMaterial({ color: 0xffc36a, emissive: 0xffa040, emissiveIntensity: 3.6, roughness: 0.5 }),
    fairy: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    ice: new THREE.MeshStandardMaterial({ color: 0xcfeeff, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.92, emissive: 0x3a7fb8, emissiveIntensity: 0.25 }),
    dark: std({ roughness: 0.9, color: 0x222433 }),
  };
}

export function materials() {
  if (!M) M = make();
  return M;
}
export type Mats = ReturnType<typeof materials>;
