// Shared, dependency-light launchpad logic used by the browser (src/**) AND the
// Vercel functions (api/**) AND unit tests. No DOM, no Node-only APIs.
//
// Facts here are sourced in docs/LAUNCHPAD_RESEARCH.md. Anything marked
// UNVERIFIED there is gated behind LAUNCH_ENABLED on the server.
import { PublicKey } from '@solana/web3.js';
import type { CharacterConfig, BaseModelId } from '../game/characterConfig.js';
import { CLASS_STATS, type CombatClass } from '../sim/config.js';

// ---- Pump program facts (from @pump-fun/pump-sdk@4.3.1 IDL + pump-public-docs) ----
export const PUMP_PROGRAM_ID = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
export const COMPUTE_BUDGET_PROGRAM_ID = 'ComputeBudget111111111111111111111111111111';
/** Anchor discriminator of `create_v2` (sha256("global:create_v2")[0..8]) as shipped in the SDK IDL. */
export const CREATE_V2_DISCRIMINATOR = [214, 144, 76, 236, 95, 139, 49, 180] as const;
/** create_v2 account order (IDL): 0 mint (signer), 2 bonding_curve, 5 user (signer, payer). */
export const CREATE_V2_ACCOUNT = { mint: 0, bondingCurve: 2, user: 5 } as const;
/** Bonding curve account: 8-byte discriminator then u64 x5, bool complete, pubkey creator. */
export const BONDING_CURVE_DISCRIMINATOR = [23, 183, 248, 55, 96, 216, 172, 96] as const;
/** Initial real token reserves per pump PUMP_PROGRAM_README (793,100,000 tokens @ 6 decimals). */
export const INITIAL_REAL_TOKEN_RESERVES = 793_100_000_000_000n;
export const TOKEN_DECIMALS = 6;
export const LAMPORTS_PER_SOL = 1_000_000_000;

// ---- Input rules --------------------------------------------------------------
export const LIMITS = { name: 32, ticker: 10, tickerMin: 2, description: 280, url: 200, charName: 24 } as const;
export const BASE_MODELS: BaseModelId[] = ['elf', 'gingerbread', 'nutcracker', 'frost_golem', 'reindeer_rider', 'santa', 'toy_cannon', 'grump', 'polar_bear', 'snowman'];
export const COMBAT_CLASSES = Object.keys(CLASS_STATS) as CombatClass[];
const PART_ID = /^[a-z0-9_]{1,32}$/;
const HEX = /^#[0-9a-f]{6}$/;

export interface TokenForm {
  name: string;
  ticker: string;
  description: string;
  website?: string;
  x?: string;
  telegram?: string;
}

export interface FieldErrors { [field: string]: string }

/** Remove control chars / zero-width / bidi overrides, collapse whitespace, trim, NFC. */
export function cleanText(s: unknown, max: number): string {
  if (typeof s !== 'string') return '';
  const cleaned = s
    .normalize('NFC')
    // C0/C1 controls, soft hyphen, CGJ, Arabic letter mark, Hangul fillers, Khmer/Mongolian invisibles,
    // zero-width chars, bidi embeddings/overrides/isolates, word joiners, BOM, halfwidth filler, tag chars.
    .replace(/[\u0000-\u001f\u007f-\u009f­͏؜ᅟᅠ឴឵᠎​-‏‪-‮⁠-⁩ㅤ﻿ﾠ\u{e0000}-\u{e007f}]/gu, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Cap by code points, never splitting a surrogate pair (a lone surrogate breaks jsonb and the on-chain UTF-8 name).
  return Array.from(cleaned).slice(0, max).join('').trim();
}

export function cleanTicker(s: unknown): string {
  return typeof s === 'string' ? s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LIMITS.ticker) : '';
}

/** https URL only (no credentials, no javascript:/data:). Returns '' for empty, null for invalid. */
export function cleanUrl(s: unknown): string | null {
  if (s == null || s === '') return '';
  if (typeof s !== 'string') return null;
  const t = s.trim();
  if (!t) return '';
  if (t.length > LIMITS.url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch { return null; }
}

/** Accept "@handle", "handle", or an x.com / twitter.com URL. Returns canonical https://x.com/handle. */
export function cleanX(s: unknown): string | null {
  if (s == null || s === '') return '';
  if (typeof s !== 'string') return null;
  const t = s.trim();
  if (!t) return '';
  const m = t.match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})\/?$/i) || t.match(/^@?([A-Za-z0-9_]{1,15})$/);
  return m ? `https://x.com/${m[1]}` : null;
}

/** Accept "@group", "group", or t.me URL. Returns canonical https://t.me/group. */
export function cleanTelegram(s: unknown): string | null {
  if (s == null || s === '') return '';
  if (typeof s !== 'string') return null;
  const t = s.trim();
  if (!t) return '';
  const m = t.match(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/([A-Za-z0-9_+]{3,64})\/?$/i) || t.match(/^@?([A-Za-z0-9_]{5,32})$/);
  return m ? `https://t.me/${m[1]}` : null;
}

export function sanitizeToken(input: Partial<TokenForm> | undefined): { token: TokenForm; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const name = cleanText(input?.name, LIMITS.name);
  const ticker = cleanTicker(input?.ticker);
  const description = cleanText(input?.description, LIMITS.description);
  const website = cleanUrl(input?.website);
  const x = cleanX(input?.x);
  const telegram = cleanTelegram(input?.telegram);
  if (name.length < 2) errors.name = 'Name needs at least 2 characters.';
  if (ticker.length < LIMITS.tickerMin) errors.ticker = `Ticker needs ${LIMITS.tickerMin}–${LIMITS.ticker} letters or numbers.`;
  if (description.length < 1) errors.description = 'Add a short description for the coin.';
  if (website === null) errors.website = 'Use a full https:// link.';
  if (x === null) errors.x = 'Use an X handle like @merrymayhem or an x.com link.';
  if (telegram === null) errors.telegram = 'Use a Telegram handle or a t.me link.';
  return { token: { name, ticker, description, website: website || undefined, x: x || undefined, telegram: telegram || undefined }, errors };
}

export type PartsValidator = (c: CharacterConfig) => string | null;
let partsValidator: PartsValidator | null = null;
/** The parts registry (src/assets/parts.ts) registers its compatibility rules here when loaded. */
export function setPartsValidator(v: PartsValidator | null) { partsValidator = v; }

export function validateConfig(raw: unknown): { config?: CharacterConfig; error?: string } {
  const o = raw as any;
  if (!o || typeof o !== 'object' || o.schema !== 1 || !o.look || typeof o.look !== 'object') return { error: 'Character config is missing or malformed.' };
  const name = cleanText(o.name, LIMITS.charName);
  if (name.length < 2) return { error: 'Character name needs at least 2 characters.' };
  if (!COMBAT_CLASSES.includes(o.combatClass)) return { error: 'Unknown combat class.' };
  const l = o.look;
  if (!BASE_MODELS.includes(l.base)) return { error: 'Unknown base model.' };
  for (const k of ['outfit', 'armor', 'weapon', 'accessory'] as const) if (typeof l[k] !== 'string' || !PART_ID.test(l[k])) return { error: `Invalid ${k}.` };
  const color = typeof l.outfitColor === 'string' ? l.outfitColor.toLowerCase() : '';
  if (!HEX.test(color)) return { error: 'Invalid outfit colour.' };
  const config: CharacterConfig = {
    schema: 1, id: typeof o.id === 'string' && /^[a-z0-9:_-]{1,80}$/i.test(o.id) ? o.id : 'draft', name, combatClass: o.combatClass,
    look: { base: l.base, outfit: l.outfit, outfitColor: color, armor: l.armor, weapon: l.weapon, accessory: l.accessory },
  };
  const partsErr = partsValidator?.(config);
  if (partsErr) return { error: partsErr };
  return { config };
}

export function isPubkey(s: unknown): s is string {
  if (typeof s !== 'string' || s.length < 32 || s.length > 44 || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(s)) return false;
  try { return new PublicKey(s).toBase58() === s; } catch { return false; }
}

export function isSignature(s: unknown): s is string {
  return typeof s === 'string' && s.length >= 64 && s.length <= 90 && /^[1-9A-HJ-NP-Za-km-z]+$/.test(s);
}

// ---- Borsh decoding of create_v2 args ------------------------------------------
export interface CreateV2Args {
  name: string; symbol: string; uri: string; creator: string;
  /** Trailing args (IDL): is_mayhem_mode bool, is_cashback_enabled OptionBool, creator_fee_bps OptionU64, is_holder_reward OptionBool. */
  mayhemMode: boolean; cashback: boolean; creatorFeeBps: bigint; holderReward: boolean;
  /** True when the data is exactly the full create_v2 layout (no missing or extra bytes). */
  exact: boolean;
}

export function decodeCreateV2Data(data: Uint8Array): CreateV2Args | null {
  if (data.length < 8 + 12 + 32) return null;
  for (let i = 0; i < 8; i++) if (data[i] !== CREATE_V2_DISCRIMINATOR[i]) return null;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 8;
  const dec = new TextDecoder();
  const str = (): string | null => {
    if (o + 4 > data.length) return null;
    const n = dv.getUint32(o, true); o += 4;
    if (n > 512 || o + n > data.length) return null;
    const s = dec.decode(data.subarray(o, o + n)); o += n; return s;
  };
  const name = str(); const symbol = str(); const uri = str();
  if (name == null || symbol == null || uri == null || o + 32 > data.length) return null;
  const creator = new PublicKey(data.subarray(o, o + 32)).toBase58();
  o += 32;
  // Missing trailing args decode as the program defaults (false / 0); any non-zero bool byte counts as true.
  const rest = data.length - o;
  const mayhemMode = rest >= 1 && data[o] !== 0;
  const cashback = rest >= 2 && data[o + 1] !== 0;
  const creatorFeeBps = rest >= 10 ? dv.getBigUint64(o + 2, true) : 0n;
  const holderReward = rest >= 11 && data[o + 10] !== 0;
  return { name, symbol, uri, creator, mayhemMode, cashback, creatorFeeBps, holderReward, exact: rest === 11 };
}

/** Only plain SOL-quoted coins with default economics are allowed (no mayhem, cashback, custom fee or holder reward). */
export function hasDefaultCreateFlags(a: CreateV2Args): boolean {
  return !a.mayhemMode && !a.cashback && a.creatorFeeBps === 0n && !a.holderReward;
}

/** Exact account count of a SOL-quoted create_v2 (IDL: 16 accounts, no remaining/quote accounts). */
export const CREATE_V2_ACCOUNT_COUNT = 16;
/** Upper bounds the browser accepts for server-built ComputeBudget instructions. */
export const MAX_COMPUTE_UNIT_LIMIT = 1_400_000;
export const MAX_COMPUTE_UNIT_PRICE_MICROLAMPORTS = 5_000_000n;

// ---- Bonding curve ------------------------------------------------------------
export interface CurveState {
  virtualTokenReserves: bigint; virtualSolReserves: bigint; realTokenReserves: bigint; realSolReserves: bigint;
  tokenTotalSupply: bigint; complete: boolean; creator: string;
}

export function decodeBondingCurve(data: Uint8Array): CurveState | null {
  if (data.length < 81) return null;
  for (let i = 0; i < 8; i++) if (data[i] !== BONDING_CURVE_DISCRIMINATOR[i]) return null;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u = (o: number) => dv.getBigUint64(o, true);
  return {
    virtualTokenReserves: u(8), virtualSolReserves: u(16), realTokenReserves: u(24), realSolReserves: u(32), tokenTotalSupply: u(40),
    complete: data[48] === 1, creator: new PublicKey(data.subarray(49, 81)).toBase58(),
  };
}

/** % of the curve's sellable supply already bought. Completed curve = 100. */
export function bondingProgressPct(c: CurveState, initialReal = INITIAL_REAL_TOKEN_RESERVES): number {
  if (c.complete) return 100;
  if (initialReal <= 0n) return 0;
  const sold = initialReal - c.realTokenReserves;
  const pct = Number((sold * 10000n) / initialReal) / 100;
  return Math.max(0, Math.min(100, pct));
}

/** Spot price in SOL per whole token, from virtual reserves. */
export function curvePriceSol(c: CurveState): number | null {
  if (c.virtualTokenReserves === 0n) return null;
  return (Number(c.virtualSolReserves) / LAMPORTS_PER_SOL) / (Number(c.virtualTokenReserves) / 10 ** TOKEN_DECIMALS);
}

/** Market cap in SOL: virtualSol * supply / virtualToken (same formula as the SDK's bondingCurveMarketCap). */
export function curveMarketCapSol(c: CurveState): number | null {
  if (c.virtualTokenReserves === 0n) return null;
  return Number((c.virtualSolReserves * c.tokenTotalSupply) / c.virtualTokenReserves) / LAMPORTS_PER_SOL;
}

// ---- API contracts --------------------------------------------------------------
export type LaunchBlockedReason = 'launch_disabled' | 'no_database' | 'no_rpc' | 'no_storage';
export interface LaunchStatusResponse { enabled: boolean; network: string; reasons: LaunchBlockedReason[]; message: string }

export interface PrepareRequest { wallet: string; config: CharacterConfig; token: TokenForm; portrait: string /* data:image/png;base64 */ }
export type PrepareResponse =
  | { status: 'ready'; nonce: string; metadataUri: string; portraitUrl: string; expiresAt: string; token: TokenForm; config: CharacterConfig }
  | { status: 'blocked'; reasons: LaunchBlockedReason[]; message: string }
  | { status: 'invalid'; errors: FieldErrors };

export interface FeeLine { label: string; lamports: number; note?: string }
export interface BuildResponse {
  status: 'ready' | 'simulation_failed';
  transaction: string; // base64, unsigned
  mint: string;
  fees: FeeLine[];
  totalLamports: number;
  feesAreEstimate: boolean;
  lastValidBlockHeight: number;
  simulationError?: string;
}

export type RegisterStatus = 'pending' | 'confirmed' | 'registered' | 'failed' | 'not_found';
export interface RegisterResponse { status: RegisterStatus; reason?: string; characterId?: string; mint?: string; signature?: string }

export type MarketResponse =
  | { status: 'ok'; source: string[]; price: number | null; priceSol: number | null; change24h: number | null; mc: number | null; mcSol: number | null; vol24h: number | null; liquidity: number | null; bondingPct: number | null; bonded: boolean | null; pairUrl?: string; candles: null; updatedAt: string }
  | { status: 'unavailable'; reason: string };

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** Base58 encode (for transaction signatures). */
export function base58Encode(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b === 0) out = '1' + out; else break; }
  return out;
}
