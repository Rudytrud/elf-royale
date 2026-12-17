// node pageshot.mjs outdir path1 [path2...]  -> mobile (390x844 @2x) + desktop (1440x900) full-page jpgs
import { chromium } from 'playwright';
const [out, ...paths] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [vw, vh, dsf, tag] of [[390, 844, 2, 'm'], [1440, 900, 1, 'd']]) {
  const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dsf, isMobile: tag === 'm', hasTouch: tag === 'm' });
  for (const pth of paths) {
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto((process.env.BASE || 'http://localhost:5199') + pth, { waitUntil: 'networkidle', timeout: 120000 }).catch(() => {});
    await p.waitForTimeout(2500);
    const name = (pth.replace(/[^a-z0-9]+/gi, '_') || 'home').replace(/^_|_$/g, '') || 'home';
    await p.screenshot({ path: `${out}/${name}_${tag}.jpg`, type: 'jpeg', quality: 80, fullPage: true });
    if (errs.length) console.log(tag, pth, 'ERRORS', errs.slice(0, 3));
    await p.close();
  }
  await ctx.close();
}
await b.close();
