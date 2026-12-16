// Validates proposed render-pipeline reductions on the real battle page WITHOUT editing src (perf investigation A, Dec 16).
// node tools/lab/perf_render/validate.mjs <base> [query] [out]
// Freezes the bench scene (rAF loop stopped, sim not stepped), then renders the identical frame under each variant and
// compares the final canvas pixels with the baseline (readPixels right after composer.render, same task).
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base = 'http://localhost:5301', query = 'bench=40&quality=balanced', out = '/tmp/validate.json'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.69, isMobile: true, hasTouch: true });
await p.addInitScript(() => { window.WebSocket = class { constructor() { this.readyState = 0; } addEventListener() {} removeEventListener() {} send() {} close() {} }; });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(`${base}/battle?${query}`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state?.units?.length > 0, null, { timeout: 240000 });
await p.waitForTimeout(6000);
const res = await p.evaluate(async () => {
  const c = window.__elfBattle, R = c.renderer, gl = R.getContext(), V = c.view;
  cancelAnimationFrame(c.raf); await new Promise((r) => setTimeout(r, 300)); cancelAnimationFrame(c.raf);
  // advance the bench scene into full combat (CPU only) so the frame contains projectiles/fx
  for (let i = 0; i < 300; i++) { c.simStep(); if (i % 2) { c.arena.update(0.1); V.render(1, 0.1, 390, 844); } c.holdBenchScene(); }
  V.render(1, 0, 390, 844);
  const W = R.domElement.width, H = R.domElement.height;
  const shot = () => { R.info.reset(); c.composer.render(); const px = new Uint8Array(W * H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return { px, calls: R.info.render.calls, trisK: Math.round(R.info.render.triangles / 1000), tex: R.info.memory.textures }; };
  const diff = (a, b2) => { let sum = 0, n2 = 0, n8 = 0, mx = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b2[i]), Math.abs(a[i + 1] - b2[i + 1]), Math.abs(a[i + 2] - b2[i + 2])); sum += d; if (d > 2) n2++; if (d > 8) n8++; if (d > mx) mx = d; } const N = a.length / 4; return { meanAbs: +(sum / N).toFixed(3), pctOver2: +(100 * n2 / N).toFixed(2), pctOver8: +(100 * n8 / N).toFixed(2), max: mx }; };
  const out = { size: `${W}x${H}` };
  const A = shot(); shot(); const A2 = shot(); out.baseline = { calls: A.calls, trisK: A.trisK, repeatDiff: diff(A.px, A2.px) };
  // 1. cached shadow map (Balanced has no unit casters): stop re-rendering it
  R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false;
  const B1 = shot(); out.shadowCached = { calls: B1.calls, trisK: B1.trisK, diff: diff(A.px, B1.px) };
  R.shadowMap.autoUpdate = true;
  // 2. single composer target: no ping-pong swap, the idle MSAA HalfFloat target disposed
  const comp = c.composer; const outPass = comp.passes[comp.passes.length - 1];
  const tex0 = R.info.memory.textures;
  outPass.needsSwap = false; const idle = comp.writeBuffer; idle.dispose();
  const C1 = shot(); const C2 = shot(); out.singleTarget = { calls: C1.calls, diff: diff(A.px, C2.px), texturesBefore: tex0, texturesAfter: R.info.memory.textures, idleTargetSize: `${idle.width}x${idle.height}x${idle.samples}`, idleAllocated: !!R.properties.get(idle).__webglFramebuffer };
  // 3. how much does bloom actually change the image? (informs folding/dropping it on Balanced)
  const bloom = comp.passes.find((ps) => /Bloom/.test(ps.constructor.name));
  if (bloom) { bloom.enabled = false; const D = shot(); out.bloomOff = { calls: D.calls, diff: diff(A.px, D.px) }; bloom.enabled = true; }
  // 4. bloom at quarter resolution instead of half (UnrealBloomPass.setSize takes the full size and halves it)
  if (bloom) { bloom.setSize(Math.round(W / 2), Math.round(H / 2)); const E = shot(); out.bloomQuarterRes = { diff: diff(A.px, E.px) }; bloom.setSize(W, H); }
  // 5. MSAA 4 -> 2 / 0 on the scene target (reference only)
  for (const s of [2, 0]) { comp.readBuffer.samples = s; comp.readBuffer.dispose(); const F = shot(); out['msaa' + s] = { diff: diff(A.px, F.px) }; }
  comp.readBuffer.samples = 4; comp.readBuffer.dispose();
  // 6. dressing GLBs: draw count if merged per material (count distinct materials among their meshes)
  const dress = c.arena.scene.children.find((o) => o.name === 'generated-dressing'); const dm = new Set(); let dmesh = 0; dress?.traverse((o) => { if (o.isMesh) { dmesh++; dm.add(o.material); } });
  out.dressing = { meshes: dmesh, distinctMaterials: dm.size };
  // 7. troop props: distinct (geometry, material) pairs = draw calls if each prop part were one InstancedMesh
  const pairs = new Set(); let propMeshes = 0; for (const v of V.units.values()) v.holder?.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) { let isProp = false; for (let n = o; n; n = n.parent) if ((n.name || '').startsWith('prop:')) isProp = true; if (isProp && o.visible) { propMeshes++; pairs.add(o.geometry.uuid + o.material.uuid); } } });
  out.props = { meshes: propMeshes, distinctGeoMat: pairs.size };
  // 8. skinned bodies: distinct (geometry LOD, material program) per character = instancing ceiling (needs baked-anim instancing)
  const sk = new Set(); let skn = 0; for (const v of V.units.values()) v.holder?.traverse((o) => { if (o.isSkinnedMesh && !o.userData.isOutline) { let vis = true; for (let n = o; n; n = n.parent) if (!n.visible) vis = false; if (vis) { skn++; sk.add(o.geometry.uuid); } } });
  out.skinned = { visible: skn, distinctGeometries: sk.size };
  return out;
});
res.errs = errs;
fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
await b.close();
