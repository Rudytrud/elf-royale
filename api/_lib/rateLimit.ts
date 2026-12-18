// Per-IP token bucket. Primary: Postgres function rate_limit_take() in Supabase
// (shared across serverless instances). Fallback: in-memory bucket, which is
// per-instance only (Vercel may run several instances) — acceptable as a
// best-effort guard when the database is not configured, never the only guard
// for launch endpoints (those require the database anyway).
import type { ServerEnv } from './env.js';

export interface Bucket { name: string; capacity: number; refillPerSec: number }

export const BUCKETS = {
  read: { name: 'read', capacity: 60, refillPerSec: 1 },
  market: { name: 'market', capacity: 30, refillPerSec: 0.5 },
  launch: { name: 'launch', capacity: 8, refillPerSec: 0.05 },
  register: { name: 'register', capacity: 40, refillPerSec: 0.5 },
  // online battles: ~1 call / 1.5 s while waiting, a ping every 5 s plus one per deploy while playing
  online: { name: 'online', capacity: 90, refillPerSec: 2 },
  matchmake: { name: 'matchmake', capacity: 12, refillPerSec: 0.2 },
} satisfies Record<string, Bucket>;

const mem = new Map<string, { tokens: number; at: number }>();

export function takeMemory(key: string, b: Bucket, now = Date.now()): boolean {
  const cur = mem.get(key) ?? { tokens: b.capacity, at: now };
  const tokens = Math.min(b.capacity, cur.tokens + ((now - cur.at) / 1000) * b.refillPerSec);
  if (mem.size > 20_000) mem.clear(); // bound memory
  if (tokens < 1) { mem.set(key, { tokens, at: now }); return false; }
  mem.set(key, { tokens: tokens - 1, at: now });
  return true;
}

export async function takeToken(env: ServerEnv, key: string, b: Bucket): Promise<boolean> {
  if (env.supabaseUrl && !env.serviceKey && env.anonKey && env.mmSecret) {
    try {
      const r = await fetch(`${env.supabaseUrl}/rest/v1/rpc/mm_rate`, {
        method: 'POST',
        headers: { apikey: env.anonKey, Authorization: `Bearer ${env.anonKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_secret: env.mmSecret, p_key: key.slice(0, 120), p_capacity: b.capacity, p_refill: b.refillPerSec }),
        signal: AbortSignal.timeout(2500),
      });
      if (r.ok) return (await r.json()) === true;
    } catch { /* fall through to memory */ }
  }
  if (env.supabaseUrl && env.serviceKey) {
    try {
      const r = await fetch(`${env.supabaseUrl}/rest/v1/rpc/rate_limit_take`, {
        method: 'POST',
        headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_key: key.slice(0, 120), p_capacity: b.capacity, p_refill_per_sec: b.refillPerSec }),
        signal: AbortSignal.timeout(2500),
      });
      if (r.ok) return (await r.json()) === true;
    } catch { /* fall through to memory */ }
  }
  return takeMemory(key, b);
}
