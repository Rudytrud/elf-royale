// Code-sculpted non-humanoids (original work): Snowman, Toy Cannon, Reindeer
// mount, and the Frost Golem's ice/fur shell. KayKit units (humanoid ≈ 2.2).
import * as THREE from 'three';
import { sph, tor, ico, cone, cached, lathe, smoothProfile, taperedTube, displace, blob, rbox, merge, xf, extrudeShape, fbm, furRing } from './geo';
import { M, mat, shadeHex } from './materials';
import { mesh, group, V, holly, crown, topHat, santaHat, scarf, snowball, mitten, bell, crystalCluster, candyStripeMat, uvTube, chainLinks } from './sculpt';
import type { CharacterLook } from '../game/characterConfig';

/** Paint vertex colours: snow-white on top, tinted toward `hex` in the sides/crevices. */
export function frostColorize(g: THREE.BufferGeometry, hex: string, seed = 1, snowTop = 0.6): THREE.BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal; const col = new Float32Array(p.count * 3);
  const base = new THREE.Color(hex), white = new THREE.Color('#f7fbff'), deep = new THREE.Color(shadeHex(hex, -0.32, 0.25)), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const up = n.getY(i); const nz = fbm(p.getX(i) * 5, p.getY(i) * 5, p.getZ(i) * 5, seed, 2);
    const snow = THREE.MathUtils.smoothstep(up + nz * 0.5, 1 - snowTop, 1.0);
    const under = THREE.MathUtils.clamp(-up * 0.8 + 0.1, 0, 1);
    c.copy(base).lerp(deep, THREE.MathUtils.clamp(-nz * 1.6 + under * 0.6, 0, 0.85)).lerp(white, snow);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const vcMat = (rough = 0.7, emissive = '#000000', ei = 0, flat = false, rim = 0.5) => mat({ color: '#ffffff', rough, vertexColors: true, emissive, emissiveIntensity: ei, flat, rim });

// =============================================================== SNOWMAN
export interface SnowmanParts { root: THREE.Group; body: THREE.Group; mid: THREE.Group; head: THREE.Group; armL: THREE.Group; armR: THREE.Group; ball: THREE.Object3D }

function snowBall(r: number, seed: number) {
  return cached(`snowballbody${r}${seed}`, () => {
    const g = displace(ico(r, 6), r * 0.02, 2.2 / r, seed, 2);
    const p = g.attributes.position; // slight squash to sit on the ball below
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < -r * 0.6) p.setY(i, -r * 0.6 + (y + r * 0.6) * 0.5); }
    g.computeVertexNormals();
    // clean snow: white top → soft pale-blue underside (no blotchy noise)
    const n = g.attributes.normal; const col = new Float32Array(p.count * 3); const c = new THREE.Color(); const w = new THREE.Color('#f8fbff'), u = new THREE.Color('#bcd0ea');
    for (let i = 0; i < p.count; i++) { c.copy(u).lerp(w, THREE.MathUtils.smoothstep(n.getY(i), -0.8, 0.4)); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  });
}
function twigArm(): THREE.Group {
  const main = cached('twig', () => taperedTube([V(0, 0, 0), V(0.18, 0.06, 0), V(0.36, 0.16, 0.02), V(0.52, 0.22, 0.0)], (t) => 0.045 * (1 - t * 0.6), 18, 8));
  const b1 = cached('twigb1', () => taperedTube([V(0.3, 0.13, 0.01), V(0.38, 0.28, 0.02), V(0.42, 0.34, 0.0)], (t) => 0.025 * (1 - t * 0.6), 10, 6));
  const b2 = cached('twigb2', () => taperedTube([V(0.44, 0.19, 0), V(0.56, 0.18, 0.05), V(0.62, 0.14, 0.06)], (t) => 0.02 * (1 - t * 0.5), 8, 6));
  const b3 = cached('twigb3', () => taperedTube([V(0.47, 0.2, 0), V(0.58, 0.3, -0.03), V(0.62, 0.36, -0.05)], (t) => 0.02 * (1 - t * 0.5), 8, 6));
  const m = mat({ color: '#5b3a22', rough: 0.85 });
  return group(mesh(main, m), mesh(b1, m), mesh(b2, m), mesh(b3, m));
}

export function buildSnowman(look: CharacterLook): SnowmanParts {
  const O = look.outfitColor;
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  body.add(mesh(snowBall(0.56, 3), vcMat(0.85), [0, 0.5, 0]));
  const mid = new THREE.Group(); mid.position.set(0, 1.22, 0); body.add(mid);
  mid.add(mesh(snowBall(0.43, 5), vcMat(0.85)));
  const head = new THREE.Group(); head.position.set(0, 0.66, 0.02); mid.add(head); const headS = new THREE.Group(); headS.scale.setScalar(1.25); head.add(headS);
  headS.add(mesh(snowBall(0.33, 9), vcMat(0.85)));
  // face
  const coal = cached('coal', () => displace(ico(0.055, 2), 0.01, 20, 4));
  headS.add(mesh(coal, M.coal(), [0.13, 0.13, 0.28], [0, 0, 0], [1.35, 1.5, 0.8]), mesh(coal, M.coal(), [-0.13, 0.13, 0.28], [0, 0, 0], [1.35, 1.5, 0.8]));
  const ckM = mat({ color: '#ff8a9a', rough: 0.8, transparent: true, opacity: 0.7, rim: 0 }); for (const x of [-0.2, 0.2]) headS.add(mesh(cached('snowcheek', () => blob(0.06, 1, 0.8, 0.35, 14)), ckM, [x, -0.03, 0.27], [0, x * 2.5, 0]));
  const glint = cached('glint', () => sph(0.016, 8, 6));
  const gM = mat({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.5, rim: 0 }); headS.add(mesh(glint, gM, [0.15, 0.17, 0.325], [0, 0, 0], 1.3), mesh(glint, gM, [-0.11, 0.17, 0.325], [0, 0, 0], 1.3));
  for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.38; headS.add(mesh(coal, M.coal(), [Math.sin(a) * 0.2, -0.15 + (1 - Math.cos(a)) * 0.14, 0.29 - Math.abs(Math.sin(a)) * 0.07], [0, 0, 0], 0.7)); }
  const carrot = cached('carrot', () => {
    const g = lathe(smoothProfile([[0.0001, 0.56], [0.02, 0.5], [0.05, 0.3], [0.075, 0.08], [0.08, 0.0], [0.0001, -0.01]], 16), 14);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 9) * 0.004); p.setZ(i, p.getZ(i) - y * y * 0.12); }
    g.computeVertexNormals(); return g;
  });
  headS.add(mesh(carrot, M.carrot(), [0, 0.02, 0.28], [Math.PI / 2 - 0.08, 0, 0]));
  // ridges on carrot
  for (const t of [0.1, 0.18, 0.26]) headS.add(mesh(cached('carrotridge', () => tor(1, 0.08, 6, 20)), mat({ color: '#c95d12', rough: 0.6 }), [0, 0.0, 0.27 + t * 0.98], [0, 0, 0], 0.07 * (1 - t * 1.6)));
  // buttons on middle ball
  for (const [y, z] of [[0.18, 0.39], [0.0, 0.43], [-0.18, 0.39]]) mid.add(mesh(coal, M.coal(), [0, y, z], [0, 0, 0], [1.1, 1.1, 0.6]));
  // scarf
  const long = look.outfit === 'long_scarf';
  // scarf: knit ring at the neck + a thick tail draped over the ball surface (offset outward → no z-fighting)
  const scM = mat({ color: O, rough: 0.95, rim: 0.45, sheen: 0.4 });
  mid.add(mesh(cached('snowscarf', () => { const t = tor(0.3, 0.11, 16, 48); t.rotateX(Math.PI / 2); return displace(t, 0.015, 12, 4, 2); }), scM, [0, 0.4, 0]));
  const drape = cached('snowdrape' + long, () => { const R = 0.5; const pts: THREE.Vector3[] = []; const n = long ? 5 : 3;
    for (let i = 0; i < n; i++) { const a = 0.35 + i * 0.22; pts.push(V(0.13 + i * 0.012, Math.cos(a) * R + (i === 0 ? 0.04 : 0), Math.sin(a) * R)); }
    const g = taperedTube(pts, (t) => 0.1 * (1 - t * 0.1), 24, 14); g.scale(1.4, 1, 0.5); return g; });
  mid.add(mesh(drape, scM, [0, 0, 0.02]));
  // arms
  const armL = new THREE.Group(); armL.position.set(0.36, 0.12, 0); armL.add(twigArm()); mid.add(armL);
  const armR = new THREE.Group(); armR.position.set(-0.36, 0.12, 0); const tr = twigArm(); tr.scale.x = -1; armR.add(tr); mid.add(armR);
  armL.rotation.z = -0.25; armR.rotation.z = 0.25;
  const ball = snowball(0.15); ball.position.set(-0.6, 0.26, 0.05); armR.add(ball); ball.userData.keep = true;
  { const mw = mitten('#f4f1ea'); mw.position.set(0.58, 0.22, 0); mw.rotation.z = -1.2; mw.scale.setScalar(0.62); armL.add(mw); }
  if (look.outfit === 'mittens') { const ml = mitten(O); ml.position.set(0.56, 0.22, 0); ml.rotation.z = -1.2; ml.scale.setScalar(0.8); armL.add(ml); const mr = mitten(O); mr.position.set(-0.56, 0.22, 0); mr.rotation.z = 1.2; mr.scale.setScalar(0.8); armR.add(mr); }
  // armor
  if (look.armor === 'pot_helmet' && look.accessory === 'none') {
    const pot = mesh(cached('pot', () => lathe(smoothProfile([[0.0001, 0.36], [0.3, 0.36], [0.33, 0.3], [0.36, 0.0], [0.39, -0.02]], 16), 32)), M.darkSteel(), [0, 0.2, 0], [-0.15, 0, 0.1]);
    headS.add(pot);
  }
  if (look.armor === 'pot_helmet' && look.accessory !== 'none') { const b = mesh(cached('potbelt', () => furRing(0.5, 0.06, 77)), M.darkSteel(), [0, 0.88, 0]); body.add(b); }
  if (look.armor === 'holly_belt') { const w = mesh(cached('wreath', () => displace(xf(tor(0.5, 0.09, 12, 48), { r: [Math.PI / 2, 0, 0] }), 0.04, 9, 51)), M.holly(), [0, 0.86, 0]); body.add(w); for (let i = 0; i < 6; i++) { const a = i * 1.05; body.add(mesh(cached('berry', () => sph(0.055, 14, 10)), M.berry(), [Math.sin(a) * 0.56, 0.9, Math.cos(a) * 0.56])); } }
  // accessory
  if (look.accessory === 'top_hat') { const h = topHat(true); h.position.set(0.02, 0.26, -0.02); h.rotation.set(-0.12, 0, -0.12); h.scale.setScalar(0.7); headS.add(h); }
  if (look.accessory === 'santa_hat') { const h = santaHat('#c8202a'); h.position.set(0, 0.2, 0); h.scale.setScalar(0.58); headS.add(h); }
  if (look.accessory === 'crown') { const c = crown(0.28, { height: 0.22 }); c.position.set(0, 0.24, 0); headS.add(c); }
  for (const j of [body, mid, head, armL, armR]) j.userData.joint = true;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return { root, body, mid, head, armL, armR, ball };
}

// =============================================================== TOY CANNON
export interface CannonParts { root: THREE.Group; carriage: THREE.Group; barrel: THREE.Group; wheels: THREE.Group[]; muzzle: THREE.Object3D; key: THREE.Group }

export function buildCannon(look: CharacterLook): CannonParts {
  const O = look.outfitColor;
  const metal = look.armor === 'iron' ? M.darkSteel() : look.armor === 'brass' ? M.brass() : mat({ color: shadeHex(O, -0.15), rough: 0.4 });
  const paint = mat({ color: O, rough: 0.28, metal: 0.05, rim: 0.4 });
  const lacquerRed = mat({ color: '#b9161f', rough: 0.3, rim: 0.35 });
  const root = new THREE.Group();
  const carriage = new THREE.Group(); root.add(carriage);
  // base: a wrapped present box with gold ribbon cross
  const boxM = mat({ color: '#f4efe4', rough: 0.5, rim: 0.4, clearcoat: 0.4 });
  carriage.add(mesh(cached('giftbox2', () => rbox(0.98, 0.7, 1.4, 0.07, 3)), boxM, [0, 0.47, -0.12]));
  carriage.add(mesh(cached('giftlid2', () => rbox(1.04, 0.14, 1.46, 0.05, 3)), boxM, [0, 0.86, -0.12]));
  const rib = mat({ color: '#c8102e', rough: 0.35, rim: 0.4, sheen: 0.6, sheenColor: '#ff8a8a' });
  carriage.add(mesh(cached('giftribX3', () => rbox(1.0, 0.88, 0.16, 0.02, 2)), rib, [0, 0.5, -0.12]));
  carriage.add(mesh(cached('giftribZ2', () => rbox(0.18, 0.88, 1.49, 0.03, 2)), rib, [0, 0.5, -0.12]));
  // ornament-bauble ammo stack on the lid
  const bauble = cached('bauble', () => sph(0.13, 20, 14)); const cap = cached('baublecap', () => lathe([[0.0001, 0.06], [0.05, 0.06], [0.05, 0], [0.0001, 0]], 12));
  for (const [x, y, z, c] of [[-0.3, 1.06, -0.6, '#d81b2c'], [0.3, 1.06, -0.6, '#1f8a3b'], [0.32, 1.06, -0.3, '#f2b632']] as const) {
    carriage.add(mesh(bauble, mat({ color: c, rough: 0.12, metal: 0.6, clearcoat: 1, rim: 0.3 }), [x, y, z]));
    carriage.add(mesh(cap, M.gold(), [x, y + 0.12, z]));
  }
  // axle + wheels
  carriage.add(mesh(cached('axle2', () => xf(taperedTube([V(-0.82, 0, 0), V(0.82, 0, 0)], () => 0.06, 4, 12), {})), metal, [0, 0.48, 0.25]));
  // wind-up key on the back
  const key = new THREE.Group(); key.position.set(0, 0.55, -0.8); key.userData.joint = true; carriage.add(key);
  key.add(mesh(cached('keyshaft', () => taperedTube([V(0, 0, 0.05), V(0, 0, -0.25)], () => 0.045, 4, 10)), M.gold()));
  for (const sd of [1, -1]) key.add(mesh(cached('keyloop', () => { const t = tor(0.15, 0.05, 10, 28); t.scale(1, 0.75, 1); return t; }), M.gold(), [sd * 0.17, 0, -0.27], [0, Math.PI / 2, 0]));
  key.add(mesh(cached('keyhub', () => sph(0.07, 14, 10)), M.gold(), [0, 0, -0.26]));
  const wheels: THREE.Group[] = [];
  for (const x of [-0.8, 0.8]) {
    const w = new THREE.Group(); w.position.set(x, 0.48, 0.25);
    const spin = new THREE.Group(); w.add(spin);
    spin.add(mesh(cached('wheelrim', () => xf(displace(tor(0.42, 0.075, 14, 48), 0.002, 4, 1), { r: [0, Math.PI / 2, 0] })), paint));
    spin.add(mesh(cached('wheeltyre', () => xf(tor(0.46, 0.04, 10, 48), { r: [0, Math.PI / 2, 0] })), metal));
    spin.add(mesh(cached('hub', () => xf(lathe(smoothProfile([[0.0001, 0.12], [0.1, 0.11], [0.13, 0.05], [0.14, -0.05], [0.1, -0.11], [0.0001, -0.12]], 12), 24), { r: [0, 0, Math.PI / 2] })), metal));
    const spoke = cached('spoke', () => taperedTube([V(0, 0.08, 0), V(0, 0.22, 0), V(0, 0.38, 0)], (t) => 0.04 - t * 0.012, 8, 8));
    for (let i = 0; i < 8; i++) spin.add(mesh(spoke, M.gold(), [0, 0, 0], [(i / 8) * Math.PI * 2, 0, 0]));
    carriage.add(w); wheels.push(w);
  }
  // barrel
  const barrel = new THREE.Group(); barrel.position.set(0, 1.15, 0.12); barrel.rotation.x = -0.2; carriage.add(barrel);
  const mortar = look.weapon === 'mortar';
  const L = mortar ? 0.95 : 1.45, R0 = mortar ? 0.36 : 0.3;
  const tube = cached('barrel' + mortar, () => {
    const prof: [number, number][] = [[0.0001, -0.5], [R0 * 0.85, -0.48], [R0, -0.4], [R0 * 0.98, 0.0], [R0 * 0.78, L - 0.62], [R0 * 0.82, L - 0.56], [R0 * 0.96, L - 0.52], [R0 * 0.96, L - 0.45], [R0 * 0.62, L - 0.43], [R0 * 0.55, L - 0.8]];
    const g = lathe(prof, 40); g.rotateX(Math.PI / 2); return g;
  });
  const stripe = look.outfit === 'candy_stripe';
  barrel.add(mesh(tube, stripe ? candyStripeMat() : paint));
  if (stripe) barrel.children[barrel.children.length - 1].traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = stripedPaint(O); });
  barrel.add(mesh(cached('cascabel', () => sph(0.11, 16, 12)), metal, [0, 0, -0.6]));
  barrel.add(mesh(cached('cascneck', () => xf(lathe([[0.06, 0], [0.09, 0.05], [0.06, 0.1]], 14), { r: [Math.PI / 2, 0, 0] })), metal, [0, 0, -0.56]));
  const bandAt = (z: number, r: number, m: THREE.Material, th = 0.04) => barrel.add(mesh(cached(`band${r.toFixed(3)}${th}`, () => tor(r, th, 10, 40)), m, [0, 0, z]));
  const rAt = (z: number) => { const t = (z + 0.4) / (L - 0.62 + 0.4); return R0 * (0.98 - 0.2 * THREE.MathUtils.clamp(t, 0, 1)); };
  bandAt(-0.38, rAt(-0.38) + 0.005, metal, 0.05);
  bandAt(-0.1, rAt(-0.1), M.gold());
  bandAt(0.02, rAt(0.02), lacquerRed, 0.035);
  bandAt(L - 0.7, rAt(L - 0.7), M.gold());
  bandAt(L - 0.48, R0 * 0.96, metal, 0.05);
  if (look.outfit === 'painted') { // gift-wrap spiral ribbon
    const pts: THREE.Vector3[] = []; for (let i = 0; i <= 80; i++) { const t = i / 80; const z = -0.32 + t * (L - 0.5); const a = t * Math.PI * 5; const r = rAt(z) + 0.012; pts.push(V(Math.sin(a) * r, Math.cos(a) * r, z)); }
    barrel.add(mesh(cached('wrapspiral' + mortar, () => { const g = taperedTube(pts, () => 0.03, 240, 6, false); g.scale(1, 1, 1); return g; }), M.gold()));
  }
  if (look.outfit === 'gilded') for (let i = 0; i < 4; i++) bandAt(0.15 + i * (L - 0.9) / 4, rAt(0.15 + i * (L - 0.9) / 4), M.gold(), 0.025);
  // trunnions
  for (const x of [-1, 1]) barrel.add(mesh(cached('trunnion', () => xf(lathe(smoothProfile([[0.0001, 0.0], [0.09, 0.0], [0.1, 0.1], [0.13, 0.12], [0.0001, 0.14]], 8), 20), { r: [0, 0, -Math.PI / 2] })), metal, [x * (R0 * 0.95), 0, -0.02], [0, 0, 0], [x, 1, 1]));
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, L - 0.4); barrel.add(muzzle);
  // accessory
  if (look.accessory === 'bow_ribbon') { const b = ribbonBow('#c8102e'); b.position.set(0, 0.92, 0.42); b.rotation.set(0.25, 0, 0); b.scale.setScalar(1.25); carriage.add(b); }
  if (look.accessory === 'holly') { const h = holly(1.1); h.position.set(0, R0 * 0.95, 0.1); h.rotation.set(-1.2, 0, 0); barrel.add(h); }
  if (look.accessory === 'flag') {
    const pole = mesh(cached('flagpole', () => taperedTube([V(0, 0, 0), V(0, 0.9, 0)], () => 0.02, 4, 8)), M.gold(), [0.36, 0.8, -0.7]);
    const flag = mesh(cached('flagcloth', () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.45, 0.12); s.lineTo(0, 0.26); s.lineTo(0, 0); return extrudeShape(s, 0.01, 0.008); }), mat({ color: '#d61f2b', rough: 0.7 }), [0.36, 1.42, -0.7], [0, -Math.PI / 2, 0]);
    carriage.add(pole, flag);
  }
  for (const j of [carriage, barrel, ...wheels, ...wheels.map((w) => w.children[0])]) j.userData.joint = true; muzzle.userData.keep = true;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return { root, carriage, barrel, wheels, muzzle, key };
}

const stripeCache = new Map<string, THREE.MeshStandardMaterial>();
function stripedPaint(hex: string): THREE.MeshStandardMaterial {
  let m = stripeCache.get(hex);
  if (!m) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d')!;
    x.fillStyle = '#fff6f0'; x.fillRect(0, 0, 256, 64); x.fillStyle = hex;
    for (let i = -2; i < 10; i++) { x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32 + 16, 0); x.lineTo(i * 32 + 16 + 24, 64); x.lineTo(i * 32 + 24, 64); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
    m = mat({ color: '#ffffff', rough: 0.25, map: t }); stripeCache.set(hex, m);
  }
  return m;
}

export function ribbonBow(color: string): THREE.Group {
  const loop = cached('ribbonloop', () => { const g = taperedTube([V(0, 0, 0), V(0.12, 0.12, 0), V(0.26, 0.14, 0), V(0.3, 0.04, 0), V(0.2, -0.02, 0), V(0.04, 0.0, 0)], () => 0.05, 30, 12); g.scale(1, 1, 1.6); return g; });
  const tail = cached('ribbontail', () => { const g = taperedTube([V(0, 0, 0), V(0.1, -0.1, 0.05), V(0.16, -0.25, 0.08), V(0.15, -0.36, 0.04)], (t) => 0.045 + t * 0.012, 16, 10); g.scale(1, 1, 1.8); return g; });
  const m = mat({ color, rough: 0.35, rim: 0.4 });
  return group(mesh(loop, m), mesh(loop, m, [0, 0, 0], [0, Math.PI, 0]), mesh(tail, m, [0.02, -0.02, 0.02], [0, 0.4, 0]), mesh(tail, m, [-0.02, -0.02, 0.02], [0, Math.PI - 0.4, 0]), mesh(cached('knot', () => blob(0.07, 1.1, 1, 1, 16)), m));
}

// =============================================================== REINDEER
export interface ReindeerParts { root: THREE.Group; body: THREE.Group; neck: THREE.Group; head: THREE.Group; legs: { hip: THREE.Group; knee: THREE.Group; front: boolean; side: number }[]; saddle: THREE.Object3D; tail: THREE.Object3D }

export function buildReindeer(look: CharacterLook): ReindeerParts {
  const fur = mat({ color: '#9a5f33', rough: 0.85, rim: 0.5 }); const furDark = mat({ color: '#6e4222', rough: 0.85, rim: 0.4 });
  const cream = mat({ color: '#f1dfc2', rough: 0.9, rim: 0.5 }); const hoof = mat({ color: '#2b211b', rough: 0.4 });
  const antlerM = mat({ color: '#a8784a', rough: 0.6, rim: 0.4 });
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  const torso = cached('rtorso', () => {
    const prof: [number, number][] = smoothProfile([[0.0001, -0.82], [0.24, -0.78], [0.38, -0.6], [0.44, -0.3], [0.46, 0.05], [0.45, 0.4], [0.38, 0.62], [0.22, 0.78], [0.0001, 0.82]], 30);
    const g = lathe(prof, 40); g.rotateX(Math.PI / 2); g.scale(0.82, 1, 1);
    return displace(g, 0.015, 3, 61, 2);
  });
  body.add(mesh(torso, fur, [0, 1.0, 0], [0, 0, 0], [1, 1, 1.15]));
  body.add(mesh(cached('rbelly2', () => blob(0.34, 0.72, 0.45, 1.7, 24)), cream, [0, 0.76, 0.05]));
  body.add(mesh(cached('rruff', () => displace(blob(0.32, 1.0, 1.1, 0.8, 28), 0.05, 7, 63)), cream, [0, 1.02, 0.62]));
  const tail = mesh(cached('rtail', () => displace(blob(0.12, 1, 0.8, 1.3, 16), 0.02, 9, 67)), cream, [0, 1.22, -0.8], [0.6, 0, 0]); body.add(tail);
  // neck + head
  const neck = new THREE.Group(); neck.position.set(0, 1.18, 0.68); body.add(neck);
  neck.add(mesh(cached('rneck2', () => taperedTube([V(0, -0.05, -0.08), V(0, 0.3, 0.1), V(0, 0.68, 0.3)], (t) => 0.25 - t * 0.09, 16, 20)), fur));
  const head = new THREE.Group(); head.position.set(0, 0.8, 0.42); head.scale.setScalar(1.25); neck.add(head);
  head.add(mesh(cached('rhead', () => blob(0.25, 0.92, 0.95, 1.05, 28)), fur));
  head.add(mesh(cached('rmuzzle', () => blob(0.18, 1, 0.85, 1.25, 24)), cream, [0, -0.08, 0.26]));
  head.add(mesh(cached('rnose', () => blob(0.075, 1.2, 0.85, 0.9, 16)), mat({ color: '#1c1410', rough: 0.2, rim: 0.3 }), [0, -0.02, 0.47]));
  const eye = cached('reye2', () => sph(0.075, 18, 14));
  const eyeM = mat({ color: '#120c08', rough: 0.1, rim: 0.2 });
  head.add(mesh(eye, eyeM, [0.15, 0.07, 0.18]), mesh(eye, eyeM, [-0.15, 0.07, 0.18]));
  const gl = cached('glint', () => sph(0.016, 8, 6));
  const glM = mat({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.5, rim: 0 }); head.add(mesh(gl, glM, [0.18, 0.11, 0.245], [0, 0, 0], 1.3), mesh(gl, glM, [-0.13, 0.11, 0.245], [0, 0, 0], 1.3));
  const ear = cached('rear', () => { const g = taperedTube([V(0, 0, 0), V(0.12, 0.03, 0), V(0.24, 0.02, -0.02)], (t) => 0.07 * Math.sin((t * 0.85 + 0.12) * Math.PI), 12, 10); g.scale(1, 1, 0.45); return g; });
  head.add(mesh(ear, fur, [0.18, 0.14, -0.02], [0.2, 0.3, 0.3]), mesh(ear, fur, [-0.18, 0.14, -0.02], [0.2, Math.PI - 0.3, 0.3]));
  // antlers: main beam + tines, tapered
  const beam = cached('antler2', () => {
    const main = taperedTube([V(0, 0, 0), V(0.08, 0.2, -0.02), V(0.22, 0.42, -0.1), V(0.32, 0.62, -0.22), V(0.3, 0.82, -0.38)], (t) => 0.075 * (1 - t * 0.55), 30, 12);
    const t1 = taperedTube([V(0.1, 0.22, -0.03), V(0.13, 0.36, 0.09), V(0.1, 0.48, 0.15)], (t) => 0.05 * (1 - t * 0.7), 12, 10);
    const t2 = taperedTube([V(0.22, 0.42, -0.1), V(0.2, 0.6, -0.02), V(0.15, 0.72, 0.03)], (t) => 0.048 * (1 - t * 0.7), 12, 10);
    const t3 = taperedTube([V(0.3, 0.6, -0.2), V(0.44, 0.75, -0.18), V(0.52, 0.86, -0.13)], (t) => 0.045 * (1 - t * 0.7), 12, 10);
    const t4 = taperedTube([V(0.3, 0.75, -0.32), V(0.42, 0.92, -0.36), V(0.46, 1.0, -0.33)], (t) => 0.04 * (1 - t * 0.7), 10, 8);
    return merge([main, t1, t2, t3, t4]);
  });
  head.add(mesh(beam, antlerM, [0.1, 0.2, -0.06], [-0.25, 0, 0]), mesh(beam, antlerM, [-0.1, 0.2, -0.06], [-0.25, 0, 0], [-1, 1, 1]));
  // legs (hip pivot → knee pivot → hoof)
  const legs: ReindeerParts['legs'] = [];
  const upper = cached('rlegU3', () => taperedTube([V(0, 0.12, 0), V(0, -0.15, 0.04), V(0, -0.38, 0)], (t) => (0.16 - t * 0.08) * 1.6, 12, 14));
  const lower = cached('rlegL3', () => taperedTube([V(0, 0.02, 0), V(0, -0.2, -0.01), V(0, -0.4, 0)], (t) => (0.08 - t * 0.035) * 1.6, 10, 12));
  const hoofG = cached('rhoof2', () => lathe(smoothProfile([[0.09, 0.06], [0.115, 0.02], [0.13, -0.04], [0.0001, -0.05]], 8), 16));
  const sock = cached('rsock2', () => furRing(0.11, 0.05, 71));
  for (const [x, z, front] of [[0.22, 0.5, true], [-0.22, 0.5, true], [0.22, -0.52, false], [-0.22, -0.52, false]] as const) {
    const hip = new THREE.Group(); hip.position.set(x, 0.86, z * 1.15); body.add(hip);
    hip.add(mesh(upper, fur));
    const knee = new THREE.Group(); knee.position.set(0, -0.38, 0); hip.add(knee);
    knee.add(mesh(lower, furDark), mesh(hoofG, hoof, [0, -0.42, 0.01]), mesh(sock, cream, [0, -0.34, 0]));
    legs.push({ hip, knee, front, side: Math.sign(x) });
  }
  // saddle blanket + saddle (colour slot = outfit colour), harness, bells
  const O = look.outfitColor;
  const saddle = new THREE.Group(); saddle.position.set(0, 1.4, -0.05); body.add(saddle);
  saddle.add(mesh(cached('blanket', () => { const g = sph(0.48, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.32); g.scale(0.92, 0.5, 1.15); return g; }), mat({ color: '#c8102e', rough: 0.8, rim: 0.45 }), [0, -0.2, 0]));
  saddle.add(mesh(cached('blanketTrim', () => xf(tor(0.4, 0.025, 8, 48), { r: [Math.PI / 2, 0, 0], s: [0.95, 1.4, 1] })), M.gold(), [0, -0.12, 0]));
  saddle.add(mesh(cached('saddleSeat', () => { const g = rbox(0.42, 0.14, 0.5, 0.06, 4); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) + z * z * 0.8); } g.computeVertexNormals(); return g; }), mat({ color: '#7a2414', rough: 0.55, rim: 0.4 }), [0, -0.02, 0])); void O;
  saddle.add(mesh(cached('saddleHorn', () => lathe(smoothProfile([[0.0001, 0.12], [0.05, 0.1], [0.04, 0.02], [0.06, 0.0]], 8), 16)), M.gold(), [0, 0.02, 0.25]));
  // harness straps
  const strapM = mat({ color: '#b3141f', rough: 0.55, rim: 0.4 });
  body.add(mesh(cached('girth', () => { const t = tor(0.43, 0.045, 8, 48); t.scale(0.84, 1, 1); t.rotateY(Math.PI / 2); return t; }), strapM, [0, 1.0, 0.18], [0, Math.PI / 2, 0]));
  const collar = new THREE.Group(); collar.position.set(0, 0.22, 0.1); collar.rotation.x = 0.55; neck.add(collar);
  collar.add(mesh(cached('collar', () => { const t = tor(0.28, 0.06, 10, 40); t.rotateX(Math.PI / 2); t.scale(1, 1, 1.05); return t; }), strapM));
  if (look.accessory === 'bell_harness') {
    for (let i = 0; i < 3; i++) { const a = (i - 1) * 0.6; const b = bell(); b.scale.setScalar(1.1); b.position.set(Math.sin(a) * 0.33, -0.1, Math.cos(a) * 0.33); collar.add(b); }
    const h = holly(1.1); h.position.set(0.2, 0.05, 0.28); h.rotation.set(0.3, 0.5, 0); collar.add(h);
  }
  if (look.accessory === 'holly_garland') {
    const gar = mesh(cached('garland', () => displace(xf(tor(0.3, 0.07, 10, 40), { r: [Math.PI / 2, 0, 0] }), 0.03, 10, 81)), M.holly(), [0, 0.0, 0]); collar.add(gar);
    for (let i = 0; i < 6; i++) { const a = i * 1.05; collar.add(mesh(cached('berry', () => sph(0.055, 14, 10)), M.berry(), [Math.sin(a) * 0.33, 0.04, Math.cos(a) * 0.33])); }
  }
  for (const j of [body, neck, head, saddle, collar, ...legs.flatMap((l) => [l.hip, l.knee])]) j.userData.joint = true; tail.userData.keep = true;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return { root, body, neck, head, legs, saddle, tail };
}

// =============================================================== FROST GOLEM SHELL
/** Returns [boneName, object] attachments sculpting a hulking ice creature over the Rig_Medium skeleton. */
export function golemShell(look: CharacterLook): [string, THREE.Object3D][] {
  // smooth, rounded-but-chunky snow-fur brute; flat shading only on the crystals
  const O = look.outfitColor; const style = look.outfit;
  const amp = style === 'snowdrift' ? 0.08 : style === 'glacier' ? 0.035 : 0.05;
  const m = vcMat(0.9, '#1d5fa8', 0.05, false, 0.6);
  const part = (key: string, r: number, sc: [number, number, number], seed: number) => cached(`golem3${key}${style}${O}`, () => {
    const g = ico(r, 4); g.scale(...sc);
    let d = displace(g, r * amp * 2, 2.6 / r, seed, 3);
    d = displace(d, r * 0.06, 7 / r, seed + 7, 2); // fur clumps
    // white/ice-blue fur on top, darker blue-grey underside for value contrast against snow
    const p = d.attributes.position, n = d.attributes.normal; const col = new Float32Array(p.count * 3);
    const top = new THREE.Color('#eef6ff'), mid = new THREE.Color(O).lerp(new THREE.Color('#4f86c8'), 0.75), under = new THREE.Color('#3d5a82'), c = new THREE.Color();
    const cav = new THREE.Color('#2c4a78');
    for (let i = 0; i < p.count; i++) { const nz = fbm(p.getX(i) * 7 / r, p.getY(i) * 7 / r, p.getZ(i) * 7 / r, seed + 7, 2); const up = n.getY(i) + nz * 0.35;
      if (up > 0) c.copy(mid).lerp(top, THREE.MathUtils.smoothstep(up, 0.45, 1.0) * 0.5); else c.copy(mid).lerp(under, THREE.MathUtils.smoothstep(-up, 0.05, 0.75));
      c.lerp(cav, THREE.MathUtils.clamp(-nz * 1.6, 0, 0.55)); // darker cool-blue fur cavities
      col.set([c.r, c.g, c.b], i * 3); }
    d.setAttribute('color', new THREE.BufferAttribute(col, 3)); return d;
  });
  const out: [string, THREE.Object3D][] = []; const add = (b: string, o: THREE.Object3D) => out.push([b, o]);
  add('chest', mesh(part('chest', 0.62, [1.35, 1.0, 1.0], 101), m, [0, 0.15, -0.04]));
  add('chest', mesh(part('back', 0.45, [1.25, 0.85, 0.9], 103), m, [0, 0.45, -0.28]));
  add('spine', mesh(part('belly', 0.5, [1.15, 0.9, 0.95], 107), m, [0, 0.0, 0.04]));
  add('hips', mesh(part('pelvis', 0.42, [1.25, 0.75, 0.9], 109), m, [0, -0.02, 0]));
  // head pushed forward/up out of the shoulders: heavy brow ridge, big emissive eyes visible from the battle camera
  const head = new THREE.Group(); head.position.set(0, 0.08, 0.42);
  head.add(mesh(part('head', 0.3, [1.15, 0.9, 1.0], 113), m));
  for (const x of [-1, 1]) head.add(mesh(part('brow2', 0.16, [1.5, 0.5, 0.8], 127), m, [x * 0.12, 0.13, 0.2], [0.3, 0, x * 0.35]));
  head.add(mesh(cached('golemface3', () => displace(blob(0.25, 1.25, 0.9, 0.55, 28), 0.012, 8, 141)), mat({ color: '#6f93c0', rough: 0.6, rim: 0.4 }), [0, -0.04, 0.2]));
  head.add(mesh(cached('golemmouth3', () => blob(0.12, 1.5, 0.55, 0.5, 18)), mat({ color: '#13213d', rough: 0.6 }), [0, -0.15, 0.32]));
  const eyeG = cached('golemeye3', () => blob(0.085, 1.5, 0.75, 0.5, 16));
  for (const x of [-1, 1]) head.add(mesh(eyeG, M.glowBlue(), [x * 0.12, 0.04, 0.34], [-0.35, x * 0.25, -x * 0.2]));
  const fang = cached('fang', () => cone(0.035, 0.12, 6).toNonIndexed());
  for (const x of [-0.1, 0.1]) head.add(mesh(fang, M.crystal(), [x, -0.1, 0.38], [Math.PI, 0, 0]));
  for (const x of [-0.17, 0.17]) head.add(mesh(cached('tusk', () => cone(0.045, 0.2, 8)), mat({ color: '#eaf6ff', rough: 0.3, clearcoat: 0.6 }), [x, -0.15, 0.32], [0.3, 0, -x * 1.2]));
  add('head', head);
  for (const sd of ['l', 'r'] as const) {
    const k = sd === 'l' ? 0 : 50;
    add(`upperarm.${sd}`, mesh(part('shoulder', 0.38, [1, 1, 1], 137 + k), m, [0, 0.05, 0]));
    add(`upperarm.${sd}`, mesh(part('uarm', 0.25, [1, 1.35, 1], 149), m, [0, 0.2, 0]));
    add(`lowerarm.${sd}`, mesh(part('farm', 0.31, [1.05, 1.3, 1.05], 151 + k), m, [0, 0.2, 0]));
    add(`hand.${sd}`, mesh(part('fist', 0.33, [1.08, 1.0, 1.1], 163 + k), m, [0, 0.14, 0]));
    for (let q = 0; q < 4; q++) add(`hand.${sd}`, mesh(part('knuckle', 0.1, [1, 1, 1], 191 + q), m, [(q - 1.5) * 0.13 * (sd === 'l' ? 1 : -1), 0.38, 0.12]));
    add(`upperleg.${sd}`, mesh(part('thigh', 0.27, [1.05, 1.1, 1.05], 173), m, [0, 0.1, 0]));
    add(`lowerleg.${sd}`, mesh(part('shin', 0.26, [1.0, 0.9, 1.0], 179), m, [0, 0.08, 0]));
    add(`foot.${sd}`, mesh(part('foot', 0.25, [1.15, 0.72, 1.3], 181), m, [0, 0.02, 0.0]));
  }
  // white snow cap on the hunched back (behind the head, never over the eyes)
  const capMesh = mesh(cached('gsnowcap3' + style, () => { const g = sph(0.55, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.4); g.scale(1.0, 0.5, 0.8); return displace(g, 0.03, 5, 113); }), M.snow(), [0, 0.64, -0.36], [-0.25, 0, 0]); capMesh.userData.noOutline = true; add('chest', capMesh);
  if (look.armor === 'ice_crystals' || style === 'glacier') {
    add('chest', place(crystalCluster(5, 0.7, 11), [0.58, 0.42, -0.08], [0, 0, -0.55], 1));
    add('chest', place(crystalCluster(5, 0.7, 17), [-0.58, 0.42, -0.08], [0, 0, 0.55], 1));
    add('chest', place(crystalCluster(6, 0.75, 23), [0, 0.6, -0.45], [-0.6, 0, 0], 1));
    add('chest', place(crystalCluster(3, 0.5, 29), [0.3, 0.4, -0.5], [-1.0, 0, -0.5], 1));
    add('chest', place(crystalCluster(3, 0.5, 31), [-0.3, 0.4, -0.5], [-1.0, 0, 0.5], 1));
    add('lowerarm.l', place(crystalCluster(3, 0.36, 37), [0, 0.22, -0.16], [-1.2, 0, 0], 1));
    add('lowerarm.r', place(crystalCluster(3, 0.36, 41), [0, 0.22, -0.16], [-1.2, 0, 0], 1));
  }
  if (look.armor === 'chains') add('chest', chainLinks([V(0.75, 0.5, 0.3), V(0.3, 0.2, 0.62), V(-0.2, -0.15, 0.62), V(-0.75, -0.35, 0.3)], 0.08));
  if (look.accessory === 'crown') { const c = crown(0.3, { height: 0.24 }); add('head', place(c, [0, 0.2, 0.0], [-0.1, 0, 0], 1)); }
  if (look.accessory === 'holly') { const h = holly(1.3); add('chest', place(h, [0.45, 0.6, 0.45], [0.3, 0.4, 0], 1)); }
  return out;
}

/** Cold mist puffs at the golem's feet (transparent, never outlined). */
export function coldMist(): THREE.Group {
  const g = new THREE.Group(); const m = mat({ color: '#d8f2ff', emissive: '#9fdcff', emissiveIntensity: 0.4, transparent: true, opacity: 0.22, rough: 1, rim: 0 });
  (m as THREE.MeshStandardMaterial).depthWrite = false;
  const geo = cached('mist', () => blob(1, 1, 0.3, 1, 16));
  for (const [x, z, r] of [[0.3, 0.2, 0.45], [-0.35, 0.1, 0.5], [0, -0.3, 0.55], [0.5, -0.2, 0.35], [-0.5, -0.25, 0.35]]) g.add(mesh(geo, m, [x, 0.08, z], [0, 0, 0], r));
  g.traverse((o) => { o.userData.noOutline = true; (o as THREE.Mesh).castShadow = false; }); g.userData.keep = true;
  return g;
}

export function place(o: THREE.Object3D, p: [number, number, number], r: [number, number, number], s: number): THREE.Object3D {
  o.position.set(...p); o.rotation.set(...r); o.scale.setScalar(s); return o;
}
export { uvTube };
