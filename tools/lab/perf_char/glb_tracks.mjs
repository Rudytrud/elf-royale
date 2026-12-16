// Animation-channel + prop-material analysis: node tools/lab/perf_char/glb_tracks.mjs
// For each rig GLB: per clip, how many channels are constant (all keyframes equal within eps) by path (translation/rotation/scale).
// For each prop GLB: material colours / textures (can they collapse into one material via vertex colours?).
import fs from 'node:fs'; import path from 'node:path';
const dir = 'public/models/chars2';
function readGlb(f) { const b = fs.readFileSync(f); const jl = b.readUInt32LE(12); const json = JSON.parse(b.subarray(20, 20 + jl).toString()); const bo = 20 + jl; const bl = b.readUInt32LE(bo); return { json, bin: b.subarray(bo + 8, bo + 8 + bl) }; }
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function acc(j, bin, i) { const a = j.accessors[i]; const bv = j.bufferViews[a.bufferView]; const n = NC[a.type]; if (a.componentType !== 5126) return null; const stride = bv.byteStride ? bv.byteStride / 4 : n; const off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0); const f = new Float32Array(bin.buffer, bin.byteOffset + off, (a.count - 1) * stride + n); const out = []; for (let k = 0; k < a.count; k++) out.push(Array.from(f.subarray(k * stride, k * stride + n))); return out; }
const out = {};
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.glb'))) {
  const { json: j, bin } = readGlb(path.join(dir, f)); const r = { clips: {} };
  for (const an of j.animations ?? []) {
    const c = { total: an.channels.length, constant: { translation: 0, rotation: 0, scale: 0 }, byPath: { translation: 0, rotation: 0, scale: 0 }, keys: 0 };
    for (const ch of an.channels) { const s = an.samplers[ch.sampler]; const v = acc(j, bin, s.output); c.byPath[ch.target.path]++; c.keys = Math.max(c.keys, v.length);
      const isConst = v.every((x) => x.every((y, i) => Math.abs(y - v[0][i]) < 1e-5)); if (isConst) c.constant[ch.target.path]++; }
    r.clips[an.name] = c;
  }
  out[f] = r;
}
const props = {};
for (const f of fs.readdirSync(path.join(dir, 'props')).filter((x) => x.endsWith('.glb'))) {
  const { json: j } = readGlb(path.join(dir, 'props', f));
  props[f] = (j.materials ?? []).map((m) => ({ name: m.name, color: m.pbrMetallicRoughness?.baseColorFactor?.map((x) => +x.toFixed(2)), tex: m.pbrMetallicRoughness?.baseColorTexture != null, normal: m.normalTexture != null, metal: m.pbrMetallicRoughness?.metallicFactor, rough: m.pbrMetallicRoughness?.roughnessFactor, emissive: m.emissiveFactor, alpha: m.alphaMode }));
}
console.log(JSON.stringify({ rigs: out, props }, null, 1));

// ---- lossless-strip check: for each constant channel, is the value identical across every clip AND equal to the node's rest TRS?
if (process.argv.includes('--rest')) {
  const res = {};
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.glb'))) {
    const { json: j, bin } = readGlb(path.join(dir, f));
    const rest = (n, p) => p === 'translation' ? (n.translation ?? [0, 0, 0]) : p === 'rotation' ? (n.rotation ?? [0, 0, 0, 1]) : (n.scale ?? [1, 1, 1]);
    const key = {}; // node|path -> {constAll, vals[]}
    for (const an of j.animations) for (const ch of an.channels) {
      const k = ch.target.node + '|' + ch.target.path; const v = acc(j, bin, an.samplers[ch.sampler].output);
      const isConst = v.every((x) => x.every((y, i) => Math.abs(y - v[0][i]) < 1e-5));
      const e = key[k] ??= { allConst: true, vals: [], clips: 0 }; e.clips++; if (!isConst) e.allConst = false; else e.vals.push(v[0]);
    }
    let constEverywhere = 0, sameAcross = 0, equalRest = 0, total = 0;
    for (const [k, e] of Object.entries(key)) { total++; if (!e.allConst) continue; constEverywhere++;
      const same = e.vals.every((v) => v.every((y, i) => Math.abs(y - e.vals[0][i]) < 1e-5)); if (!same) continue; sameAcross++;
      const [ni, p] = k.split('|'); const r = rest(j.nodes[+ni], p); let d = 0; for (let i = 0; i < r.length; i++) d = Math.max(d, Math.abs(r[i] - e.vals[0][i]));
      // quaternion sign ambiguity
      if (p === 'rotation') { let d2 = 0; for (let i = 0; i < 4; i++) d2 = Math.max(d2, Math.abs(-r[i] - e.vals[0][i])); d = Math.min(d, d2); }
      if (d < 1e-4) equalRest++; }
    res[f] = { boneChannels: total, constantInEveryClip: constEverywhere, sameValueAllClips: sameAcross, equalToRestPose: equalRest };
  }
  console.log('REST', JSON.stringify(res, null, 1));
}
