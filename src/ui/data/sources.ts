// Contract shims. The launchpad agent owns src/data/roster.ts (useRoster) and
// src/data/market.ts (useMarket); the character agent owns
// src/assets/characterFactory.ts. These globs resolve to {} until those files
// exist, so the site works with honest local fallbacks and switches over
// automatically (no edits needed) once they land.
import { useEffect, useState } from 'react';
import type { RosterEntry } from '../../game/characterConfig';
import { STARTERS } from '../../game/starters';

type RosterMod = { useRoster?: () => RosterEntry[] | { entries?: RosterEntry[] } };
type MarketMod = { useMarket?: (mint: string | undefined | null) => MarketState };

const rosterMods = import.meta.glob('../../data/roster.ts', { eager: true }) as Record<string, RosterMod>;
const marketMods = import.meta.glob('../../data/market.ts', { eager: true }) as Record<string, MarketMod>;
const rosterMod = Object.values(rosterMods)[0];
const marketMod = Object.values(marketMods)[0];

export const HAS_LIVE_ROSTER = !!rosterMod?.useRoster;
export const HAS_LIVE_MARKET = !!marketMod?.useMarket;

function useFallbackRoster(): RosterEntry[] { return STARTERS; }
const rosterHook: () => unknown = rosterMod?.useRoster ?? useFallbackRoster;

/** Starters + verified launched characters. Always returns an array. */
export function useRosterSafe(): RosterEntry[] {
  const r = rosterHook() as RosterEntry[] | { entries?: RosterEntry[] } | undefined;
  if (Array.isArray(r)) return r;
  if (r && Array.isArray((r as { entries?: RosterEntry[] }).entries)) return (r as { entries: RosterEntry[] }).entries;
  return STARTERS;
}

export interface Candle { time: number; open: number; high: number; low: number; close: number; volume?: number }
export interface MarketData {
  priceUsd?: number; change24h?: number; marketCapUsd?: number; volume24hUsd?: number; liquidityUsd?: number;
  bondingProgress?: number; // 0..100
  bonded?: boolean; dexUrl?: string; pumpUrl?: string;
  candles?: Partial<Record<'1H' | '4H' | '1D' | '7D', Candle[]>> | Candle[];
}
export interface MarketState { status: 'loading' | 'ok' | 'unavailable'; data?: unknown }

function num(...v: unknown[]): number | undefined {
  for (const x of v) { const n = typeof x === 'string' ? parseFloat(x) : x; if (typeof n === 'number' && Number.isFinite(n)) return n; }
  return undefined;
}
/** Tolerant adapter: accepts the field-name variants a market API commonly uses. Never invents values. */
export function normalizeMarket(d: unknown): MarketData | undefined {
  if (!d || typeof d !== 'object') return undefined;
  const o = d as Record<string, any>;
  const bp = num(o.bondingProgress, o.bondingPct, o.bonding_progress, o.bonding?.progress);
  return {
    priceUsd: num(o.priceUsd, o.price_usd, o.price),
    change24h: num(o.change24h, o.priceChange24h, o.price_change_24h, o.priceChange?.h24),
    marketCapUsd: num(o.marketCapUsd, o.mc, o.marketCap, o.market_cap, o.usd_market_cap, o.fdv),
    volume24hUsd: num(o.volume24hUsd, o.vol24h, o.volume24h, o.volume_24h, o.volume?.h24),
    liquidityUsd: num(o.liquidityUsd, o.liquidity, o.liquidity?.usd),
    bondingProgress: bp !== undefined ? Math.max(0, Math.min(100, bp)) : undefined,
    bonded: typeof o.bonded === 'boolean' ? o.bonded : typeof o.complete === 'boolean' ? o.complete : undefined,
    dexUrl: typeof o.dexUrl === 'string' ? o.dexUrl : typeof o.pairUrl === 'string' ? o.pairUrl : undefined,
    pumpUrl: typeof o.pumpUrl === 'string' ? o.pumpUrl : undefined,
    candles: o.candles ?? o.ohlc ?? undefined,
  };
}

// Fallback before src/data/market.ts exists: ask /api/market directly; anything
// that is not a JSON payload counts as "unavailable" (never fabricated).
const cache = new Map<string, { at: number; p: Promise<MarketState> }>();
function fetchMarket(mint: string): Promise<MarketState> {
  const c = cache.get(mint);
  if (c && Date.now() - c.at < 60_000) return c.p;
  const p = fetch(`/api/market?mint=${encodeURIComponent(mint)}`).then(async (r) => {
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !ct.includes('json')) return { status: 'unavailable' } as MarketState;
    const j = await r.json();
    return (j && typeof j === 'object' ? { status: 'ok', data: j.data ?? j } : { status: 'unavailable' }) as MarketState;
  }).catch(() => ({ status: 'unavailable' }) as MarketState);
  cache.set(mint, { at: Date.now(), p });
  return p;
}
function useFallbackMarket(mint: string | undefined | null): MarketState {
  const [st, setSt] = useState<MarketState>({ status: mint ? 'loading' : 'unavailable' });
  useEffect(() => {
    if (!mint) { setSt({ status: 'unavailable' }); return; }
    let dead = false;
    setSt({ status: 'loading' });
    fetchMarket(mint).then((r) => { if (!dead) setSt(r); });
    return () => { dead = true; };
  }, [mint]);
  return st;
}
const marketHook: (m: string | undefined | null) => MarketState = (marketMod?.useMarket as any) ?? useFallbackMarket;

export function useMarketSafe(mint: string | undefined | null): { status: MarketState['status']; data?: MarketData; reason?: string } {
  const st = (marketHook(mint ?? undefined) ?? { status: 'unavailable' }) as MarketState & Record<string, unknown>;
  const reason = typeof st.reason === 'string' ? st.reason : undefined;
  if (st.status !== 'ok') return { status: st.status === 'loading' ? 'loading' : 'unavailable', reason };
  // launchpad's useMarket returns the fields flat on the state; older shape nests them in `data`
  const data = normalizeMarket(st.data ?? st);
  return data ? { status: 'ok', data } : { status: 'unavailable', reason };
}
