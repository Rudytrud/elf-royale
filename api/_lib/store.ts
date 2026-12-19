// Data access. SupabaseStore talks to PostgREST with the SERVICE ROLE key
// (server-only; bypasses RLS). MemoryStore backs the unit tests.
import type { CharacterConfig } from '../../src/game/characterConfig.js';
import type { TokenForm } from '../../src/solana/launchShared.js';

export type IntentStatus = 'prepared' | 'built' | 'submitted' | 'registered' | 'failed';
export interface LaunchIntent {
  nonce: string;
  wallet: string;
  config: CharacterConfig;
  token: TokenForm;
  metadata_uri: string;
  portrait_url: string;
  mint: string | null;
  signature: string | null;
  status: IntentStatus;
  fail_reason: string | null;
  expires_at: string;
  created_at?: string;
  submitted_at?: string | null;
}

export type CharacterStatus = 'pending' | 'verified' | 'failed';
export interface CharacterRow {
  id?: string;
  mint: string;
  creator_wallet: string;
  name: string;
  ticker: string;
  description: string | null;
  website: string | null;
  x: string | null;
  telegram: string | null;
  combat_class: string;
  config: CharacterConfig;
  portrait_url: string;
  metadata_uri: string;
  signature: string;
  status: CharacterStatus;
  created_at?: string;
  verified_at?: string | null;
}

export interface Store {
  insertIntent(i: LaunchIntent): Promise<void>;
  getIntent(nonce: string): Promise<LaunchIntent | null>;
  updateIntent(nonce: string, patch: Partial<LaunchIntent>): Promise<void>;
  getCharacterBySignature(sig: string): Promise<CharacterRow | null>;
  getCharacterByMint(mint: string): Promise<CharacterRow | null>;
  /** Insert if absent (unique signature + unique mint). Returns the stored row. */
  insertCharacterIfAbsent(row: CharacterRow): Promise<{ row: CharacterRow; inserted: boolean }>;
  markCharacterVerified(signature: string, at: string): Promise<void>;
  listVerified(limit: number): Promise<CharacterRow[]>;
  leaderboard(): Promise<{ players: unknown[]; characters: unknown[] }>;
}

export class DuplicateError extends Error {}

// ---------------------------------------------------------------- Supabase
export class SupabaseStore implements Store {
  constructor(private url: string, private key: string) {}

  private async q(path: string, init: RequestInit & { prefer?: string } = {}) {
    const headers: Record<string, string> = { apikey: this.key, Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' };
    if (init.prefer) headers.Prefer = init.prefer;
    const r = await fetch(`${this.url}/rest/v1/${path}`, { ...init, headers, signal: AbortSignal.timeout(6000) });
    if (r.status === 409) throw new DuplicateError('duplicate');
    if (!r.ok) throw new Error(`db ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  private eq(v: string) { return `eq.${encodeURIComponent(v)}`; }

  async insertIntent(i: LaunchIntent) { await this.q('launch_intents', { method: 'POST', body: JSON.stringify(i), prefer: 'return=minimal' }); }
  async getIntent(nonce: string) { return ((await this.q(`launch_intents?nonce=${this.eq(nonce)}&limit=1`)) as LaunchIntent[])[0] ?? null; }
  async updateIntent(nonce: string, patch: Partial<LaunchIntent>) { await this.q(`launch_intents?nonce=${this.eq(nonce)}`, { method: 'PATCH', body: JSON.stringify(patch), prefer: 'return=minimal' }); }
  async getCharacterBySignature(sig: string) { return ((await this.q(`characters?signature=${this.eq(sig)}&limit=1`)) as CharacterRow[])[0] ?? null; }
  async getCharacterByMint(mint: string) { return ((await this.q(`characters?mint=${this.eq(mint)}&limit=1`)) as CharacterRow[])[0] ?? null; }
  async insertCharacterIfAbsent(row: CharacterRow) {
    // ON CONFLICT (signature) DO NOTHING; a conflicting *mint* with another signature raises 409.
    const out = (await this.q('characters?on_conflict=signature', { method: 'POST', body: JSON.stringify(row), prefer: 'return=representation,resolution=ignore-duplicates' })) as CharacterRow[];
    if (out && out.length) return { row: out[0], inserted: true };
    const existing = await this.getCharacterBySignature(row.signature);
    if (!existing) throw new DuplicateError('mint already registered');
    return { row: existing, inserted: false };
  }
  async markCharacterVerified(signature: string, at: string) {
    await this.q(`characters?signature=${this.eq(signature)}&status=neq.verified`, { method: 'PATCH', body: JSON.stringify({ status: 'verified', verified_at: at }), prefer: 'return=minimal' });
  }
  async listVerified(limit: number) {
    return (await this.q(`characters?status=eq.verified&select=id,mint,creator_wallet,name,ticker,description,website,x,telegram,combat_class,config,portrait_url,metadata_uri,signature,status,created_at,verified_at&order=verified_at.desc&limit=${limit}`)) as CharacterRow[];
  }
  async leaderboard() {
    const players = await this.q('player_stats?competitive_matches=gte.1&order=ranking_points.desc&limit=100');
    const characters = await this.q('character_stats?battles=gte.1&order=battles.desc&limit=100');
    return { players: players ?? [], characters: characters ?? [] };
  }
}

// ---------------------------------------------------------------- Memory (tests / local dev)
export class MemoryStore implements Store {
  intents = new Map<string, LaunchIntent>();
  chars: CharacterRow[] = [];
  async insertIntent(i: LaunchIntent) { if (this.intents.has(i.nonce)) throw new DuplicateError('nonce'); this.intents.set(i.nonce, structuredClone(i)); }
  async getIntent(n: string) { const i = this.intents.get(n); return i ? structuredClone(i) : null; }
  async updateIntent(n: string, p: Partial<LaunchIntent>) { const i = this.intents.get(n); if (i) Object.assign(i, p); }
  async getCharacterBySignature(s: string) { return this.chars.find((c) => c.signature === s) ?? null; }
  async getCharacterByMint(m: string) { return this.chars.find((c) => c.mint === m) ?? null; }
  async insertCharacterIfAbsent(row: CharacterRow) {
    const bySig = this.chars.find((c) => c.signature === row.signature);
    if (bySig) return { row: bySig, inserted: false };
    if (this.chars.some((c) => c.mint === row.mint)) throw new DuplicateError('mint already registered');
    const r = { ...structuredClone(row), id: `c${this.chars.length + 1}`, created_at: new Date().toISOString() };
    this.chars.push(r);
    return { row: r, inserted: true };
  }
  async markCharacterVerified(sig: string, at: string) { const c = this.chars.find((x) => x.signature === sig); if (c && c.status !== 'verified') { c.status = 'verified'; c.verified_at = at; } }
  async listVerified(limit: number) { return this.chars.filter((c) => c.status === 'verified').slice(0, limit); }
  async leaderboard() { return { players: [], characters: [] }; }
}

// ---------------------------------------------------------------- Secret-gated RPC (no service key)
// Calls the mml_* SECURITY DEFINER functions (migration 0005) with the publishable key + MM_DB_SECRET.
export async function mmlRpc<T = unknown>(env: { supabaseUrl: string | null; anonKey: string | null; mmSecret: string | null }, fn: string, args: Record<string, unknown>, timeoutMs = 8000): Promise<T> {
  const r = await fetch(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: env.anonKey!, Authorization: `Bearer ${env.anonKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_secret: env.mmSecret, ...args }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) throw new Error(`db ${fn} ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const t = await r.text();
  return (t ? JSON.parse(t) : null) as T;
}

export class RpcStore implements Store {
  constructor(private env: { supabaseUrl: string | null; anonKey: string | null; mmSecret: string | null }) {}
  private call<T>(fn: string, args: Record<string, unknown>) { return mmlRpc<T>(this.env, fn, args); }
  async insertIntent(i: LaunchIntent) {
    try { await this.call('mml_intent_insert', { p_row: i }); } catch (e) { if (String(e).includes('duplicate key')) throw new DuplicateError('nonce'); throw e; }
  }
  async getIntent(nonce: string) { return (await this.call<LaunchIntent | null>('mml_intent_get', { p_nonce: nonce })) ?? null; }
  async updateIntent(nonce: string, patch: Partial<LaunchIntent>) { await this.call('mml_intent_update', { p_nonce: nonce, p_patch: patch }); }
  async getCharacterBySignature(sig: string) { return (await this.call<CharacterRow | null>('mml_char_get', { p_by: 'signature', p_val: sig })) ?? null; }
  async getCharacterByMint(mint: string) { return (await this.call<CharacterRow | null>('mml_char_get', { p_by: 'mint', p_val: mint })) ?? null; }
  async insertCharacterIfAbsent(row: CharacterRow) {
    const r = await this.call<{ row?: CharacterRow; inserted?: boolean; duplicate?: boolean }>('mml_char_insert', { p_row: row });
    if (r.duplicate || !r.row) throw new DuplicateError('mint already registered');
    return { row: r.row, inserted: !!r.inserted };
  }
  async markCharacterVerified(signature: string, at: string) { await this.call('mml_char_verify', { p_signature: signature, p_at: at }); }
  async listVerified(limit: number) { return (await this.call<CharacterRow[]>('mml_char_list', { p_limit: limit })) ?? []; }
  async leaderboard() { return (await this.call<{ players: unknown[]; characters: unknown[] }>('mml_leaderboard', {})) ?? { players: [], characters: [] }; }
}

let cached: Store | null = null;
export function getStore(env: { supabaseUrl: string | null; serviceKey: string | null; anonKey?: string | null; mmSecret?: string | null }): Store | null {
  if (!env.supabaseUrl) return null;
  if (env.serviceKey) return (cached ??= new SupabaseStore(env.supabaseUrl, env.serviceKey));
  if (env.anonKey && env.mmSecret) return (cached ??= new RpcStore({ supabaseUrl: env.supabaseUrl, anonKey: env.anonKey, mmSecret: env.mmSecret }));
  return null;
}
