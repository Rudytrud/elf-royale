// node charshot.mjs out_prefix "char=polar_bear&anim=idle&at=0.8" ["...more"]
import { chromium } from 'playwright';
const [out, ...qs] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [i, q] of qs.entries()) {
  const p = await b.newPage({ viewport: { width: 520, height: 620 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`http://localhost:5199/diag.html?view=closeup&w=520&h=620&hud=0&q=high&${q}`);
  await p.waitForFunction(() => window.__diag, null, { timeout: 120000 });
  await p.evaluate(() => window.__diag.ready);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}_${i}.jpg`, type: 'jpeg', quality: 88 });
  if (errs.length) console.log(q, errs);
  await p.close();
}
await b.close();
