export function usd(n: number | undefined, opts: { compact?: boolean } = {}): string {
  if (n === undefined || !Number.isFinite(n)) return '—';
  if (opts.compact !== false && Math.abs(n) >= 1000) {
    const u = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const;
    for (const [v, s] of u) if (Math.abs(n) >= v) return `$${(n / v).toFixed(n / v >= 100 ? 0 : 1).replace(/\.0$/, '')}${s}`;
  }
  if (Math.abs(n) < 0.01 && n !== 0) {
    const s = n.toPrecision(3);
    return `$${Number(s).toFixed(Math.min(10, Math.max(2, -Math.floor(Math.log10(Math.abs(n))) + 2)))}`;
  }
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}
export function pct(n: number | undefined, signed = true) {
  if (n === undefined || !Number.isFinite(n)) return '—';
  return `${signed && n > 0 ? '+' : ''}${n.toFixed(1)}%`;
}
export const shortAddr = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
export function dateShort(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso); if (isNaN(+d)) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
export const pumpUrl = (mint: string) => `https://pump.fun/coin/${mint}`;
export const dexUrl = (mint: string) => `https://dexscreener.com/solana/${mint}`;
