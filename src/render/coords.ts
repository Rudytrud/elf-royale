// Sim (tile) space -> world space. Sim: x in [0,18], y in [0,32], team 0 at y≈0 (bottom of screen).
// World: X right, Y up, Z toward the camera. Arena centred on the origin.
import * as THREE from 'three';
import { ARENA } from '../sim/config';

export const HALF_W = ARENA.width / 2; // 9
export const HALF_H = ARENA.height / 2; // 16

// Online battles: the player in seat 1 is sim team 1 (top). Their view is rotated 180° so their own
// towers are at the bottom and drawn in blue; the sim itself is untouched. Set before building a scene.
let FLIP = 0 as 0 | 1;
export function setViewFlip(flip: boolean) { FLIP = flip ? 1 : 0; }
export function viewFlipped() { return FLIP === 1; }
/** sim team -> display team (0 = you / blue at the bottom, 1 = opponent / red at the top) */
export function vt<T extends 0 | 1>(team: T): 0 | 1 { return (team ^ FLIP) as 0 | 1; }

export function simToWorld(x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
  return FLIP ? out.set(HALF_W - x, 0, y - HALF_H) : out.set(x - HALF_W, 0, HALF_H - y);
}
export function worldToSim(v: THREE.Vector3): { x: number; y: number } {
  return FLIP ? { x: HALF_W - v.x, y: v.z + HALF_H } : { x: v.x + HALF_W, y: HALF_H - v.z };
}
/** facing radians (0 = +x sim) -> rotation.y in world for a model facing +Z by default */
export function facingToRotY(f: number): number {
  // sim dir (cos f, sin f) -> world dir (cos f, 0, -sin f); model forward +Z -> atan2(dx, dz)
  const g = FLIP ? f + Math.PI : f;
  return Math.atan2(Math.cos(g), -Math.sin(g));
}
