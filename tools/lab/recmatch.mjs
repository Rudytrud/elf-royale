// Record a real rendered match as a frame sequence: node tools/lab/recmatch.mjs <base> <outDir> <query> <seconds> <intervalMs> [w] [h]
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base, out, query, secs = '190', every = '1000', w = '390', h = '844'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const mobile = +w < 500;
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(`${base}/battle?${query}`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 });
const t0 = Date.now(); let i = 0; const log = [];
while (Date.now() - t0 < +secs * 1000) {
  const st = await p.evaluate(() => { const s = window.__elfBattle.state; return { tick: s.tick, units: s.units.filter((u) => u.hp > 0).length, result: s.result ? s.result.winner : undefined }; });
  log.push(st);
  await p.screenshot({ path: `${out}/f${String(i++).padStart(4, '0')}.jpg`, quality: 80, scale: 'css' });
  if (st.result !== undefined) { await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/f${String(i++).padStart(4, '0')}.jpg`, quality: 80 }); break; }
  await p.waitForTimeout(+every);
}
fs.writeFileSync(`${out}/log.json`, JSON.stringify({ log, errs }, null, 0));
console.log('frames', i, 'last', JSON.stringify(log[log.length - 1]), 'errs', errs.length);
await b.close();
