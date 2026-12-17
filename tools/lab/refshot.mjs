import { chromium } from 'playwright';
const [out, ...hashes] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [vw, vh, dsf, tag] of [[390, 844, 2, 'm'], [1440, 900, 1, 'd']]) {
  const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dsf, isMobile: tag === 'm', hasTouch: tag === 'm' });
  for (const h of hashes) { const p = await ctx.newPage(); await p.goto('http://localhost:8090/#' + h); await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/ref_${h.replace(/\W+/g, '_')}_${tag}.jpg`, type: 'jpeg', quality: 80, fullPage: true }); await p.close(); }
  await ctx.close();
}
await b.close();
