// QC3: tap targets (effective, hit-tested), overflow, page errors, weights on phones
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = 'http://localhost:5312';
const OUT = '/home/claude/overhaul/evidence/2026-12-17_mm/qc3';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const phones = [[430, 932, 3], [390, 844, 2], [360, 780, 2]];
const routes = ['/', '/explore', '/character/royal-elf', '/create', '/decks', '/play', '/leaderboard'];
const res = {};
for (const [w, h, dpr] of phones) {
  for (const path of routes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
    const p = await ctx.newPage(); const errs = []; let bytes = 0; let three = false; const glb = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('response', async (r) => { try { const buf = await r.body(); bytes += buf.length; if (/three\.module/.test(r.url())) three = true; if (/\.glb/.test(r.url())) glb.push(r.url().replace(base, '')); } catch {} });
    await p.goto(base + path, { waitUntil: 'networkidle', timeout: 240000 }).catch(() => {});
    await p.waitForTimeout(/character|create/.test(path) ? 6000 : 2000);
    const ov = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    const pass = async (menuOpen) => p.evaluate(async (menuOpen) => {
      const out = [];
      const els = [...document.querySelectorAll('a[href],button,summary,input:not([type=hidden]),select,textarea,[role=button],[role=tab],label.mm-swatch,.mm-swatch')];
      for (const el of els) {
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        if (!menuOpen && el.closest('#mm-nav') && !el.closest('#mm-nav').classList.contains('mm-open')) { const r0 = el.getBoundingClientRect(); if (!r0.width) continue; }
        if (menuOpen && !el.closest('#mm-nav')) continue;
        let r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        el.scrollIntoView({ block: 'center', inline: 'nearest' }); await new Promise((z) => requestAnimationFrame(z));
        r = el.getBoundingClientRect();
        const owns = (x, y) => { const e = document.elementFromPoint(x, y); return e && (e === el || el.contains(e) || (el.tagName === 'INPUT' && el.labels && [...el.labels].some((l) => l.contains(e)))); };
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        let w = 0, hgt = 0;
        if (owns(cx, cy)) {
          let l = cx, rr = cx; while (l > cx - 80 && owns(l - 1, cy)) l--; while (rr < cx + 80 && owns(rr + 1, cy)) rr++; w = rr - l + 1;
          let t = cy, bb = cy; while (t > cy - 80 && owns(cx, t - 1)) t--; while (bb < cy + 80 && owns(cx, bb + 1)) bb++; hgt = bb - t + 1;
        }
        const inlineP = el.tagName === 'A' && !!el.closest('p') && getComputedStyle(el).display === 'inline';
        const label = `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} "${(el.getAttribute('aria-label') || el.textContent || el.value || '').trim().slice(0, 28)}"`;
        if (Math.min(w, hgt) < 44) out.push({ label, vis: `${Math.round(r.width)}x${Math.round(r.height)}`, hit: `${Math.round(w)}x${Math.round(hgt)}`, inlineP, covered: w === 0 });
      }
      return out;
    }, menuOpen);
    let small = await pass(false);
    if (await p.$('.mm-menu') && await p.isVisible('.mm-menu')) {
      await p.evaluate(() => scrollTo(0, 0)); await p.tap('.mm-menu'); await p.waitForTimeout(300);
      small = small.concat((await pass(true)).map((s) => ({ ...s, label: '[menu] ' + s.label })));
      await p.keyboard.press('Escape');
    }
    // dedupe
    const seen = new Set(); small = small.filter((s) => { const k = s.label + s.hit; if (seen.has(k)) return false; seen.add(k); return true; });
    res[`${w} ${path}`] = { MB: +(bytes / 1e6).toFixed(2), three, glb, overflow: ov.sw > ov.cw ? ov : 'none', errs, small };
    await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/shots/m${w}_${path.split('/')[1] || 'home'}.png`, fullPage: true });
    await ctx.close();
  }
}
fs.writeFileSync(`${OUT}/mobile_raw.json`, JSON.stringify(res, null, 1));
for (const [k, v] of Object.entries(res)) {
  console.log(`\n== ${k}  ${v.MB}MB three:${v.three} glb:${v.glb.length} overflow:${JSON.stringify(v.overflow)} errs:${v.errs.length}`);
  for (const s of v.small) console.log(`   ${s.inlineP ? '(inline) ' : ''}${s.label} vis ${s.vis} hit ${s.hit}${s.covered ? ' COVERED' : ''}`);
}
await b.close();
