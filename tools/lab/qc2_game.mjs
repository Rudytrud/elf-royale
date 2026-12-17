import { chromium } from 'playwright';
const base = 'http://localhost:5310';
const OUT = '/home/claude/overhaul/evidence/2026-12-17_mm/qc2/shots';
const log = (...a) => console.log('[qc2]', ...a);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const mob = { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const errs = [];
const att = (p, t) => { p.on('pageerror', (e) => errs.push(`${t}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errs.push(`${t} console: ${m.text().slice(0, 160)}`); }); };
const ready = (p) => p.waitForFunction(() => window.__elfBattle?.state?.tick > 0, null, { timeout: 240000, polling: 1000 });
const deckIds = (p) => p.evaluate(() => window.__elfBattle.opts.deck.map((d) => d.config.id));
const which = process.argv[2] || 'all';

if (which === 'all' || which === 'b1') {
  const ctx = await b.newContext(mob); const p = await ctx.newPage(); att(p, 'b1');
  await p.goto(base + '/create', { waitUntil: 'networkidle', timeout: 120000 });
  await p.fill('#name', 'Tinsel Tester');
  const active = await p.evaluate(() => localStorage.getItem('elfroyale.activeDeck'));
  await p.getByRole('button', { name: 'Try in battle' }).first().click();
  await p.waitForURL('**/battle**'); log('B1 url', p.url());
  await ready(p);
  const d = await p.evaluate(() => window.__elfBattle.opts.deck.map((x) => `${x.config.id}:${x.config.name}`));
  const rosterHas = await p.evaluate(() => window.__elfBattle.opts.roster.some((x) => x.config.id.startsWith('custom:')));
  log('B1 activeDeck', active); log('B1 opts.deck', JSON.stringify(d), 'rosterHasCustom', rosterHas);
  const hand = await p.evaluate(() => [window.__elfBattle.snapshot().hand, window.__elfBattle.snapshot().next]);
  log('B1 hand/next', JSON.stringify(hand));
  await p.waitForTimeout(3000); await p.screenshot({ path: `${OUT}/b1_trybattle_m.png` });
  // reload of same URL (no duplicate) and bogus id
  await p.goto(base + '/battle?preview=custom:doesnotexist', { waitUntil: 'domcontentloaded' }); await ready(p);
  log('B1 bogus preview deck', JSON.stringify(await deckIds(p)));
  await ctx.close();
}
if (which === 'all' || which === 'b3') {
  const ctx = await b.newContext(mob); const p = await ctx.newPage(); att(p, 'b3');
  for (const u of ['/explore?q=zzzz', '/explore?q=bear']) {
    await p.goto(base + u, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
    log('B3', u, JSON.stringify((await p.locator('main').innerText()).replace(/\s+/g, ' ').match(/(No matching characters|Live registry unavailable|Royal Polar Bear)[^.]{0,60}/g)));
  }
  // type in search UI
  await p.goto(base + '/explore', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
  const inp = p.locator('input[type=search], input#q, input[name=q]').first(); await inp.fill('zzzz'); await p.waitForTimeout(800);
  log('B3 typed', (await p.locator('main').innerText()).includes('No matching characters'), (await p.locator('main').innerText()).includes('Live registry unavailable'));
  await p.screenshot({ path: `${OUT}/b3_explore_empty_m.png` });
  await ctx.close();
}
if (which === 'all' || which === 'b4') {
  const ctx = await b.newContext({ ...mob, viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); att(p, 'b4');
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const t0 = Date.now() - 1e9; let done = false;
  while (Date.now() - t0 < 300000) { await p.waitForTimeout(3000); const s = await p.evaluate(() => localStorage.getItem('elfroyale.practiceStats')); if (s) { done = true; log('B4 practice recorded', s.slice(0, 120)); break; } }
  if (!done) { // seed
    await p.evaluate(() => localStorage.setItem('elfroyale.practiceStats', JSON.stringify({ version: 1, matches: 3, wins: 2, losses: 1, draws: 0, currentStreak: 1, bestStreak: 2, characters: { 'royal-elf': { battles: 3, wins: 2, deployments: 7 }, 'gingerbread-archer': { battles: 3, wins: 2, deployments: 4 }, 'royal-polar-bear': { battles: 1, wins: 0, deployments: 1 } } })));
    log('B4 seeded practice stats (match did not finish in 5 min)');
  }
  for (const vw of [390, 360]) {
    await p.setViewportSize({ width: vw, height: 844 });
    await p.goto(base + '/leaderboard', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
    await p.locator('.mm-tab', { hasText: 'Practice' }).click(); await p.waitForTimeout(500);
    for (const tab of ['Players', 'Characters']) {
      await p.locator('.mm-tab', { hasText: new RegExp('^'+tab+'$') }).click(); await p.waitForTimeout(400);
      const m = await p.evaluate(() => [...document.querySelectorAll('.mm-table-wrap')].map((w) => { const t = w.querySelector('table'); return { sw: w.scrollWidth, cw: w.clientWidth, cols: [...(t?.querySelectorAll('th') || [])].map((h) => { const r = h.getBoundingClientRect(); return `${h.textContent.trim()}@${Math.round(r.right)}`; }) }; }));
      log('B4', vw, tab, JSON.stringify(m), 'docSW', await p.evaluate(() => document.documentElement.scrollWidth));
      await p.screenshot({ path: `${OUT}/b4_lb_${tab}_${vw}.png`, fullPage: true });
    }
  }
  await ctx.close();
}
if (which === 'all' || which === 'deck') {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage(); att(p, 'deck');
  await p.goto(base + '/decks', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
  await p.getByRole('button', { name: 'Remove Nutcracker' }).click();
  await p.getByRole('button', { name: 'Remove Snowman' }).click();
  await p.getByRole('button', { name: 'Add Royal Polar Bear to deck' }).click();
  await p.getByRole('button', { name: 'Add Toy Cannon to deck' }).click();
  await p.getByRole('button', { name: 'Move Royal Polar Bear earlier' }).click();
  await p.getByRole('button', { name: 'Move Toy Cannon earlier' }).click();
  await p.waitForTimeout(400);
  const ls = await p.evaluate(() => JSON.parse(localStorage.getItem('elfroyale.activeDeck')));
  const shown = await p.locator('ol[aria-label="Deck cards, in rotation order"] .mm-slot-name').allTextContents();
  await p.screenshot({ path: `${OUT}/deck_built_d.png` });
  await p.locator('.mm-deck-metrics').getByRole('link', { name: 'Battle with this deck' }).click();
  await p.waitForURL('**/battle**'); await ready(p);
  const d = await deckIds(p);
  log('DECK shown', shown.join(',')); log('DECK LS', JSON.stringify(ls)); log('DECK battle', JSON.stringify(d), 'equal', JSON.stringify(d) === JSON.stringify(ls));
  // Play-with from character page
  await p.goto(base + '/character/royal-polar-bear', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2000);
  log('char page copy', (await p.locator('main').innerText()).replace(/\s+/g, ' ').match(/In [^.]*slot \d+[^.]*\./)?.[0]);
  await ctx.close();
}
// mobile slot remove tappability + all routes errors (mobile + desktop)
if (which === 'all' || which === 'routes') {
  for (const [name, opt] of [['m', mob], ['d', { viewport: { width: 1440, height: 900 } }]]) {
    const ctx = await b.newContext(opt); const p = await ctx.newPage(); att(p, 'routes-' + name);
    for (const r of ['/', '/play', '/explore', '/character/royal-elf', '/character/santa-king', '/decks', '/create', '/leaderboard', '/nope']) {
      await p.goto(base + r, { waitUntil: 'networkidle', timeout: 120000 }).catch(() => {});
      await p.waitForTimeout(r.startsWith('/character') || r === '/create' ? 9000 : 1500);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (sw > 0) errs.push(`overflow ${name} ${r} +${sw}`);
      const fn = r === '/' ? 'home' : r.slice(1).replace(/\//g, '_');
      await p.screenshot({ path: `${OUT}/rt_${fn}_${name}.png`, fullPage: !r.startsWith('/character') && r !== '/create' });
    }
    await ctx.close();
  }
  const ctx = await b.newContext(mob); const p = await ctx.newPage();
  await p.goto(base + '/decks', { waitUntil: 'networkidle' });
  const res = await p.evaluate(() => [...document.querySelectorAll('.mm-slot')].slice(0, 8).map((s) => { const el = s.querySelector('.mm-remove'); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const vis = r.bottom <= s.getBoundingClientRect().bottom; return { center: e === el ? 'self' : e?.className, insideSlot: vis, top: Math.round(r.top - s.getBoundingClientRect().top) }; }));
  log('remove buttons center hit', JSON.stringify(res));
  await ctx.close();
}
log('ERRORS', JSON.stringify(errs));
await b.close();
