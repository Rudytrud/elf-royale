// Runtime per-unit draw-call + animation-CPU probe.
// node tools/lab/perf_char/char_probe.mjs <base> [counts=10,40,60] [quality=balanced]
// One page load (bench mode, AIs off, troops invulnerable); steps troop counts via the controller's benchStep.
// 1) Attributes every renderBufferDirect call of one real frame (main + shadow pass) to a category.
// 2) Static per-unit census (visible meshes / materials / nodes / bones / LOD level / char type).
// 3) CPU: synthetic loop calling view.render() + scene.updateMatrixWorld() + skeleton.update() of visible skinned meshes
//    (exactly what the renderer does before drawing), timing mixer.update, Skeleton.update, rig LOD check, matrix updates.
//    No GPU work in the loop, so the timings are pure JS (SwiftShader frame rate is meaningless and not reported).
import { chromium } from 'playwright';
const [base = 'http://localhost:5302', countsArg = '10,40,60', quality = 'balanced'] = process.argv.slice(2);
const counts = countsArg.split(',').map(Number);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
p.on('pageerror', (e) => console.error('pageerror', e.message));
await p.goto(`${base}/battle?bench=${counts[0]}&quality=${quality}&autoq=0`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 });

await p.evaluate(() => {
  const c = window.__elfBattle; const r = c.renderer; const view = c.view;
  const W = window.__probe = { inShadow: false, rec: null };
  const sm = r.shadowMap; const sr = sm.render.bind(sm);
  sm.render = (...a) => { W.inShadow = true; try { return sr(...a); } finally { W.inShadow = false; } };
  const rbd = r.renderBufferDirect.bind(r);
  W.classify = (o) => {
    const units = view.units;
    let n = o, unit = null;
    while (n) { if (n.userData?.__unitId != null) { unit = units.get(n.userData.__unitId); break; } n = n.parent; }
    if (!unit) {
      for (let q = o; q; q = q.parent) if (/^char2:tower|char2:tower/.test(q.name) || q.name?.startsWith('char2:tower')) return 'tower occupant';
      for (let q = o; q; q = q.parent) if (q.name?.startsWith('char2:') ) return 'other char2';
      if (o.isSkinnedMesh) return 'other skinned (tower occupant?)';
      return null;
    }
    if (o === unit.shadow) return 'u:shadow blob';
    if (o === unit.disc) return 'u:team disc';
    if (o === unit.frost) return 'u:frost ring';
    for (let q = o; q && q !== unit.group; q = q.parent) { if (q === unit.bar) return 'u:hp bar'; if (q === unit.stun) return 'u:stun stars'; }
    if (o.userData?.isOutline) return 'u:outline';
    for (let q = o; q && q !== unit.group; q = q.parent) if (q.name?.startsWith('prop:')) return 'u:prop ' + q.name.slice(5);
    if (o.isSkinnedMesh) return 'u:body (skinned)';
    if (o.geometry?.type === 'RingGeometry') return 'u:rig team ring';
    return 'u:other ' + (o.name || o.type);
  };
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const R = W.rec;
    if (R) {
      const pass = W.inShadow ? 'shadow' : (r.getRenderTarget()?.isWebGLRenderTarget ? 'main' : 'screen');
      const k = W.classify(object) ?? (object.isMesh && object.parent?.isScene !== undefined ? 'non-unit' : 'non-unit');
      const key = pass + ' | ' + k; R[key] = (R[key] || 0) + 1;
      if (k.startsWith('u:') || k === 'tower occupant') { const ck = pass + ' | ' + k + ' | ' + (material.type); R.__mat = R.__mat || {}; R.__mat[ck] = (R.__mat[ck] || 0) + 1; }
    }
    return rbd(camera, scene, geometry, material, object, group);
  };
});

async function waitRigs(n) {
  await p.waitForFunction((n) => { const u = [...window.__elfBattle.view.units.values()]; return u.length >= n && u.every((v) => v.rig); }, n, { timeout: 300000, polling: 1000 });
  await p.waitForTimeout(1500);
}
const results = [];
for (let ci = 0; ci < counts.length; ci++) {
  const n = counts[ci];
  if (ci > 0) await p.evaluate((n) => window.__elfBattle.benchStep('balanced', n), n);
  await waitRigs(n);
  // tag unit groups
  const census = await p.evaluate(() => {
    const c = window.__elfBattle; const view = c.view;
    for (const [id, v] of view.units) v.group.userData.__unitId = id;
    const isVis = (o, stop) => { for (let q = o; q && q !== stop?.parent; q = q.parent) if (!q.visible) return false; return true; };
    const s = c.state; const charOf = new Map(s.units.map((u) => [u.id, u.characterId]));
    const per = {};
    for (const [id, v] of view.units) {
      const ch = charOf.get(id) ?? '?'; const cfg = c.configOf(ch); const base = cfg?.look?.base ?? '?';
      let nodes = 0, meshVis = 0, meshAll = 0, skVis = 0, skAll = 0, bones = 0; const mats = new Set(); const kinds = {};
      v.group.traverse((o) => { nodes++; if (o.isBone) bones++;
        if (o.isMesh || o.isSprite) { meshAll++; if (o.isSkinnedMesh) skAll++;
          if (isVis(o, v.group)) { meshVis++; if (o.isSkinnedMesh) skVis++; (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m.uuid)); const k = window.__probe.classify(o) ?? '?'; kinds[k] = (kinds[k] || 0) + 1; } } });
      const lod = (() => { const lv = []; v.group.traverse((o) => { if (o.isSkinnedMesh && isVis(o, v.group)) lv.push(/LOD(\d)/.exec(o.name)?.[1] ?? /LOD(\d)/.exec(o.parent?.name ?? '')?.[1] ?? '?'); }); return lv.join('/'); })();
      const key = base;
      const e = per[key] ??= { n: 0, nodes: 0, meshAll: 0, meshVis: 0, skAll: 0, skVis: 0, bones: 0, mats: 0, lods: {}, kinds: {}, fromFactory: !!v.rig?.fromFactory, camDist: 0, actions: 0 };
      e.n++; e.nodes = nodes; e.meshAll = meshAll; e.meshVis = meshVis; e.skAll = skAll; e.skVis = skVis; e.bones = bones; e.mats = mats.size; e.lods[lod] = (e.lods[lod] || 0) + 1; e.kinds = kinds;
      const wp = v.group.getWorldPosition(new v.group.position.constructor()); e.camDist += wp.distanceTo(c.arena.camera.position) / 1;
      e.actions = v.rig?.mixer?._actions?.length ?? 0;
    }
    for (const e of Object.values(per)) e.camDist = +(e.camDist / e.n).toFixed(1);
    return { units: view.units.size, per };
  });
  // one real frame of draw-call attribution (wait for next rAF; info is reset per frame by the controller)
  const calls = await p.evaluate(() => new Promise((res) => {
    const W = window.__probe; const r = window.__elfBattle.renderer;
    requestAnimationFrame(() => { W.rec = {}; requestAnimationFrame(() => { const rec = W.rec; W.rec = null; rec.__infoCalls = r.info.render.calls; rec.__shadowEnabled = r.shadowMap.enabled; res(rec); }); });
  }));
  // CPU timing loop
  const cpu = await p.evaluate(async () => {
    const c = window.__elfBattle; const view = c.view; const scene = c.arena.scene; const w = c.w, h = c.h;
    const anyRig = [...view.units.values()].find((v) => v.rig?.mixer).rig;
    const MixerP = Object.getPrototypeOf(anyRig.mixer);
    let skm = null; anyRig.root.traverse((o) => { if (o.isSkinnedMesh && !skm) skm = o; });
    const SkelP = Object.getPrototypeOf(skm.skeleton);
    const T = { mixer: 0, mixerN: 0, skel: 0, skelN: 0, rigUpd: 0, view: 0, umw: 0, frames: 0 };
    const mu = MixerP.update; MixerP.update = function (dt) { const t = performance.now(); const r = mu.call(this, dt); T.mixer += performance.now() - t; T.mixerN++; return r; };
    const su = SkelP.update;
    // wrap rig.update per unit (mixer + LOD distance)
    const wrapped = [];
    for (const v of view.units.values()) if (v.rig) { const ru = v.rig.update; wrapped.push([v.rig, ru]); v.rig.update = function (dt) { const t = performance.now(); const r = ru.call(this, dt); T.rigUpd += performance.now() - t; return r; }; }
    const visSkinned = () => { const out = []; scene.traverseVisible((o) => { if (o.isSkinnedMesh) out.push(o); }); return out; };
    const N = 240; const dt = 1 / 60;
    for (let i = 0; i < 20; i++) view.render(1, dt, w, h); // warm JIT
    T.mixer = T.mixerN = T.rigUpd = 0;
    let skelCount = 0; let towerOcc = 0;
    for (let i = 0; i < N; i++) {
      let t = performance.now(); view.render(1, dt, w, h); T.view += performance.now() - t;
      t = performance.now(); scene.updateMatrixWorld(); T.umw += performance.now() - t;
      const sk = visSkinned(); const seen = new Set();
      t = performance.now(); for (const m of sk) if (!seen.has(m.skeleton)) { seen.add(m.skeleton); su.call(m.skeleton); } T.skel += performance.now() - t; skelCount = seen.size;
      T.frames++;
    }
    MixerP.update = mu; for (const [rig, ru] of wrapped) rig.update = ru;
    // matrix cost split: unit subtrees vs rest
    let unitNodes = 0, sceneNodes = 0; scene.traverse(() => sceneNodes++); for (const v of view.units.values()) v.group.traverse(() => unitNodes++);
    let t = performance.now(); for (let i = 0; i < 60; i++) for (const v of view.units.values()) v.group.updateMatrixWorld(true); const unitUmw = (performance.now() - t) / 60;
    // animation-LOD what-if: mixer updated every 2nd / 3rd frame (phase-offset by unit id), measure mixer time
    const whatIf = {};
    for (const K of [2, 3]) {
      const acc = new Map(); let mt = 0;
      const list = [...view.units.values()].filter((v) => v.rig?.mixer);
      for (let f = 0; f < 120; f++) for (const v of list) { const a = (acc.get(v.id) ?? 0) + dt; if ((f + v.id) % K === 0) { const t0 = performance.now(); v.rig.mixer.update(a); mt += performance.now() - t0; acc.set(v.id, 0); } else acc.set(v.id, a); }
      whatIf['every' + K] = +(mt / 120).toFixed(3);
    }
    { const list = [...view.units.values()].filter((v) => v.rig?.mixer); let mt = 0; for (let f = 0; f < 120; f++) for (const v of list) { const t0 = performance.now(); v.rig.mixer.update(dt); mt += performance.now() - t0; } whatIf.every1 = +(mt / 120).toFixed(3); }
    // active actions per mixer (crossfades double the cost)
    const act = [...view.units.values()].map((v) => v.rig?.mixer?._nActiveActions ?? 0);
    return { frames: T.frames, perFrameMs: { viewRender: +(T.view / N).toFixed(3), rigUpdateTotal: +(T.rigUpd / N).toFixed(3), mixerUpdate: +(T.mixer / N).toFixed(3), mixersPerFrame: +(T.mixerN / N).toFixed(1), sceneUpdateMatrixWorld: +(T.umw / N).toFixed(3), skeletonUpdate: +(T.skel / N).toFixed(3), skeletons: skelCount, unitSubtreesUpdateMatrixWorld: +unitUmw.toFixed(3) }, nodes: { scene: sceneNodes, unitSubtrees: unitNodes }, animLodMixerMs: whatIf, activeActionsAvg: +(act.reduce((a, b) => a + b, 0) / act.length).toFixed(2) };
  });
  results.push({ troops: n, census, calls, cpu });
  console.error(`done ${n}`);
}
console.log(JSON.stringify(results, null, 1));
await b.close();
