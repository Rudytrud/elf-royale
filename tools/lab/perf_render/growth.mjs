// Bench-scene evolution & leak check without waiting on SwiftShader frames (perf investigation A, Dec 16).
// node tools/lab/perf_render/growth.mjs <base> [query] [out]
// Stops the controller's rAF loop, then advances the exact bench frame logic (sim steps at 20 Hz, holdBenchScene,
// arena.update, view.render) at an emulated 25 fps on the CPU only. At chosen sim times it renders ONE real frame
// through the composer with every draw call logged (pass + system), plus GL upload counts, and snapshots object counts.
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base = 'http://localhost:5301', query = 'bench=40&quality=balanced', out = '/tmp/growth.json'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.69, isMobile: true, hasTouch: true });
// block Vite HMR (src is being edited concurrently) so hot updates cannot reload the page mid-run
await p.addInitScript(() => { window.WebSocket = class { constructor() { this.readyState = 0; } addEventListener() {} removeEventListener() {} send() {} close() {} }; });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(`${base}/battle?${query}`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state?.units?.length > 0, null, { timeout: 240000 });
await p.waitForTimeout(6000); // let rigs/GLBs attach
const res = await p.evaluate(async () => {
  const c = window.__elfBattle, R = c.renderer, scene = c.arena.scene, V = c.view, gl = R.getContext();
  cancelAnimationFrame(c.raf); await new Promise((r) => setTimeout(r, 300)); cancelAnimationFrame(c.raf);
  const M = c.arena.M; const matName = new Map(Object.entries(M).map(([k, v]) => [v, k]));
  const unitOf = new Map(); const towerPart = new Map();
  for (const tv of c.arena.towers.values()) { towerPart.set(tv.body, `tower bodies (${tv.kind})`); towerPart.set(tv.rubble, 'tower rubble'); towerPart.set(tv.figureAnchor, `tower occupants (${tv.kind})`); }
  const labelOf = (o) => {
    if (!o.parent) return 'post: fullscreen quad';
    if (o.userData?.isOutline) return 'outline hull';
    const units = new Set([...V.units.values()].map((v) => v.group)); const projs = new Set([...V.projs.values()].flatMap((v) => [v.obj, v.ribbon]));
    let propSeen = false;
    for (let n = o; n; n = n.parent) {
      if ((n.name || '').startsWith('prop:')) propSeen = true;
      if (towerPart.has(n)) return towerPart.get(n);
      if (units.has(n)) return o.isSkinnedMesh ? 'troop: skinned body' : propSeen ? 'troop: weapon/shield props' : o.isSprite ? 'troop: stun stars' : 'troop: other ' + o.type;
      if (projs.has(n)) return o.isSprite ? 'projectiles: halo sprite' : o.renderOrder === 14 ? 'projectiles: ribbon trail' : 'projectiles: mesh';
      if (n === V.fx.group) return o.isSprite ? 'fx: puff/flash sprites' : o.isPoints ? 'fx: sparks points' : o.geometry === V.fx.ringGeo ? 'fx: rings' : 'fx: debris';
      if (n.name === 'generated-dressing') return 'dressing GLBs';
      if (n === V.group) return o.isInstancedMesh ? 'troop indicators (instanced: shadow/disc/frost/bars)' : 'battle view other ' + o.type;
    }
    if ((o.name || '').startsWith('inst:')) return 'forest (instanced)';
    if (o.isInstancedMesh) return o.renderOrder === 1 ? 'contact-shadow decals' : o.renderOrder === 2 ? 'lantern light pools' : 'instanced other';
    if (o.isPoints) return o.renderOrder === 10 ? 'snowfall points' : 'glow halo points';
    if (o.matrixAutoUpdate === false && o.geometry.attributes.color) return 'static batch: ' + (matName.get(o.material) ?? (o.material.map?.image?.src?.split('/').pop() ?? 'other'));
    if (o.geometry?.type === 'PlaneGeometry') return 'ground/river planes';
    return 'other ' + o.type + ':' + (o.geometry?.type ?? '');
  };
  let pass = 'none', log = null;
  const oR = R.renderBufferDirect;
  R.renderBufferDirect = function (camera, sc, geometry, material, object, group) {
    if (!log) return oR.apply(this, arguments);
    const c0 = R.info.render.calls, t0 = R.info.render.triangles; const r = oR.apply(this, arguments);
    log.push({ pass, l: labelOf(object), calls: R.info.render.calls - c0, tris: R.info.render.triangles - t0, mat: material.uuid });
    return r;
  };
  const sm = R.shadowMap, oS = sm.render; sm.render = function () { const pv = pass; pass = 'shadow'; const r = oS.apply(this, arguments); pass = pv; return r; };
  c.composer.passes.forEach((ps) => { const o = ps.render.bind(ps); const nm = ps.constructor.name.replace(/^_/, ''); ps.render = function () { const pv = pass; pass = nm; const r = o.apply(null, arguments); pass = pv; return r; }; });
  const up = { texImage2D: 0, texSubImage2D: 0, texSubBytes: 0, bufferData: 0, bufferSubData: 0, bufBytes: 0, blit: 0, useProgram: 0, bindTexture: 0, drawCalls: 0 };
  const hook = (n, f) => { const o = gl[n].bind(gl); gl[n] = function (...a) { if (log) f(a); return o(...a); }; };
  hook('texImage2D', () => up.texImage2D++); hook('texSubImage2D', (a) => { up.texSubImage2D++; const w = a[4], h = a[5]; if (typeof w === 'number' && typeof h === 'number') up.texSubBytes += w * h * 16; });
  hook('bufferData', (a) => { up.bufferData++; up.bufBytes += a[1]?.byteLength ?? 0; }); hook('bufferSubData', (a) => { up.bufferSubData++; up.bufBytes += a[2]?.byteLength ?? 0; });
  hook('blitFramebuffer', () => up.blit++); hook('useProgram', () => up.useProgram++); hook('bindTexture', () => up.bindTexture++);
  hook('drawElements', () => up.drawCalls++); hook('drawArrays', () => up.drawCalls++); hook('drawElementsInstanced', () => up.drawCalls++); hook('drawArraysInstanced', () => up.drawCalls++);
  const realFrame = () => {
    for (const k in up) up[k] = 0;
    R.info.reset(); log = [];
    const p0 = R.info.programs.length; const t = performance.now();
    c.composer.render();
    const f = log; log = null;
    const agg = {}; const pas = {};
    for (const d of f) { const a = agg[d.l] ??= { main: 0, mainTris: 0, shadow: 0, shadowTris: 0, post: 0, mats: new Set() }; if (d.pass === 'shadow') { a.shadow += d.calls; a.shadowTris += d.tris; } else if (d.pass === 'RenderPass') { a.main += d.calls; a.mainTris += d.tris; } else a.post += d.calls; a.mats.add(d.mat); const pp = pas[d.pass] ??= { calls: 0, trisK: 0 }; pp.calls += d.calls; pp.trisK += d.tris / 1000; }
    for (const k in agg) { agg[k].mats = agg[k].mats.size; agg[k].mainTrisK = +(agg[k].mainTris / 1000).toFixed(1); agg[k].shadowTrisK = +(agg[k].shadowTris / 1000).toFixed(1); delete agg[k].mainTris; delete agg[k].shadowTris; }
    for (const k in pas) pas[k].trisK = +pas[k].trisK.toFixed(1);
    return { info: { calls: R.info.render.calls, trisK: Math.round(R.info.render.triangles / 1000) }, programsNew: R.info.programs.length - p0, passes: pas, systems: agg, gl: { ...up }, swiftshaderMs: Math.round(performance.now() - t) };
  };
  const snap = () => {
    let objs = 0, meshes = 0, sprites = 0, vis = 0; scene.traverse((o) => { objs++; if (o.isMesh) meshes++; if (o.isSprite) sprites++; }); scene.traverseVisible((o) => { if (o.isMesh || o.isSprite || o.isPoints) vis++; });
    const st = c.state; const alive = st.units.filter((u) => u.state !== 'dead');
    // clustering: troops within 3 units of an enemy tower, mean nearest-neighbour distance (sim tiles)
    let nn = 0; for (const u of alive) { let m = 1e9; for (const w of alive) if (w !== u) m = Math.min(m, Math.hypot(u.pos.x - w.pos.x, u.pos.y - w.pos.y)); nn += m; }
    const atTower = alive.filter((u) => st.towers.some((t) => t.team !== u.team && Math.hypot(t.pos.x - u.pos.x, t.pos.y - u.pos.y) < 4)).length;
    const states = {}; for (const u of alive) states[u.state] = (states[u.state] ?? 0) + 1;
    return { simT: +(st.tick / 20).toFixed(1), alive: alive.length, total: st.units.length, states, meanNN: +(nn / Math.max(1, alive.length)).toFixed(2), atEnemyTower: atTower, projectiles: st.projectiles.length, projViews: V.projs.size, puffs: V.fx.puffs.length, rings: V.fx.rings.length, sparks: V.fx.sparkList.length, debris: V.fx.debris.length, pool: V.fx.pool.length, fxChildren: V.fx.group.children.length, viewChildren: V.group.children.length, objs, meshes, sprites, visRenderables: vis, programs: R.info.programs.length, geometries: R.info.memory.geometries, textures: R.info.memory.textures, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), dmgDom: document.querySelectorAll('.er-num').length, domNodes: document.getElementsByTagName('*').length };
  };
  const out = { frames: {}, snaps: [], events: {}, cpu: [] };
  // count sim events per second (what drives fx / numbers)
  const DT = 0.05; let acc = 0, simT = 0, n = 0, simMs = 0, viewMs = 0, steps = 0;
  const fdt = 0.04; // emulate 25 fps (device bench at 40 troops)
  const target = [2, 10, 25, 40];
  out.snaps.push(snap());
  out.frames['t0'] = realFrame();
  for (const T of target) {
    while (c.state.tick / 20 < T) {
      acc += fdt; let k = 0;
      const a = performance.now();
      while (acc >= DT && k < 5) { c.simStep(); for (const e of c.state.events) out.events[e.t] = (out.events[e.t] ?? 0) + 1; acc -= DT; k++; steps++; }
      const b2 = performance.now();
      c.arena.update(fdt); V.render(Math.min(1, acc / DT), fdt, 390, 844);
      c.holdBenchScene();
      const e = performance.now(); simMs += b2 - a; viewMs += e - b2; n++;
    }
    out.cpu.push({ uptoT: T, simMsPerFrame: +(simMs / n).toFixed(2), viewMsPerFrame: +(viewMs / n).toFixed(2), simMsPerStep: +(simMs / steps).toFixed(2) }); simMs = viewMs = 0; n = 0; steps = 0;
    out.snaps.push(snap());
    if (T === 10 || T === 40) out.frames['t' + T] = realFrame();
  }
  out.eventsPerSimSec = Object.fromEntries(Object.entries(out.events).map(([k, v]) => [k, +(v / 40).toFixed(1)]));
  // skeletons / bone textures
  let sk = 0, boneTex = 0, bones = 0; const seen = new Set(); scene.traverse((o) => { if (o.isSkinnedMesh && !seen.has(o.skeleton)) { seen.add(o.skeleton); sk++; bones += o.skeleton.bones.length; if (o.skeleton.boneTexture) boneTex++; } });
  out.skeletons = { skeletons: sk, withBoneTexture: boneTex, totalBones: bones };
  return out;
});
res.errs = errs;
fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log('ok', errs.length);
await b.close();
