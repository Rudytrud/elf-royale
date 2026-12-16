// Website e2e: nav, wallet modal, deck CRUD + persistence, explore filters,
// character page, no console errors. Starts its own Vite server on :5178.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, type Browser, type Page, type ConsoleMessage } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';

const PORT = 5178;
const BASE = process.env.SITE_BASE ?? `http://127.0.0.1:${PORT}`;
let server: ViteDevServer | null = null;
let browser: Browser;

beforeAll(async () => {
  if (!process.env.SITE_BASE) {
    server = await createServer({ root: path.resolve(__dirname, '../..'), server: { port: PORT, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
    await server.listen();
  }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  // Warm-up: a cold Vite server discovers + pre-bundles lazy deps on first visit and then
  // force-reloads the page, which would otherwise race the first navigation assertions.
  const warm = await browser.newPage();
  for (const r of ['/', '/explore', '/decks', '/leaderboard', '/character/royal-elf']) { await warm.goto(BASE + r, { waitUntil: 'load' }).catch(() => {}); await warm.waitForTimeout(2500); }
  await warm.close();
});
afterAll(async () => { await browser?.close(); await server?.close(); });

// Known, non-site noise: favicon (index.html is owned elsewhere), software-WebGL perf warnings.
const IGNORE = [/favicon/i, /GPU stall/i, /swiftshader/i, /WebGL.*(performance|warning)/i, /Download the React DevTools/i];
async function open(route: string, opts: { mobile?: boolean } = {}) {
  const ctx = await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('console', (m: ConsoleMessage) => { if (m.type() === 'error' && !IGNORE.some((r) => r.test(m.text() + ' ' + (m.location()?.url ?? '')))) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (r.status() === 404 && !/favicon/.test(r.url()) && !/\/api\//.test(r.url())) errors.push(`404 ${r.url()}`); });
  await page.goto(BASE + route, { waitUntil: 'load' });
  return { page, ctx, errors };
}
const seen = async (l: import('playwright').Locator) => { await l.first().waitFor({ state: 'visible', timeout: 30_000 }); return true; };
const noOverflow = async (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

describe('site shell + nav', () => {
  it('home renders hero, CTAs and explanation; nav links route with active state', async () => {
    const { page, ctx, errors } = await open('/');
    await expect(page.getByRole('heading', { level: 1 }).textContent()).resolves.toMatch(/Launch.*Play.*Battle/i);
    expect(await page.getByRole('link', { name: 'Play Now' }).getAttribute('href')).toBe('/play');
    expect(await page.getByRole('link', { name: 'Create Character' }).getAttribute('href')).toBe('/create');
    expect(await seen(page.getByText('How the gaming launchpad works'))).toBe(true);
    expect(errors).toEqual([]);
    await page.goto(BASE + '/leaderboard'); // light page: avoids racing the 3D home/battle scenes on software WebGL
    for (const [label, url] of [['Explore', '/explore'], ['Deck Builder', '/decks'], ['Leaderboard', '/leaderboard']] as const) {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: label }).click();
      await page.waitForURL(BASE + url, { timeout: 60_000 });
      await page.locator('.nav__links a.is-active', { hasText: label }).waitFor({ timeout: 30_000 });
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });

  it('wallet modal lists Phantom, Solflare, Backpack and closes; playing needs no wallet', async () => {
    const { page, ctx } = await open('/explore');
    await page.getByRole('button', { name: 'Connect Wallet' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    for (const w of ['Phantom', 'Solflare', 'Backpack']) expect(await seen(dlg.getByText(w, { exact: true }))).toBe(true);
    await dlg.getByRole('button', { name: 'Close' }).click();
    expect(await dlg.isVisible()).toBe(false);
    await ctx.close();
  });

  it('mobile: hamburger menu opens, navigates, and no page overflows horizontally', async () => {
    const { page, ctx, errors } = await open('/', { mobile: true });
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.locator('#mobile-menu').getByRole('link', { name: 'Explore' }).click();
    await page.waitForURL(BASE + '/explore');
    for (const r of ['/', '/explore', '/character/royal-elf', '/decks', '/leaderboard']) {
      await page.goto(BASE + r); await page.waitForTimeout(800);
      expect(await noOverflow(page), `overflow on ${r}`).toBe(true);
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

describe('explore', () => {
  it('filters by class, searches by name, explains trending, and labels starters', async () => {
    const { page, ctx, errors } = await open('/explore');
    const cards = page.locator('article.xcard');
    await cards.first().waitFor();
    expect(await cards.count()).toBeGreaterThanOrEqual(10);
    expect(await seen(page.getByText('Starter Roster'))).toBe(true);
    expect(await seen(page.getByRole('heading', { name: 'No launches yet' }))).toBe(true);
    expect(await page.locator('.xcard').getByText(/MC:/).count()).toBe(0); // starters never show market fields
    await page.locator('.explore__class select').selectOption('tank');
    await page.waitForURL(/class=tank/);
    expect(await cards.count()).toBe(1);
    expect(await cards.first().textContent()).toContain('Frost Golem');
    await page.locator('.explore__class select').selectOption('all');
    await page.getByPlaceholder('Search…').fill('grump');
    await page.waitForURL(/q=grump/);
    expect(await cards.count()).toBe(1);
    expect(await cards.first().textContent()).toContain('The Grump');
    await page.getByPlaceholder('Search…').fill('');
    await page.getByRole('tab', { name: 'Trending' }).click();
    expect(await seen(page.getByText('How Trending works:'))).toBe(true);
    await page.getByRole('tab', { name: 'Bonded' }).click();
    await page.waitForURL(/tab=bonded/);
    expect(errors).toEqual([]);
    await ctx.close();
  });

  it('Play puts the character in the opening hand and goes to /play', async () => {
    const { page, ctx } = await open('/explore?class=siege');
    await page.locator('article.xcard').first().getByRole('button', { name: 'Play' }).click();
    await page.waitForURL(BASE + '/play');
    const active = await page.evaluate(() => JSON.parse(localStorage.getItem('elfroyale.activeDeck') || '[]'));
    expect(active[0]).toBe('starter:toy-cannon');
    expect(active).toHaveLength(8);
    await ctx.close();
  });
});

describe('character page', () => {
  it('starter page: identity, combat stats, no-token panel, practice label', async () => {
    const { page, ctx, errors } = await open('/character/royal-elf');
    await page.getByRole('heading', { name: 'Royal Elf', level: 1 }).waitFor();
    expect(await seen(page.getByRole('heading', { name: 'Combat Stats' }))).toBe(true);
    expect(await seen(page.getByText('Free starter').first())).toBe(true);
    expect(await seen(page.getByText('AI practice (this device)'))).toBe(true);
    expect(await seen(page.getByText('Elf Charge').first())).toBe(true);
    await page.getByRole('button', { name: 'Next character' }).click();
    await page.waitForURL(/\/character\/gingerbread-archer/);
    await page.goto(BASE + '/character/does-not-exist');
    expect(await seen(page.getByText('Character not found'))).toBe(true);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

describe('deck builder', () => {
  it('rename, edit, save, save-as, duplicate, delete, persist across reload', async () => {
    const { page, ctx, errors } = await open('/decks');
    await page.evaluate(() => { localStorage.removeItem('elfroyale.decks'); localStorage.removeItem('elfroyale.activeDeck'); });
    await page.reload();
    const slots = page.locator('.dk-slots > li');
    await slots.first().waitFor();
    expect(await slots.count()).toBe(8);
    expect(await seen(page.getByText('Deck is ready for battle.'))).toBe(true);

    // rename
    await page.getByRole('button', { name: /Rename deck/ }).click();
    await page.locator('#deck-name').fill('Frost Rush');
    await page.locator('#deck-name').press('Enter');
    expect(await page.locator('.dk-deck.is-active').textContent()).toContain('Frost Rush');

    // remove a card via slot tools, then validation, then add another
    await slots.nth(7).locator('.tile').click();
    await page.getByRole('button', { name: 'Remove card from deck' }).click();
    expect(await seen(page.getByText('Add 1 more character to battle with this deck.'))).toBe(true);
    await page.locator('.dk-coll .tile', { hasText: 'Royal Polar Bear' }).click();
    await page.getByRole('button', { name: 'Add to Deck' }).click();
    expect(await slots.nth(7).locator('.tile').getAttribute('aria-label')).toContain('Royal Polar Bear');

    // reorder with buttons
    await slots.nth(0).locator('.tile').click();
    await page.getByRole('button', { name: 'Move right' }).click();
    expect(await slots.nth(1).locator('.tile').getAttribute('aria-label')).toContain('Royal Elf');

    await page.getByRole('button', { name: 'Save Deck' }).click();
    await page.reload();
    await slots.first().waitFor();
    expect(await page.locator('.dk-deck.is-active').textContent()).toContain('Frost Rush');
    expect(await slots.nth(7).locator('.tile').getAttribute('aria-label')).toContain('Royal Polar Bear');
    const active = await page.evaluate(() => JSON.parse(localStorage.getItem('elfroyale.activeDeck') || '[]'));
    expect(active).toHaveLength(8);
    expect(active[1]).toBe('starter:royal-elf');
    expect(active[7]).toBe('starter:royal-polar-bear');

    // save as
    await page.getByRole('button', { name: 'Save As…' }).click();
    await page.locator('#save-as').fill('Siege Line');
    await page.locator('#save-as').press('Enter');
    expect(await page.locator('.dk-deck:not(.is-locked)').count()).toBe(2);
    expect(await page.locator('.dk-deck.is-active').textContent()).toContain('Siege Line');

    // duplicate + delete
    await page.getByRole('button', { name: 'Duplicate Siege Line' }).click();
    expect(await page.locator('.dk-deck:not(.is-locked)').count()).toBe(3);
    await page.getByRole('button', { name: /Delete Siege Line copy/ }).click();
    await page.getByRole('alert').getByRole('button', { name: 'Delete' }).click();
    expect(await page.locator('.dk-deck:not(.is-locked)').count()).toBe(2);

    // create
    await page.getByRole('button', { name: 'Create Deck' }).click();
    expect(await page.locator('.dk-deck:not(.is-locked)').count()).toBe(3);
    expect(await seen(page.getByText('Add 8 more characters to battle with this deck.'))).toBe(true);

    await page.reload();
    await slots.first().waitFor();
    expect(await page.locator('.dk-deck:not(.is-locked)').count()).toBe(3);
    // battle keeps using the last complete deck
    const still = await page.evaluate(() => JSON.parse(localStorage.getItem('elfroyale.activeDeck') || '[]'));
    expect(still).toHaveLength(8);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

describe('leaderboard', () => {
  it('shows designed empty states, never fake players, and a practice tab', async () => {
    const { page, ctx, errors } = await open('/leaderboard');
    expect(await seen(page.getByText('Rankings open with online battles').first())).toBe(true);
    expect(await page.locator('.lb-table tbody tr:not(.lb-ghost) .lb-name').count()).toBe(0);
    await page.getByRole('tab', { name: 'AI Practice (this device)' }).click();
    expect(await seen(page.getByText('No practice battles yet'))).toBe(true);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});
