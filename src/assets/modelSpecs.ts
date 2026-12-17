// Registry of generated-model character bases (overhaul pipeline). Files live in public/models/chars2/.
// Prop transforms are in the socket bone's local space (bone Y = up at rest, units = character heights).
import type { ModelBaseSpec } from './modelCharacter';

const SWORD = { file: 'chars2/props/elf_sword.glb', socket: 'prop.R' as const, pos: [0, -0.07, 0.015] as [number, number, number], rot: [0.25, 0, 0] as [number, number, number], scale: 0.62 };
const SHIELD = { file: 'chars2/props/elf_shield.glb', socket: 'prop.L' as const, pos: [0.035, -0.2, 0.045] as [number, number, number], rot: [0, 0.4, 0] as [number, number, number], scale: 0.4 };

const BOW = { file: 'chars2/props/candy_bow.glb', socket: 'prop.L' as const, pos: [0, 0.02, 0.02] as [number, number, number], rot: [1.57, 0, 0] as [number, number, number], scale: 1.7 };
const STAFF = { file: 'chars2/props/snowflake_staff.glb', socket: 'prop.R' as const, pos: [0, 0.05, 0] as [number, number, number], rot: [-0.6, 0, 0] as [number, number, number], scale: 0.78 };
const SNOWBALL = { file: 'chars2/props/snowball.glb', socket: 'prop.R' as const, pos: [0, 0.03, 0.02] as [number, number, number], rot: [0, 0, 0] as [number, number, number], scale: 1 };
const LANCE = { file: 'chars2/props/candy_lance.glb', socket: 'prop.R' as const, pos: [0, 0.0, 0] as [number, number, number], rot: [2.3, 0, 0] as [number, number, number], scale: 0.85 };
const DAGGER_R = { file: 'chars2/props/iron_dagger.glb', socket: 'prop.R' as const, pos: [0, 0.02, 0.01] as [number, number, number], rot: [0.3, 0, 0] as [number, number, number], scale: 1.0 };
const DAGGER_L = { ...DAGGER_R, socket: 'prop.L' as const };
// generated Dec 16: the Grump's coal shovel + coal sack (its original design), Santa's ruby sword
const SHOVEL = { file: 'chars2/props/coal_shovel.glb', socket: 'prop.R' as const, pos: [0, 0.02, 0.0] as [number, number, number], rot: [1.57, 0, 0] as [number, number, number], scale: 0.78 };
const SACK = { file: 'chars2/props/coal_sack.glb', socket: 'prop.L' as const, pos: [0, -0.12, 0.02] as [number, number, number], rot: [0, 0, 0] as [number, number, number], scale: 0.34 };
const SANTA_SWORD = { file: 'chars2/props/santa_sword.glb', socket: 'prop.R' as const, pos: [0, 0.02, 0.0] as [number, number, number], rot: [1.57, 0, 0] as [number, number, number], scale: 0.66 };
const HAMMER = { file: 'chars2/props/war_hammer.glb', socket: 'prop.R' as const, pos: [0, 0.02, 0.0] as [number, number, number], rot: [1.57, 0, 0] as [number, number, number], scale: 0.62 };


export const MODEL_SPECS: Record<string, ModelBaseSpec> = {
  elf: {
    file: 'chars2/elf.glb', heightTiles: 0.92, ringRadius: 0.45,
    outfitHue: 0.33, outfitHueWidth: 0.08,
    props: { sword_shield: [SWORD, SHIELD], candy_sword: [SWORD], sabre_shield: [SWORD, SHIELD], candy_bow: [BOW] },
    defaultProps: ['sword_shield'],
    lodDist: [14, 26],
  },
  gingerbread: {
    file: 'chars2/gingerbread.glb', heightTiles: 0.9, ringRadius: 0.45,
    props: { candy_bow: [BOW] }, defaultProps: ['candy_bow'],
    lodDist: [14, 26],
  },
  // Royal Polar Bear (heavy, Ground Slam): generated body Dec 16, rigged with the heavy/slam profile
  polar_bear: {
    file: 'chars2/polar_bear.glb', heightTiles: 1.32, ringRadius: 0.75,
    outfitHue: 0.39, outfitHueWidth: 0.07,
    props: { war_hammer: [HAMMER] }, defaultProps: ['war_hammer'],
    lodDist: [14, 26],
  },
  frost_golem: {
    file: 'chars2/frost_golem.glb', heightTiles: 1.3, ringRadius: 0.7,
    props: { fists: [] }, defaultProps: ['fists'],
    lodDist: [14, 26],
  },
  nutcracker: {
    file: 'chars2/nutcracker.glb', heightTiles: 1.08, ringRadius: 0.48,
    outfitHue: 0.99, outfitHueWidth: 0.05,
    props: { sabre_shield: [SWORD, { ...SHIELD, scale: 0.36 }], sword_shield: [SWORD, SHIELD] }, defaultProps: ['sabre_shield'],
    lodDist: [14, 26],
  },
  grump: {
    file: 'chars2/grump.glb', heightTiles: 1.0, ringRadius: 0.5,
    props: { twin_daggers: [SHOVEL, SACK] }, defaultProps: ['twin_daggers'],
    lodDist: [14, 26],
  },
  reindeer_rider: {
    file: 'chars2/reindeer.glb', heightTiles: 1.12, ringRadius: 0.6,
    props: { lance: [LANCE] }, defaultProps: ['lance'],
    lodDist: [14, 26],
  },
  toy_cannon: {
    file: 'chars2/toy_cannon.glb', heightTiles: 0.95, ringRadius: 0.7,
    outfitHue: 0.36, outfitHueWidth: 0.07,
    props: { cannon: [] }, defaultProps: ['cannon'],
    lodDist: [999, 999], // its decimated LODs tear at distance; full detail is affordable (owner's iPhone test)
  },
  snowman: {
    file: 'chars2/snowman.glb', heightTiles: 1.0, ringRadius: 0.55,
    props: { snowballs: [SNOWBALL] }, defaultProps: ['snowballs'],
    lodDist: [14, 26],
  },
  santa: {
    file: 'chars2/santa.glb', heightTiles: 1.05, ringRadius: 0.5,
    outfitHue: 0.99, outfitHueWidth: 0.05,
    props: { snowflake_staff: [STAFF], candy_sword: [SANTA_SWORD] }, defaultProps: ['snowflake_staff'],
    lodDist: [14, 26],
  },
};
