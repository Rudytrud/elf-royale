import { chromium } from 'playwright';
const base = 'http://localhost:5306';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(base + '/play');
const id = await p.evaluate(() => {
  const cfg = { schema: 1, id: 'custom:qa1', name: 'Tinsel Tester', combatClass: 'warrior', look: { base: 'elf', outfit: 'tunic', outfitColor: '#8f3545', armor: 'none', weapon: 'sword_shield', accessory: 'none' } };
  localStorage.setItem('elfroyale.customCharacters', JSON.stringify([{ config: cfg, savedAt: Date.now() }]));
  localStorage.setItem('elfroyale.practice', localStorage.getItem('elfroyale.practice') || '');
  return cfg.id;
});
await p.goto(base + '/battle?preview=' + encodeURIComponent(id));
await p.waitForFunction(() => window.__elfBattle?.opts?.deck?.length === 8, null, { timeout: 180000 });
console.log('deck[0]:', await p.evaluate(() => window.__elfBattle.opts.deck[0].config.id + ' ' + window.__elfBattle.opts.deck[0].config.name), 'unique:', await p.evaluate(() => new Set(window.__elfBattle.opts.deck.map((d) => d.config.id)).size));
await p.goto(base + '/leaderboard');
await p.waitForTimeout(2500);
const tabs = await p.$$('button'); for (const t of tabs) { const tx = (await t.textContent()) || ''; if (/practice/i.test(tx)) { await t.click(); break; } }
await p.waitForTimeout(800);
console.log('leaderboard overflow:', await p.evaluate(() => { const w = document.querySelector('.mm-table-wrap'); return w ? `${w.scrollWidth}/${w.clientWidth}` : 'no table (empty state)'; }));
console.log('errors', errs);
await b.close();
