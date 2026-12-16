import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await p.goto('http://localhost:5199/battle?demo=1&seed=7&crowd=28&freeze=9&quality=balanced', { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 }); await p.waitForTimeout(9000);
const r = await p.evaluate(() => {
  const g = window.__elfBattle.view.group; const kinds = {}; let n = 0;
  g.traverse((o) => { if (!(o.isMesh || o.isSprite || o.isPoints)) return; let v = true; for (let x = o; x; x = x.parent) if (!x.visible) v = false; if (!v) return; n++;
    const k = (o.isSkinnedMesh ? 'skinned' : o.isSprite ? 'sprite' : o.isInstancedMesh ? 'inst' : 'mesh') + ':' + (o.name || o.parent?.name || '') .replace(/\d+/g, '#') + ':' + (Array.isArray(o.material) ? o.material.length : 1) + ':' + o.material?.type;
    kinds[k] = (kinds[k] || 0) + 1; });
  return { n, kinds: Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 25) };
});
console.log(JSON.stringify(r, null, 0).replace(/\],\[/g, '],\n['));
await b.close();
