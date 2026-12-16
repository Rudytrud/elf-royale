import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://localhost:5199/battle?crowd=24&quality=balanced&speed=2');
await p.waitForTimeout(25000);
for (let i = 0; i < 6; i++) {
  console.log(JSON.stringify(await p.evaluate(() => { const c = window.__elfBattle; const v = c.view;
    return { simProj: c.state.projectiles.length, viewProj: v.projs.size, instanced: [...v.projBatches.values()].map((b) => b.mesh.count), props: c.view.group.children.filter((o) => o.isInstancedMesh).map((o) => o.count).reduce((a, b) => a + b, 0) }; })));
  await p.waitForTimeout(1500);
}
console.log('errors', errs);
await b.close();
