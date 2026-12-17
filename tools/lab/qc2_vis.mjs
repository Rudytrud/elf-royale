import { chromium } from 'playwright';
const OUT = '/home/claude/overhaul/evidence/2026-12-17_mm/qc2/shots';
const base = 'http://localhost:5310';
const pages = [['home', '/'], ['explore', '/explore'], ['character', '/character/royal-elf'], ['decks', '/decks'], ['play', '/play']];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [vw, vh, dsf, tag] of [[390, 844, 2, 'm'], [1440, 900, 1, 'd']]) {
  const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dsf, isMobile: tag === 'm', hasTouch: tag === 'm' });
  for (const [name, ap] of pages) {
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(base + ap, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
    await p.waitForTimeout(name === 'character' ? 12000 : 1500);
    await p.screenshot({ path: `${OUT}/vis_${name}_${tag}.jpg`, type: 'jpeg', quality: 70, fullPage: true });
    if (errs.length) console.log(tag, name, 'ERR', errs.slice(0, 2));
    await p.close();
  }
  await ctx.close();
}
await b.close();
