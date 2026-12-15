// Drive the Character Lab deterministically and capture stills / frame sequences / metrics.
// usage: node tools/lab/capture.mjs <baseUrl> <outDir> <job.json>
// job: [{name, query, w, h, warm, frames, fps, still:true|false, metrics:true|false}]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const [base, outDir, jobFile] = process.argv.slice(2);
const jobs = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info'] });
const results = {};
for (const j of jobs) {
  const page = await browser.newPage({ viewport: { width: j.w ?? 960, height: j.h ?? 640 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(`${base}/lab.html?manual=1&dpr=1&${j.query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 180000 });
  const dt = 1 / (j.fps ?? 30);
  await page.evaluate(([n, dt]) => { for (let i = 0; i < n; i++) window.__lab.step(dt); }, [Math.round((j.warm ?? 0.5) / dt), dt]);
  const grab = async (file) => {
    const url = await page.evaluate(() => window.__lab.renderer.domElement.toDataURL('image/jpeg', 0.9));
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  };
  if (j.frames) {
    const dir = path.join(outDir, j.name); fs.mkdirSync(dir, { recursive: true });
    for (let f = 0; f < j.frames; f++) { await page.evaluate((dt) => window.__lab.step(dt), dt); await grab(path.join(dir, `f${String(f).padStart(4, '0')}.jpg`)); }
  } else {
    await page.evaluate((dt) => window.__lab.step(dt), dt);
    await grab(path.join(outDir, `${j.name}.jpg`));
  }
  if (j.metrics) {
    // timed run: N real steps measuring CPU-side frame cost (SwiftShader: GPU cost is emulated on CPU, so this is a pessimistic upper bound)
    const m = await page.evaluate(async ([n, dt]) => {
      const t0 = performance.now(); for (let i = 0; i < n; i++) window.__lab.step(dt); const wall = performance.now() - t0;
      return { ...window.__lab.metrics(), wallMsPerFrame: wall / n };
    }, [j.metricFrames ?? 60, dt]);
    results[j.name] = m;
  }
  if (errs.length) results[j.name + ':errors'] = errs.slice(0, 5);
  await page.close();
}
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
await browser.close();
