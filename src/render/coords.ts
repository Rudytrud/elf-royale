// Sim (tile) space -> world space. Sim: x in [0,18], y in [0,32], team 0 at y≈0 (bottom of screen).
// World: X right, Y up, Z toward the camera. Arena centred on the origin.
import * as THREE from 'three';
import { ARENA } from '../sim/config';

export const HALF_W = ARENA.width / 2; // 9
export const HALF_H = ARENA.height / 2; // 16

export function simToWorld(x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x - HALF_W, 0, HALF_H - y);
}
export function worldToSim(v: THREE.Vector3): { x: number; y: number } {
  return { x: v.x + HALF_W, y: HALF_H - v.z };
}
/** facing radians (0 = +x sim) -> rotation.y in world for a model facing +Z by default */
export function facingToRotY(f: number): number {
  // sim dir (cos f, sin f) -> world dir (cos f, 0, -sin f); model forward +Z -> atan2(dx, dz)
  return Math.atan2(Math.cos(f), -Math.sin(f));
}
