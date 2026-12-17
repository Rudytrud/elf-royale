import { chromium } from 'playwright';
const base = process.env.BASE || 'http://localhost:5305';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const path of process.argv.slice(2)) {
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true });
  const p = await ctx.newPage(); let bytes = 0; const big = []; let three = false; const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('response', async (r) => { try { const buf = await r.body(); bytes += buf.length; if (/three\.module/.test(r.url())) three = true; if (buf.length > 200000) big.push(`${r.url().replace(base, '')} ${(buf.length / 1e6).toFixed(2)}MB`); } catch { /* redirects */ } });
  await p.goto(base + path, { waitUntil: 'networkidle', timeout: 180000 }).catch(() => {});
  await p.waitForTimeout(3000);
  console.log(`${path.padEnd(22)} ${(bytes / 1e6).toFixed(2)} MB  three.js:${three}  ${big.join(', ')}${errs.length ? '  ERRORS ' + errs.slice(0, 2) : ''}`);
  await ctx.close();
}
await b.close();
