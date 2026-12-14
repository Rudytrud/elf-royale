// Browser side of the launch flow. The server builds an UNSIGNED transaction;
// this module independently checks it before the wallet is ever asked to sign.
import { Keypair, VersionedTransaction } from '@solana/web3.js';
import {
  COMPUTE_BUDGET_PROGRAM_ID, CREATE_V2_ACCOUNT, CREATE_V2_ACCOUNT_COUNT, MAX_COMPUTE_UNIT_LIMIT, MAX_COMPUTE_UNIT_PRICE_MICROLAMPORTS,
  PUMP_PROGRAM_ID, decodeCreateV2Data, hasDefaultCreateFlags,
  type BuildResponse, type LaunchStatusResponse, type PrepareRequest, type PrepareResponse, type RegisterResponse,
} from './launchShared';

export class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

async function api<T>(path: string, init?: RequestInit & { json?: unknown; timeoutMs?: number }): Promise<{ status: number; body: T }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 20_000);
  try {
    const r = await fetch(path, {
      method: init?.json ? 'POST' : 'GET',
      headers: init?.json ? { 'Content-Type': 'application/json' } : undefined,
      body: init?.json ? JSON.stringify(init.json) : undefined,
      signal: ctrl.signal,
    });
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('application/json')) throw new ApiError(r.status, 'offline', 'The launch server is not reachable right now.');
    return { status: r.status, body: (await r.json()) as T };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, (e as Error)?.name === 'AbortError' ? 'timeout' : 'offline', (e as Error)?.name === 'AbortError' ? 'The server took too long to answer.' : 'The launch server is not reachable right now.');
  } finally { clearTimeout(t); }
}

export async function getLaunchStatus(): Promise<LaunchStatusResponse> {
  try {
    const { body } = await api<LaunchStatusResponse>('/api/launch/status', { timeoutMs: 8000 });
    if (typeof body?.enabled !== 'boolean') throw new Error();
    return body;
  } catch {
    return { enabled: false, network: 'devnet', reasons: ['no_rpc'], message: 'Token launches are not open yet. You can still build your character and try it in battle.' };
  }
}

export async function prepareLaunch(req: PrepareRequest): Promise<PrepareResponse> {
  const { body } = await api<PrepareResponse & { error?: string; message?: string }>('/api/launch/prepare', { json: req, timeoutMs: 30_000 });
  if ((body as any).error) throw new ApiError(0, (body as any).error, (body as any).message || 'Could not prepare the launch.');
  return body;
}

export async function buildLaunch(nonce: string, mint: string): Promise<BuildResponse> {
  const { status, body } = await api<BuildResponse & { error?: string; message?: string }>('/api/launch/build', { json: { nonce, mint }, timeoutMs: 30_000 });
  if (status >= 400) throw new ApiError(status, (body as any).error || 'build', (body as any).message || 'Could not build the transaction.');
  return body;
}

export async function submitLaunch(nonce: string, tx: VersionedTransaction): Promise<string> {
  const transaction = bytesToB64(tx.serialize());
  const { status, body } = await api<{ signature?: string; error?: string; message?: string }>('/api/launch/submit', { json: { nonce, transaction }, timeoutMs: 30_000 });
  if (status >= 400 || !body.signature) throw new ApiError(status, body.error || 'submit', body.message || 'The transaction could not be sent.');
  return body.signature;
}

export async function checkRegistration(nonce: string, signature: string): Promise<RegisterResponse> {
  const { body } = await api<RegisterResponse & { error?: string; message?: string }>('/api/launch/register', { json: { nonce, signature }, timeoutMs: 20_000 });
  if ((body as any).error) return { status: 'pending', reason: (body as any).message };
  return body;
}

// ---- Independent client-side check of the server-built transaction ----------
export interface ExpectedLaunch { wallet: string; mint: string; name: string; ticker: string; metadataUri: string }

export function checkBuiltTransaction(tx: VersionedTransaction, e: ExpectedLaunch): string | null {
  const m = tx.message;
  const keys = m.staticAccountKeys.map((k) => k.toBase58());
  if (m.addressTableLookups.length) return 'Unexpected address lookup tables.';
  if (m.header.numRequiredSignatures !== 2) return 'Unexpected signer count.';
  if (keys[0] !== e.wallet) return 'The fee payer is not your wallet.';
  // The only other signer must be the coin-address key this browser generated.
  if (keys[1] !== e.mint) return 'Coin address does not match the second signer.';
  let creates = 0; let cuLimit = 0; let cuPrice = 0;
  for (const ix of m.compiledInstructions) {
    const pid = keys[ix.programIdIndex];
    if (pid === COMPUTE_BUDGET_PROGRAM_ID) {
      // Only SetComputeUnitLimit (2, u32) and SetComputeUnitPrice (3, u64), once each and within bounds:
      // a hostile server could otherwise charge an unbounded priority fee to the wallet.
      const d = ix.data; const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
      if (ix.accountKeyIndexes.length) return 'Unexpected compute budget accounts.';
      if (d[0] === 2 && d.length === 5) { if (cuLimit++ || dv.getUint32(1, true) > MAX_COMPUTE_UNIT_LIMIT) return 'Compute limit is out of range.'; continue; }
      if (d[0] === 3 && d.length === 9) { if (cuPrice++ || dv.getBigUint64(1, true) > MAX_COMPUTE_UNIT_PRICE_MICROLAMPORTS) return 'Priority fee is out of range.'; continue; }
      return 'Unexpected compute budget instruction.';
    }
    if (pid !== PUMP_PROGRAM_ID) return `Unexpected program ${pid.slice(0, 6)}… in the transaction.`;
    const args = decodeCreateV2Data(ix.data);
    if (!args) return 'Unexpected pump.fun instruction (only coin creation is allowed).';
    creates++;
    if (!args.exact || !hasDefaultCreateFlags(args)) return 'Unexpected coin options (mayhem, cashback, fee or reward settings).';
    if (ix.accountKeyIndexes.length !== CREATE_V2_ACCOUNT_COUNT) return 'Unexpected accounts in the coin creation.';
    if (keys[ix.accountKeyIndexes[CREATE_V2_ACCOUNT.mint]] !== e.mint) return 'Coin address does not match.';
    if (keys[ix.accountKeyIndexes[CREATE_V2_ACCOUNT.user]] !== e.wallet || args.creator !== e.wallet) return 'Creator is not your wallet.';
    if (args.uri !== e.metadataUri || args.name !== e.name || args.symbol !== e.ticker) return 'Token details do not match what you entered.';
  }
  if (creates !== 1) return 'Transaction must create exactly one coin.';
  return null;
}

export function newMintKeypair() { return Keypair.generate(); }
export function decodeTx(b64: string) { return VersionedTransaction.deserialize(b64ToBytes(b64)); }

function bytesToB64(b: Uint8Array) { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
function b64ToBytes(s: string) { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

// ---- Interrupted-session resume ---------------------------------------------
// Stores only public data (nonce, mint address, signature). The throwaway mint
// key never leaves memory: if a session dies before signing, a new mint is used.
const PENDING = 'elfroyale.pendingLaunch';
export interface PendingLaunch { nonce: string; mint?: string; signature?: string; name: string; ticker: string; createdAt: number }
export function savePending(p: PendingLaunch) { try { localStorage.setItem(PENDING, JSON.stringify(p)); } catch { /* ignore */ } }
export function loadPending(): PendingLaunch | null {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING) || 'null');
    if (!p || typeof p.nonce !== 'string' || Date.now() - p.createdAt > 24 * 3600_000) return null;
    return p;
  } catch { return null; }
}
export function clearPending() { try { localStorage.removeItem(PENDING); } catch { /* ignore */ } }

export const lamportsToSol = (l: number) => (l / 1e9).toLocaleString(undefined, { maximumFractionDigits: 6 });
