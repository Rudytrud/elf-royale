import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:5199/battle?bench=combat&quality=balanced');
for (let i = 0; i < 8; i++) { await p.waitForTimeout(6000); console.log(JSON.stringify(await p.evaluate(() => { const c = window.__elfBattle; return { tick: c.state.tick, units: c.state.units.length, result: c.state.result?.winner ?? null, ais: c.ais.map((a) => !!a), last: Math.round(performance.now() - c.last) }; }))); }
console.log(errs.slice(0, 5));
await b.close();
