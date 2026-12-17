import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://localhost:5199/battle?crowd=24&quality=balanced&speed=2');
await p.waitForTimeout(30000);
let best = null;
for (let i = 0; i < 8; i++) {
  const r = await p.evaluate(() => { const fx = window.__elfBattle.view.fx; const B = fx._b; return B ? Object.fromEntries(Object.entries(B).map(([k, v]) => [k, v.mesh.geometry.instanceCount])) : null; });
  console.log(JSON.stringify(r));
  if (r && r.puff + r.flash + r.ring > (best ?? -1)) { best = r.puff + r.flash + r.ring; await p.screenshot({ path: process.argv[2], type: 'jpeg', quality: 85 }); }
  await p.waitForTimeout(1200);
}
console.log('errors', errs);
await b.close();
