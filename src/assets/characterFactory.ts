// THE character pipeline. Every screen (battle, creator, homepage, Explore,
// deck builder, character page, portraits) builds characters through
// buildCharacter(config) so a config always renders identically everywhere.
//
// Humanoids: KayKit Rig_Medium skinned meshes (CC0, mixed across packs and
// re-bound to one skeleton), palette-atlas recolours, code-sculpted
// attachments on bones, shared clip library (anims.glb).
// Non-humanoids (Snowman, Toy Cannon, Reindeer mount): fully code-sculpted
// with procedural animation exposing the same CharacterRig API.
import * as THREE from 'three';
import type { CharacterConfig, CharacterLook } from '../game/characterConfig';
import { BASES, weaponDef, sanitizeLook, type AnimSet, type KayKitMesh } from './parts';
import { loadGLB, loadClips, loadGrips, instanceKayKit, type Grip } from './loader';
import { atlasMaterial, mat, M, shadeHex, characterEnvironment, type CellPaint, type Cell } from './materials';
export { characterEnvironment };
import * as S from './sculpt';
import { buildSnowman, buildCannon, buildReindeer, golemShell, type SnowmanParts, type CannonParts, type ReindeerParts } from './creatures';
import { mergeStatic, addOutlines, mergeRig } from './optimize';
import { sph, tor, ico, cone, setDetail, cached, furRing, displace, blob, taperedTube, rbox } from './geo';

export type RigAction = 'idle' | 'run' | 'attack' | 'hit' | 'death' | 'cheer' | 'spawn';
export interface PlayOpts { loop?: boolean; speed?: number }
export interface CharacterRig {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  play(action: RigAction, opts?: PlayOpts): void;
  update(dt: number): void;
  /** World height in tiles (1 tile = 1 world unit) at root scale 1. */
  height: number;
  dispose(): void;
  setTeamTint(team: 0 | 1 | null): void;
  /** Extra info for renderers (projectile spawn point etc.). */
  muzzle?: THREE.Object3D;
  animSet: AnimSet;
}

/** KayKit units → tiles. A KayKit humanoid is ~2.2 units tall → ~1 tile. */
export const UNIT_SCALE = 0.46;

// ------------------------------------------------------------------ clip sets
const CLIP_SETS: Record<AnimSet, Record<RigAction, string>> = {
  '1h': { idle: 'Idle', run: 'Running_A', attack: '1H_Melee_Attack_Chop', hit: 'Hit_A', death: 'Death_A', cheer: 'Cheer', spawn: 'Spawn_Ground' },
  dual: { idle: 'Idle', run: 'Running_A', attack: '1H_Melee_Attack_Slice_Diagonal', hit: 'Hit_A', death: 'Death_B', cheer: 'Cheer', spawn: 'Spawn_Ground' },
  '2h': { idle: '2H_Melee_Idle', run: 'Running_A', attack: '2H_Melee_Attack_Chop', hit: 'Hit_B', death: 'Death_A', cheer: 'Cheer', spawn: 'Spawn_Ground' },
  bow: { idle: 'Idle', run: 'Running_A', attack: '1H_Ranged_Shoot', hit: 'Hit_A', death: 'Death_A', cheer: 'Cheer', spawn: 'Spawn_Ground' },
  spell: { idle: 'Idle', run: 'Running_A', attack: 'Spellcast_Shoot', hit: 'Hit_A', death: 'Death_B', cheer: 'Cheer', spawn: 'Spawn_Ground' },
  throw: { idle: 'Idle', run: 'Running_A', attack: 'Throw', hit: 'Hit_A', death: 'Death_A', cheer: 'Cheer', spawn: 'Spawn_Ground' },
  unarmed: { idle: 'Unarmed_Idle', run: 'Running_A', attack: 'Unarmed_Melee_Attack_Punch_A', hit: 'Hit_B', death: 'Death_A', cheer: 'Cheer', spawn: 'Spawn_Ground' },
  lance: { idle: 'Idle', run: 'Idle', attack: '1H_Melee_Attack_Stab', hit: 'Hit_A', death: 'Death_A', cheer: 'Cheer', spawn: 'Idle' },
  cannon: { idle: '', run: '', attack: '', hit: '', death: '', cheer: '', spawn: '' },
};
export const clipNameFor = (set: AnimSet, a: RigAction) => CLIP_SETS[set][a];

// ------------------------------------------------------------------ helpers
interface Ctx {
  look: CharacterLook; O: string; bones: Map<string, THREE.Object3D>; grips: Record<string, Grip>;
  onUpdate(fn: (action: RigAction, actionTime: number, t: number) => void): void;
  add(bone: string, o: THREE.Object3D, p?: [number, number, number], r?: [number, number, number], s?: number | [number, number, number]): THREE.Object3D;
  grip(id: string, o: THREE.Object3D, extra?: THREE.Matrix4): void;
  /** Held in the hand bone but kept upright in character space every frame (staffs, lance, bow). */
  gripUpright(slot: 'handslot.r' | 'handslot.l', o: THREE.Object3D, tilt?: [number, number, number]): void;
  /** Follows the KayKit grip during attacks/hits, but is carried raised upright while idle/running (readable top-down). */
  gripHybrid(id: string, o: THREE.Object3D, tilt?: [number, number, number]): void;
}

async function borrowRigid(src: KayKitMesh, node: string): Promise<{ parent: string; obj: THREE.Object3D } | null> {
  const g = await loadGLB(`chars/${src}.glb`);
  const n = g.scene.getObjectByName(node); if (!n || !n.parent) return null;
  const c = n.clone(true); c.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  return { parent: n.parent.name, obj: c };
}

const cells = (list: [number, number][], color: string, shade = 0): CellPaint[] => list.map((c) => ({ cell: c as Cell, color, shade }));

interface HumanRecipe {
  skeleton: KayKitMesh;
  meshes: [KayKitMesh, string][];
  /** paints keyed by mesh name, or by source atlas id as fallback */
  paints(O: string, look: CharacterLook): Partial<Record<string, CellPaint[]>>;
  bones?: Record<string, { pos?: [number, number, number]; scale?: [number, number, number] }>;
  /** Additive local rotations applied after the clip each frame (e.g. Krampus hunch). */
  pose?: Record<string, [number, number, number]>;
  /** Default chibi-heroic proportions (head 1.15x, hands/weapons 1.3x) unless false. */
  chibi?: boolean;
  rootOffsetY?: number;
  dress(ctx: Ctx): void | Promise<void>;
}

const SKIN = '#f5c09a';
/** Hands are scaled 1.3x for chibi-heroic proportions; weapons are counter-scaled so none exceeds ~1.2x body height. */
const WEAPON_CLAMP = 0.82;
const HEAD_Y = { knight: 0.0, barbarian: 0.0, rogue: 0.0, mage: 0.0 };
void HEAD_Y;

// ------------------------------------------------------------------ shared dressing by option
async function dressOutfitExtras(ctx: Ctx, skeleton: KayKitMesh, opts: { hemR?: number; hemY?: number; cuffR?: number; collarR?: number } = {}) {
  const { look, O } = ctx;
  if (look.outfit === 'fur_coat') {
    const sk = S.coatSkirt(O, { length: 0.3, fur: true, flare: 0.08 }); ctx.add('hips', sk, [0, opts.hemY ?? 0.02, 0]);
    for (const s of ['l', 'r']) ctx.add(`lowerarm.${s}`, S.furCuff(0.15), [0, 0.26, 0]);
    ctx.add('chest', S.furCollar(opts.collarR ?? 0.42), [0, 0.27, 0]);
  }
  if (look.outfit === 'royal_cape') {
    const capeName = { rogue: 'Rogue_Cape', rogue_hooded: 'Rogue_Cape', knight: 'Knight_Cape', mage: 'Mage_Cape', barbarian: 'Barbarian_Cape' }[skeleton];
    const b = await borrowRigid(skeleton === 'rogue_hooded' ? 'rogue' : skeleton, capeName);
    if (b) {
      const cm = mat({ color: shadeHex(O, -0.05), rough: 0.6, rim: 0.4 }); (cm as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      b.obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = cm; });
      b.obj.scale.set(1.15, 1.05, 1.1); ctx.add(b.parent, b.obj, [b.obj.position.x, b.obj.position.y, b.obj.position.z - 0.02]);
    }
    ctx.add('chest', S.furCollar(opts.collarR ?? 0.42), [0, 0.27, -0.02]);
    const clasp = S.mesh(cached('clasp', () => ico(0.07, 2)), M.gold()); ctx.add('chest', clasp, [0, 0.22, 0.38]);
  }
  if (look.outfit === 'winter_wrap') {
    ctx.add('chest', S.scarf(O, true, true), [0, 0.3, 0], [0, 0, 0], [1.08, 1.15, 1.08]);
    for (const s of ['l', 'r']) { const m = S.mitten(O); ctx.add(`hand.${s}`, m, [0, 0.08, 0], [0, 0, 0], 0.85); }
  }
}

function dressArmor(ctx: Ctx, opts: { x?: number; y?: number; furColor?: string } = {}) {
  const a = ctx.look.armor; const x = opts.x ?? 0.43, y = opts.y ?? 0.2;
  const kind = a === 'leather' ? 'leather' : a === 'gold_trim' ? 'gold' : a === 'plate' ? 'plate' : a === 'ice_crystals' ? 'ice' : null;
  if (kind) for (const s of [1, -1]) {
    const p = S.pauldron(kind); ctx.add('chest', p, [s * x, y, -0.01], [0, 0, -s * 0.38], kind === 'ice' ? 0.7 : 1);
  }
  if (a === 'plate') ctx.add('chest', S.mesh(cached('breastplate', () => { const g = sph(0.42, 32, 16, -Math.PI * 0.4, Math.PI * 0.8, Math.PI * 0.25, Math.PI * 0.45); g.scale(1, 1.05, 0.95); return g; }), M.steel()), [0, 0.02, 0.0]);
  if (a === 'chains') { ctx.add('chest', S.chainLinks([S.V(0.42, 0.3, 0.1), S.V(0.25, 0.12, 0.4), S.V(-0.05, -0.15, 0.42), S.V(-0.38, -0.38, 0.22)], 0.06)); }
}

function dressHead(ctx: Ctx, opts: { y?: number; R?: number; z?: number } = {}) {
  const a = ctx.look.accessory; const y = opts.y ?? 0.8, R = opts.R ?? 0.62, z = opts.z ?? 0;
  if (a === 'crown') ctx.add('head', S.crown(R), [0, y, z], [-0.06, 0, 0]);
  if (a === 'santa_hat') ctx.add('head', S.santaHat('#c8202a'), [0, y - 0.05, z], [-0.08, 0, 0], [R / 0.6, 1, R / 0.6]);
  if (a === 'shako') ctx.add('head', S.shako(), [0, y - 0.08, z], [-0.05, 0, 0], [R / 0.58, 1, R / 0.58]);
  if (a === 'top_hat') ctx.add('head', S.topHat(true), [0, y - 0.02, z], [-0.06, 0, 0.05], R / 0.42 * 0.62);
  if (a === 'horns') ctx.add('head', S.hornPair('goat', '#3a2a20', 0.3), [0, y - 0.14, z - 0.02]);
  if (a === 'antlers') { const g = new THREE.Group(); const b = S.mesh(cached('antlerband', () => furRing(R * 0.98, 0.05, 91)), M.leather()); g.add(b); const h = S.hornPair('antler', '#c9a173', 0.36); h.position.y = 0.05; g.add(h); ctx.add('head', g, [0, y - 0.08, z]); }
  if (a === 'holly') ctx.add('head', S.holly(1.2), [0.32, y - 0.02, 0.25], [0.4, 0.6, 0.2]);
}

function equip(ctx: Ctx, weaponId: string, shieldColor = '#c8102e', emblem: 'snowflake' | 'star' = 'snowflake') {
  const base = ctx.look.base;
  if (base === 'grump' && weaponId === 'twin_daggers') { ctx.grip('r1h', S.coalShovel()); const c = S.coalLump(1.1); c.position.set(0, 0.14, 0); ctx.grip('knife_l', c); return; }
  if (base === 'nutcracker' && weaponId === 'sabre_shield') { const sw = S.sword('royal'); sw.scale.setScalar(0.62); const hs = new THREE.Group(); hs.add(sw); sw.position.set(-0.22, -0.1, 0.05); ctx.gripHybrid('r1h', hs, [0.15, 0, 0.3]); return; }
  switch (weaponId) {
    case 'sword_shield': { const sw = S.sword('royal'); sw.scale.setScalar(0.8); const hs = new THREE.Group(); hs.add(sw); sw.position.set(-0.25, -0.1, 0.05); ctx.gripHybrid('r1h', hs, [0.2, 0, 0.35]); const sh = flip(S.shield(shieldColor, emblem)); sh.rotation.z = 0.7; ctx.grip('shield', sh); break; }
    case 'sabre_shield': ctx.grip('r1h', S.sword('sabre')); ctx.grip('shield', flip(S.shield(shieldColor, 'star'))); break;
    case 'candy_sword': ctx.grip('r1h', S.sword('candy')); break;
    case 'rider_sword': ctx.grip('r1h', S.sword('rider')); break;
    case 'twin_daggers': ctx.grip('knife', S.dagger(true)); ctx.grip('knife_l', S.dagger(true)); break;
    case 'great_axe': { const ax = S.greatAxe(true); ax.scale.setScalar(base === 'krampus' ? 0.7 : 0.9); ax.position.set(base === 'krampus' ? -0.15 : 0, 0, 0); ctx.grip('r2h', ax); break; }
    case 'candy_hammer': ctx.grip('r2h', S.maul()); break;
    case 'snowflake_staff': { const st = S.staff('snowflake'); st.position.set(-0.45, -0.05, 0.1); ctx.gripUpright('handslot.r', st, [0.12, 0, 0]); break; }
    case 'star_wand': { const w = S.staff('star'); w.scale.setScalar(0.6); ctx.grip('wand', w); break; }
    case 'snowballs': ctx.grip('throw', S.snowball(0.16)); break;
    case 'lance': { const l = S.lance(); l.scale.setScalar(0.85); l.position.set(-0.45, 0, 0); ctx.gripUpright('handslot.r', l, [1.62, 0, 0]); break; }
    case 'candy_bow': {
      // vertical arc in the left hand, string toward the archer, arrow nocked
      const holder = new THREE.Group(); const b = S.candyBow(); holder.add(b);
      const ar = S.arrow(); ar.rotation.set(Math.PI / 2, 0, 0); ar.position.set(0.03, 0.0, -0.44); ar.scale.setScalar(1.1); holder.add(ar); // nocked on the string, along the aim
      holder.position.x = 0.1; ctx.gripUpright('handslot.l', holder, [0, 0.85, 0]);
      quiver(ctx); break;
    }
    case 'crossbow': {
      borrowRigid('rogue', '1H_Crossbow').then((b) => { if (b) { const bone = ctx.bones.get(b.parent); bone?.add(b.obj); } });
      quiver(ctx); break;
    }
    default: break;
  }
}
function flip(o: THREE.Object3D) { const g = new THREE.Group(); o.rotation.y = Math.PI; g.add(o); return g; }
function quiver(ctx: Ctx) {
  const q = new THREE.Group();
  q.add(S.mesh(cached('quiver', () => S_lathe()), M.leather()));
  const cane = cached('qcane', () => S.uvTube([S.V(0, 0, 0), S.V(0, 0.45, 0), S.V(0.02, 0.56, 0), S.V(0.09, 0.6, 0), S.V(0.15, 0.55, 0)], () => 0.028, 30, 8));
  for (let i = 0; i < 4; i++) q.add(S.mesh(cane, S.candyStripeMat(), [(i % 2 - 0.5) * 0.08, 0.1, (i < 2 ? 0.03 : -0.03)], [0, i * 1.6, (i - 1.5) * 0.08]));
  q.add(S.mesh(cached('quiverband', () => tor(0.115, 0.022, 8, 24).rotateX(Math.PI / 2)), M.gold(), [0, 0.42, 0]));
  ctx.add('chest', q, [0.12, -0.1, -0.38], [0.25, 0, -0.5]);
}
function S_lathe() { const g = new THREE.LatheGeometry([0.09, 0.11, 0.115, 0.11].map((r, i) => new THREE.Vector2(r, i * 0.15)), 20); g.computeVertexNormals(); return g; }

// ------------------------------------------------------------------ recipes
const humanPaintsElf = (O: string): Partial<Record<string, CellPaint[]>> => ({
  rogue: [...cells([[0, 1]], O), ...cells([[1, 1]], shadeHex(O, 0.08)), ...cells([[7, 1]], shadeHex(O, -0.12)), ...cells([[3, 0]], '#f5c542'), ...cells([[6, 0]], '#6b3d1f'), ...cells([[5, 0]], '#7a4524')],
  knight: [...cells([[1, 0]], '#6b3a1c')],
});

const RED = '#c8102e';
const RECIPES: Record<string, HumanRecipe> = {
  elf: {
    skeleton: 'rogue',
    meshes: [['rogue', 'Rogue_Body'], ['rogue', 'Rogue_ArmLeft'], ['rogue', 'Rogue_ArmRight'], ['rogue', 'Rogue_LegLeft'], ['rogue', 'Rogue_LegRight'], ['knight', 'Knight_Head']],
    paints: (O) => humanPaintsElf(O),
    dress(ctx) {
      const { look, O } = ctx;
      ctx.add('head', S.face({ iris: '#2c8a3c', irisScale: 0.5, brow: 'determined', browColor: '#5a2e14', mouth: 'smirk', cheeks: '#ff9a8a' }));
      ctx.add('head', S.elfEars(SKIN));
      if (look.accessory !== 'santa_hat') ctx.add('head', S.elfHat(O), [0, 0.84, -0.04], [-0.1, 0, 0], [0.92, 0.85, 0.92]);
      if (look.outfit !== 'winter_wrap') ctx.add('chest', S.scarf(RED), [0, 0.3, 0]);
      ctx.add('chest', S.mesh(cached('chestStrap', () => taperedTube([S.V(0.36, 0.3, 0.0), S.V(0.2, 0.15, 0.39), S.V(-0.1, -0.15, 0.4), S.V(-0.38, -0.4, 0.15)], () => 0.035, 20, 8)), M.leather()));
      // crown seated on the hat's fur brim (brim ring: r≈0.57 at y≈0.87 in head space), same tilt as the hat, ~0.75 size
      if (look.accessory === 'crown') ctx.add('head', S.crown(0.56, { height: 0.24 }), [0, 0.9, -0.035], [-0.1, 0, 0]);
      else dressHead(ctx, { y: 0.84, R: 0.68 });
      ctx.add('lowerleg.l', S.furCuff(0.16), [0, 0.02, 0]); ctx.add('lowerleg.r', S.furCuff(0.16), [0, 0.02, 0]);
    },
  },
  gingerbread: {
    skeleton: 'rogue',
    meshes: [['rogue', 'Rogue_Body'], ['rogue', 'Rogue_ArmLeft'], ['rogue', 'Rogue_ArmRight'], ['rogue', 'Rogue_LegLeft'], ['rogue', 'Rogue_LegRight']],
    paints: () => {
      const G = '#b8662a';
      const all: [number, number][] = []; for (let c = 0; c < 8; c++) for (let r = 0; r < 3; r++) all.push([c, r]);
      return { rogue: cells(all, G), knight: [...cells([[0, 0]], G), ...cells([[1, 0]], '#a3561f')] };
    },
    dress(ctx) {
      const { O } = ctx; const icing = O;
      for (const s of ['l', 'r']) { ctx.add(`lowerarm.${s}`, S.icingRing(0.13, icing), [0, 0.24, 0]); ctx.add(`lowerleg.${s}`, S.icingRing(0.15, icing), [0, 0.06, 0]); }
      ctx.add('chest', S.icingRing(0.4, icing, 0.055), [0, 0.26, 0], [0, 0, 0], [1, 1, 0.92]);
      ctx.add('spine', S.icingRing(0.43, icing, 0.055), [0, -0.12, 0], [0, 0, 0], [1, 1, 0.9]);
      ctx.add('head', S.gingerHead(icing));
      ctx.add('chest', S.candyButton('#d61f2b'), [0, 0.08, 0.36]); ctx.add('chest', S.candyButton('#2aa548'), [0, -0.1, 0.38]); ctx.add('spine', S.candyButton('#d61f2b'), [0, 0.12, 0.4]);
      dressHead(ctx, { y: 0.8, R: 0.5 });
    },
  },
  nutcracker: {
    skeleton: 'knight',
    meshes: [['knight', 'Knight_Body'], ['knight', 'Knight_ArmLeft'], ['knight', 'Knight_ArmRight'], ['knight', 'Knight_LegLeft'], ['knight', 'Knight_LegRight'], ['barbarian', 'Barbarian_Head']],
    paints: (O) => {
      const body = [...cells([[3, 0]], O), ...cells([[7, 0]], '#f5c542'), ...cells([[6, 0]], '#1b1b22'), ...cells([[7, 1]], '#f3efe6'), ...cells([[0, 1]], '#e0a93b'), ...cells([[2, 1]], '#f3efe6'), ...cells([[1, 1]], '#f3efe6'), ...cells([[4, 0]], '#f7f4ee')];
      const legs = [...cells([[3, 0]], '#18181e'), ...cells([[7, 1]], '#f3efe6'), ...cells([[7, 0]], '#f5c542'), ...cells([[6, 0]], '#18181e')];
      return { Knight_Body: body, Knight_ArmLeft: body, Knight_ArmRight: body, Knight_LegLeft: legs, Knight_LegRight: legs, barbarian: [...cells([[0, 0]], '#f5d6bd'), ...cells([[1, 0]], '#f5d6bd')] };
    },
    dress(ctx) {
      const gold = M.gold();
      for (const y of [0.16, 0.04, -0.08]) { ctx.add('chest', S.mesh(cached('frog', () => taperedTube([S.V(-0.2, 0, 0), S.V(0, 0.015, 0.02), S.V(0.2, 0, 0)], () => 0.028, 12, 8)), gold), [0, y, 0.385]); for (const x of [-0.22, 0.22]) ctx.add('chest', S.mesh(cached('frogball', () => sph(0.04, 12, 8)), gold), [x, y, 0.38]); }
      const belt = (k: number) => S.mesh(cached('crossbelt' + k, () => taperedTube([S.V(0.36 * k, 0.3, 0.05), S.V(0.2 * k, 0.12, 0.38), S.V(-0.12 * k, -0.18, 0.4), S.V(-0.34 * k, -0.4, 0.18)], () => 0.04, 20, 8)), mat({ color: '#f5f2ea', rough: 0.5 }));
      ctx.add('chest', belt(1)); ctx.add('chest', belt(-1));
      // wooden-doll face: wide round eyes, high arched black brows, rosy cheeks, big white moustache + beard, hinged jaw
      ctx.add('head', S.face({ iris: '#3a2416', brow: 'wide', browColor: '#141418', browThick: 0.045, mouth: 'none', cheeks: '#ff5f72', y: 0.52, r: 0.135, x: 0.21 }));
      const hairM = mat({ color: '#f7f6f1', rough: 1, rim: 0.5, sheen: 0.8 });
      for (const x of [-1, 1]) ctx.add('head', S.mesh(cached('ntuft', () => displace(blob(0.17, 0.8, 1.15, 1.0, 18), 0.04, 9, 93)), hairM), [x * 0.56, 0.42, -0.1]);
      ctx.add('head', S.mesh(cached('nbackhair2', () => displace(blob(0.5, 1.15, 1.3, 0.5, 24), 0.05, 6, 95)), hairM), [0, 0.2, -0.38]);
      const jaw = new THREE.Group(); jaw.position.set(0, 0.32, 0.38); jaw.userData.joint = true;
      jaw.add(S.mesh(cached('njaw2', () => rbox(0.56, 0.2, 0.22, 0.06, 3)), mat({ color: '#f5d6bd', rough: 0.55 }), [0, -0.1, 0.06]));
      const tooth = cached('ntooth', () => rbox(0.07, 0.07, 0.04, 0.015, 2)); const toothM = mat({ color: '#fffdf6', rough: 0.3, clearcoat: 0.6 });
      for (let i = 0; i < 5; i++) jaw.add(S.mesh(tooth, toothM, [-0.16 + i * 0.08, 0.0, 0.17]));
      jaw.add(S.mesh(cached('nbeard3', () => displace(rbox(0.3, 0.34, 0.16, 0.07, 3), 0.02, 9, 97)), hairM, [0, -0.32, 0.04]));
      ctx.add('head', jaw);
      ctx.add('head', S.handlebar('#1a1a20', 1.2), [0, 0.37, 0.6], [0, 0, 0], 1.1);
      ctx.add('head', S.mesh(cached('nnose', () => blob(0.08, 1, 1.1, 1, 14)), M.gold()), [0, 0.43, 0.6]);
      ctx.onUpdate((action, at) => { jaw.rotation.x = action === 'attack' ? Math.abs(Math.sin(at * 18)) * 0.35 : action === 'cheer' ? Math.abs(Math.sin(at * 10)) * 0.25 : 0; });
      if (ctx.look.accessory === 'shako') ctx.add('head', S.shako(), [0, 0.8, -0.03], [-0.14, 0, 0], [0.94, 0.72, 0.94]); else dressHead(ctx, { y: 0.86, R: 0.58 });
    },
  },
  santa: {
    skeleton: 'mage',
    meshes: [['mage', 'Mage_Body'], ['mage', 'Mage_ArmLeft'], ['mage', 'Mage_ArmRight'], ['mage', 'Mage_LegLeft'], ['mage', 'Mage_LegRight'], ['barbarian', 'Barbarian_Head']],
    paints: (O) => ({
      mage: [...cells([[0, 1]], O), ...cells([[3, 0]], '#f7f6f1'), ...cells([[5, 0]], '#141416'), ...cells([[2, 2]], '#e0a93b'), ...cells([[7, 1]], shadeHex(O, -0.15)), ...cells([[4, 0]], '#f7f6f1'), ...cells([[7, 2]], '#f7f6f1'), ...cells([[3, 2]], '#141416')],
      barbarian: [...cells([[0, 0]], '#f6c2a4'), ...cells([[1, 0]], '#f6c2a4')],
    }),
    bones: { chest: { scale: [1.15, 1.0, 1.1] }, spine: { scale: [1.12, 1.0, 1.08] } },
    async dress(ctx) {
      const { O, look } = ctx;
      ctx.add('head', S.face({ iris: '#2e6fc4', brow: 'jolly', browColor: '#fbfbf7', browThick: 0.05, mouth: 'none', cheeks: '#ff7d7d', y: 0.46 }));
      { const bb = S.bigBeard('#fbfbf7'); bb.children[0].scale.set(1.2, 0.6, 0.9); bb.children[0].position.y = 0.06; bb.children[1].scale.setScalar(1.15); ctx.add('head', bb, [0, 0, 0.02]); }
      ctx.add('head', S.mesh(cached('santanose', () => blob(0.09, 1, 0.9, 0.8, 16)), mat({ color: '#f08a7a', rough: 0.5 })), [0, 0.32, 0.6]);
      const hairM = mat({ color: '#fbfbf7', rough: 1, rim: 0.5, sheen: 0.8 });
      for (const x of [-1, 1]) ctx.add('head', S.mesh(cached('sidehair', () => displace(blob(0.16, 0.7, 1.2, 1.1, 18), 0.03, 9, 93)), hairM), [x * 0.54, 0.45, -0.1], [0, 0, 0], 1.1);
      ctx.add('hips', S.mesh(cached('santahem', () => furRing(0.47, 0.085, 103, 1, 0.92)), M.fur()), [0, -0.02, 0.0]);
      for (const s of ['l', 'r']) ctx.add(`lowerarm.${s}`, S.furCuff(0.16), [0, 0.24, 0]);
      { const b = await borrowRigid('mage', 'Mage_Cape'); if (b) { const cm = mat({ color: shadeHex(O, -0.06), rough: 0.8, rim: 0.4, side: 'double' }); b.obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = cm; }); b.obj.scale.set(1.2, 0.8, 1.1); ctx.add(b.parent, b.obj, [0, b.obj.position.y, -0.04]); } }
      ctx.add('chest', S.furCollar(0.44), [0, 0.27, -0.04]);
      ctx.add('spine', S.beltBuckle(), [0, 0.1, 0.43], [0, 0, 0], 1.2);
      // red Santa hat with a small gold circlet on the fur band (crown accessory)
      if (look.accessory === 'crown' || look.accessory === 'santa_hat' || look.accessory === 'none') {
        ctx.add('head', S.santaHat(O), [0, 0.84, -0.02], [-0.1, 0, 0], [0.95, 0.85, 0.95]);
        if (look.accessory === 'crown') ctx.add('head', S.crown(0.55, { height: 0.2 }), [0, 0.94, -0.03], [-0.1, 0, 0]);
      } else dressHead(ctx, { y: 0.88, R: 0.6 });
    },
  },
  krampus: {
    skeleton: 'barbarian',
    meshes: [['barbarian', 'Barbarian_Body'], ['barbarian', 'Barbarian_ArmLeft'], ['barbarian', 'Barbarian_ArmRight'], ['barbarian', 'Barbarian_LegLeft'], ['barbarian', 'Barbarian_LegRight'], ['barbarian', 'Barbarian_Head']],
    paints: (O) => {
      const F = shadeHex(O, 0.1, 0.05), Fd = shadeHex(O, 0.04);
      return {
        Barbarian_Head: [...cells([[0, 0]], '#3e2f2a'), ...cells([[1, 0]], Fd), ...cells([[2, 0]], '#130c0a')],
        barbarian: [...cells([[6, 0]], Fd), ...cells([[2, 1]], F), ...cells([[7, 0]], '#2a1d16'), ...cells([[0, 1]], F), ...cells([[1, 1]], F), ...cells([[3, 0]], '#4a4f58'), ...cells([[7, 2]], '#2c211c'), ...cells([[3, 2]], '#16110e'), ...cells([[7, 1]], Fd), ...cells([[0, 0]], '#3e2f2a')],
      };
    },
    bones: { chest: { scale: [1.12, 1.0, 1.1] } },
    pose: { spine: [0.28, 0, 0], chest: [0.12, 0, 0], head: [-0.32, 0, 0] },
    dress(ctx) {
      const { O } = ctx; const root = shadeHex(O, -0.02), tip = shadeHex(O, 0.18, -0.08);
      ctx.add('head', S.face({ iris: '#ff1a0a', irisGlow: true, brow: 'scowl', browColor: '#120a08', browThick: 0.065, mouth: 'none', cheeks: null, lid: '#3e2f2a', lidAmount: 0.3, y: 0.46, r: 0.105 }));
      for (const x of [-0.11, 0.11]) ctx.add('head', S.mesh(cached('kfang', () => cone(0.035, 0.16, 8)), mat({ color: '#f4eedf', rough: 0.35 })), [x, 0.12, 0.72], [Math.PI, 0, 0]);
      // goat muzzle + nostrils + long lolling tongue
      ctx.add('head', S.mesh(cached('kmuzzle', () => displace(blob(0.2, 1.15, 0.8, 1.7, 22), 0.015, 8, 141)), mat({ color: '#2e2320', rough: 0.6 })), [0, 0.24, 0.66]);
      ctx.add('head', S.mesh(cached('knose', () => blob(0.08, 1.4, 0.7, 0.8, 14)), mat({ color: '#120c0a', rough: 0.3, clearcoat: 0.6 })), [0, 0.3, 0.78]);
      ctx.add('head', S.mesh(cached('ktongue2', () => taperedTube([S.V(0, 0, 0), S.V(0.03, -0.12, 0.1), S.V(0.06, -0.3, 0.12), S.V(0.05, -0.45, 0.06)], (t) => 0.06 * (1 - t * 0.3), 16, 10).scale(1.5, 1, 0.55)), mat({ color: '#c2384a', rough: 0.35, clearcoat: 0.6 })), [0.05, 0.12, 0.66]);
      // layered shag: mane, shoulder mantle, forearms, thighs
      ctx.add('head', S.shag(0.42, 0.36, 0.36, 70, root, tip, 0.18, 3, 0.7), [0, 0.42, -0.32]);
      ctx.add('chest', S.shag(0.62, 0.4, 0.5, 130, root, tip, 0.22, 5, 0.7), [0, 0.22, -0.05]);
      for (const sd of ['l', 'r']) { ctx.add(`lowerarm.${sd}`, S.shag(0.17, 0.22, 0.17, 30, root, tip, 0.12, 7, 0.4, 0), [0, 0.16, 0]); ctx.add(`upperleg.${sd}`, S.shag(0.2, 0.2, 0.2, 34, root, tip, 0.14, 9, 0.6, 0), [0, 0.12, 0]); }
      // cloven hooves
      const hoofM = mat({ color: '#141010', rough: 0.3, clearcoat: 0.5 }); const hoof = cached('khoof', () => blob(0.09, 1, 0.8, 1.3, 14));
      for (const sd of ['l', 'r']) for (const x of [-0.055, 0.055]) ctx.add(`lowerleg.${sd}`, S.mesh(hoof, hoofM), [x, 0.2, -0.12]);
      // iron chains across chest + wrist with brass bells
      ctx.add('chest', S.chainLinks([S.V(0.48, 0.34, 0.16), S.V(0.25, 0.1, 0.5), S.V(-0.05, -0.18, 0.52), S.V(-0.44, -0.4, 0.26)], 0.085));
      ctx.add('lowerarm.l', S.chainLinks([S.V(0.16, 0.26, 0), S.V(0, 0.26, 0.17), S.V(-0.16, 0.26, 0), S.V(0, 0.26, -0.17), S.V(0.16, 0.26, 0.01)], 0.05));
      for (const [x, y, z] of [[0.25, 0.04, 0.46], [-0.06, -0.24, 0.5], [-0.3, -0.38, 0.36]] as const) ctx.add('chest', S.bell(), [x, y, z], [0, 0, 0], 0.9);
      if (ctx.look.accessory === 'horns') ctx.add('head', S.ramHorns(), [0, 0.76, -0.02]);
      else dressHead(ctx, { y: 0.86, R: 0.6 });
    },
  },
  grump: {
    skeleton: 'rogue',
    meshes: [['rogue', 'Rogue_Body'], ['rogue', 'Rogue_ArmLeft'], ['rogue', 'Rogue_ArmRight'], ['rogue', 'Rogue_LegLeft'], ['rogue', 'Rogue_LegRight'], ['knight', 'Knight_Head']],
    paints: (O) => {
      const SK = '#6f7f92', SKd = '#4d5a6b';
      return {
        rogue: [...cells([[0, 1]], O), ...cells([[1, 1]], shadeHex(O, -0.05)), ...cells([[7, 1]], '#3a3f4a'), ...cells([[5, 2]], SK), ...cells([[3, 2]], '#2c2a2a'), ...cells([[6, 0]], '#3a2618'), ...cells([[3, 0]], '#8a8a8a'), ...cells([[5, 0]], '#4a2f1c'), ...cells([[0, 0]], SK)],
        knight: [...cells([[0, 0]], SK), ...cells([[1, 0]], SKd)],
      };
    },
    bones: { chest: { scale: [1.14, 0.95, 1.14] }, spine: { scale: [1.12, 0.9, 1.12] } },
    dress(ctx) {
      const { O } = ctx;
      // humbug coal-collector gnome: soot slate skin, heavy unibrow scowl, dim yellow eyes, scarf up to the nose
      ctx.add('head', S.face({ iris: '#d9c04a', irisGlow: false, brow: 'scowl', unibrow: true, browColor: '#2a2e36', browThick: 0.055, mouth: 'none', cheeks: null, lid: '#5d6b7c', lidAmount: 0.55, y: 0.44, r: 0.1 }));
      ctx.add('head', S.mesh(cached('gnose', () => displace(blob(0.13, 1, 0.9, 0.9, 18), 0.01, 9, 151)), mat({ color: '#7d8da0', rough: 0.6 })), [0, 0.28, 0.6]);
      ctx.add('head', S.mesh(cached('gsoot', () => blob(0.12, 1.3, 0.6, 0.3, 12)), mat({ color: '#2a2d33', rough: 1, transparent: true, opacity: 0.6, rim: 0 })), [0.3, 0.6, 0.47], [0, 0.6, 0.3]);
      ctx.add('head', S.santaHat(shadeHex(O, -0.08)), [0, 0.82, -0.02], [-0.12, 0, 0], [0.9, 0.9, 0.9]);
      // striped scarf pulled up over the mouth
      const sc = S.scarf('#5a6b52', true, false); ctx.add('chest', sc, [0, 0.3, 0], [0, 0, 0], [1.05, 1.1, 1.05]);
      ctx.add('hips', S.coatSkirt(O, { length: 0.2, tattered: true, flare: 0.08 }), [0, 0.04, 0]);
      ctx.add('chest', S.coalSack(), [-0.42, 0.42, -0.3], [0.2, 0.4, 0.45], 1.35);
      ctx.add('chest', S.mesh(cached('sackstrap', () => taperedTube([S.V(0.34, 0.3, -0.2), S.V(0.2, 0.32, 0.3), S.V(-0.1, 0.0, 0.42), S.V(-0.36, -0.3, 0.2)], () => 0.035, 16, 8)), M.leatherDark()));
      if (ctx.look.accessory !== 'none') dressHead(ctx, { y: 1.05, R: 0.5 });
    },
  },
  rider: {
    skeleton: 'rogue',
    meshes: [['rogue', 'Rogue_Body'], ['rogue', 'Rogue_ArmLeft'], ['rogue', 'Rogue_ArmRight'], ['rogue', 'Rogue_LegLeft'], ['rogue', 'Rogue_LegRight'], ['knight', 'Knight_Head']],
    paints: (O) => ({ ...humanPaintsElf(O), knight: [...cells([[1, 0]], '#c27a2e')] }),
    dress(ctx) {
      const { look } = ctx;
      ctx.add('head', S.face({ iris: '#3a7fd0', brow: 'determined', browColor: '#8a4a1a', mouth: 'grin', cheeks: '#ff9a8a' }));
      ctx.add('head', S.flightCap(), [0, 0.5, 0], [-0.05, 0, 0], [0.92, 0.9, 0.92]);
      if (look.outfit !== 'winter_wrap') ctx.add('chest', S.scarf(RED), [0, 0.3, 0]);
      if (look.outfit === 'rider_coat') ctx.add('chest', S.furCollar(0.42), [0, 0.25, 0]);
      if (look.accessory === 'crown') ctx.add('head', S.crown(0.56), [0, 1.02, 0], [-0.06, 0, 0]);
    },
  },
};

// ------------------------------------------------------------------ team ring
function teamRing(radius: number): THREE.Mesh {
  const g = cached('teamring', () => { const r = new THREE.RingGeometry(0.78, 1, 48); r.rotateX(-Math.PI / 2); return r; });
  const m = new THREE.MeshBasicMaterial({ color: '#3b8cff', transparent: true, opacity: 0.55, depthWrite: false });
  const ring = new THREE.Mesh(g, m); ring.scale.setScalar(radius); ring.position.y = 0.01; ring.visible = false; ring.renderOrder = -1;
  return ring;
}

// ------------------------------------------------------------------ build
export interface BuildOpts {
  /** inverted-hull outline width in tiles, constant across characters (default 0.011); false = none */ outline?: number | false;
  /** merge the whole rig into a few skinned meshes (default true; false = debug, every part separate) */ merge?: boolean;
  /** 'full' (portraits, creator, home, pages — default) or 'battle' (half segment counts, sub-pixel details dropped) */ lod?: 'full' | 'battle';
}

// Builds run one at a time: geometry detail is a module-level setting and builds are CPU-bound anyway.
let buildLock: Promise<unknown> = Promise.resolve();

export function buildCharacter(config: CharacterConfig, opts: BuildOpts = {}): Promise<CharacterRig> {
  const job = buildLock.then(() => buildCharacterLocked(config, opts));
  buildLock = job.catch(() => undefined);
  return job;
}

async function buildCharacterLocked(config: CharacterConfig, opts: BuildOpts): Promise<CharacterRig> {
  const lod = opts.lod ?? 'full';
  await preloadCharacters(); // so no await inside the synchronous sculpt sections changes detail mid-build
  setDetail(lod === 'battle' ? (config.look.base === 'reindeer_rider' ? 0.3 : 0.38) : 1);
  try { return await buildInner(config, opts, lod); } finally { setDetail(1); }
}

async function buildInner(config: CharacterConfig, opts: BuildOpts, lod: 'full' | 'battle'): Promise<CharacterRig> {
  const look = sanitizeLook(config.look, config.combatClass);
  const base = BASES[look.base];
  const w = weaponDef(look.weapon)!;
  const animSet = w.animSet;
  const root = new THREE.Group(); root.name = `char:${config.id}`;
  const scaler = new THREE.Group(); scaler.scale.setScalar(UNIT_SCALE * base.scale); root.add(scaler);
  let ringR = 0.45 * base.scale;
  let rig: CharacterRig;
  if (base.rig === 'humanoid' || base.rig === 'golem' || base.rig === 'rider') rig = await buildSkinned(look, base.rig, animSet, root, scaler);
  else if (base.rig === 'snowman') rig = buildSnowmanRig(look, root, scaler);
  else rig = buildCannonRig(look, root, scaler);
  if (base.rig === 'rider') ringR = 0.65; if (base.rig === 'cannon') ringR = 0.6; if (base.rig === 'golem') ringR = 0.7;
  if (opts.merge === false) { if (opts.outline !== false) addOutlines(root, opts.outline ?? 0.011); }
  else mergeRig(scaler, { cacheKey: JSON.stringify([look, lod]), tilesPerUnit: UNIT_SCALE * base.scale, outlineTiles: opts.outline ?? 0.011, minDetailTiles: lod === 'battle' ? 0.012 : 0, outlineMinThick: lod === 'battle' ? 0.07 : 0.03 });
  void mergeStatic;
  const ring = teamRing(ringR); root.add(ring);
  rig.setTeamTint = (team) => { ring.visible = team !== null; if (team !== null) (ring.material as THREE.MeshBasicMaterial).color.set(team === 0 ? '#3b8cff' : '#ff3b3b'); };
  const disp = rig.dispose; rig.dispose = () => { disp(); (ring.material as THREE.Material).dispose(); };
  // measure height (bind pose geometry bounds)
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m !== ring && m.visible) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld); box.union(b); } });
  rig.height = Math.max(0.3, box.max.y - Math.max(0, box.min.y));
  rig.play('idle');
  rig.update(0);
  return rig;
}

async function buildSkinned(look: CharacterLook, kind: 'humanoid' | 'golem' | 'rider', animSet: AnimSet, root: THREE.Group, scaler: THREE.Group): Promise<CharacterRig> {
  const recipeId = kind === 'golem' ? 'golem' : kind === 'rider' ? 'rider' : look.base;
  const recipe: HumanRecipe = recipeId === 'golem' ? GOLEM : RECIPES[recipeId];
  const [clips, grips] = await Promise.all([loadClips(), loadGrips()]);
  const inst = await instanceKayKit(recipe.skeleton);
  // strip all meshes from the skeleton instance; we re-skin the recipe's meshes onto it
  const skinParent = [...inst.meshes.values()].find((m) => (m as THREE.SkinnedMesh).isSkinnedMesh)!.parent!;
  for (const m of inst.meshes.values()) m.removeFromParent();
  const O = look.outfitColor;
  const paints = recipe.paints(O, look);
  for (const [src, name] of recipe.meshes) {
    const g = await loadGLB(`chars/${src}.glb`);
    const orig = g.scene.getObjectByName(name) as THREE.SkinnedMesh | undefined;
    if (!orig || !orig.isSkinnedMesh) continue;
    const p = paints[name] ?? paints[src] ?? [];
    const m0 = orig.material as THREE.MeshStandardMaterial;
    const material = atlasMaterial(m0, p, JSON.stringify(p));
    const sm = new THREE.SkinnedMesh(orig.geometry, material);
    sm.name = name; sm.castShadow = true; sm.frustumCulled = false;
    const bones = orig.skeleton.bones.map((b) => inst.bones.get(b.name) as THREE.Bone);
    skinParent.add(sm);
    sm.bind(new THREE.Skeleton(bones, orig.skeleton.boneInverses), orig.bindMatrix);
  }
  for (const [b, t] of Object.entries(recipe.bones ?? {})) { const bone = inst.bones.get(b); if (!bone) continue; if (t.pos) bone.position.multiply(new THREE.Vector3(...t.pos)); if (t.scale) bone.scale.set(...t.scale); }
  if (kind !== 'golem' && recipe.chibi !== false) {
    const hb = inst.bones.get('head'); const ch = inst.bones.get('chest');
    if (hb) { const cs = ch?.scale ?? new THREE.Vector3(1, 1, 1); hb.scale.set(1.15 / cs.x, 1.15 / cs.y, 1.15 / cs.z); }
    for (const h of ['hand.l', 'hand.r']) inst.bones.get(h)?.scale.setScalar(1.3);
  }
  const updaters: ((a: RigAction, at: number, t: number) => void)[] = [];
  const posed = Object.entries(recipe.pose ?? {}).map(([n, e]) => [inst.bones.get(n)!, new THREE.Quaternion().setFromEuler(new THREE.Euler(...e))] as const).filter(([b]) => !!b);
  const preQ = new Map<THREE.Object3D, THREE.Quaternion>();
  const restPos = new Map<string, THREE.Vector3>(); for (const [n, b] of inst.bones) restPos.set(n, b.position.clone());
  const ctx: Ctx = {
    look, O, bones: inst.bones, grips,
    onUpdate(fn) { updaters.push(fn); },
    add(bone, o, p, r, s) { const b = inst.bones.get(bone); if (!b) return o; if (p) o.position.set(...p); if (r) o.rotation.set(...r); if (s !== undefined) typeof s === 'number' ? o.scale.setScalar(s) : o.scale.set(...s); b.add(o); return o; },
    grip(id, o) { const gr = grips[id]; if (!gr) return; const holder = new THREE.Group(); gr.matrix.decompose(holder.position, holder.quaternion, holder.scale); holder.scale.multiplyScalar(WEAPON_CLAMP); holder.add(o); inst.bones.get(gr.slot)?.add(holder); },
    gripUpright(slot, o, tilt = [0, 0, 0]) {
      const bone = inst.bones.get(slot); if (!bone) return;
      const holder = new THREE.Group(); holder.userData.joint = true; holder.scale.setScalar(WEAPON_CLAMP); holder.add(o); bone.add(holder);
      const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(...tilt)); const pq = new THREE.Quaternion(), rq = new THREE.Quaternion();
      const orient = () => { inst.scene.updateMatrixWorld(true); bone.getWorldQuaternion(pq); inst.scene.getWorldQuaternion(rq); holder.quaternion.copy(pq.invert().multiply(rq).multiply(tq)); };
      orient(); updaters.push(orient);
    },
    gripHybrid(id, o, tilt = [0.25, 0, -0.15]) {
      const gr = grips[id]; if (!gr) return; const bone = inst.bones.get(gr.slot); if (!bone) return;
      const holder = new THREE.Group(); holder.userData.joint = true; gr.matrix.decompose(holder.position, holder.quaternion, holder.scale); holder.scale.multiplyScalar(WEAPON_CLAMP); holder.add(o); bone.add(holder);
      const gq = holder.quaternion.clone(); const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(...tilt)); const pq = new THREE.Quaternion(), rq = new THREE.Quaternion();
      updaters.push((a) => {
        if (a === 'idle' || a === 'run' || a === 'spawn') { inst.scene.updateMatrixWorld(true); bone.getWorldQuaternion(pq); inst.scene.getWorldQuaternion(rq); holder.quaternion.copy(pq.invert().multiply(rq).multiply(tq)); }
        else holder.quaternion.copy(gq);
      });
    },
  };
  await recipe.dress(ctx);
  if (kind !== 'golem') { dressArmor(ctx); await dressOutfitExtras(ctx, recipe.skeleton); }
  equip(ctx, look.weapon, look.base === 'nutcracker' ? '#b3202a' : '#c8202a');
  inst.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });

  let mount: ReindeerParts | null = null;
  let riderHolder: THREE.Object3D = scaler;
  if (kind === 'rider') {
    mount = buildReindeer(look); mount.root.userData.joint = true; const mh = new THREE.Group(); mh.scale.setScalar(1.3); mh.add(mount.root); scaler.add(mh);
    mount.saddle.add(inst.scene); inst.scene.position.set(0, -0.08, -0.3); riderHolder = mount.saddle;
    // rider is smaller than a standing humanoid so the pair reads as one cavalry unit
    inst.scene.scale.setScalar(0.8);
  } else scaler.add(inst.scene);
  void riderHolder;

  const mixer = new THREE.AnimationMixer(inst.scene);
  const sets = CLIP_SETS[animSet];
  // bone-position overrides (golem proportions) must survive the clips → we stripped position tracks except hips
  const actionFor = (a: RigAction) => { const c = clips.get(sets[a]); return c ? mixer.clipAction(c) : null; };
  let current: THREE.AnimationAction | null = null; let baseLoop: RigAction = 'idle'; let currentName: RigAction = 'idle'; let dead = false;
  const seatedBones = kind === 'rider' ? ['upperleg.l', 'upperleg.r', 'lowerleg.l', 'lowerleg.r', 'foot.l', 'foot.r'].map((n) => inst.bones.get(n)!) : [];
  const seatQ = new Map<THREE.Object3D, THREE.Quaternion>();
  if (kind === 'rider') {
    const e = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
    seatQ.set(seatedBones[0], e(-1.35, 0, -0.55)); seatQ.set(seatedBones[1], e(-1.35, 0, 0.55));
    seatQ.set(seatedBones[2], e(1.45, 0, 0)); seatQ.set(seatedBones[3], e(1.45, 0, 0));
  }
  const bindQ = new Map<THREE.Object3D, THREE.Quaternion>(); for (const b of seatedBones) bindQ.set(b, b.quaternion.clone());

  // procedural mount state
  let t = 0, mountMode: RigAction = 'idle', mountT = 0;

  mixer.addEventListener('finished', (e: any) => {
    if (dead) return;
    if (e.action === current && currentName !== 'death') rig.play(baseLoop);
  });

  const rig: CharacterRig = {
    root, mixer, height: 1, animSet, muzzle: undefined,
    play(action, opts = {}) {
      if (dead && action !== 'spawn' && action !== 'idle') return;
      if (action === 'spawn' || action === 'idle') dead = false;
      mountMode = action; mountT = 0;
      const a = actionFor(action); if (!a) return;
      const loop = opts.loop ?? (action === 'idle' || action === 'run');
      if (action === 'idle' || action === 'run') baseLoop = action;
      a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop;
      a.timeScale = opts.speed ?? (action === 'run' && kind === 'golem' ? 0.8 : 1);
      if (current && current !== a) a.crossFadeFrom(current, action === 'hit' ? 0.08 : 0.18, false);
      a.play(); current = a; currentName = action;
      if (action === 'death') dead = true;
    },
    update(dt) {
      t += dt; mountT += dt;
      for (const [b] of posed) { const q0 = preQ.get(b); if (q0) b.quaternion.copy(q0); } // undo last additive pose (bones the clip doesn't drive)
      mixer.update(dt);
      for (const [b] of posed) preQ.set(b, b.quaternion.clone());
      for (const b of seatedBones) { const q = seatQ.get(b); if (q) b.quaternion.copy(bindQ.get(b)!).multiply(q); }
      for (const [b, q] of posed) b.quaternion.multiply(q);
      for (const u of updaters) u(currentName, mountT, t);
      if (mount) animateMount(mount, mountMode, t, mountT);
    },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(inst.scene); root.removeFromParent(); },
    setTeamTint() { /* replaced in buildCharacter */ },
  };
  return rig;
}

function animateMount(m: ReindeerParts, mode: RigAction, t: number, mt: number) {
  const run = mode === 'run';
  const f = run ? 9 : 1.6; const ph = t * f;
  m.body.position.y = run ? Math.abs(Math.sin(ph)) * 0.12 : Math.sin(ph) * 0.012;
  m.body.rotation.x = run ? Math.sin(ph + 0.6) * 0.07 : 0;
  m.body.rotation.z = 0;
  for (const L of m.legs) {
    const off = (L.front ? 0 : Math.PI) + (L.side > 0 ? 0.35 : 0);
    if (run) { L.hip.rotation.x = Math.sin(ph + off) * 0.7; L.knee.rotation.x = Math.max(0, -Math.sin(ph + off + 1.2)) * (L.front ? -1.2 : 1.1); }
    else { L.hip.rotation.x = L.front ? 0.08 : -0.12; L.knee.rotation.x = L.front ? -0.12 : 0.2; }
  }
  m.neck.rotation.x = run ? Math.sin(ph) * 0.08 : Math.sin(t * 0.7) * 0.04;
  m.head.rotation.y = run ? 0 : Math.sin(t * 0.45) * 0.12;
  m.tail.rotation.x = 0.6 + Math.sin(t * 5) * 0.15;
  if (mode === 'attack' || mode === 'cheer') { const k = Math.sin(Math.min(mt / 0.6, 1) * Math.PI); m.body.rotation.x = -k * 0.25; m.body.position.y = k * 0.12; for (const L of m.legs) if (L.front) { L.hip.rotation.x = -k * 0.9; L.knee.rotation.x = -k * 1.1; } }
  if (mode === 'hit') { const k = Math.sin(Math.min(mt / 0.35, 1) * Math.PI); m.body.rotation.z = k * 0.08; m.body.position.y = -k * 0.03; }
  if (mode === 'death') { const k = Math.min(mt / 0.9, 1); const e = k * k * (3 - 2 * k); m.body.rotation.z = e * 1.45; m.body.position.y = e * 0.15; for (const L of m.legs) { L.hip.rotation.x = e * 0.4 * L.side; } }
  if (mode === 'spawn') { const k = Math.min(mt / 0.5, 1); m.root.scale.setScalar(0.3 + 0.7 * (1 - Math.pow(1 - k, 3)) + Math.sin(k * Math.PI) * 0.08); } else m.root.scale.setScalar(1);
}

// ------------------------------------------------------------------ golem recipe
const GOLEM: HumanRecipe = {
  skeleton: 'barbarian', meshes: [], paints: () => ({}),
  bones: {
    'upperarm.l': { pos: [1.9, 1.0, 1.0] }, 'upperarm.r': { pos: [1.9, 1.0, 1.0] },
    'lowerarm.l': { pos: [1, 1.25, 1] }, 'lowerarm.r': { pos: [1, 1.25, 1] },
    'upperleg.l': { pos: [1.45, 1, 1] }, 'upperleg.r': { pos: [1.45, 1, 1] },
  },
  dress(ctx) { for (const [b, o] of golemShell(ctx.look)) ctx.bones.get(b)?.add(o); },
};

// ------------------------------------------------------------------ procedural rigs
interface ProcState { mode: RigAction; t: number; mt: number; loop: boolean; speed: number; dead: boolean }
function procBase(root: THREE.Group, animate: (s: ProcState, dt: number) => void, animSet: AnimSet, disposeExtra?: () => void): CharacterRig {
  const st: ProcState = { mode: 'idle', t: 0, mt: 0, loop: true, speed: 1, dead: false };
  const mixer = new THREE.AnimationMixer(root);
  let baseLoop: RigAction = 'idle';
  const dur: Record<RigAction, number> = { idle: 0, run: 0, attack: 0.8, hit: 0.35, death: 1.0, cheer: 1.2, spawn: 0.55 };
  const rig: CharacterRig = {
    root, mixer, height: 1, animSet,
    play(action, opts = {}) {
      if (st.dead && action !== 'spawn' && action !== 'idle') return;
      st.dead = action === 'death'; st.mode = action; st.mt = 0; st.speed = opts.speed ?? 1;
      st.loop = opts.loop ?? (action === 'idle' || action === 'run'); if (action === 'idle' || action === 'run') baseLoop = action;
    },
    update(dt) {
      const d = dt * st.speed; st.t += d; st.mt += d;
      if (!st.loop && st.mode !== 'death' && dur[st.mode] && st.mt >= dur[st.mode]) { st.mode = baseLoop; st.mt = 0; st.loop = true; }
      if (st.loop && dur[st.mode] && st.mt >= dur[st.mode]) st.mt = 0;
      animate(st, dt);
    },
    dispose() { root.removeFromParent(); disposeExtra?.(); },
    setTeamTint() {},
  };
  return rig;
}
const ease = (k: number) => k * k * (3 - 2 * k);
const pulse = (mt: number, d: number) => Math.sin(Math.min(mt / d, 1) * Math.PI);

function buildSnowmanRig(look: CharacterLook, root: THREE.Group, scaler: THREE.Group): CharacterRig {
  const p: SnowmanParts = buildSnowman(look); p.root.userData.joint = true; scaler.add(p.root);
  const rig = procBase(root, (s) => {
    const { t, mt } = s;
    p.body.position.set(0, 0, 0); p.body.rotation.set(0, 0, 0); p.body.scale.set(1, 1, 1); p.root.scale.setScalar(1);
    p.mid.rotation.set(0, 0, 0); p.head.rotation.set(0, 0, 0);
    p.armL.rotation.set(0, 0, -0.25 + Math.sin(t * 1.7) * 0.06); p.armR.rotation.set(0, 0, 0.25 - Math.sin(t * 1.7 + 1) * 0.06);
    p.ball.scale.setScalar(1);
    const breathe = Math.sin(t * 2.2) * 0.012; p.body.scale.set(1 + breathe, 1 - breathe, 1 + breathe);
    p.head.rotation.z = Math.sin(t * 1.1) * 0.05;
    if (s.mode === 'run') { const ph = t * 8; p.body.position.y = Math.abs(Math.sin(ph)) * 0.14; p.body.rotation.z = Math.sin(ph) * 0.1; p.mid.rotation.y = Math.sin(ph) * 0.15; p.armL.rotation.z = -0.25 + Math.sin(ph) * 0.4; p.armR.rotation.z = 0.25 + Math.sin(ph) * 0.4; const sq = 1 - Math.abs(Math.cos(ph)) * 0.06; p.body.scale.set(2 - sq, sq, 2 - sq); }
    if (s.mode === 'attack') { // wind-up then throw
      const k = Math.min(mt / 0.8, 1);
      const wind = k < 0.4 ? ease(k / 0.4) : 1 - ease((k - 0.4) / 0.25 > 1 ? 1 : (k - 0.4) / 0.25);
      p.armR.rotation.set(-wind * 0.3 + (k > 0.4 ? -ease(Math.min((k - 0.4) / 0.2, 1)) * 0.6 : 0), wind * 0.5, 0.25 + wind * 1.6 - (k > 0.4 ? Math.min((k - 0.4) / 0.2, 1) * 1.2 : 0));
      p.mid.rotation.y = wind * 0.4 - (k > 0.4 ? 0.3 : 0); p.ball.scale.setScalar(k < 0.5 || k > 0.95 ? 1 : 0.0001);
    }
    if (s.mode === 'hit') { const k = pulse(mt, 0.35); p.body.scale.set(1 + k * 0.1, 1 - k * 0.12, 1 + k * 0.1); p.head.rotation.x = -k * 0.25; }
    if (s.mode === 'death') { const k = ease(Math.min(mt / 1.0, 1)); p.body.scale.set(1 + k * 0.4, Math.max(0.05, 1 - k * 0.9), 1 + k * 0.4); p.mid.rotation.z = k * 0.6; p.head.rotation.z = k * 0.8; }
    if (s.mode === 'cheer') { const ph = mt * 9; p.body.position.y = Math.abs(Math.sin(ph)) * 0.22; p.armL.rotation.z = -1.2; p.armR.rotation.z = 1.2; p.head.rotation.z = Math.sin(ph) * 0.15; }
    if (s.mode === 'spawn') { const k = Math.min(mt / 0.55, 1); p.root.scale.setScalar(0.2 + 0.8 * (1 - Math.pow(1 - k, 3)) + Math.sin(k * Math.PI) * 0.12); }
  }, 'throw');
  rig.muzzle = p.ball;
  return rig;
}

function buildCannonRig(look: CharacterLook, root: THREE.Group, scaler: THREE.Group): CharacterRig {
  const p: CannonParts = buildCannon(look); p.root.userData.joint = true; scaler.add(p.root);
  const flash = S.mesh(cached('flash', () => displace(ico(0.22, 2), 0.06, 8, 9)), mat({ color: '#fff0b0', emissive: '#ffb030', emissiveIntensity: 3, rough: 1, transparent: true, opacity: 0.9 }));
  flash.visible = false; flash.userData.noMerge = true; p.muzzle.add(flash);
  const rig = procBase(root, (s, dt) => {
    const { t, mt } = s;
    p.carriage.position.set(0, 0, 0); p.carriage.rotation.set(0, 0, 0); p.root.scale.setScalar(1); p.root.rotation.set(0, 0, 0);
    p.barrel.position.set(0, 1.15, 0.12); p.barrel.rotation.set(-0.2 + Math.sin(t * 1.3) * 0.015, 0, 0); flash.visible = false; p.key.rotation.z = t * 1.6;
    if (s.mode === 'run') { for (const w of p.wheels) (w.children[0] as THREE.Object3D).rotation.x += dt * 5; p.carriage.position.y = Math.abs(Math.sin(t * 10)) * 0.03; p.carriage.rotation.z = Math.sin(t * 10) * 0.02; }
    if (s.mode === 'attack') {
      const k = mt; const recoil = k < 0.08 ? k / 0.08 : Math.max(0, 1 - (k - 0.08) / 0.5);
      p.barrel.position.z = 0.12 - recoil * 0.22; p.key.rotation.z = t * 1.6 + recoil * 2; p.barrel.rotation.x = -0.2 - recoil * 0.12; p.carriage.position.z = -recoil * 0.08; p.carriage.rotation.x = -recoil * 0.05;
      for (const w of p.wheels) (w.children[0] as THREE.Object3D).rotation.x = -recoil * 0.4;
      flash.visible = k < 0.12; flash.scale.setScalar(0.6 + k * 6);
    }
    if (s.mode === 'hit') { const k = pulse(mt, 0.35); p.carriage.rotation.z = k * 0.07; p.carriage.position.y = k * 0.05; }
    if (s.mode === 'death') { const k = ease(Math.min(mt / 1.0, 1)); p.carriage.rotation.z = k * 0.5; p.barrel.rotation.x = -0.2 + k * 0.5; p.carriage.position.y = -k * 0.1; p.wheels[0].position.y = 0.48 - k * 0.2; p.wheels[0].rotation.z = k * 1.2; }
    if (s.mode === 'cheer') { const k = Math.abs(Math.sin(mt * 8)); p.carriage.position.y = k * 0.1; p.barrel.rotation.x = -0.2 - k * 0.3; }
    if (s.mode === 'spawn') { const k = Math.min(mt / 0.55, 1); p.root.scale.setScalar(0.2 + 0.8 * (1 - Math.pow(1 - k, 3)) + Math.sin(k * Math.PI) * 0.1); }
    if (s.mode !== 'death') p.wheels[0].position.y = 0.48, p.wheels[0].rotation.z = 0;
  }, 'cannon');
  rig.muzzle = p.muzzle;
  return rig;
}

// ------------------------------------------------------------------ portraits
let pr: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; lights: THREE.Group } | null = null;
const portraitCache = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

function portraitRig() {
  if (pr) return pr;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const lights = new THREE.Group();
  const key = new THREE.DirectionalLight('#ffe2b8', 3.0); key.position.set(2.5, 3.5, 3);
  const rim = new THREE.DirectionalLight('#9fd0ff', 2.6); rim.position.set(-3, 2.5, -3);
  const fill = new THREE.HemisphereLight('#ffeacc', '#3f5080', 1.15);
  lights.add(key, rim, fill); scene.add(lights);
  const cam = new THREE.PerspectiveCamera(26, 1, 0.05, 50);
  pr = { renderer, scene, cam, lights };
  return pr;
}

export interface PortraitOpts { backdrop?: 'transparent' | 'navy'; framing?: 'bust' | 'full' }

/** Render a 3/4 portrait of a configured character. Cached by config + size + opts. */
export function renderPortrait(config: CharacterConfig, size = 256, opts: PortraitOpts = {}): Promise<string> {
  const key = JSON.stringify([config.look, config.combatClass, size, opts]);
  const hit = portraitCache.get(key); if (hit) return hit;
  const job = (queue = queue.then(async () => {
    const P = portraitRig();
    if (!P.scene.environment) { P.scene.environment = await characterEnvironment(P.renderer); P.scene.environmentIntensity = 0.55; }
    const rig = await buildCharacter(config, { outline: 0.008 });
    rig.play('idle'); rig.update(0.6);
    P.renderer.setSize(size, size, false); P.renderer.setPixelRatio(1);
    P.scene.background = opts.backdrop === 'navy' ? new THREE.Color('#12204a') : null;
    P.scene.add(rig.root);
    rig.root.rotation.y = 0.55; rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root, true);
    const h = box.max.y - box.min.y; const full = opts.framing === 'full';
    const base = BASES[config.look.base];
    const wide = base.rig === 'cannon' || base.rig === 'rider' || base.rig === 'golem';
    const focusY = full || wide ? box.min.y + h * 0.52 : box.min.y + h * 0.64;
    const span = full ? h * 1.2 : wide ? Math.max(h, box.max.x - box.min.x) * 1.08 : h * 0.86;
    const dist = span / (2 * Math.tan(THREE.MathUtils.degToRad(P.cam.fov / 2)));
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    P.cam.position.set(cx + 0.0, focusY + span * 0.12, cz + dist); P.cam.lookAt(cx, focusY, cz);
    P.renderer.render(P.scene, P.cam);
    const url = P.renderer.domElement.toDataURL('image/png');
    P.scene.remove(rig.root); rig.dispose();
    return url;
  })) as Promise<string>;
  portraitCache.set(key, job);
  return job;
}

/** Preload shared assets (GLBs + clips) — call early on pages that show characters. */
export async function preloadCharacters(): Promise<void> {
  await Promise.all([loadClips(), loadGrips(), ...(['rogue', 'knight', 'mage', 'barbarian'] as const).map((k) => loadGLB(`chars/${k}.glb`))]);
}
