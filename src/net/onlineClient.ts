// Browser side of online battles: calls /api/online, keeps the match pass for this tab, and
// connects the realtime channel (Supabase Realtime broadcast) used for lockstep messages.
import type { Transport } from './lockstep';
import { NET_VERSION, type NetInput } from './replay';
import type { Team } from '../sim/types';

export interface OnlineMatch {
  id: string; mode: 'invite' | 'quick'; code: string | null; status: 'waiting' | 'active' | 'finished' | 'void' | 'cancelled' | 'expired';
  seat: Team; seed: number | null; channel: string | null; names: [string, string | null]; decks: [string[], string[]] | null;
  ranked: boolean; wallets: [string | null, string | null]; startAt: string | null; now: string; oppAway: number;
  result: (import('../sim/types').MatchResult & { verifiedHash?: string; void?: string }) | null; version: string; isRanked: boolean;
}
export interface WalletProof { address: string; ts: number; sig: string }

export class OnlineError extends Error { constructor(public code: string, message: string, public status = 0) { super(message); } }

const PASS_KEY = (id: string) => `elfroyale.online.${id}`;
export function savePass(id: string, token: string) { try { sessionStorage.setItem(PASS_KEY(id), token); } catch { /* private mode */ } }
export function loadPass(id: string): string | null { try { return sessionStorage.getItem(PASS_KEY(id)); } catch { return null; } }

export async function onlineCall<T = any>(op: string, body: Record<string, unknown> = {}, timeoutMs = 10_000): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/api/online', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, version: NET_VERSION, ...body }), signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new OnlineError('network', 'Could not reach the game server. Check your connection and try again.');
  }
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json().catch(() => null) : null;
  if (!r.ok) throw new OnlineError(data?.error || 'http', data?.message || (r.status === 404 ? 'Online battles are not available here.' : 'The game server had a problem. Try again.'), r.status);
  return data as T;
}

const NAME_KEY = 'elfroyale.onlineName';
export function savedName(): string { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } }
export function saveName(n: string) { try { localStorage.setItem(NAME_KEY, n); } catch { /* ignore */ } }

const RT_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const RT_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const onlineConfigured = () => !!(RT_URL && RT_KEY);

/** Connects the match's realtime feed: server-recorded moves (database change stream) + cosmetic emotes. */
export async function connectTransport(m: OnlineMatch, token: string): Promise<Transport & { close(): void; connected(): boolean }> {
  if (!RT_URL || !RT_KEY || !m.channel) throw new OnlineError('config', 'Online battles are not configured.');
  const { RealtimeClient } = await import('@supabase/realtime-js');
  const client = new RealtimeClient(`${RT_URL.replace(/\/+$/, '')}/realtime/v1`, { params: { apikey: RT_KEY } });
  const ch = client.channel(m.channel, { config: { broadcast: { self: false, ack: false } } });
  const inputSubs: ((l: NetInput[]) => void)[] = [];
  const emoteSubs: ((seat: Team, id: number) => void)[] = [];
  let up = false;
  const row = (r: any): NetInput | null => r && typeof r === 'object'
    ? { seat: Number(r.seat) as Team, seq: Number(r.seq), tick: Number(r.tick), h: Number(r.hand_index), x: Number(r.x), y: Number(r.y) } : null;
  (ch as any).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'online_inputs', filter: `match_id=eq.${m.id}` }, (p: { new?: unknown }) => {
    const c = row(p?.new); if (c) inputSubs.forEach((f) => f([c]));
  });
  (ch as any).on('broadcast', { event: 'e' }, (p: { payload?: { seat?: unknown; id?: unknown } }) => {
    const seat = p?.payload?.seat, id = p?.payload?.id;
    if ((seat === 0 || seat === 1) && typeof id === 'number' && Number.isInteger(id)) emoteSubs.forEach((f) => f(seat, id));
  });
  const fetchInputs = async () => (await onlineCall<{ inputs: NetInput[] }>('inputs', { id: m.id, token })).inputs;
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new OnlineError('realtime', 'Could not open a live connection for this battle.')), 12_000);
    ch.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        up = true; clearTimeout(t); resolve();
        // (re)connected: pull anything recorded while we were not listening
        fetchInputs().then((l) => inputSubs.forEach((f) => f(l))).catch(() => {});
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') up = false;
    });
  });
  return {
    onInputs(cb) { inputSubs.push(cb); },
    async postInput(c) {
      const r = await onlineCall<{ tick: number }>('input', { id: m.id, token, ...c });
      return { tick: r.tick };
    },
    fetchInputs,
    emote(id) { void ch.send({ type: 'broadcast', event: 'e', payload: { seat: m.seat, id } }); },
    onEmote(cb) { emoteSubs.push(cb); },
    close() { void ch.unsubscribe(); client.disconnect(); },
    connected: () => up,
  };
}
