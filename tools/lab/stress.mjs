// Battle stress test on the real arena: node tools/lab/stress.mjs <base> <n1,n2,...> [w] [h]
// Reports renderer draw calls / triangles / geometries / textures, JS heap, and frame times over 6 s.
// NOTE: this machine renders with SwiftShader (CPU), so absolute FPS is NOT representative of phones.
import { chromium } from 'playwright';
const [base, ns = '20,40,60', w = '390', h = '844'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info'] });
for (const n of ns.split(',')) {
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await p.goto(`${base}/battle?demo=1&seed=7&crowd=${n}&quality=high`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 });
  await p.waitForTimeout(8000);
  const r = await p.evaluate(async () => {
    const c = window.__elfBattle; const times = []; let last = performance.now();
    await new Promise((res) => { const t0 = performance.now(); const f = () => { const now = performance.now(); times.push(now - last); last = now; if (now - t0 < 6000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    times.sort((a, b) => a - b);
    const avg = times.reduce((a, b) => a + b, 0) / times.length, p95 = times[Math.floor(times.length * 0.95)];
    const i = c.renderer.info; i.autoReset = false; i.reset(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); i.autoReset = true;
    return { alive: c.state.units.filter((u) => u.hp > 0).length, frames: times.length, avgMs: +avg.toFixed(1), p95Ms: +p95.toFixed(1), calls: Math.round(i.render.calls / Math.max(1, i.render.frame)), tris: Math.round(i.render.triangles / Math.max(1, i.render.frame)), framesCounted: i.render.frame, geos: i.memory.geometries, tex: i.memory.textures, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(0) };
  });
  console.log(JSON.stringify({ crowd: +n, ...r }));
  await p.close();
}
await b.close();
