// Launched-character rendering with a MOCKED API (test fixtures only — the site
// itself never fabricates market data). Verifies real-data fields render, the
// "unavailable" state is honest, and trending ranks by the documented rule.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, type Browser, type BrowserContext } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';

const PORT = 5179;
const BASE = `http://127.0.0.1:${PORT}`;
let server: ViteDevServer; let browser: Browser;
const MINT_A = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const MINT_B = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const entry = (mint: string, name: string, ticker: string, cls: string, base: string, launchedAt: string) => ({
  starter: false,
  config: { schema: 1, id: `tok:${mint}`, name, combatClass: cls, look: { base, outfit: base === 'elf' ? 'tunic' : 'icing', outfitColor: '#2a5aa8', armor: 'none', weapon: base === 'elf' ? 'sword_shield' : 'candy_bow', accessory: 'none' } },
  token: { mint, ticker, creatorWallet: 'CreAtor1111111111111111111111111111111111111', signature: 'sig', launchedAt },
});
const now = Math.floor(Date.now() / 1000);
// Deterministic random-walk fixture (test data only), ending at the mocked live price.
const candles = (() => {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = 48; const closes: number[] = []; let p = 0.000123;
  for (let i = 0; i < n; i++) { closes.unshift(p); p = p / (1 + (rnd() - 0.48) * 0.08); }
  return closes.map((c, i) => { const o = i ? closes[i - 1] : c * 0.99; const hi = Math.max(o, c) * (1 + rnd() * 0.03); const lo = Math.min(o, c) * (1 - rnd() * 0.03); return { time: now - (n - i) * 3600, open: o, high: hi, low: lo, close: c, volume: Math.round(400 + rnd() * 2600) }; });
})();

async function ctxWithMocks(): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.route('**/api/roster', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ characters: [entry(MINT_A, 'Blue Jinglet', 'JINGL', 'warrior', 'elf', '2026-12-12T10:00:00Z'), entry(MINT_B, 'Icing Ace', 'ICE', 'archer', 'gingerbread', '2026-12-13T10:00:00Z')] }) }));
  await ctx.route('**/api/market?mint=*', (r) => {
    const mint = new URL(r.request().url()).searchParams.get('mint');
    if (mint === MINT_A) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'ok', source: ['test'], price: 0.000123, priceSol: null, change24h: 12.5, mc: 123000, mcSol: null, vol24h: 45000, liquidity: 9000, bondingPct: 64, bonded: false, candles, updatedAt: new Date().toISOString() }) });
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'unavailable', reason: 'Market data is not reachable right now.' }) });
  });
  return ctx;
}

beforeAll(async () => {
  server = await createServer({ root: path.resolve(__dirname, '../..'), server: { port: PORT, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
  await server.listen();
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
});
afterAll(async () => { await browser?.close(); await server?.close(); });

describe('launched characters (mocked API)', () => {
  it('explore shows real market fields, unavailable state, and trending by rule', async () => {
    const ctx = await ctxWithMocks(); const page = await ctx.newPage();
    await page.goto(BASE + '/explore');
    const a = page.locator('article.xcard', { hasText: 'Blue Jinglet' });
    await a.getByText('$123K').waitFor();
    expect(await a.textContent()).toContain('$JINGL');
    expect(await a.textContent()).toContain('$45K');
    expect(await a.textContent()).toContain('Bonding 64%');
    expect(await a.getByRole('link', { name: /Trade JINGL/ }).getAttribute('href')).toBe(`https://pump.fun/coin/${MINT_A}`);
    const b = page.locator('article.xcard', { hasText: 'Icing Ace' });
    await b.getByText('Market data unavailable').waitFor();
    // newest launch first under New Launches
    expect(await page.locator('article.xcard').first().textContent()).toContain('Icing Ace');
    await page.getByRole('tab', { name: 'Trending' }).click();
    await page.locator('article.xcard').first().waitFor();
    expect(await page.locator('article.xcard').count()).toBe(1); // only the coin with data is ranked
    await page.getByPlaceholder('Search…').fill(MINT_B.slice(0, 10));
    await page.getByRole('tab', { name: 'New Launches' }).click();
    await page.waitForTimeout(600);
    if ((await page.locator('article.xcard').count()) !== 1) { await page.screenshot({ path: '/tmp/dbg.png' }); console.log('URL', page.url()); }
    expect(await page.locator('article.xcard').count()).toBe(1);
    await page.screenshot({ path: 'shots/site/test-explore-launched.png' });
    await ctx.close();
  });

  it('character page shows price, chart, bonding, contract + copy, trade links', async () => {
    const ctx = await ctxWithMocks(); const page = await ctx.newPage();
    await page.goto(BASE + `/character/${MINT_A}`);
    await page.getByRole('heading', { name: 'Blue Jinglet', level: 1 }).waitFor();
    await page.getByText('$123,000').waitFor();
    expect(await page.getByText('+12.5% (24h)').isVisible()).toBe(true);
    expect(await page.getByText('64%').first().isVisible()).toBe(true);
    await page.locator('.chart canvas').first().waitFor({ timeout: 30_000 });
    expect(await page.getByRole('button', { name: 'Copy contract address' }).isVisible()).toBe(true);
    expect(await page.getByRole('link', { name: /Trade \$JINGL/ }).getAttribute('href')).toBe(`https://pump.fun/coin/${MINT_A}`);
    await page.waitForTimeout(4000);
    await page.screenshot({ path: 'shots/site/test-character-launched.png' });
    await page.goto(BASE + `/character/${MINT_B}`);
    await page.getByText('Market data is not reachable right now.', { exact: false }).waitFor();
    expect(await page.getByText('Price history unavailable').isVisible()).toBe(true);
    await page.screenshot({ path: 'shots/site/test-character-unavailable.png' });
    await ctx.close();
  });
});
