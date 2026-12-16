// Static GLB inspection: node tools/lab/perf_char/glb_inspect.mjs [dir]
// Parses the GLB JSON chunk directly (no deps). Reports per file: nodes, meshes, primitives (= draw calls per mesh),
// skinned vs unskinned mesh nodes, materials, textures, joints, LOD tags, triangle counts, animations.
import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[2] ?? 'public/models/chars2';
function readGlb(f) {
  const b = fs.readFileSync(f); const jsonLen = b.readUInt32LE(12);
  return { json: JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8')), bytes: b.length };
}
const triCount = (j, prim) => { const a = prim.indices != null ? j.accessors[prim.indices] : j.accessors[prim.attributes.POSITION]; return (prim.indices != null ? a.count : a.count) / 3; };
const rows = [];
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => path.join(dir, f));
const propDir = path.join(dir, 'props'); if (fs.existsSync(propDir)) files.push(...fs.readdirSync(propDir).filter((f) => f.endsWith('.glb')).map((f) => path.join(propDir, f)));
for (const f of files) {
  const { json: j, bytes } = readGlb(f);
  const meshNodes = (j.nodes ?? []).map((n, i) => ({ ...n, i })).filter((n) => n.mesh != null);
  const parentOf = {}; (j.nodes ?? []).forEach((n, i) => (n.children ?? []).forEach((c) => (parentOf[c] = i)));
  const mesh = meshNodes.map((n) => {
    const m = j.meshes[n.mesh]; const prims = m.primitives;
    const lod = /LOD(\d)/.exec(n.name ?? '')?.[1] ?? /LOD(\d)/.exec(j.nodes[parentOf[n.i]]?.name ?? '')?.[1] ?? /LOD(\d)/.exec(m.name ?? '')?.[1] ?? null;
    return { name: n.name, skinned: n.skin != null, prims: prims.length, mats: [...new Set(prims.map((p) => p.material))], tris: Math.round(prims.reduce((s, p) => s + triCount(j, p), 0)), lod, verts: prims.reduce((s, p) => s + j.accessors[p.attributes.POSITION].count, 0), morph: prims.some((p) => p.targets?.length) };
  });
  const joints = (j.skins ?? []).map((s) => s.joints.length);
  rows.push({ file: path.relative(dir, f), kb: Math.round(bytes / 1024), nodes: j.nodes?.length ?? 0, meshNodes: mesh.length, skinned: mesh.filter((m) => m.skinned).length, unskinned: mesh.filter((m) => !m.skinned).length,
    materials: j.materials?.length ?? 0, textures: j.textures?.length ?? 0, images: (j.images ?? []).map((im) => im.mimeType).join(','), skins: joints, anims: (j.animations ?? []).map((a) => `${a.name}(${a.channels.length}ch)`).join(' '), mesh });
}
console.log(JSON.stringify(rows, null, 1));
