// Registry of generated-model character bases (overhaul pipeline). Files live in public/models/chars2/.
// Prop transforms are in the socket bone's local space (bone Y = up at rest, units = character heights).
import type { ModelBaseSpec } from './modelCharacter';

const SWORD = { file: 'chars2/props/elf_sword.glb', socket: 'prop.R' as const, pos: [0, -0.06, 0.01] as [number, number, number], rot: [0, Math.PI / 2, 0] as [number, number, number], scale: 0.46 };
const SHIELD = { file: 'chars2/props/elf_shield.glb', socket: 'prop.L' as const, pos: [0.03, -0.12, 0.02] as [number, number, number], rot: [0, -Math.PI / 2.4, 0] as [number, number, number], scale: 0.3 };

export const MODEL_SPECS: Record<string, ModelBaseSpec> = {
  elf: {
    file: 'chars2/elf.glb', heightTiles: 1.0, ringRadius: 0.45,
    outfitHue: 0.33, outfitHueWidth: 0.08,
    props: { sword_shield: [SWORD, SHIELD], candy_sword: [SWORD], sabre_shield: [SWORD, SHIELD] },
    defaultProps: ['sword_shield'],
    lodDist: [14, 26],
  },
};
