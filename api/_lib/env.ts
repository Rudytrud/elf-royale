// Server-only environment. NOTHING here is ever sent to the browser except the
// derived booleans in launchStatus(). Files under api/_lib are not routed by Vercel.
import type { LaunchBlockedReason, LaunchStatusResponse } from '../../src/solana/launchShared.js';

export interface ServerEnv {
  supabaseUrl: string | null;
  serviceKey: string | null;
  /** public (publishable) key: read-only access to public tables, and the online-battle functions together with mmSecret */
  anonKey: string | null;
  /** server-only secret checked by the mm_* database functions (online battles) */
  mmSecret: string | null;
  rpcUrl: string | null;
  network: 'devnet' | 'mainnet-beta';
  launchEnabled: boolean;
  storageBucket: string;
  priorityMicroLamports: number;
  computeUnitLimit: number;
  allowedOrigins: string[];
}

export function readEnv(e: Record<string, string | undefined> = process.env): ServerEnv {
  const net = e.SOLANA_NETWORK === 'mainnet-beta' ? 'mainnet-beta' : 'devnet';
  return {
    supabaseUrl: e.SUPABASE_URL?.replace(/\/+$/, '') || null,
    serviceKey: e.SUPABASE_SERVICE_ROLE_KEY || null,
    anonKey: e.SUPABASE_ANON_KEY || null,
    mmSecret: e.MM_DB_SECRET || null,
    rpcUrl: e.SOLANA_RPC_URL || null,
    network: net,
    launchEnabled: e.LAUNCH_ENABLED === 'true',
    storageBucket: e.SUPABASE_STORAGE_BUCKET || 'launch-assets',
    priorityMicroLamports: Math.max(0, Math.min(5_000_000, Number(e.PRIORITY_FEE_MICROLAMPORTS || 0) || 0)),
    computeUnitLimit: Math.max(100_000, Math.min(1_400_000, Number(e.CREATE_COMPUTE_UNIT_LIMIT || 300_000) || 300_000)),
    allowedOrigins: (e.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  };
}

export function launchStatus(env: ServerEnv): LaunchStatusResponse {
  const reasons: LaunchBlockedReason[] = [];
  if (!env.launchEnabled) reasons.push('launch_disabled');
  if (!env.supabaseUrl || !env.serviceKey) reasons.push('no_database');
  if (!env.rpcUrl) reasons.push('no_rpc');
  return {
    enabled: reasons.length === 0,
    network: env.network,
    reasons,
    message: reasons.length === 0
      ? `Launches are open on Solana ${env.network}.`
      : 'Token launches are not open yet. You can still build your character and try it in battle.',
  };
}
