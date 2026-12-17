// QC3: N1 deck slot controls — visibility, geometry, real-tap probes on phones
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = 'http://localhost:5313';
const OUT = '/home/claude/overhaul/evidence/2026-12-17_mm/qc3';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const phones = [[430, 932, 3], [390, 844, 2], [360, 780, 2]];
const res = {};
const names = (p) => p.$$eval('.mm-slot', (s) => s.map((e) => e.querySelector('.mm-slot-name')?.textContent || '-'));
async function fresh(p, seed) {
  await p.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, seed);
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('.mm-slot .mm-remove');
  await p.$eval('.mm-slots', (e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(250);
}
for (const [w, h, dpr] of phones) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(base + '/decks', { waitUntil: 'networkidle' }); await p.waitForSelector('.mm-slot .mm-remove');
  await p.waitForTimeout(800);
  const seed = await p.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
  await fresh(p, seed);
  const initial = await names(p);
  const clip = await p.$eval('.mm-slots', (e) => { const r = e.getBoundingClientRect(); return { x: 0, y: r.top, width: innerWidth, height: r.height }; });
  await p.screenshot({ path: `${OUT}/shots/n1_slots_${w}.png`, clip });
  await p.screenshot({ path: `${OUT}/shots/n1_decks_${w}.png` });
  // geometry + visibility for every filled slot
  const geo = await p.evaluate(() => [...document.querySelectorAll('.mm-slot')].filter((s) => s.querySelector('.mm-remove')).map((s, idx) => {
    const sr = s.getBoundingClientRect(); const rm = s.querySelector('.mm-remove'); const r = rm.getBoundingClientRect();
    const [e, l] = s.querySelectorAll('.mm-slot-order button');
    const box = (x) => { const q = x.getBoundingClientRect(); return [+(q.left - sr.left).toFixed(1), +(q.top - sr.top).toFixed(1), +q.width.toFixed(1), +q.height.toFixed(1)]; };
    const who = (x, y) => { const el = document.elementFromPoint(x, y); const bt = el?.closest('button'); return bt ? (bt.className === 'mm-remove' ? 'X' : /earlier/.test(bt.getAttribute('aria-label')) ? 'E' : 'L') : (el?.className || el?.tagName || '').toString().split(' ')[0]; };
    // fraction of the visible × box whose pixels are topmost-owned by the × (sampled 5x5)
    const own = (btn, tag) => { let n = 0, t = 0; const q = btn.getBoundingClientRect(); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { t++; if (who(q.left + q.width * (i + .5) / 5, q.top + q.height * (j + .5) / 5) === tag) n++; } return n / t; };
    // hit-area map: scan the slot at 1px and get bounding box of each button's hit region
    const reg = { X: [1e9, 1e9, -1e9, -1e9], E: [1e9, 1e9, -1e9, -1e9], L: [1e9, 1e9, -1e9, -1e9] };
    for (let y = Math.ceil(sr.top) + 0.5; y < sr.bottom; y += 1) for (let x = Math.ceil(sr.left) + 0.5; x < sr.right; x += 1) {
      const k = who(x, y); if (reg[k]) { const g = reg[k]; g[0] = Math.min(g[0], x - sr.left); g[1] = Math.min(g[1], y - sr.top); g[2] = Math.max(g[2], x - sr.left); g[3] = Math.max(g[3], y - sr.top); }
    }
    const dims = Object.fromEntries(Object.entries(reg).map(([k, g]) => [k, g[0] > 1e8 ? null : { x0: Math.floor(g[0]), y0: Math.floor(g[1]), w: Math.round(g[2] - g[0] + 1), h: Math.round(g[3] - g[1] + 1) }]));
    const nameBar = s.querySelector('.mm-slot-name').getBoundingClientRect();
    return { idx, slot: [+sr.width.toFixed(1), +sr.height.toFixed(1)], xBox: box(rm), xTopRight: (sr.right - r.right) < 8 && (r.top - sr.top) < 8, xVisibleOwned: own(rm, 'X'), eBox: e && box(e), lBox: l && box(l), eOwned: e && own(e, 'E'), lOwned: l && own(l, 'L'), eDisabled: e?.disabled, lDisabled: l?.disabled, nameBarTop: +(nameBar.top - sr.top).toFixed(1), hitRegions: dims };
  }));
  // real taps just outside visible buttons (slot index 2 — middle of the deck, both arrows enabled)
  const S = 2; const taps = [];
  const doTap = async (label, fn, expect) => {
    await fresh(p, seed);
    const pt = await p.evaluate(fn, S); const before = await names(p);
    await p.touchscreen.tap(pt[0], pt[1]); await p.waitForTimeout(300);
    const after = await names(p);
    let effect = 'none';
    if (after.filter((n) => n !== '-').length < before.filter((n) => n !== '-').length) effect = 'remove';
    else if (after.join() !== before.join()) { const i = before.findIndex((n, k) => n !== after[k]); effect = after[i] === before[S] ? 'earlier' : after[i + 1] === before[S] || after[S + 1] === before[S] ? 'later' : 'reorder?'; if (after[S - 1] === before[S]) effect = 'earlier'; if (after[S + 1] === before[S]) effect = 'later'; }
    taps.push({ label, pt: pt.map((v) => +v.toFixed(1)), expect, effect, ok: effect === expect });
  };
  const R = (sel) => `(i)=>{const s=document.querySelectorAll('.mm-slot')[i];return s.querySelector('${sel}').getBoundingClientRect()}`;
  const P = (sel, body) => new Function('i', `const s=document.querySelectorAll('.mm-slot')[i];const r=s.querySelector('${sel}').getBoundingClientRect();${body}`);
  const X = '.mm-remove', E = '.mm-slot-order button:first-child', L = '.mm-slot-order button:last-child';
  await doTap('× centre', P(X, 'return [r.left+r.width/2,r.top+r.height/2]'), 'remove');
  await doTap('× 4px below', P(X, 'return [r.left+r.width/2,r.bottom+4]'), 'remove');
  await doTap('× 10px below', P(X, 'return [r.left+r.width/2,r.bottom+10]'), 'remove');
  await doTap('× 4px left', P(X, 'return [r.left-4,r.top+r.height/2]'), 'remove');
  await doTap('× 10px left', P(X, 'return [r.left-10,r.top+r.height/2]'), 'remove');
  await doTap('× 2px above', P(X, 'return [r.left+r.width/2,r.top-2]'), 'remove');
  await doTap('× 2px right', P(X, 'return [r.right+2,r.top+r.height/2]'), 'remove');
  await doTap('‹ centre', P(E, 'return [r.left+r.width/2,r.top+r.height/2]'), 'earlier');
  await doTap('‹ 5px above', P(E, 'return [r.left+r.width/2,r.top-5]'), 'earlier');
  await doTap('‹ 5px below (over name bar)', P(E, 'return [r.left+r.width/2,r.bottom+5]'), 'earlier');
  await doTap('‹ 5px right', P(E, 'return [r.right+5,r.top+r.height/2]'), 'earlier');
  await doTap('‹ 2px left', P(E, 'return [r.left-2,r.top+r.height/2]'), 'earlier');
  await doTap('› centre', P(L, 'return [r.left+r.width/2,r.top+r.height/2]'), 'later');
  await doTap('› 5px above', P(L, 'return [r.left+r.width/2,r.top-5]'), 'later');
  await doTap('› 5px below (over name bar)', P(L, 'return [r.left+r.width/2,r.bottom+5]'), 'later');
  await doTap('› 5px left', P(L, 'return [r.left-5,r.top+r.height/2]'), 'later');
  await doTap('› 2px right', P(L, 'return [r.right+2,r.top+r.height/2]'), 'later');
  await doTap('› visible top-edge +2px', P(L, 'return [r.left+r.width/2,r.top+2]'), 'later');
  await doTap('› visible top-right corner', P(L, 'return [r.right-3,r.top+3]'), 'later');
  await doTap('‹ inner edge -2px', P(E, 'return [r.right-2,r.top+r.height/2]'), 'earlier');
  await doTap('› inner edge +2px', P(L, 'return [r.left+2,r.top+r.height/2]'), 'later');
  // overlay hit map screenshot of slot 2
  await fresh(p, seed);
  await p.evaluate((i) => {
    const s = document.querySelectorAll('.mm-slot')[i]; const sr = s.getBoundingClientRect();
    const c = document.createElement('canvas'); c.width = sr.width; c.height = sr.height; Object.assign(c.style, { position: 'fixed', left: sr.left + 'px', top: sr.top + 'px', pointerEvents: 'none', zIndex: 99999 });
    const g = c.getContext('2d'); const col = { X: 'rgba(255,0,0,.45)', E: 'rgba(0,255,0,.45)', L: 'rgba(0,128,255,.45)' };
    for (let y = 0; y < sr.height; y++) for (let x = 0; x < sr.width; x++) { const el = document.elementFromPoint(sr.left + x + .5, sr.top + y + .5)?.closest('button'); if (!el) continue; const k = el.className === 'mm-remove' ? 'X' : /earlier/.test(el.getAttribute('aria-label')) ? 'E' : 'L'; g.fillStyle = col[k]; g.fillRect(x, y, 1, 1); }
    document.body.appendChild(c);
  }, S);
  const sc = await p.evaluate((i) => { const r = document.querySelectorAll('.mm-slot')[i].getBoundingClientRect(); return { x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8 }; }, S);
  await p.screenshot({ path: `${OUT}/shots/n1_hitmap_slot3_${w}.png`, clip: sc });
  res[w] = { initial, geo, taps, errs };
  await ctx.close();
}
fs.writeFileSync(`${OUT}/n1_raw.json`, JSON.stringify(res, null, 1));
for (const [w, r] of Object.entries(res)) {
  console.log(`\n== ${w} errs=${r.errs.length}`);
  for (const g of r.geo) console.log(JSON.stringify(g));
  for (const t of r.taps) console.log(`${t.ok ? 'OK ' : 'BAD'} ${t.label.padEnd(30)} expect=${t.expect} got=${t.effect}`);
}
await b.close();
