// Rendering cost breakdown on the real battle page: node tools/lab/breakdown.mjs <base> <query> [w] [h]
// Classifies every visible mesh by system, counts triangles and draw calls for the main pass and the shadow pass,
// and cross-checks against renderer.info for one real frame (all composer passes).
import { chromium } from 'playwright';
const [base, query = 'demo=1&seed=7&crowd=28&freeze=9&quality=balanced', w = '390', h = '844'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await p.goto(`${base}/battle?${query}`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 });
await p.waitForTimeout(9000);
const r = await p.evaluate(() => {
  const c = window.__elfBattle; const scene = c.arena.scene; const cam = c.arena.camera;
  const shadowOn = c.renderer.shadowMap.enabled && c.arena.key.castShadow;
  const frustum = new (cam.frustumCulled === undefined ? Object : Object)();
  // classify by walking up the parent chain for known markers
  const cls = (o) => {
    let n = o; const names = [];
    while (n) { names.push((n.name || '') + '|' + (n.userData?.sys || '')); n = n.parent; }
    const s = names.join('/').toLowerCase();
    if (o.isInstancedMesh && /pine/.test(s)) return 'trees (instanced pines)';
    if (o.isSkinnedMesh) return 'characters (skinned)';
    if (/prop/.test(s)) return 'weapons/props';
    if (o.userData?.sys) return o.userData.sys;
    if (/king_tower|arena_tower|towerview|tower/.test(s)) return 'castles & towers';
    if (o.isInstancedMesh) return 'instanced (other)';
    if (o.isPoints) return 'snowfall/particles';
    if (o.isSprite) return 'sprites (glow/fx)';
    if (/batch/.test(s)) return 'static batched env';
    return 'other: ' + (o.parent?.name || o.parent?.type || '?') + '>' + (o.name || o.type);
  };
  const tri = (g, o) => { const n = g.index ? g.index.count : g.attributes.position.count; const inst = o.isInstancedMesh ? o.count : 1; return (o.isPoints ? 0 : n / 3) * inst; };
  const out = {}; let skinnedVisible = 0, skinnedHidden = 0;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isSprite)) return;
    let vis = true; for (let n = o; n; n = n.parent) if (!n.visible) { vis = false; break; }
    if (o.isSkinnedMesh) { if (vis) skinnedVisible++; else skinnedHidden++; }
    if (!vis) return;
    const k = cls(o);
    const e = out[k] ??= { calls: 0, tris: 0, shadowCalls: 0, shadowTris: 0, mats: new Set() };
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const t = o.geometry ? tri(o.geometry, o) : 0;
    e.calls += mats.length; e.tris += t; mats.forEach((m) => e.mats.add(m.uuid));
    if (shadowOn && o.castShadow) { e.shadowCalls += mats.length; e.shadowTris += t; }
  });
  const rows = Object.entries(out).map(([k, v]) => ({ system: k, calls: v.calls, trisK: Math.round(v.tris / 1000), shadowCalls: v.shadowCalls, shadowTrisK: Math.round(v.shadowTris / 1000), materials: v.mats.size })).sort((a, b) => (b.trisK + b.shadowTrisK) - (a.trisK + a.shadowTrisK));
  // one real frame through the composer for cross-check
  const i = c.renderer.info; i.reset(); c.renderer.info.autoReset = false;
  return { rows, skinnedVisible, skinnedHidden, units: c.state.units.filter((u) => u.hp > 0).length, quality: c.quality?.name };
});
await p.waitForTimeout(500);
const info = await p.evaluate(() => { const i = window.__elfBattle.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, frames: i.render.frame }; });
console.log(JSON.stringify(r, null, 1)); console.log('renderer.info since reset', JSON.stringify(info));
await b.close();
