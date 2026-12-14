// Market data from keyless sources only:
//  - DexScreener public API: GET https://api.dexscreener.com/token-pairs/v1/solana/{mint}
//  - On-chain pump bonding curve account via Solana RPC getAccountInfo.
// Never fabricates numbers: missing fields are null; if both sources fail the
// response is { status: 'unavailable' }.
import { bondingProgressPct, curveMarketCapSol, curvePriceSol, decodeBondingCurve, PUMP_PROGRAM_ID, type MarketResponse } from '../../src/solana/launchShared.js';

export interface MarketDeps {
  fetchJson: (url: string) => Promise<unknown>;
  getAccount: ((addr: string) => Promise<{ data: Uint8Array; owner: string } | null>) | null;
  curveAddress: (mint: string) => string;
  now?: () => number;
}

interface DsPair { chainId?: string; dexId?: string; url?: string; pairAddress?: string; priceUsd?: string; priceNative?: string; priceChange?: { h24?: number }; volume?: { h24?: number }; liquidity?: { usd?: number }; marketCap?: number; fdv?: number }

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v !== '' && Number.isFinite(+v) ? +v : null);

export async function fetchMarket(mint: string, d: MarketDeps): Promise<MarketResponse> {
  const [ds, curve] = await Promise.allSettled([
    d.fetchJson(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`),
    d.getAccount ? d.getAccount(d.curveAddress(mint)) : Promise.resolve(null),
  ]);
  const pairs: DsPair[] = ds.status === 'fulfilled' && Array.isArray(ds.value) ? (ds.value as DsPair[]).filter((p) => p && p.chainId === 'solana') : [];
  const best = pairs.sort((a, b) => (num(b.liquidity?.usd) ?? 0) - (num(a.liquidity?.usd) ?? 0))[0];
  const acct = curve.status === 'fulfilled' ? curve.value : null;
  const state = acct && acct.owner === PUMP_PROGRAM_ID ? decodeBondingCurve(acct.data) : null;

  if (!best && !state) {
    const reason = ds.status === 'rejected' && curve.status === 'rejected' ? 'Market data sources are not reachable right now.' : 'No market data for this coin yet.';
    return { status: 'unavailable', reason };
  }
  const source: string[] = [];
  if (best) source.push('dexscreener');
  if (state) source.push('pump-bonding-curve');
  return {
    status: 'ok', source,
    price: best ? num(best.priceUsd) : null,
    priceSol: best ? num(best.priceNative) : state ? curvePriceSol(state) : null,
    change24h: best ? num(best.priceChange?.h24) : null,
    mc: best ? num(best.marketCap) ?? num(best.fdv) : null,
    mcSol: state ? curveMarketCapSol(state) : null,
    vol24h: best ? num(best.volume?.h24) : null,
    liquidity: best ? num(best.liquidity?.usd) : null,
    bondingPct: state ? bondingProgressPct(state) : null,
    bonded: state ? state.complete : null,
    pairUrl: best?.url && /^https:\/\/dexscreener\.com\//.test(best.url) ? best.url : undefined,
    candles: null,
    updatedAt: new Date(d.now ? d.now() : Date.now()).toISOString(),
  };
}

// Short in-process cache (per serverless instance) on top of the CDN cache headers.
const cache = new Map<string, { at: number; v: MarketResponse }>();
export async function cachedMarket(mint: string, d: MarketDeps, ttlMs = 20_000): Promise<MarketResponse> {
  const now = d.now ? d.now() : Date.now();
  const hit = cache.get(mint);
  if (hit && now - hit.at < ttlMs) return hit.v;
  const v = await fetchMarket(mint, d);
  if (cache.size > 2000) cache.clear();
  cache.set(mint, { at: now, v });
  return v;
}
