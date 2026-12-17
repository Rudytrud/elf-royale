import { chromium } from 'playwright';
const base = 'http://localhost:5310';
const OUT = '/home/claude/overhaul/evidence/2026-12-17_mm/qc2';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const mob = { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const ctx = await b.newContext(mob); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(base + '/decks', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
await p.locator('.mm-slot .mm-remove').first().scrollIntoViewIfNeeded();
await p.evaluate(() => window.scrollBy(0, -200));
const slots = await p.evaluate(() => {
  const slot = document.querySelector('.mm-slot');
  const btns = [...slot.querySelectorAll('.mm-remove, .mm-slot-order button')];
  const sr = slot.getBoundingClientRect();
  return { slot: `${Math.round(sr.width)}x${Math.round(sr.height)}`, btns: btns.map((el) => {
    const r = el.getBoundingClientRect(); const i = parseFloat(getComputedStyle(el, '::after').top) || 0;
    const pts = { left: [r.left + i + 1, r.top + r.height / 2], right: [r.right - i - 1, r.top + r.height / 2], top: [r.left + r.width / 2, r.top + i + 1], bottom: [r.left + r.width / 2, r.bottom - i - 1] };
    const hits = Object.fromEntries(Object.entries(pts).map(([k, [x, y]]) => { const e = document.elementFromPoint(x, y); return [k, e === el ? 'self' : (e?.getAttribute('aria-label') || e?.className || e?.tagName)]; }));
    return { label: el.getAttribute('aria-label'), box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], inset: i, hits };
  }) };
});
console.log(JSON.stringify(slots, null, 1));
await p.screenshot({ path: `${OUT}/shots/m_decks_slots.png` });
// real tap at edge of remove hit area (outside visible box)
const before = await p.evaluate(() => JSON.parse(localStorage.getItem('elfroyale.decks') || 'null'));
const rb = slots.btns[0].box;
await p.touchscreen.tap(rb[0] + rb[2] / 2, rb[1] + rb[3] + 3); await p.waitForTimeout(300);
const filled = await p.evaluate(() => document.querySelectorAll('.mm-slot .mm-remove').length);
console.log('remove buttons after tapping 3px below visible remove:', filled);
// dialog close
await p.goto(base + '/', { waitUntil: 'networkidle' });
await p.tap('.mm-wallet'); await p.waitForTimeout(400);
console.log('close:', await p.evaluate(() => { const c = document.querySelector('.mm-close'); const r = c?.getBoundingClientRect(); return r && `${r.width}x${r.height}`; }));
await p.keyboard.press('Escape');
// character pager & summary
await p.goto(base + '/character/royal-elf', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3000);
console.log('char:', await p.evaluate(() => [...document.querySelectorAll('button,summary,a.mm-back,.mm-back')].map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName}.${e.className} "${(e.textContent||'').trim().slice(0,18)}" ${Math.round(r.width)}x${Math.round(r.height)}`; }).filter((s) => !/mm-wallet|mm-menu/.test(s))));
// toast position
await p.goto(base + '/explore', { waitUntil: 'networkidle' });
await p.evaluate(() => { const t = document.querySelector('.mm-toast'); return t && getComputedStyle(t).bottom; }).then((v) => console.log('toast bottom (no inset):', v));
console.log('errors', errs);
await b.close();
