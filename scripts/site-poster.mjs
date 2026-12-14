// Captures the homepage 3D lineup (real factory characters) once into
// public/brand/home-lineup.webp (+ mobile variant): used as the loading poster and
// the no-WebGL fallback. Needs the dev server: node scripts/site-poster.mjs [baseUrl]
import { chromium } from 'playwright';
import sharp from 'sharp';
const base = process.argv[2] ?? 'http://127.0.0.1:5176';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
for (const [w, h, out, mobile] of [[1600, 900, 'home-lineup.webp', false], [430, 900, 'home-lineup-m.webp', true]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1.25, isMobile: mobile, hasTouch: mobile });
  await p.addInitScript(() => { window.matchMedia = ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })); });
  await p.goto(base + '/', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__elfLineupReady === true, null, { timeout: 180000 });
  await p.addStyleTag({ content: '.site__backdrop,.hero__copy,.features,.nav,.how,.site__foot,.hero__poster,.hero__stage::after{display:none!important;visibility:hidden!important} html,body,#root,.site{background:transparent!important} .hero__stage::after{content:none!important}' });
  await p.waitForTimeout(2500);
  const buf = await p.locator('.hero__stage').screenshot({ omitBackground: true });
  await sharp(buf).webp({ quality: 82, alphaQuality: 90 }).toFile(new URL('../public/brand/' + out, import.meta.url).pathname);
  console.log('wrote', out);
  await p.close();
}
await b.close();
