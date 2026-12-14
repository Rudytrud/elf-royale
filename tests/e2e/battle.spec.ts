// E2E smoke test for /play and /battle (headless Chrome, software WebGL).
// Run with a dev server up:  npx vite --port 5175 --host 127.0.0.1
//   node --experimental-strip-types tests/e2e/battle.spec.ts [baseUrl]
// Plain Playwright library (the repo has no @playwright/test runner); exits non-zero on failure.
import { chromium, type Page } from 'playwright';

const BASE = process.argv[2] || 'http://127.0.0.1:5175';
const results: { name: string; ok: boolean; info?: string }[] = [];
async function check(name: string, fn: () => Promise<void>) {
  try { await fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, info: String(e).slice(0, 300) }); }
}
function assert(c: unknown, msg: string) { if (!c) throw new Error(msg); }

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });

async function waitBattle(p: Page) {
  await p.waitForSelector('.er-tray .er-card', { timeout: 60000 });
  await p.waitForFunction(() => document.querySelector('.er-loading')?.classList.contains('done'), null, { timeout: 90000 });
}
const spirit = (p: Page) => p.evaluate(() => (window as any).__elfBattle.state.players[0].spirit as number);
const deployments = (p: Page) => p.evaluate(() => (window as any).__elfBattle.state.players[0].deployments as number);

// ---------------------------------------------------------------- /play
await check('play page: practice modes + honest PvP', async () => {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await p.goto(BASE + '/play');
  await p.waitForSelector('text=Practice vs AI', { timeout: 30000 });
  for (const l of ['easy', 'normal', 'hard']) assert(await p.locator(`a[href="/battle?ai=${l}"]`).count(), `missing ${l} link`);
  assert(await p.locator('text=Coming soon').count(), 'PvP should be marked Coming soon');
  assert(await p.locator('button[disabled]:has-text("Not available yet")').count(), 'PvP button should be disabled');
  assert((await p.locator('.er-deck .er-card').count()) === 8, 'deck preview should show 8 cards');
  await p.close();
});

// ---------------------------------------------------------------- desktop battle
await check('desktop battle: tap card + tap arena deploys; enemy half rejected', async () => {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(BASE + '/battle?ai=easy&quality=low&seed=11');
  await waitBattle(p);
  assert((await p.locator('.er-tray .er-tray-cards > .er-card').count()) === 4, 'hand should have 4 cards');
  assert(await p.locator('.er-next').count(), 'next card missing');
  assert((await p.locator('.er-spirit-bar .seg').count()) === 10, 'spirit bar should have 10 segments');
  // wait until a 2–4 cost card is affordable
  await p.waitForFunction(() => { const s = (window as any).__elfBattle.state.players[0]; return s.hand.some((c: any) => c.cost <= s.spirit); }, null, { timeout: 60000 });
  const idx = await p.evaluate(() => { const s = (window as any).__elfBattle.state.players[0]; return s.hand.findIndex((c: any) => c.cost <= s.spirit); });
  // enemy half → rejected with toast
  const before = await deployments(p);
  await p.locator('.er-tray .er-tray-cards > .er-card').nth(idx).click();
  const box = (await p.locator('.er-canvas').boundingBox())!;
  const enemyPt = await p.evaluate(() => { const c = (window as any).__elfBattle; const v = new (c.arena.camera.position.constructor)(0, 0, -10); v.project(c.arena.camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }; });
  await p.mouse.click(enemyPt.x, enemyPt.y);
  await p.waitForSelector('.er-toast', { timeout: 5000 });
  assert((await deployments(p)) === before, 'deploy on enemy half must be rejected');
  // own half → accepted
  const ownPt = await p.evaluate(() => { const c = (window as any).__elfBattle; const v = new (c.arena.camera.position.constructor)(-3, 0, 6); v.project(c.arena.camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }; });
  // the card stays armed after an invalid drop, so tapping own half now deploys it
  assert(await p.locator('.er-card.sel').count(), 'card should stay selected after invalid placement');
  await p.mouse.click(ownPt.x, ownPt.y);
  await p.waitForFunction((b) => (window as any).__elfBattle.state.players[0].deployments > b, before, { timeout: 5000 });
  assert(box.width > 0, 'canvas missing');
  // perf samples exposed
  await p.waitForFunction(() => ((window as any).__elfPerf?.samples?.length ?? 0) > 0, null, { timeout: 15000 });
  await p.close();
});

await check('desktop battle: drag card onto arena deploys', async () => {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(BASE + '/battle?ai=easy&quality=low&seed=12');
  await waitBattle(p);
  await p.waitForFunction(() => { const s = (window as any).__elfBattle.state.players[0]; return s.hand.some((c: any) => c.cost <= s.spirit); }, null, { timeout: 60000 });
  const idx = await p.evaluate(() => { const s = (window as any).__elfBattle.state.players[0]; return s.hand.findIndex((c: any) => c.cost <= s.spirit); });
  const card = (await p.locator('.er-tray .er-tray-cards > .er-card').nth(idx).boundingBox())!;
  const ownPt = await p.evaluate(() => { const c = (window as any).__elfBattle; const v = new (c.arena.camera.position.constructor)(3, 0, 5); v.project(c.arena.camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }; });
  const before = await deployments(p);
  await p.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await p.mouse.down();
  await p.mouse.move(card.x + card.width / 2, card.y - 40, { steps: 4 });
  await p.mouse.move(ownPt.x, ownPt.y, { steps: 6 });
  await p.mouse.up();
  await p.waitForFunction((b) => (window as any).__elfBattle.state.players[0].deployments > b, before, { timeout: 5000 });
  await p.close();
});

await check('insufficient Spirit feedback', async () => {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(BASE + '/battle?ai=easy&quality=low&seed=13');
  await waitBattle(p);
  // spend down: find the most expensive card and try it immediately after a deploy
  const idx = await p.evaluate(() => { const s = (window as any).__elfBattle.state.players[0]; let m = 0; s.hand.forEach((c: any, i: number) => { if (c.cost > s.hand[m].cost) m = i; }); return m; });
  const sp = await spirit(p);
  const cost = await p.evaluate((i) => (window as any).__elfBattle.state.players[0].hand[i].cost, idx);
  if (cost > sp) {
    await p.locator('.er-tray .er-tray-cards > .er-card').nth(idx).click();
    const ownPt = await p.evaluate(() => { const c = (window as any).__elfBattle; const v = new (c.arena.camera.position.constructor)(0, 0, 7); v.project(c.arena.camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }; });
    await p.mouse.click(ownPt.x, ownPt.y);
    await p.waitForSelector('.er-toast:has-text("Not enough Spirit")', { timeout: 5000 });
  }
  await p.close();
});

await check('pause menu: volume sliders persist', async () => {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(BASE + '/battle?ai=easy&quality=low&seed=14');
  await waitBattle(p);
  await p.click('button[aria-label="Pause and settings"]');
  await p.waitForSelector('.er-modal >> text=Paused');
  assert(await p.evaluate(() => (window as any).__elfBattle.paused), 'sim should be paused');
  const slider = p.locator('.er-slider input').first();
  await slider.fill('0.2');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('elfroyale.audio') || '{}'));
  assert(Math.abs(saved.music - 0.2) < 1e-6, 'music volume not persisted');
  await p.click('text=Resume');
  assert(!(await p.evaluate(() => (window as any).__elfBattle.paused)), 'resume failed');
  await p.close();
});

// ---------------------------------------------------------------- mobile
await check('mobile portrait: no page scroll, touch-action none, >=44px targets', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.goto(BASE + '/battle?ai=easy&quality=low&seed=15');
  await waitBattle(p);
  const m = await p.evaluate(() => ({
    sh: document.scrollingElement!.scrollHeight, sw: document.scrollingElement!.scrollWidth, ih: innerHeight, iw: innerWidth,
    ta: getComputedStyle(document.querySelector('.er-canvas')!).touchAction,
    cards: [...document.querySelectorAll('.er-tray-cards > .er-card')].map((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; }),
    pause: (() => { const r = document.querySelector('button[aria-label="Pause and settings"]')!.getBoundingClientRect(); return [r.width, r.height]; })(),
    trayBottom: document.querySelector('.er-tray')!.getBoundingClientRect().bottom,
  }));
  assert(m.sh <= m.ih + 1 && m.sw <= m.iw + 1, `page scrolls: ${JSON.stringify(m)}`);
  assert(m.ta === 'none', 'canvas touch-action must be none');
  assert(m.cards.every(([w, h]) => w >= 44 && h >= 44), 'cards must be >= 44px');
  assert(m.pause[0] >= 44 && m.pause[1] >= 44, 'pause button must be >= 44px');
  assert(Math.abs(m.trayBottom - m.ih) < 2, 'tray must be pinned to the bottom');
  await ctx.close();
});

await browser.close();
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.info ? '\n      ' + r.info : ''}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
