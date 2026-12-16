// Controlled rendering comparisons: node tools/lab/diagshots.mjs <base> <outDir> <jobs.json>
// jobs: [{ name, query, w, h, dsf }] — page is rendered at device scale `dsf` (3 = iPhone) so internal-resolution
// differences are visible exactly as on the phone.
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base, out, jobsPath] = process.argv.slice(2);
const jobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const res = [];
for (const j of jobs) {
  const w = j.w ?? 390, h = j.h ?? 844, dsf = j.dsf ?? 3;
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dsf });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`${base}/diag.html?${j.query}&w=${w}&h=${h}&hud=0`, { waitUntil: 'load' });
  const info = await p.evaluate(() => window.__diag.ready).catch((e) => ({ error: String(e) }));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/${j.name}.png` });
  res.push({ name: j.name, ...info, errs });
  console.log(j.name, JSON.stringify(info), errs.length ? errs[0] : '');
  await p.close();
}
fs.writeFileSync(`${out}/results.json`, JSON.stringify(res, null, 1));
await b.close();
