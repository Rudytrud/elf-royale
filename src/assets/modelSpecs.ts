// Registry of generated-model character bases (overhaul pipeline). Files live in public/models/chars2/.
// Prop transforms are in the socket bone's local space (bone Y = up at rest, units = character heights).
import type { ModelBaseSpec } from './modelCharacter';

const SWORD = { file: 'chars2/props/elf_sword.glb', socket: 'prop.R' as const, pos: [0, -0.07, 0.015] as [number, number, number], rot: [0.25, 0, 0] as [number, number, number], scale: 0.62 };
const SHIELD = { file: 'chars2/props/elf_shield.glb', socket: 'prop.L' as const, pos: [0.035, -0.2, 0.045] as [number, number, number], rot: [0, 0.4, 0] as [number, number, number], scale: 0.4 };

const BOW = { file: 'chars2/props/candy_bow.glb', socket: 'prop.L' as const, pos: [0, 0.02, 0.02] as [number, number, number], rot: [1.57, 0, 0] as [number, number, number], scale: 1.0 };
const STAFF = { file: 'chars2/props/snowflake_staff.glb', socket: 'prop.R' as const, pos: [0, 0.05, 0] as [number, number, number], rot: [0, 0, 0] as [number, number, number], scale: 0.78 };
const SNOWBALL = { file: 'chars2/props/snowball.glb', socket: 'prop.R' as const, pos: [0, 0.03, 0.02] as [number, number, number], rot: [0, 0, 0] as [number, number, number], scale: 1 };
void SNOWBALL;

export const MODEL_SPECS: Record<string, ModelBaseSpec> = {
  elf: {
    file: 'chars2/elf.glb', heightTiles: 0.92, ringRadius: 0.45,
    outfitHue: 0.33, outfitHueWidth: 0.08,
    props: { sword_shield: [SWORD, SHIELD], candy_sword: [SWORD], sabre_shield: [SWORD, SHIELD] },
    defaultProps: ['sword_shield'],
    lodDist: [14, 26],
  },
  gingerbread: {
    file: 'chars2/gingerbread.glb', heightTiles: 0.9, ringRadius: 0.45,
    props: { candy_bow: [BOW] }, defaultProps: ['candy_bow'],
    lodDist: [14, 26],
  },
  frost_golem: {
    file: 'chars2/frost_golem.glb', heightTiles: 1.3, ringRadius: 0.7,
    props: { fists: [] }, defaultProps: ['fists'],
    lodDist: [14, 26],
  },
  santa: {
    file: 'chars2/santa.glb', heightTiles: 1.05, ringRadius: 0.5,
    outfitHue: 0.99, outfitHueWidth: 0.05,
    props: { snowflake_staff: [STAFF] }, defaultProps: ['snowflake_staff'],
    lodDist: [14, 26],
  },
};
