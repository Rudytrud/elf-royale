// Full-page variant of scripts/shot.mjs for the creator critic loop.
// Headless Chrome with software WebGL (SwiftShader). Used by builders & critics.
import { chromium } from 'playwright';
const [url, out, w = '1600', h = '900', wait = '4000', mobile] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: !!mobile, hasTouch: !!mobile });
const p = await ctx.newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(url, { waitUntil: 'load', timeout: 120000 });
await p.waitForTimeout(+wait);
await p.screenshot({ path: out, fullPage: true });
if (errs.length) console.log('CONSOLE ERRORS:\n' + errs.slice(0, 20).join('\n'));
await b.close();
