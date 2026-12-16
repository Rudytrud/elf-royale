import { chromium } from 'playwright';
const [url, q, n] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(`${url}/battle?bench=${n}&quality=${q}`);
await p.waitForFunction(() => window.__benchResults, null, { timeout: 600000 });
console.log(JSON.stringify(await p.evaluate(() => window.__benchResults)), 'errors:', errs.length);
await b.close();
