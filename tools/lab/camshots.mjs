// Camera candidate captures: node tools/lab/camshots.mjs <base> <outDir> <cams> <jobs json [[w,h,freeze],...]> [seed]
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base, out, cams = 'A,B,C', jobsJson, seed = '7', extra = ''] = process.argv.slice(2);
const jobs = JSON.parse(jobsJson);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
for (const [w, h, fz] of jobs) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1, isMobile: w < 500, hasTouch: w < 500 });
  for (const cam of cams.split(',')) {
    const t0 = Date.now();
    await p.goto(`${base}/battle?demo=1&seed=${seed}&freeze=${fz}&cam=${cam}${extra}`, { waitUntil: 'load' });
    await p.waitForFunction(() => (window).__elfBattle?.state, null, { timeout: 240000 });
    await p.waitForFunction((t) => (window).__elfBattle.state.tick >= t - 1, fz * 20, { timeout: 240000 });
    await p.waitForTimeout(3500);
    // wait until the camera intro has settled (slow software renderer: a fixed delay is not enough)
    for (let i = 0, last = ''; i < 40; i++) { const z = await p.evaluate(() => (window).__elfBattle.arena.camera.position.toArray().map((v) => v.toFixed(2)).join()); if (z === last) break; last = z; await p.waitForTimeout(1500); }
    const n = await p.evaluate(() => (window).__elfBattle.state.units.length);
    await p.screenshot({ path: `${out}/cam${cam}_${w}x${h}_t${fz}${extra.replace(/[^a-z0-9]/gi,'')}.jpg`, quality: 82, timeout: 240000 });
    console.log(cam, w, h, fz, 'units', n, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  await p.close();
}
await b.close();
