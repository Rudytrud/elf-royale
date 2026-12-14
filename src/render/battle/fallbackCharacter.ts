// Temporary code-sculpted character rig used until src/assets/characterFactory.ts lands
// (and as a safety net if a real model fails to load). Same CharacterRig contract.
import * as THREE from 'three';
import type { CharacterConfig } from '../../game/characterConfig';
import type { Team } from '../../sim/types';
import type { CharacterRig, AnimName } from './adapters';

const skin = 0xf1c6a2;
const geo = {
  sphere: new THREE.SphereGeometry(1, 18, 14),
  cone: new THREE.ConeGeometry(1, 1, 16),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  capsule: new THREE.CapsuleGeometry(1, 1, 4, 10),
  torus: new THREE.TorusGeometry(1, 0.3, 8, 18),
  ico: new THREE.IcosahedronGeometry(1, 1),
};
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function m(color: number | string, rough = 0.6, metal = 0, emissive = 0): THREE.MeshStandardMaterial {
  const k = `${color}|${rough}|${metal}|${emissive}`;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: emissive || 0x000000, emissiveIntensity: emissive ? 0.4 : 0 }));
  return matCache.get(k)!;
}
function part(g: THREE.BufferGeometry, mt: THREE.Material, p: [number, number, number], s: [number, number, number] | number, r: [number, number, number] = [0, 0, 0]) {
  const mesh = new THREE.Mesh(g, mt);
  mesh.position.set(...p);
  if (typeof s === 'number') mesh.scale.setScalar(s); else mesh.scale.set(...s);
  mesh.rotation.set(...r);
  mesh.castShadow = true;
  return mesh;
}

interface Limbs { body: THREE.Group; armL: THREE.Group; armR: THREE.Group; legL: THREE.Group; legR: THREE.Group; head: THREE.Group; belt?: THREE.Mesh }

function humanoid(o: { coat: number; pants: number; head: number; hat?: 'elf' | 'santa' | 'shako' | 'crown' | 'horns' | 'none'; hatColor?: number; beard?: number; scale?: number; weapon?: 'sword' | 'bow' | 'staff' | 'sabre' | 'daggers' | 'axe' | 'lance' | 'none'; ears?: boolean; bulk?: number }): Limbs & { root: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bulk = o.bulk ?? 1;
  const L: Limbs = { body, armL: new THREE.Group(), armR: new THREE.Group(), legL: new THREE.Group(), legR: new THREE.Group(), head: new THREE.Group() };
  // legs (pivot at hip)
  for (const [g, dx] of [[L.legL, -0.13], [L.legR, 0.13]] as [THREE.Group, number][]) {
    g.position.set(dx * bulk, 0.42, 0);
    g.add(part(geo.capsule, m(o.pants, 0.8), [0, -0.2, 0], [0.09 * bulk, 0.18, 0.09 * bulk]));
    g.add(part(geo.sphere, m(0x2a1c14, 0.7), [0, -0.38, 0.04], [0.11 * bulk, 0.07, 0.15]));
    body.add(g);
  }
  // torso (pear)
  const torso = new THREE.LatheGeometry([0.001, 0.2, 0.25, 0.27, 0.24, 0.17, 0.001].map((r, i) => new THREE.Vector2(r * bulk, i * 0.08)), 18);
  body.add(part(torso, m(o.coat, 0.75), [0, 0.36, 0], 1));
  const belt = part(geo.cyl, m(0x3a2214, 0.6), [0, 0.5, 0], [0.265 * bulk, 0.05, 0.265 * bulk]);
  body.add(belt);
  L.belt = belt;
  body.add(part(geo.cyl, m(0xe0a93b, 0.3, 0.8), [0, 0.5, 0.26 * bulk], [0.05, 0.06, 0.02], [Math.PI / 2, 0, 0]));
  // arms (pivot at shoulder)
  for (const [g, dx] of [[L.armL, -1], [L.armR, 1]] as [THREE.Group, number][]) {
    g.position.set(dx * 0.27 * bulk, 0.74, 0);
    g.add(part(geo.capsule, m(o.coat, 0.75), [dx * 0.03, -0.15, 0], [0.075 * bulk, 0.14, 0.075 * bulk], [0, 0, dx * 0.15]));
    g.add(part(geo.sphere, m(o.head === skin ? skin : o.head, 0.6), [dx * 0.06, -0.34, 0], 0.075 * bulk));
    body.add(g);
  }
  // head
  L.head.position.set(0, 0.92, 0);
  L.head.add(part(geo.sphere, m(o.head, 0.55), [0, 0.12, 0], 0.21));
  for (const dx of [-0.075, 0.075]) L.head.add(part(geo.sphere, m(0x111118, 0.3), [dx, 0.15, 0.18], 0.032));
  L.head.add(part(geo.sphere, m(o.head === skin ? 0xe7907a : 0xffffff, 0.5), [0, 0.1, 0.21], 0.04));
  if (o.ears) for (const dx of [-1, 1]) L.head.add(part(geo.cone, m(o.head, 0.55), [dx * 0.23, 0.16, -0.02], [0.05, 0.2, 0.04], [0, 0, -dx * 1.2]));
  if (o.beard !== undefined) L.head.add(part(geo.sphere, m(o.beard, 0.9), [0, 0.0, 0.08], [0.2, 0.2, 0.15]));
  const hc = o.hatColor ?? o.coat;
  switch (o.hat) {
    case 'elf':
      L.head.add(part(geo.cone, m(hc, 0.8), [0, 0.42, -0.05], [0.2, 0.42, 0.2], [-0.35, 0, 0]));
      L.head.add(part(geo.torus, m(0xffffff, 0.9), [0, 0.27, 0], [0.19, 0.19, 0.25], [Math.PI / 2, 0, 0]));
      L.head.add(part(geo.sphere, m(0xffffff, 0.9), [0, 0.58, -0.2], 0.06));
      break;
    case 'santa':
      L.head.add(part(geo.cone, m(0xc1121f, 0.8), [0, 0.42, -0.04], [0.21, 0.36, 0.21], [-0.5, 0, 0]));
      L.head.add(part(geo.torus, m(0xffffff, 0.9), [0, 0.27, 0], [0.2, 0.2, 0.3], [Math.PI / 2, 0, 0]));
      break;
    case 'crown':
      L.head.add(part(geo.cyl, m(0xffc83a, 0.3, 0.8), [0, 0.33, 0], [0.16, 0.1, 0.16]));
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; L.head.add(part(geo.cone, m(0xffc83a, 0.3, 0.8), [Math.cos(a) * 0.14, 0.42, Math.sin(a) * 0.14], [0.035, 0.09, 0.035])); }
      break;
    case 'shako':
      L.head.add(part(geo.cyl, m(0x15151c, 0.5), [0, 0.42, 0], [0.18, 0.34, 0.18]));
      L.head.add(part(geo.cyl, m(0xe0a93b, 0.3, 0.8), [0, 0.29, 0], [0.19, 0.04, 0.19]));
      L.head.add(part(geo.sphere, m(0xc1121f, 0.8), [0, 0.64, 0], 0.07));
      break;
    case 'horns':
      for (const dx of [-1, 1]) L.head.add(part(geo.cone, m(0xd9c9a8, 0.6), [dx * 0.16, 0.36, -0.02], [0.06, 0.28, 0.06], [0, 0, -dx * 0.5]));
      break;
  }
  body.add(L.head);
  // weapon in right hand
  const hand = new THREE.Group();
  hand.position.set(0.06, -0.36, 0.02);
  L.armR.add(hand);
  switch (o.weapon) {
    case 'sword': case 'sabre':
      hand.add(part(geo.cyl, m(0xdfe6f2, 0.2, 0.9), [0, 0, 0.26], [0.03, 0.5, 0.012], [Math.PI / 2, 0, 0]));
      hand.add(part(geo.cyl, m(0xe0a93b, 0.3, 0.8), [0, 0, 0.02], [0.1, 0.03, 0.03], [0, 0, Math.PI / 2]));
      L.armL.add(part(geo.cyl, m(o.weapon === 'sword' ? 0xc4241f : 0xe0a93b, 0.5, 0.3), [-0.1, -0.3, 0.06], [0.17, 0.04, 0.17], [0, 0, Math.PI / 2]));
      break;
    case 'bow': {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 16, Math.PI), m(0xd8262c, 0.4));
      bow.rotation.set(0, Math.PI / 2, Math.PI / 2);
      bow.position.set(-0.04, -0.34, 0.1);
      L.armL.add(bow);
      break;
    }
    case 'staff':
      hand.add(part(geo.cyl, m(0x8a5a34, 0.6), [0, 0.15, 0], [0.025, 0.8, 0.025]));
      hand.add(part(geo.ico, m(0x9fe0ff, 0.1, 0.2, 0x4aa8ff), [0, 0.6, 0], 0.09));
      break;
    case 'daggers':
      hand.add(part(geo.cone, m(0xdfe6f2, 0.2, 0.9), [0, 0, 0.14], [0.03, 0.26, 0.01], [Math.PI / 2, 0, 0]));
      L.armL.add(part(geo.cone, m(0xdfe6f2, 0.2, 0.9), [0, -0.36, 0.14], [0.03, 0.26, 0.01], [Math.PI / 2, 0, 0]));
      break;
    case 'axe':
      hand.add(part(geo.cyl, m(0x6a4228, 0.6), [0, 0.2, 0], [0.03, 0.9, 0.03]));
      hand.add(part(geo.cyl, m(0xb8c0cc, 0.25, 0.85), [0.1, 0.6, 0], [0.2, 0.04, 0.16], [Math.PI / 2, 0, 0]));
      break;
    case 'lance':
      hand.add(part(geo.cone, m(0xf2f2f2, 0.4), [0, 0, 0.55], [0.06, 1.2, 0.06], [Math.PI / 2, 0, 0]));
      break;
  }
  root.scale.setScalar(o.scale ?? 1);
  return { root, ...L };
}

function buildLook(config: CharacterConfig): Limbs & { root: THREE.Group; extra?: (t: number, moving: boolean) => void } {
  const c = new THREE.Color(config.look.outfitColor).getHex();
  switch (config.look.base) {
    case 'elf': return humanoid({ coat: c, pants: 0x3a2a1c, head: skin, hat: config.look.accessory === 'crown' ? 'crown' : 'elf', hatColor: c, ears: true, weapon: 'sword' });
    case 'gingerbread': {
      const h = humanoid({ coat: 0xb5652d, pants: 0xb5652d, head: 0xb5652d, hat: 'none', weapon: 'bow', bulk: 1.05 });
      h.body.add(part(geo.torus, m(0xffffff, 0.5), [0, 0.62, 0.02], [0.25, 0.25, 0.08], [Math.PI / 2, 0, 0]));
      for (let i = 0; i < 3; i++) h.body.add(part(geo.sphere, m([0xd8262c, 0x2a9d3f, 0xd8262c][i], 0.3), [0, 0.42 + i * 0.12, 0.25], 0.04));
      return h;
    }
    case 'nutcracker': return humanoid({ coat: c, pants: 0xf2f2f2, head: 0xf3d7b8, hat: 'shako', beard: 0xf2f2f2, weapon: 'sabre', scale: 1.08 });
    case 'santa': return humanoid({ coat: c, pants: c, head: skin, hat: config.look.accessory === 'crown' ? 'crown' : 'santa', beard: 0xffffff, weapon: 'staff', bulk: 1.18 });
    case 'grump': return humanoid({ coat: c, pants: 0x5a5470, head: 0x8a7f9e, hat: 'horns', weapon: 'daggers', ears: true, bulk: 1.1 });
    case 'krampus': return humanoid({ coat: 0x3b2a20, pants: 0x2a1c14, head: 0x4a3426, hat: 'horns', weapon: 'axe', scale: 1.4, bulk: 1.25, beard: 0x2a1c14 });
    case 'reindeer_rider': {
      const rider = humanoid({ coat: c, pants: 0x3a2a1c, head: skin, hat: 'elf', hatColor: 0xc1121f, ears: true, weapon: 'lance', scale: 0.85 });
      const root = new THREE.Group();
      const deer = new THREE.Group();
      root.add(deer);
      const brown = m(0x8a5a34, 0.8);
      deer.add(part(geo.capsule, brown, [0, 0.75, 0], [0.26, 0.5, 0.26], [Math.PI / 2, 0, 0]));
      deer.add(part(geo.capsule, brown, [0, 1.05, 0.48], [0.1, 0.25, 0.1], [0.6, 0, 0]));
      deer.add(part(geo.sphere, brown, [0, 1.25, 0.62], [0.15, 0.14, 0.22]));
      deer.add(part(geo.sphere, m(0xd8262c, 0.3, 0, 0xff2a2a), [0, 1.22, 0.84], 0.05));
      for (const dx of [-1, 1]) {
        const ant = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 10, Math.PI * 0.8), m(0xd9c9a8, 0.6));
        ant.position.set(dx * 0.1, 1.42, 0.58); ant.rotation.set(0, Math.PI / 2, dx * 0.6);
        deer.add(ant);
      }
      const legs: THREE.Group[] = [];
      for (const [dx, dz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
        const g = new THREE.Group(); g.position.set(dx * 0.15, 0.6, dz * 0.4);
        g.add(part(geo.capsule, brown, [0, -0.28, 0], [0.06, 0.4, 0.06]));
        deer.add(g); legs.push(g);
      }
      rider.root.position.set(0, 0.62, -0.05);
      rider.legL.rotation.z = 0.6; rider.legR.rotation.z = -0.6;
      deer.add(rider.root);
      deer.add(part(geo.sphere, m(0xe0a93b, 0.3, 0.8), [0, 0.95, 0.42], 0.06));
      root.scale.setScalar(1.05);
      return { root, body: deer, head: rider.head, armL: rider.armL, armR: rider.armR, legL: legs[0], legR: legs[1], belt: rider.belt,
        extra: (t, moving) => { if (moving) { legs[2].rotation.x = Math.sin(t * 12 + 1.5) * 0.7; legs[3].rotation.x = -Math.sin(t * 12 + 1.5) * 0.7; } } };
    }
    case 'frost_golem': {
      const root = new THREE.Group();
      const body = new THREE.Group(); root.add(body);
      const ice = m(0xbfe6ff, 0.25, 0.1, 0x3a8fd8), iceD = m(0x8fc8f0, 0.3, 0.1);
      body.add(part(geo.ico, ice, [0, 0.95, 0], [0.55, 0.5, 0.45]));
      body.add(part(geo.ico, iceD, [0, 0.5, 0], [0.4, 0.3, 0.35]));
      const head = new THREE.Group(); head.position.set(0, 1.45, 0.1);
      head.add(part(geo.ico, ice, [0, 0, 0], [0.26, 0.22, 0.24]));
      for (const dx of [-0.09, 0.09]) head.add(part(geo.sphere, m(0x1a6fff, 0.2, 0, 0x2a8fff), [dx, 0.02, 0.2], 0.04));
      body.add(head);
      for (let i = 0; i < 5; i++) body.add(part(geo.cone, m(0xe8f7ff, 0.1, 0.1, 0x6ab8ff), [(i - 2) * 0.16, 1.35 + Math.abs(i - 2) * -0.06, -0.2], [0.07, 0.35, 0.07], [-0.4, 0, (i - 2) * -0.3]));
      const arms: THREE.Group[] = [];
      for (const dx of [-1, 1]) {
        const g = new THREE.Group(); g.position.set(dx * 0.6, 1.15, 0);
        g.add(part(geo.ico, iceD, [dx * 0.05, -0.3, 0], [0.18, 0.32, 0.18]));
        g.add(part(geo.ico, ice, [dx * 0.06, -0.65, 0.05], 0.22));
        body.add(g); arms.push(g);
      }
      const legs: THREE.Group[] = [];
      for (const dx of [-1, 1]) { const g = new THREE.Group(); g.position.set(dx * 0.24, 0.4, 0); g.add(part(geo.ico, iceD, [0, -0.2, 0], [0.18, 0.22, 0.18])); body.add(g); legs.push(g); }
      root.scale.setScalar(1.25);
      return { root, body, head, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1] };
    }
    case 'snowman': {
      const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
      const snow = m(0xf4f8ff, 0.7);
      body.add(part(geo.sphere, snow, [0, 0.32, 0], [0.36, 0.32, 0.36]));
      body.add(part(geo.sphere, snow, [0, 0.78, 0], 0.26));
      const head = new THREE.Group(); head.position.set(0, 1.12, 0);
      head.add(part(geo.sphere, snow, [0, 0.06, 0], 0.2));
      head.add(part(geo.cone, m(0xf07a1a, 0.5), [0, 0.06, 0.26], [0.04, 0.18, 0.04], [Math.PI / 2, 0, 0]));
      for (const dx of [-0.07, 0.07]) head.add(part(geo.sphere, m(0x111118, 0.3), [dx, 0.12, 0.17], 0.03));
      head.add(part(geo.cyl, m(0x1b1c26, 0.5), [0, 0.32, 0], [0.13, 0.22, 0.13]));
      head.add(part(geo.cyl, m(0x1b1c26, 0.5), [0, 0.22, 0], [0.22, 0.02, 0.22]));
      head.add(part(geo.cyl, m(c, 0.8), [0, 0.25, 0], [0.135, 0.05, 0.135]));
      body.add(head);
      body.add(part(geo.torus, m(c, 0.85), [0, 0.98, 0], [0.18, 0.18, 0.3], [Math.PI / 2, 0, 0]));
      const arms: THREE.Group[] = [];
      for (const dx of [-1, 1]) { const g = new THREE.Group(); g.position.set(dx * 0.24, 0.85, 0); g.add(part(geo.cyl, m(0x6a4228, 0.8), [dx * 0.15, -0.05, 0], [0.02, 0.36, 0.02], [0, 0, dx * 1.1])); body.add(g); arms.push(g); }
      arms[1].add(part(geo.sphere, snow, [0.3, 0.05, 0], 0.08));
      const legL = new THREE.Group(), legR = new THREE.Group();
      return { root, body, head, armL: arms[0], armR: arms[1], legL, legR };
    }
    case 'toy_cannon': {
      const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
      body.add(part(geo.cyl, m(c, 0.4, 0.2), [0, 0.55, 0.1], [0.2, 0.9, 0.2], [Math.PI / 2 - 0.3, 0, 0]));
      body.add(part(geo.torus, m(0xe0a93b, 0.3, 0.8), [0, 0.68, 0.5], [0.2, 0.2, 0.3], [-0.3, 0, 0]));
      body.add(part(geo.sphere, m(c, 0.4, 0.2), [0, 0.42, -0.32], 0.22));
      body.add(part(geo.capsule, m(0xc1121f, 0.6), [0, 0.32, 0], [0.24, 0.4, 0.2], [Math.PI / 2, 0, 0]));
      const wheels: THREE.Group[] = [];
      for (const dx of [-1, 1]) {
        const g = new THREE.Group(); g.position.set(dx * 0.32, 0.3, 0);
        g.add(part(geo.cyl, m(0x8a5a34, 0.6), [0, 0, 0], [0.3, 0.07, 0.3], [0, 0, Math.PI / 2]));
        g.add(part(geo.torus, m(0xe0a93b, 0.3, 0.8), [0, 0, 0], [0.28, 0.28, 0.25], [0, Math.PI / 2, 0]));
        body.add(g); wheels.push(g);
      }
      body.add(part(geo.sphere, m(0xe8463f, 0.5), [0, 0.6, -0.4], [0.12, 0.08, 0.08]));
      const dummy = new THREE.Group();
      return { root, body, head: dummy, armL: new THREE.Group(), armR: new THREE.Group(), legL: wheels[0], legR: wheels[1] };
    }
  }
  return humanoid({ coat: c, pants: 0x333344, head: skin, hat: 'none', weapon: 'sword' });
}

/** Builds a fallback rig with procedural animation. */
export function buildFallbackCharacter(config: CharacterConfig): CharacterRig {
  const L = buildLook(config);
  const root = new THREE.Group();
  root.add(L.root);
  const isWheeled = config.look.base === 'toy_cannon';
  let anim: AnimName = 'idle', loop: AnimName = 'idle', t = 0, at = 0;
  const one = new Set<AnimName>(['attack', 'hit', 'spawn']);
  const durations: Partial<Record<AnimName, number>> = { attack: 0.42, hit: 0.25, spawn: 0.45 };
  const baseY = L.body.position.y;
  const reset = () => {
    L.body.rotation.set(0, 0, 0); L.body.position.y = baseY; L.root.scale.y = L.root.scale.x;
    for (const g of [L.armL, L.armR, L.legL, L.legR]) { if (!isWheeled) g.rotation.x = 0; }
    L.armL.rotation.z = 0; L.armR.rotation.z = 0;
  };
  const rig: CharacterRig = {
    root,
    play(name: AnimName) {
      if (anim === 'death') return;
      if (one.has(name)) { anim = name; at = 0; return; }
      loop = name;
      if (!one.has(anim)) { anim = name; at = 0; }
    },
    update(dt: number) {
      t += dt; at += dt;
      if (one.has(anim) && at >= (durations[anim] ?? 0.4)) { anim = loop; at = 0; }
      reset();
      const moving = anim === 'run' || (one.has(anim) && loop === 'run' && anim !== 'attack');
      if (anim === 'idle') {
        L.body.position.y = baseY + Math.sin(t * 2.4) * 0.015;
        L.armL.rotation.z = -0.08 - Math.sin(t * 2.4) * 0.04; L.armR.rotation.z = 0.08 + Math.sin(t * 2.4) * 0.04;
      } else if (anim === 'run') {
        const s = Math.sin(t * 11);
        if (isWheeled) { L.legL.rotation.x += dt * 6; L.legR.rotation.x += dt * 6; L.body.position.y = baseY + Math.abs(s) * 0.02; }
        else { L.legL.rotation.x = s * 0.75; L.legR.rotation.x = -s * 0.75; L.armL.rotation.x = -s * 0.6; L.armR.rotation.x = s * 0.6; L.body.position.y = baseY + Math.abs(Math.cos(t * 11)) * 0.06; L.body.rotation.x = 0.1; }
      } else if (anim === 'attack') {
        const p = at / (durations.attack ?? 0.42);
        const wind = p < 0.4 ? p / 0.4 : 1 - (p - 0.4) / 0.6;
        const strike = p < 0.4 ? -wind * 2.2 : -2.2 + Math.min(1, (p - 0.4) / 0.2) * 3.0 * wind;
        L.armR.rotation.x = p < 0.4 ? -wind * 2.4 : strike;
        L.body.rotation.x = (p < 0.4 ? -0.15 : 0.25) * wind;
        if (isWheeled) { L.body.position.z = -Math.sin(Math.min(1, p * 3) * Math.PI) * 0.15; } else L.body.position.z = 0;
      } else if (anim === 'hit') {
        const p = at / 0.25;
        L.body.rotation.x = -Math.sin(p * Math.PI) * 0.3;
      } else if (anim === 'spawn') {
        const p = Math.min(1, at / 0.45);
        L.root.scale.y = L.root.scale.x * (0.6 + 0.4 * (1 - Math.pow(1 - p, 3)) + Math.sin(p * Math.PI) * 0.15);
      } else if (anim === 'cheer') {
        const j = Math.abs(Math.sin(t * 6));
        L.body.position.y = baseY + j * 0.25;
        L.armL.rotation.z = -2.6; L.armR.rotation.z = 2.6; L.armL.rotation.x = 0; L.armR.rotation.x = 0;
      } else if (anim === 'death') {
        const p = Math.min(1, at / 0.6);
        L.body.rotation.x = -p * 1.45;
        L.body.position.y = baseY - p * 0.1;
        root.scale.setScalar(Math.max(0.001, 1 - Math.max(0, at - 0.9) * 1.2));
      }
      L.extra?.(t, moving);
    },
    setTeamTint(team: Team | number | null) {
      if (team === null) return;
      if (L.belt) L.belt.material = m(team === 0 ? 0x2f6fd8 : 0xc4241f, 0.5);
    },
    dispose() { root.removeFromParent(); },
  };
  return rig;
}
