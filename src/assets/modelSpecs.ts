// Registry of generated-model character bases (overhaul pipeline). Files live in public/models/chars2/.
// Prop transforms are in the socket bone's local space (bone Y = up at rest, units = character heights).
import type { ModelBaseSpec } from './modelCharacter';

const SWORD = { file: 'chars2/props/elf_sword.glb', socket: 'prop.R' as const, pos: [0, -0.07, 0.015] as [number, number, number], rot: [0.25, 0, 0] as [number, number, number], scale: 0.62 };
const SHIELD = { file: 'chars2/props/elf_shield.glb', socket: 'prop.L' as const, pos: [0.035, -0.2, 0.045] as [number, number, number], rot: [0, 0.4, 0] as [number, number, number], scale: 0.4 };

export const MODEL_SPECS: Record<string, ModelBaseSpec> = {
  elf: {
    file: 'chars2/elf.glb', heightTiles: 0.92, ringRadius: 0.45,
    outfitHue: 0.33, outfitHueWidth: 0.08,
    props: { sword_shield: [SWORD, SHIELD], candy_sword: [SWORD], sabre_shield: [SWORD, SHIELD] },
    defaultProps: ['sword_shield'],
    lodDist: [14, 26],
  },
};
