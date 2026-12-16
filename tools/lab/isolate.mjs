// Measured per-system cost: hide one system at a time and record the drop in real renderer.info
// (all passes of one frame: shadow map + scene + post). node tools/lab/isolate.mjs <base> <query>
import { chromium } from 'playwright';
const [base, query] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await p.goto(`${base}/battle?${query}`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 }); await p.waitForTimeout(9000);
const res = await p.evaluate(async () => {
  const c = window.__elfBattle, S = c.arena.scene, R = c.renderer;
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r({ calls: R.info.render.calls, tris: R.info.render.triangles }))));
  const units = c.view.group;
  const keepers = []; c.arena.towers.forEach((tv) => keepers.push(tv.figureAnchor));
  const towerBodies = []; c.arena.towers.forEach((tv) => tv.group?.children?.forEach((ch) => { if (ch !== tv.figureAnchor && ch !== tv.barAnchor) towerBodies.push(ch); }));
  const pines = S.children.filter((o) => (o.name || '').startsWith('inst:'));
  const dressing = S.children.filter((o) => o.name === 'generated-dressing');
  const statics = S.children.filter((o) => o.isMesh && !o.isInstancedMesh && !(o.name || '').startsWith('inst:'));
  const points = []; S.traverse((o) => { if (o.isPoints || o.isSprite) points.push(o); });
  const sets = { 'characters+weapons+bars (units)': [units], 'tower occupants': keepers, 'castles & towers (bodies)': towerBodies, 'forest (instanced pines)': pines, 'generated dressing (lanterns, stalls, presents, banners)': dressing, 'static batched env (walls, floor, river, bridges, snow, cabins)': statics, 'snowfall/glow sprites': points };
  const base0 = await frame(); const out = { all: base0 };
  for (const [k, objs] of Object.entries(sets)) {
    const prev = objs.map((o) => o.visible); objs.forEach((o) => (o.visible = false));
    const f = await frame(); out[k] = { calls: base0.calls - f.calls, tris: base0.tris - f.tris, n: objs.length };
    objs.forEach((o, i) => (o.visible = prev[i]));
  }
  const sh = R.shadowMap.enabled; R.shadowMap.enabled = false; c.arena.key.castShadow = false; const fns = await frame(); R.shadowMap.enabled = sh; c.arena.key.castShadow = sh;
  out['shadow pass (all casters)'] = { calls: base0.calls - fns.calls, tris: base0.tris - fns.tris };
  out.units = c.state.units.filter((u) => u.hp > 0).length; out.dpr = R.getPixelRatio();
  return out;
});
console.log(JSON.stringify(res, null, 1));
await b.close();
