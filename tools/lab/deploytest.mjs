// Deployment accuracy + indicator capture on the real battle page (vs AI):
// selects a card, screenshots the deploy-zone indicator, taps a set of screen points, and checks that each
// spawned unit's projected position lands where the finger was. node tools/lab/deploytest.mjs <base> <outDir> <w> <h>
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base, out, w = '390', h = '844'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const mobile = +w < 500;
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
await p.goto(`${base}/battle?seed=11&ai=easy`, { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 });
await p.waitForTimeout(6000);
// give the player full spirit so several deploys are possible (test-only)
const results = [];
const targets = [[0.3, 0.62], [0.7, 0.62], [0.5, 0.7], [0.25, 0.55], [0.75, 0.55]];
for (let i = 0; i < targets.length; i++) {
  await p.evaluate(() => { const s = window.__elfBattle.state; s.players[0].spirit = 10; });
  const cards = await p.$$('.er-tray-cards .er-card:not(.er-card-next)');
  if (!cards.length) break;
  await cards[0].click();
  await p.waitForTimeout(400);
  if (i === 0) await p.screenshot({ path: `${out}/deploy_indicator_${w}x${h}.jpg`, quality: 85 });
  const [fx, fy] = targets[i];
  const x = Math.round(fx * +w), y = Math.round(fy * +h);
  const before = await p.evaluate(() => window.__elfBattle.state.units.filter((u) => u.team === 0).map((u) => u.id));
  if (mobile) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y);
  await p.waitForTimeout(700);
  const r = await p.evaluate(([before, x, y]) => {
    const c = window.__elfBattle; const s = c.state;
    const nu = s.units.filter((u) => u.team === 0 && !before.includes(u.id));
    if (!nu.length) return { ok: false };
    const cam = c.arena.camera; const rect = c.renderer.domElement.getBoundingClientRect();
    const mx = nu.reduce((a, u) => a + u.pos.x, 0) / nu.length, my = nu.reduce((a, u) => a + u.pos.y, 0) / nu.length;
    const v = new (cam.position.constructor)(mx - 9, 0, 16 - my).project(cam);
    const sx = rect.left + (v.x + 1) / 2 * rect.width, sy = rect.top + (1 - v.y) / 2 * rect.height;
    return { ok: true, n: nu.length, sim: [+mx.toFixed(2), +my.toFixed(2)], screenErrPx: +Math.hypot(sx - x, sy - y).toFixed(1) };
  }, [before, x, y]);
  results.push({ tap: [x, y], ...r });
}
await p.screenshot({ path: `${out}/deploy_after_${w}x${h}.jpg`, quality: 85 });
console.log(JSON.stringify(results));
await b.close();
