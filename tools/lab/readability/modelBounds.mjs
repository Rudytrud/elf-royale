// Measures rest-pose bounds (accessor min/max of POSITION, node transforms applied) of chars2 GLBs.
// Usage: node tools/lab/readability/modelBounds.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/core';
import fs from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dir = 'public/models/chars2';
const out = {};
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  try {
    const doc = await io.read(`${dir}/${f}`);
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
    const b = getBounds(scene);
    const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max;
    out[f] = { w: +(x1 - x0).toFixed(3), h: +(y1 - y0).toFixed(3), d: +(z1 - z0).toFixed(3) };
  } catch (e) { out[f] = { error: String(e).slice(0, 120) }; }
}
console.log(JSON.stringify(out, null, 1));
