import type { MarketData } from './sources';

export const TRENDING_RULE = 'Trending ranks launched characters by 24h trading volume weighted by 24h price change: score = volume24h × (1 + change24h). Only characters with live market data are ranked.';

/** score = vol24h × (1 + change24h/100), change clamped to [-90%, +500%]. Undefined without data. */
export function trendingScore(d?: MarketData): number | undefined {
  if (!d || d.volume24hUsd === undefined || d.change24h === undefined) return undefined;
  const ch = Math.max(-90, Math.min(500, d.change24h)) / 100;
  return d.volume24hUsd * (1 + ch);
}

