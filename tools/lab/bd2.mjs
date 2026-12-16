import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
await p.goto('http://localhost:5199/battle?demo=1&seed=7&crowd=28&freeze=9&quality=balanced', { waitUntil: 'load' });
await p.waitForFunction(() => window.__elfBattle?.state, null, { timeout: 240000 }); await p.waitForTimeout(9000);
const r = await p.evaluate(() => {
  const c = window.__elfBattle; const rows = [];
  const tri = (o) => { const g = o.geometry; if (!g) return 0; const n = g.index ? g.index.count : g.attributes.position.count; return n / 3 * (o.isInstancedMesh ? o.count : 1); };
  c.arena.scene.children.forEach((ch, i) => {
    let t = 0, calls = 0, sh = 0; const kinds = new Set();
    ch.traverse((o) => { let v = true; for (let n = o; n; n = n.parent) if (!n.visible) v = false; if (!v || !o.isMesh) return; const k = tri(o); t += k; calls++; if (o.castShadow) sh += k; kinds.add((o.isInstancedMesh ? 'I:' + o.count + ':' : '') + (o.material?.type || '') + ':' + Math.round(k / 1000) + 'k'); });
    const m0 = []; ch.traverse((o) => { if (o.isMesh && o.material) m0.push(Object.keys(c.arena.M).find((k) => c.arena.M[k] === o.material) ?? (o.material.map ? 'map' : '#' + o.material.color?.getHexString())); });
    if (t > 5000 || calls > 10) rows.push({ i, name: ch.name || ch.type, calls, trisK: Math.round(t / 1000), shadowK: Math.round(sh / 1000), sample: [...kinds].slice(0, 3).join(' '), mat: [...new Set(m0)].slice(0, 4).join(',') });
  });
  return rows.sort((a, b) => b.trisK - a.trisK);
});
console.log(JSON.stringify(r, null, 0).replace(/},{/g, '},\n{'));
await b.close();
