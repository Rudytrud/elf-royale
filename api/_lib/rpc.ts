// Minimal Solana JSON-RPC client (standard methods only). Server-side so a
// keyed RPC URL (SOLANA_RPC_URL) never reaches the browser.
import type { RpcTxResult } from './verify.js';

export type Commitment = 'confirmed' | 'finalized';
export interface Rpc {
  getTransaction(sig: string, commitment: Commitment): Promise<RpcTxResult | null>;
  getAccountInfo(addr: string): Promise<{ data: Uint8Array; owner: string; lamports: number } | null>;
  getLatestBlockhash(): Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  simulate(txBase64: string, account: string): Promise<{ err: unknown; logs: string[]; postLamports: number | null; unitsConsumed?: number }>;
  getBalance(addr: string): Promise<number>;
  getFeeForMessage(msgBase64: string): Promise<number | null>;
  sendRaw(txBase64: string): Promise<string>;
}

export class JsonRpc implements Rpc {
  constructor(private url: string) {}
  private async call<T>(method: string, params: unknown[]): Promise<T> {
    const r = await fetch(this.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000) });
    // 4xx = the node refused the request outright (never forwarded); 5xx/timeouts are ambiguous.
    if (!r.ok) throw Object.assign(new Error(`rpc ${method} http ${r.status}`), { httpStatus: r.status });
    const j = await r.json();
    if (j.error) throw Object.assign(new Error(`rpc ${method}: ${j.error.message}`), { rpcError: j.error });
    return j.result as T;
  }
  getTransaction(sig: string, commitment: Commitment) {
    return this.call<RpcTxResult | null>('getTransaction', [sig, { encoding: 'base64', commitment, maxSupportedTransactionVersion: 0 }]);
  }
  async getAccountInfo(addr: string) {
    const v = (await this.call<{ value: { data: [string, string]; owner: string; lamports: number } | null }>('getAccountInfo', [addr, { encoding: 'base64', commitment: 'confirmed' }])).value;
    return v ? { data: new Uint8Array(Buffer.from(v.data[0], 'base64')), owner: v.owner, lamports: v.lamports } : null;
  }
  async getLatestBlockhash() { return (await this.call<{ value: { blockhash: string; lastValidBlockHeight: number } }>('getLatestBlockhash', [{ commitment: 'confirmed' }])).value; }
  async getBalance(addr: string) { return (await this.call<{ value: number }>('getBalance', [addr, { commitment: 'confirmed' }])).value; }
  async getFeeForMessage(msg: string) { return (await this.call<{ value: number | null }>('getFeeForMessage', [msg, { commitment: 'confirmed' }])).value; }
  async simulate(tx: string, account: string) {
    const v = (await this.call<{ value: { err: unknown; logs: string[] | null; accounts: ({ lamports: number } | null)[] | null; unitsConsumed?: number } }>('simulateTransaction', [tx, {
      encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: [account] },
    }])).value;
    return { err: v.err, logs: v.logs ?? [], postLamports: v.accounts?.[0]?.lamports ?? null, unitsConsumed: v.unitsConsumed };
  }
  sendRaw(tx: string) { return this.call<string>('sendTransaction', [tx, { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 }]); }
}

let cached: { url: string; rpc: JsonRpc } | null = null;
export function getRpc(url: string | null): Rpc | null {
  if (!url) return null;
  if (cached?.url !== url) cached = { url, rpc: new JsonRpc(url) };
  return cached.rpc;
}
