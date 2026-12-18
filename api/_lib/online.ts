// Online battles: matchmaking, input log and server-verified results.
// The database (Supabase) is reached only through the mm_* functions, which check MM_DB_SECRET.
// Results are never taken from a client: the server re-simulates the input log (src/net/replay.ts).
import { createHash, randomBytes, verify as edVerify, createPublicKey, randomInt } from 'node:crypto';
import { STARTERS } from '../../src/game/starters.js';
import type { RosterEntry } from '../../src/game/characterConfig.js';
import { CLASS_STATS, MATCH } from '../../src/sim/config.js';
import { NET_VERSION, replay, validInputShape, rankedProofMessage, type NetInput } from '../../src/net/replay.js';
import { HttpError } from './http.js';
import type { ServerEnv } from './env.js';

export interface MatchRow {
  id: string; mode: 'invite' | 'quick'; code: string | null; status: string; seed: number; channel_key: string; balance_version: string;
  created_at: string; started_at: string | null; finished_at: string | null; now: string;
  p0_token_hash: string; p0_name: string; p0_deck: string[]; p0_wallet: string | null; p0_seen: string; p0_report: Report | null;
  p1_token_hash: string | null; p1_name: string | null; p1_deck: string[] | null; p1_wallet: string | null; p1_seen: string | null; p1_report: Report | null;
  result: any; ranked: boolean;
}
export interface Report { hash: string; tick: number; at: string }

export interface Db { rpc<T = any>(fn: string, args: Record<string, unknown>): Promise<T> }

export function supabaseDb(env: ServerEnv): Db | null {
  if (!env.supabaseUrl || !env.anonKey || !env.mmSecret) return null;
  const url = env.supabaseUrl, key = env.anonKey, secret = env.mmSecret;
  return {
    async rpc(fn, args) {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_secret: secret, ...args }),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) throw new Error(`db ${fn} ${r.status}: ${(await r.text()).slice(0, 160)}`);
      const t = await r.text();
      return (t ? JSON.parse(t) : null) as any;
    },
  };
}

// ---------------------------------------------------------------- validation
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(24).toString('base64url');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

export function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? v.normalize('NFKC').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) : '';
  return s.length >= 2 ? s : `Elf${randomInt(1000, 9999)}`;
}

const STARTER_IDS = new Map(STARTERS.map((e) => [e.config.id, e] as const));

/** 8 unique ids: built-in starters or verified launched characters (tok:<mint>). Device-only custom drafts are refused. */
export async function resolveDeck(v: unknown, lookupToken: (mint: string) => Promise<RosterEntry | null>): Promise<{ ids: string[]; entries: RosterEntry[] }> {
  if (!Array.isArray(v) || v.length !== MATCH.deckSize) throw new HttpError(400, 'deck', `A deck needs exactly ${MATCH.deckSize} characters.`);
  const ids = v.map((x) => (typeof x === 'string' ? x.slice(0, 60) : ''));
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'deck', 'Each character can only be in your deck once.');
  const entries: RosterEntry[] = [];
  for (const id of ids) {
    const starter = STARTER_IDS.get(id);
    if (starter) { entries.push(starter); continue; }
    if (id.startsWith('tok:')) {
      const e = await lookupToken(id.slice(4));
      if (e && CLASS_STATS[e.config.combatClass]) { entries.push(e); continue; }
    }
    if (id.startsWith('custom:')) throw new HttpError(400, 'deck', 'Characters you have not launched yet can only be used against the AI. Swap them out to play online.');
    throw new HttpError(400, 'deck', 'Your deck has a character this server does not know. Rebuild your deck and try again.');
  }
  return { ids, entries };
}

/** Optional wallet proof for ranked play: an ed25519 signature over a short, human-readable message (no transaction). */
export const walletMessage = rankedProofMessage;

export function verifyWallet(w: any, site: string, nowMs = Date.now()): string | null {
  if (!w) return null;
  const { address, ts, sig } = w as { address?: unknown; ts?: unknown; sig?: unknown };
  if (typeof address !== 'string' || typeof sig !== 'string' || typeof ts !== 'number') throw new HttpError(400, 'wallet', 'Wallet proof is incomplete.');
  if (Math.abs(nowMs - ts) > 10 * 60_000) throw new HttpError(400, 'wallet', 'Wallet proof expired. Sign again.');
  const pk = base58Decode(address);
  if (!pk || pk.length !== 32) throw new HttpError(400, 'wallet', 'Invalid wallet address.');
  const der = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pk)]);
  const key = createPublicKey({ key: der, format: 'der', type: 'spki' });
  const sigBuf = Buffer.from(sig, 'base64');
  if (sigBuf.length !== 64) throw new HttpError(400, 'wallet', 'Invalid wallet signature.');
  if (!edVerify(null, Buffer.from(walletMessage(address, ts, site)), key, sigBuf)) throw new HttpError(400, 'wallet', 'Wallet signature did not match.');
  return address;
}

// Solana addresses are base58; decoded here to avoid loading @solana/web3.js in this function.
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function base58Decode(s: string): Uint8Array | null {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return null;
  let n = 0n;
  for (const ch of s) n = n * 58n + BigInt(B58.indexOf(ch));
  const bytes: number[] = [];
  while (n > 0n) { bytes.unshift(Number(n & 255n)); n >>= 8n; }
  for (const ch of s) { if (ch === '1') bytes.unshift(0); else break; }
  return Uint8Array.from(bytes);
}

export function seatOf(m: MatchRow, token: unknown): 0 | 1 {
  if (typeof token !== 'string' || token.length > 64) throw new HttpError(401, 'token', 'Missing match pass.');
  const h = sha256(token);
  if (h === m.p0_token_hash) return 0;
  if (m.p1_token_hash && h === m.p1_token_hash) return 1;
  throw new HttpError(403, 'token', 'You are not a player in this match.');
}

export function isUuid(v: unknown): v is string { return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v); }

/** What a player may see: no token hashes, and the realtime channel only once they are in the match. */
export function publicView(m: MatchRow, seat: 0 | 1) {
  return {
    id: m.id, mode: m.mode, code: seat === 0 ? m.code : null, status: m.status, seat, seed: m.status === 'waiting' ? null : m.seed,
    channel: m.status === 'waiting' ? null : `mm-${m.id}-${m.channel_key}`,
    names: [m.p0_name, m.p1_name], decks: m.status === 'waiting' ? null : [m.p0_deck, m.p1_deck],
    ranked: !!(m.p0_wallet && m.p1_wallet && m.p0_wallet !== m.p1_wallet),
    wallets: [m.p0_wallet ? short(m.p0_wallet) : null, m.p1_wallet ? short(m.p1_wallet) : null],
    startAt: m.started_at, now: m.now, result: m.result, version: m.balance_version, isRanked: m.ranked,
    /** seconds since the server last heard from the opponent (pings, moves) */
    oppAway: Math.max(0, Math.round((Date.parse(m.now) - Date.parse((seat === 0 ? m.p1_seen : m.p0_seen) || m.created_at)) / 1000)),
  };
}
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;

// ---------------------------------------------------------------- verification
export interface Verdict { status: 'finished' | 'void'; result: any; deployments: Record<string, number>; replayHash: string }

/** Server clock in match ticks (20/s) since the battle started. */
export const elapsedTicks = (m: MatchRow) => (m.started_at ? Math.floor((Date.parse(m.now) - Date.parse(m.started_at)) / 50) : 0);

/**
 * The result is whatever re-simulating the server's own move log gives; players' reports never decide it.
 * Moves are server-timed (each lands SERVER_LEAD ticks after it was received), so once the server clock is
 * SERVER_LEAD ticks past the end of the replayed match, no further move can change it: final.
 * Returns null while the match can still change. Reports that disagree are only recorded (desync diagnostics).
 */
export function judge(m: MatchRow, decks: [RosterEntry[], RosterEntry[]], inputs: NetInput[], lead: number): Verdict | null {
  const log = inputs.filter((c) => validInputShape(c));
  const out = replay(m.seed, decks, log);
  if (out.result.durationTicks > elapsedTicks(m) - lead) return null;
  const replayHash = sha256(JSON.stringify(log.map((c) => [c.seat, c.seq, c.tick, c.h, c.x, c.y])));
  const desync = ([0, 1] as const).filter((seat) => { const r = seat === 0 ? m.p0_report : m.p1_report; return r && r.hash !== out.hash; });
  return { status: 'finished', result: { ...out.result, verifiedHash: out.hash, ...(desync.length ? { desync } : {}) }, deployments: out.deployments, replayHash };
}

/** Forfeit. Leaving within the first 30 s never counts (stops instant-forfeit rating farming). */
export function forfeit(m: MatchRow, loser: 0 | 1, reason: 'forfeit' | 'left'): Verdict {
  const early = elapsedTicks(m) < 30 * 20;
  return { status: early ? 'void' : 'finished', result: { winner: loser === 0 ? 1 : 0, reason, crowns: [0, 0], durationTicks: Math.max(0, elapsedTicks(m)), ...(early ? { void: 'early_forfeit' } : {}) }, deployments: {}, replayHash: 'forfeit' };
}

export { NET_VERSION };
