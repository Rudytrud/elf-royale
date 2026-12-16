import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await p.goto('http://localhost:5199/battle?demo=1&seed=7&crowd=28&freeze=9&quality=balanced', { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 }); await p.waitForTimeout(9000);
const r = await p.evaluate(() => {
  const S = window.__elfBattle.arena.scene; const k = {};
  S.traverse((o) => { if (!o.isMesh) return; let v = true; for (let x = o; x; x = x.parent) if (!x.visible) v = false; if (!v) return;
    const m = o.material; const key = `${o.isSkinnedMesh ? 'skin' : o.isInstancedMesh ? 'inst' : 'mesh'} transparent=${m.transparent} side=${m.side} alphaTest=${m.alphaTest} forceSP=${m.forceSinglePass}`;
    k[key] = (k[key] || 0) + 1; });
  return k;
});
console.log(JSON.stringify(r, null, 1)); await b.close();
