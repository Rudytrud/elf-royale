// Rendering-architecture probe (perf investigation A, Dec 16). Read-only: hooks renderer methods in the page, never edits src.
// node tools/lab/perf_render/probe.mjs <base> [query] [seconds]
//  1. time series of renderer.info / programs / memory / scene object counts / units / fx while ?bench runs
//  2. exact per-draw log for N frames (wraps renderer.renderBufferDirect, shadowMap.render, composer passes):
//     every draw call labelled with pass + system, so calls/tris per system per pass are exact, not inferred
//  3. static batch attribution (re-runs the arena builders into a scratch StaticBatcher in the page)
//  4. render-target memory, extensions (timer query), frustum audit
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base = 'http://localhost:5301', query = 'bench=40&quality=balanced', secs = '48', out = '/tmp/probe.json'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.69, isMobile: true, hasTouch: true });
// the lead engineer edits src while we measure: block Vite's HMR socket so hot updates cannot reload the page mid-run
await p.addInitScript(() => { window.WebSocket = class { constructor() { this.readyState = 0; } addEventListener() {} removeEventListener() {} send() {} close() {} }; });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
const t0 = Date.now();
await p.goto(`${base}/battle?${query}`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 });
const tReady = Date.now();
// install the time-series sampler (runs inside the page so it sees every frame)
await p.evaluate(() => {
  const c = window.__elfBattle, R = c.renderer;
  const S = { samples: [], frames: 0, t0: performance.now() };
  window.__probeTS = S;
  const countScene = () => {
    let objs = 0, meshes = 0, visMeshes = 0, sprites = 0, points = 0, skinned = 0, lights = 0;
    c.arena.scene.traverse((o) => { objs++; if (o.isMesh) meshes++; if (o.isSprite) sprites++; if (o.isPoints) points++; if (o.isSkinnedMesh) skinned++; if (o.isLight) lights++; });
    c.arena.scene.traverseVisible((o) => { if (o.isMesh || o.isSprite || o.isPoints) visMeshes++; });
    return { objs, meshes, visMeshes, sprites, points, skinned, lights };
  };
  const fx = c.view.fx;
  const tick = () => {
    S.frames++;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setInterval(() => {
    const st = c.state, info = R.info;
    S.samples.push({
      t: +((performance.now() - S.t0) / 1000).toFixed(1), frames: S.frames,
      calls: info.render.calls, trisK: Math.round(info.render.triangles / 1000), programs: info.programs?.length ?? -1,
      geometries: info.memory.geometries, textures: info.memory.textures,
      heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
      unitsAlive: st.units.filter((u) => u.hp > 0 && u.state !== 'dead').length, unitsTotal: st.units.length, projectiles: st.projectiles.length,
      unitViews: c.view.units.size, projViews: c.view.projs.size,
      fxGroupChildren: fx.group.children.length, puffs: fx.puffs.length, rings: fx.rings.length, sparks: fx.sparkList.length, debris: fx.debris.length, spritePool: fx.pool.length,
      viewGroupChildren: c.view.group.children.length,
      dmgNumbers: document.querySelectorAll('.er-num').length, domNodes: document.getElementsByTagName('*').length,
      cpu: { ...c.cpuTiming }, tick: st.tick, simTime: +(st.tick / 20).toFixed(1),
      // where are the troops? mean distance to nearest enemy tower (clustering at towers over time)
      ...countScene(),
    });
  }, 2500);
});
await p.waitForTimeout(+secs * 1000);
const ts = await p.evaluate(() => window.__probeTS.samples);
const benchRes = await p.evaluate(() => window.__benchResults ?? null);

// ---------------------------------------------------------------- per-draw log
const drawlog = await p.evaluate(async () => {
  const c = window.__elfBattle, R = c.renderer, scene = c.arena.scene;
  const label = new Map();
  const tag = (root, l, deep = true) => { if (!root) return; if (deep) root.traverse((o) => label.set(o, l)); else label.set(root, l); };
  // arena statics (scene direct children) first, more specific later overrides
  const M = c.arena.M; const matName = new Map(); for (const [k, v] of Object.entries(M)) matName.set(v, k);
  for (const o of scene.children) {
    if (o.isInstancedMesh && (o.name || '').startsWith('inst:')) tag(o, 'forest (instanced pine_lo chunks)');
    else if (o.name === 'generated-dressing') tag(o, 'dressing GLBs (lanterns, stalls, presents, canes, rocks, banners)');
    else if (o.isInstancedMesh && o.renderOrder === 1) tag(o, 'contact-shadow decals (instanced)');
    else if (o.isInstancedMesh && o.renderOrder === 2) tag(o, 'lantern light pools (instanced)');
    else if (o.isPoints && o.renderOrder === 5) tag(o, 'glow halos (points)');
    else if (o.isPoints && o.renderOrder === 10) tag(o, 'snowfall (points)');
    else if (o.isMesh && o.matrixAutoUpdate === false && o.geometry.attributes.color && !o.geometry.parameters) {
      const mn = o.material.name || matName.get(o.material) || (o.material.map?.image?.src ? o.material.map.image.src.split('/').pop() : (o.material.vertexColors ? 'vc:' + o.material.uuid.slice(0, 4) : '?'));
      tag(o, `static batch [${mn}${o.castShadow ? ', casts' : ''}]`);
    } else if (o.isMesh && o.geometry?.type === 'PlaneGeometry') tag(o, 'ground planes (floor, plateau, lower world, river)');
    else if (o.isMesh) tag(o, 'other scene mesh: ' + (o.geometry?.type ?? '?'));
  }
  for (const tv of c.arena.towers.values()) { tag(tv.body, `tower bodies (${tv.kind})`); tag(tv.rubble, 'tower rubble'); tag(tv.figureAnchor, `tower occupants (${tv.kind})`); }
  // battle view
  const V = c.view;
  tag(V.fx.group, 'fx'); for (const o of V.fx.group.children) { if (o.isSprite) tag(o, 'fx puffs/flashes (sprites)'); else if (o.isPoints) tag(o, 'fx sparks (points)'); else if (o.isMesh && o.geometry === V.fx.ringGeo) tag(o, 'fx rings'); else tag(o, 'fx debris'); }
  tag(V.zones, 'deploy zones'); tag(V.preview, 'deploy preview');
  for (const v of V.projs.values()) { tag(v.obj, 'projectiles (mesh+halo)'); if (v.ribbon) tag(v.ribbon, 'projectile ribbons'); }
  for (const v of V.units.values()) {
    tag(v.group, 'troop: other');
    tag(v.shadow, 'troop: blob shadow', false); tag(v.disc, 'troop: team ring disc', false); tag(v.frost, 'troop: frost ring', false); tag(v.bar, 'troop: 3D HP bar'); if (v.stun) tag(v.stun, 'troop: stun stars');
    if (v.holder) v.holder.traverse((o) => {
      if (!(o.isMesh || o.isSprite)) return;
      let l = 'troop: rig other';
      if (o.userData.isOutline) l = 'troop: outline hull';
      else if (o.isSkinnedMesh) l = 'troop: skinned body';
      else { for (let n = o; n; n = n.parent) if ((n.name || '').startsWith('prop:')) { l = 'troop: weapon/shield props'; break; } if (l === 'troop: rig other' && o.geometry?.type === 'RingGeometry') l = 'troop: rig team ring'; }
      label.set(o, l);
    });
  }
  // hooks
  let pass = 'pre', frameLog = null;
  const origRBD = R.renderBufferDirect;
  R.renderBufferDirect = function (camera, sc, geometry, material, object, group) {
    if (!frameLog) return origRBD.apply(this, arguments);
    const c0 = R.info.render.calls, t0 = R.info.render.triangles;
    const r = origRBD.apply(this, arguments);
    frameLog.push({ pass, l: label.get(object) ?? (object.isMesh && object.parent == null ? 'fullscreen quad' : 'unlabelled:' + (object.parent?.name || object.parent?.type || '') + '>' + (object.name || object.type)), calls: R.info.render.calls - c0, tris: R.info.render.triangles - t0, mat: material, obj: object, prog: R.properties.get(material)?.currentProgram?.id ?? -1, tex: [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.emissiveMap, material.aoMap, material.alphaMap, ...(material.uniforms ? Object.values(material.uniforms).map((u) => u.value).filter((v) => v && v.isTexture) : [])].filter(Boolean) });
    return r;
  };
  const sm = R.shadowMap, origSM = sm.render;
  sm.render = function () { const prev = pass; pass = 'shadow'; const r = origSM.apply(this, arguments); pass = prev; return r; };
  const comp = c.composer;
  const passNames = comp.passes.map((ps) => ps.constructor.name);
  comp.passes.forEach((ps, i) => { const o = ps.render.bind(ps); ps.render = function () { const prev = pass; pass = passNames[i]; const r = o.apply(null, arguments); pass = prev; return r; }; });
  // render-target resolves (MSAA blits) count
  const gl = R.getContext(); let blits = 0; const ob = gl.blitFramebuffer.bind(gl); gl.blitFramebuffer = function () { if (frameLog) blits++; return ob.apply(null, arguments); };
  const grab = () => new Promise((res) => {
    requestAnimationFrame(() => { frameLog = []; blits = 0; requestAnimationFrame(() => { const f = frameLog; frameLog = null; res({ f, blits, info: { calls: R.info.render.calls, tris: R.info.render.triangles } }); }); });
  });
  // note: info is reset at the start of each frame by the controller, so the frame we log == the info it reports
  const frames = [];
  for (let k = 0; k < 6; k++) frames.push(await grab());
  // summarise
  const agg = {};
  const perPass = {};
  const sysMats = {}, sysTex = {}, sysProg = {}, sysObj = {};
  for (const fr of frames) {
    for (const d of fr.f) {
      const key = d.l;
      const a = agg[key] ??= { mainCalls: 0, mainTris: 0, shadowCalls: 0, shadowTris: 0, postCalls: 0 };
      if (d.pass === 'shadow') { a.shadowCalls += d.calls; a.shadowTris += d.tris; }
      else if (d.pass === 'RenderPass') { a.mainCalls += d.calls; a.mainTris += d.tris; }
      else a.postCalls += d.calls;
      const pp = perPass[d.pass] ??= { calls: 0, tris: 0 }; pp.calls += d.calls; pp.tris += d.tris;
      (sysMats[key] ??= new Set()).add(d.mat.uuid); (sysProg[key] ??= new Set()).add(d.prog); (sysObj[key] ??= new Set()).add(d.obj.uuid);
      for (const t of d.tex) (sysTex[key] ??= new Set()).add(t.uuid);
    }
  }
  const N = frames.length;
  const rows = Object.entries(agg).map(([k, a]) => ({ system: k, mainCalls: +(a.mainCalls / N).toFixed(1), mainTrisK: +(a.mainTris / N / 1000).toFixed(1), shadowCalls: +(a.shadowCalls / N).toFixed(1), shadowTrisK: +(a.shadowTris / N / 1000).toFixed(1), postCalls: +(a.postCalls / N).toFixed(1), materials: sysMats[k].size, programs: sysProg[k].size, textures: sysTex[k]?.size ?? 0, objects: sysObj[k].size })).sort((x, y) => (y.mainCalls + y.shadowCalls + y.postCalls) - (x.mainCalls + x.shadowCalls + x.postCalls));
  const passes = Object.fromEntries(Object.entries(perPass).map(([k, v]) => [k, { calls: +(v.calls / N).toFixed(1), trisK: +(v.tris / N / 1000).toFixed(1) }]));
  // per-troop: draws per unit in main pass for one frame
  const perUnit = new Map();
  for (const d of frames[N - 1].f) { if (d.pass !== 'RenderPass' || !String(d.l).startsWith('troop')) continue; let n = d.obj; while (n && !n.userData.__uid) n = n.parent; }
  const unitGroups = new Map(); for (const v of V.units.values()) unitGroups.set(v.group, v);
  const draws = {};
  for (const d of frames[N - 1].f) {
    if (d.pass !== 'RenderPass') continue;
    let n = d.obj; while (n && !unitGroups.has(n)) n = n.parent; if (!n) continue;
    const v = unitGroups.get(n); const cid = c.state.units.find((u) => u.id === v.id)?.characterId ?? '?';
    const e = draws[v.id] ??= { cid, calls: 0, tris: 0, kinds: {} }; e.calls += d.calls; e.tris += d.tris; e.kinds[d.l] = (e.kinds[d.l] ?? 0) + d.calls;
  }
  const byChar = {};
  for (const e of Object.values(draws)) { const x = byChar[e.cid] ??= { n: 0, calls: 0, tris: 0, kinds: {} }; x.n++; x.calls += e.calls; x.tris += e.tris; for (const [k, v] of Object.entries(e.kinds)) x.kinds[k] = (x.kinds[k] ?? 0) + v; }
  for (const x of Object.values(byChar)) { x.callsPer = +(x.calls / x.n).toFixed(1); x.trisPerK = +(x.tris / x.n / 1000).toFixed(1); for (const k in x.kinds) x.kinds[k] = +(x.kinds[k] / x.n).toFixed(1); delete x.calls; delete x.tris; }
  // LOD distribution & skinned meshes per rig
  const lod = { skinnedVisible: 0, skinnedHidden: 0 };
  for (const v of V.units.values()) v.holder?.traverse((o) => { if (o.isSkinnedMesh && !o.userData.isOutline) { let vis = true; for (let q = o; q; q = q.parent) if (!q.visible) vis = false; vis ? lod.skinnedVisible++ : lod.skinnedHidden++; } });
  const unitsN = [...V.units.values()].filter((v) => !v.dead).length;
  // shadow pass contents
  const shadowCasters = {}; for (const d of frames[N - 1].f) if (d.pass === 'shadow') shadowCasters[d.l] = (shadowCasters[d.l] ?? 0) + d.calls;
  const infoFrames = frames.map((f) => f.info); const blitsPerFrame = frames.map((f) => f.blits);
  // restore
  R.renderBufferDirect = origRBD; sm.render = origSM; gl.blitFramebuffer = ob;
  return { rows, passes, passNames, byChar, lod, unitsN, shadowCasters, infoFrames, blits: blitsPerFrame, nDraws: frames.map((f) => f.f.length) };
});

// ---------------------------------------------------------------- environment facts
const env = await p.evaluate(async () => {
  const c = window.__elfBattle, R = c.renderer, gl = R.getContext();
  const exts = gl.getSupportedExtensions();
  const comp = c.composer;
  const rtInfo = (rt) => rt ? { w: rt.width, h: rt.height, samples: rt.samples, type: rt.texture.type, bytesApprox: rt.width * rt.height * (rt.texture.type === 1016 ? 8 : 4) * Math.max(1, rt.samples) + (rt.samples ? rt.width * rt.height * (rt.texture.type === 1016 ? 8 : 4) : 0) + (rt.depthBuffer ? rt.width * rt.height * 4 * Math.max(1, rt.samples) : 0) } : null;
  const bloom = comp.passes.find((ps) => ps.constructor.name === 'UnrealBloomPass');
  const bloomRTs = bloom ? [bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical].map((rt) => `${rt.width}x${rt.height}`) : [];
  const key = c.arena.key;
  // which composer target does RenderPass actually write?
  const used = { read: comp.readBuffer === comp.renderTarget1 ? 'rt1' : 'rt2' };
  // frustum audit: visible renderables that are frustumCulled=false and outside the camera frustum
  const cam = c.arena.camera; cam.updateMatrixWorld(); const fr = new (Object.getPrototypeOf(cam.projectionMatrix).constructor === Object ? Object : Object)();
  const THREE_ = { Frustum: null };
  const m = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
  // build frustum planes manually via Frustum on the scene's constructor
  const Frustum = c.arena.scene.constructor.prototype.constructor; void Frustum; void fr; void THREE_;
  const noCull = {}; c.arena.scene.traverseVisible((o) => { if ((o.isMesh || o.isPoints || o.isSprite) && o.frustumCulled === false) { const k = o.isSkinnedMesh ? (o.userData.isOutline ? 'skinned outline' : 'skinned body') : o.isPoints ? 'points' : o.type + (o.renderOrder ? ' ro' + o.renderOrder : ''); noCull[k] = (noCull[k] ?? 0) + 1; } });
  const shadowCam = key.shadow.camera;
  return {
    renderer: { dpr: R.getPixelRatio(), canvas: `${R.domElement.width}x${R.domElement.height}`, shadowType: R.shadowMap.type, shadowAuto: R.shadowMap.autoUpdate, toneMapping: R.toneMapping, antialiasCtx: gl.getContextAttributes().antialias },
    quality: c.quality, programs: R.info.programs.length, memory: { ...R.info.memory }, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    timerQueryWebGL2: exts.includes('EXT_disjoint_timer_query_webgl2'), timerQueryAny: exts.filter((e) => /timer/i.test(e)),
    composer: { passes: comp.passes.map((ps) => ps.constructor.name + (ps.renderToScreen ? '(screen)' : '') + (ps.needsSwap ? '' : '(noswap)')), rt1: rtInfo(comp.renderTarget1), rt2: rtInfo(comp.renderTarget2), used, bloomRTs, bloomStrength: bloom?.strength, bloomThreshold: bloom?.threshold },
    shadow: { mapSize: key.shadow.mapSize.x, cam: [shadowCam.left, shadowCam.right, shadowCam.top, shadowCam.bottom, shadowCam.near, shadowCam.far], radius: key.shadow.radius },
    lights: (() => { const L = []; c.arena.scene.traverse((o) => { if (o.isLight) L.push(o.type + (o.castShadow ? '(shadow)' : '')); }); return L; })(),
    noCull,
    camera: { fov: cam.fov, near: cam.near, far: cam.far, pos: cam.position.toArray().map((v) => +v.toFixed(2)) },
  };
});

// ---------------------------------------------------------------- static batch attribution (scratch builds in the page)
const batches = await p.evaluate(async () => {
  const B = await import('/src/render/batcher.ts');
  const P = await import('/src/render/arena/props.ts');
  const S = await import('/src/render/arena/structures.ts');
  const W = await import('/src/render/arena/castleWalls.ts');
  const Rv = await import('/src/render/arena/river.ts');
  const C = await import('/src/sim/config.ts');
  const Co = await import('/src/render/coords.ts');
  const Mt = await import('/src/render/materials.ts');
  const T = { Group: window.__elfBattle.view.group.constructor };
  const M = Mt.materials();
  const count = (fn) => {
    const b = new B.StaticBatcher(); fn(b);
    let tris = 0, castTris = 0, mats = 0, buckets = 0;
    for (const [, bk] of b.buckets) { mats++; for (const k of ['cast', 'nocast']) { const n = bk[k].geos.reduce((s, g) => s + g.attributes.position.count / 3, 0); if (bk[k].geos.length) buckets++; tris += n; if (k === 'cast') castTris += n; } }
    return { trisK: +(tris / 1000).toFixed(1), castTrisK: +(castTris / 1000).toFixed(1), materials: mats, mergedMeshes: buckets };
  };
  const g = [];
  const out = {};
  out['castle walls (buildCastleWalls)'] = count((b) => W.buildCastleWalls(b, M, g));
  out['bridges x2 (buildBridge)'] = count((b) => C.ARENA.bridges.forEach((br, i) => S.buildBridge(b, M, br.x - Co.HALF_W, br.halfWidth, 11 + i)));
  out['river banks (buildRiver)'] = count((b) => Rv.buildRiver(new T.Group(), b, M));
  out['village houses: 5 cabins + stable'] = count((b) => { P.cabin(b, M, -13.0, -9.5, Math.PI / 2, 1.35); P.cabin(b, M, -13.0, 8.5, Math.PI / 2, 1.35, 3.2, 2.6); P.cabin(b, M, 13.0, -7.8, -Math.PI / 2, 1.35); P.cabin(b, M, 13.2, 16.9, -Math.PI / 2, 1.25); P.cabin(b, M, -13.0, -16.6, Math.PI / 2, 1.6, 3.8, 2.8); P.stable(b, M, 13.4, -15.6, -Math.PI / 2, 1.0); });
  out['xmas trees x5'] = count((b) => { P.xmasTree(b, M, -11.9, -3.8, 1.15, 4); P.xmasTree(b, M, 11.9, 3.9, 1.05, 6); P.xmasTree(b, M, -13.6, 15.6, 2.0, 12); P.xmasTree(b, M, -7.5, -19.0, 1.4, 8); P.xmasTree(b, M, 7.5, -19.0, 1.4, 9); });
  out['small props (presents x16, canes x8, lanterns x10, snowmen x2, ice, woodpiles, sleds, barrels)'] = count((b) => {
    const candy = M.paint;
    for (const [x, z, s] of [[-11.3, 5.8, 3], [-11.8, -6.4, 5], [-12.6, 14.8, 9], [11.6, 12.2, 11], [11.5, -3.6, 13], [12.4, -14.6, 15], [-12.0, 16.9, 41], [-14.9, 13.8, 43], [-14.6, -1.9, 1], [14.6, 2.4, 2], [-11.4, -13.4, 3], [11.4, 13.6, 4], [-11.6, 9.2, 5], [11.7, -9.0, 6], [-4.5, -18.6, 17], [4.6, -18.4, 19]]) P.presentPile(b, M, x, z, s);
    for (let i = 0; i < 8; i++) P.candyCane(b, candy, 11 * (i % 2 ? 1 : -1), i * 2 - 8, 0.85, i);
    for (let i = 0; i < 10; i++) P.lanternPost(b, M, 11.2 * (i % 2 ? 1 : -1), i * 2.5 - 12, 2.0);
    P.snowman(b, M, -11.6, 3.6, 1.05, 0.6); P.snowman(b, M, 12.3, -12.6, 1.0, -0.5);
    for (const [x, z] of [[-11.2, 2.4], [11.2, -2.4], [-11.4, -2.6], [11.3, 2.7]]) P.iceCrystals(b, M, x, z, Math.round(x * 13 + z));
    P.woodpile(b, M, -14.6, -4.9, 0.2); P.woodpile(b, M, 14.7, -3.6, -0.3); P.sled(b, M, -14.7, 12.3, 0.6); P.sled(b, M, 14.6, 12.9, -0.5); P.barrel(b, M, 12.2, 5.6, 0.9); P.barrel(b, M, 11.7, 10.8, 0.8);
  });
  out['rocks x22 (lower world)'] = count((b) => { for (let i = 0; i < 22; i++) P.rock(b, M, 20 + i, 0, 1.2, i, -3); });
  // live batch meshes in the scene
  const c = window.__elfBattle; const live = [];
  for (const o of c.arena.scene.children) if (o.isMesh && o.matrixAutoUpdate === false && o.geometry.attributes.color) { const nm = Object.entries(c.arena.M).find(([, v]) => v === o.material)?.[0] ?? (o.material.map ? 'textured' : 'other'); live.push({ mat: nm, trisK: +((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3000).toFixed(1), casts: o.castShadow, radius: +o.geometry.boundingSphere.radius.toFixed(1) }); }
  return { builders: out, liveBatches: live.sort((a, b) => b.trisK - a.trisK) };
});

// ---------------------------------------------------------------- feature-isolation cross-check (paused scene, toggle visibility)
const iso = await p.evaluate(async () => {
  const c = window.__elfBattle, R = c.renderer, S = c.arena.scene;
  c.paused = true;
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r({ calls: R.info.render.calls, tris: R.info.render.triangles }))));
  await frame();
  const units = [...c.view.units.values()].map((v) => v.group);
  const occupants = [...c.arena.towers.values()].map((t) => t.figureAnchor);
  const bodies = [...c.arena.towers.values()].map((t) => t.body);
  const forest = S.children.filter((o) => (o.name || '').startsWith('inst:'));
  const dressing = S.children.filter((o) => o.name === 'generated-dressing');
  const statics = S.children.filter((o) => o.isMesh && o.matrixAutoUpdate === false && o.geometry.attributes.color);
  const sets = { troops: units, 'tower occupants': occupants, 'tower bodies': bodies, forest, dressing, 'static batches': statics, fx: [c.view.fx.group] };
  const base = await frame(); const out = { base };
  for (const [k, objs] of Object.entries(sets)) { const prev = objs.map((o) => o.visible); objs.forEach((o) => (o.visible = false)); const f = await frame(); out[k] = { calls: base.calls - f.calls, trisK: Math.round((base.tris - f.tris) / 1000) }; objs.forEach((o, i) => (o.visible = prev[i])); }
  // shadow map off (balanced: what the whole shadow pass costs in calls)
  const sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false; const f2 = await frame(); out['shadow pass (autoUpdate=false, map kept)'] = { calls: base.calls - f2.calls, trisK: Math.round((base.tris - f2.tris) / 1000) }; R.shadowMap.autoUpdate = sh;
  // CPU cost of the overlay's percentile sort (3600 samples every 500 ms)
  const arr = Array.from({ length: 3600 }, () => Math.random() * 40); const tS = performance.now(); for (let i = 0; i < 20; i++) [...arr].sort((a, b) => b - a); out.overlaySortMs = +((performance.now() - tS) / 20).toFixed(3);
  // CPU: time view.render + composer.render directly (JS + driver submission; SwiftShader inflates submit)
  const tv = [], tr = []; for (let i = 0; i < 10; i++) { const a = performance.now(); c.view.render(1, 0.016, 390, 844); const b2 = performance.now(); c.composer.render(); const e = performance.now(); tv.push(b2 - a); tr.push(e - b2); }
  tv.sort((a, b) => a - b); tr.sort((a, b) => a - b); out.cpuViewRenderMedMs = +tv[5].toFixed(2); out.cpuComposerMedMs = +tr[5].toFixed(2);
  // scene graph update cost (updateMatrixWorld over the whole scene)
  const tu = []; for (let i = 0; i < 10; i++) { const a = performance.now(); S.updateMatrixWorld(true); tu.push(performance.now() - a); } tu.sort((a, b) => a - b); out.updateMatrixWorldMedMs = +tu[5].toFixed(2);
  let objs = 0; S.traverse(() => objs++); out.sceneObjects = objs;
  c.paused = false;
  return out;
});

const res = { url: `${base}/battle?${query}`, loadToReadyS: (tReady - t0) / 1000, ts, benchRes, drawlog, env, batches, iso, errs };
fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log(JSON.stringify({ passes: drawlog.passes, infoFrames: drawlog.infoFrames, nDraws: drawlog.nDraws, errs: errs.slice(0, 5) }));
await b.close();
