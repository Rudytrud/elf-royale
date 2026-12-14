// Live market data for a launched character's coin via /api/market.
// Returns 'unavailable' rather than ever inventing numbers.
import { useEffect, useState } from 'react';
import type { MarketResponse } from '../solana/launchShared';

export type MarketState = { status: 'loading' } | MarketResponse;

const cache = new Map<string, { at: number; v: MarketResponse }>();
const TTL = 20_000;

export async function fetchMarket(mint: string): Promise<MarketResponse> {
  const hit = cache.get(mint);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  try {
    const r = await fetch(`/api/market?mint=${encodeURIComponent(mint)}`, { signal: AbortSignal.timeout(10_000) });
    if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('offline');
    const v = (await r.json()) as MarketResponse;
    if (v?.status !== 'ok' && v?.status !== 'unavailable') throw new Error('bad');
    cache.set(mint, { at: Date.now(), v });
    return v;
  } catch {
    return { status: 'unavailable', reason: 'Market data is not reachable right now.' };
  }
}

/** Pass undefined for starters (no coin) — stays 'unavailable' with a clear reason. */
export function useMarket(mint: string | undefined, refreshMs = 30_000): MarketState {
  const [s, set] = useState<MarketState>(mint ? { status: 'loading' } : { status: 'unavailable', reason: 'Game character — no coin.' });
  useEffect(() => {
    if (!mint) { set({ status: 'unavailable', reason: 'Game character — no coin.' }); return; }
    let live = true;
    set({ status: 'loading' });
    const tick = async () => { const v = await fetchMarket(mint); if (live) set(v); };
    void tick();
    const id = setInterval(tick, Math.max(15_000, refreshMs));
    return () => { live = false; clearInterval(id); };
  }, [mint, refreshMs]);
  return s;
}
