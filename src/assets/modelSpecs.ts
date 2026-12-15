// Registry of generated-model character bases (overhaul pipeline). Files live in public/models/chars2/.
import type { ModelBaseSpec } from './modelCharacter';

export const MODEL_SPECS: Record<string, ModelBaseSpec> = {
  elf: {
    file: 'chars2/elf.glb', heightTiles: 1.0, ringRadius: 0.45,
    outfitHue: 0.33, outfitHueWidth: 0.08,
    props: {},
    defaultProps: [],
    lodDist: [14, 26],
  },
};
