import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await p.goto('http://localhost:5199/battle?crowd=24&quality=balanced&freeze=13');
for (const t of [3000, 8000, 20000, 40000]) {
  await p.waitForTimeout(t === 3000 ? 3000 : t - 3000 > 0 ? 5000 : 0);
  console.log(JSON.stringify(await p.evaluate(() => { const c = window.__elfBattle; const cam = c.arena.camera; const tray = document.querySelector('.er-tray')?.getBoundingClientRect(); return { pos: cam.position.toArray().map((v) => +v.toFixed(2)), fov: cam.fov, tray: tray ? Math.round(tray.height) : null, crowns: Math.round(document.querySelector('.er-crowns')?.getBoundingClientRect().bottom ?? -1) }; })));
}
await b.close();
