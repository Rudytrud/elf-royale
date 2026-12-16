// Screenshot real battles (AI vs AI demo) for visual checks: node tools/lab/battleshot.mjs <base> <outDir> <query> <shots> <intervalMs> [w] [h]
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base, out, query, shots = '4', every = '6000', w = '1280', h = '720'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 200)); });
await p.goto(`${base}/battle?${query}`, { waitUntil: 'load' });
await p.waitForFunction(() => (window).__elfBattle?.state, null, { timeout: 180000 });
await p.waitForTimeout(4000);
for (let i = 0; i < +shots; i++) { await p.screenshot({ path: `${out}/shot${i}.jpg`, quality: 85 }); await p.waitForTimeout(+every); }
const info = await p.evaluate(() => { const c = (window).__elfBattle; const r = c.renderer?.info; return { tick: c.state.tick, units: c.state.units.length, calls: r?.render.calls, tris: r?.render.triangles, geos: r?.memory.geometries, tex: r?.memory.textures, perf: (window).__elfPerf?.samples?.slice(-5) }; });
console.log(JSON.stringify({ info, errs: errs.slice(0, 12) }, null, 1));
await b.close();
