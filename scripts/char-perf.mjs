// Usage: node scripts/char-perf.mjs [baseUrl] [lods]  → prints per-starter draw calls / triangles (renderer.info, shadows off, outline + all parts, team ring hidden)
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://127.0.0.1:5174'; const lods = process.argv[3] ?? 'full,battle';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await (await b.newContext()).newPage();
p.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
await p.goto(`${base}/dev/chars?view=perf&lods=${lods}`, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => (window).__labReady === true, null, { timeout: 300000 });
const rows = await p.evaluate(() => (window).__perf);
console.log('| starter | lod | draw calls (incl. outline) | triangles total | mesh tris | outline tris | build ms |\n|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.id} | ${r.lod} | ${r.calls} | ${r.tris} | ${r.meshTris ?? '-'} | ${r.outlineTris ?? '-'} | ${r.buildMs} |`);
await b.close();
