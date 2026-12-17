// QC2 re-test: mobile weight / glb / tap targets / safe-area / menu / overflow
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = 'http://localhost:5310';
const OUT = '/home/claude/overhaul/evidence/2026-12-17_mm/qc2';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const mob = { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' };
const res = {};
const routes = ['/', '/explore', '/decks', '/play', '/leaderboard', '/character/royal-elf', '/create'];
for (const path of routes) {
  const ctx = await b.newContext(mob);
  const p = await ctx.newPage(); let bytes = 0; const files = []; let three = false; const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('response', async (r) => { try { const buf = await r.body(); bytes += buf.length; const u = r.url().replace(base, ''); if (/three\.module/.test(u)) three = true; if (/\.glb|hero\.webp|characterFactory|modelCharacter/.test(u) || buf.length > 150000) files.push(`${u} ${(buf.length / 1e6).toFixed(2)}MB`); } catch {} });
  await p.goto(base + path, { waitUntil: 'networkidle', timeout: 240000 }).catch(() => {});
  await p.waitForTimeout(4000);
  const ov = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  // tap targets (visible interactive elements in main + header + footer)
  const small = await p.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('a,button,summary,input,select,[role=button],.mm-swatch')) {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (el.closest('nav#mm-nav') && !el.closest('nav').classList.contains('mm-open') && getComputedStyle(el.closest('nav')).display === 'none') continue;
      // inline text links inside paragraphs are exempt (WCAG 2.5.8 inline exception)
      if (el.tagName === 'A' && el.closest('p') ) continue;
      let w = r.width, h = r.height;
      const af = getComputedStyle(el, '::after');
      if (af.content !== 'none' && af.position === 'absolute') { const i = parseFloat(af.top) || 0; w = r.width - 2 * i; h = r.height - 2 * i; }
      if (w < 43.5 || h < 43.5) out.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ')[0]} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(w)}x${Math.round(h)}`);
    }
    return [...new Set(out)];
  });
  res[path] = { MB: +(bytes / 1e6).toFixed(2), three, files, overflow: ov, small, errs };
  if (path.startsWith('/character') || path === '/create') {
    await p.waitForTimeout(8000);
    await p.screenshot({ path: `${OUT}/shots/m_${path.split('/')[1]}.png` });
  }
  await ctx.close();
}
// safe-area: emulate insets by overriding env() isn't possible; check computed CSS rules exist + computed values with no inset
{
  const ctx = await b.newContext(mob); const p = await ctx.newPage();
  await p.goto(base + '/', { waitUntil: 'networkidle' });
  res.safeArea = await p.evaluate(() => {
    const rules = []; for (const s of document.styleSheets) { try { for (const r of s.cssRules) { const t = r.cssText; if (t.includes('safe-area-inset')) rules.push(t.slice(0, 160)); } } catch {} }
    return rules;
  });
  // menu: Escape / outside tap / focus return
  const m = {};
  await p.tap('.mm-menu'); m.openAfterTap = await p.getAttribute('.mm-menu', 'aria-expanded');
  await p.keyboard.press('Escape'); m.afterEsc = await p.getAttribute('.mm-menu', 'aria-expanded');
  m.focusAfterEsc = await p.evaluate(() => document.activeElement?.className);
  await p.tap('.mm-menu'); m.reopen = await p.getAttribute('.mm-menu', 'aria-expanded');
  await p.screenshot({ path: `${OUT}/shots/m_menu_open.png` });
  await p.touchscreen.tap(215, 700); await p.waitForTimeout(200); m.afterOutsideTap = await p.getAttribute('.mm-menu', 'aria-expanded');
  m.focusAfterOutside = await p.evaluate(() => document.activeElement?.className);
  // tap inside menu link should navigate & close
  await p.tap('.mm-menu'); await p.tap('nav#mm-nav a[href="/explore"]'); await p.waitForTimeout(500);
  m.navAfterLink = p.url(); m.closedAfterLink = await p.getAttribute('.mm-menu', 'aria-expanded');
  res.menu = m;
  // toast bottom with simulated inset: inject a CSS var override isn't possible; read computed bottom
  await ctx.close();
}
// deck slot controls hit testing on /decks
{
  const ctx = await b.newContext(mob); const p = await ctx.newPage();
  await p.goto(base + '/decks', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  res.slots = await p.evaluate(() => {
    const btns = [...document.querySelectorAll('.mm-slot .mm-remove, .mm-slot-order button')].slice(0, 6);
    return btns.map((el) => {
      const r = el.getBoundingClientRect(); const af = getComputedStyle(el, '::after');
      const i = parseFloat(af.top) || 0; const hit = { w: r.width - 2 * i, h: r.height - 2 * i };
      // probe the hit area edge points (2px inside the extended box)
      const pts = [[r.left + i + 2, r.top + r.height / 2], [r.right - i - 2, r.top + r.height / 2], [r.left + r.width / 2, r.top + i + 2], [r.left + r.width / 2, r.bottom - i - 2]];
      const ok = pts.map(([x, y]) => { const e = document.elementFromPoint(x, y); return e === el || el.contains(e); });
      return { cls: el.className, label: el.getAttribute('aria-label'), vis: `${Math.round(r.width)}x${Math.round(r.height)}`, hit: `${Math.round(hit.w)}x${Math.round(hit.h)}`, edgesHit: ok };
    });
  });
  await p.screenshot({ path: `${OUT}/shots/m_decks.png` });
  await ctx.close();
}
fs.writeFileSync(`${OUT}/mobile_raw.json`, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
await b.close();
