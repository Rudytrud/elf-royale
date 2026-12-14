// Relay of a wallet-signed launch transaction (POST /api/launch/submit).
// Pure logic with injected store/rpc so it can be unit tested.
import { createPublicKey, verify as edVerify } from 'node:crypto';
import { VersionedTransaction } from '@solana/web3.js';
import { COMPUTE_BUDGET_PROGRAM_ID, PUMP_PROGRAM_ID, base58Encode } from '../../src/solana/launchShared.js';
import { checkLaunchMessage } from './verify.js';
import type { Store } from './store.js';
import type { Rpc } from './rpc.js';

export type SubmitResult = { http: number; body: { status: 'submitted'; signature: string } | { error: string; message: string } };
const fail = (http: number, error: string, message: string): SubmitResult => ({ http, body: { error, message } });

/** Every required signature must be a valid ed25519 signature of the message by its static key. */
export function signaturesValid(tx: VersionedTransaction): boolean {
  const msg = Buffer.from(tx.message.serialize());
  const n = tx.message.header.numRequiredSignatures;
  if (tx.signatures.length !== n) return false;
  for (let i = 0; i < n; i++) {
    const sig = tx.signatures[i];
    if (!sig || sig.every((b) => b === 0)) return false;
    const x = Buffer.from(tx.message.staticAccountKeys[i].toBytes()).toString('base64url');
    try {
      if (!edVerify(null, msg, createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' }), Buffer.from(sig))) return false;
    } catch { return false; }
  }
  return true;
}

/**
 * A send error is "definite" when the node rejected the transaction before forwarding it
 * (JSON-RPC error object, e.g. preflight simulation or signature failure, or an HTTP 4xx).
 * Timeouts, network errors and 5xx are ambiguous: the transaction may still land.
 */
export function isDefiniteSendFailure(e: unknown): boolean {
  const err = e as { rpcError?: unknown; httpStatus?: number };
  return !!err?.rpcError || (typeof err?.httpStatus === 'number' && err.httpStatus >= 400 && err.httpStatus < 500);
}

export async function submitLaunchTx(deps: { store: Store; rpc: Rpc; now?: () => number }, nonce: string, txB64: string): Promise<SubmitResult> {
  const now = deps.now ?? Date.now;
  const intent = await deps.store.getIntent(nonce);
  if (!intent) return fail(404, 'not_found', 'Launch not found.');
  let tx: VersionedTransaction;
  try { tx = VersionedTransaction.deserialize(Buffer.from(txB64, 'base64')); } catch { return fail(400, 'bad_tx', 'Transaction could not be decoded.'); }
  const keys = tx.message.staticAccountKeys.map((k) => k.toBase58());
  if (tx.message.addressTableLookups.length) return fail(400, 'bad_tx', 'Unexpected address lookup tables.');
  if (!tx.message.compiledInstructions.every((ix) => [PUMP_PROGRAM_ID, COMPUTE_BUDGET_PROGRAM_ID].includes(keys[ix.programIdIndex]))) return fail(400, 'bad_tx', 'Transaction contains unexpected instructions.');
  const check = checkLaunchMessage(tx, intent);
  if (!check.ok) return fail(400, 'mismatch', check.reason);
  if (keys[0] !== intent.wallet) return fail(400, 'payer', 'Fee payer must be the launching wallet.');
  // Bind nothing until the signatures are real: a junk signature must not occupy the launch.
  if (!signaturesValid(tx)) return fail(400, 'bad_signature', 'Transaction is not fully and validly signed.');
  const signature = base58Encode(tx.signatures[0]);
  if (intent.signature && intent.signature !== signature) return fail(409, 'already_submitted', 'A different transaction was already submitted for this launch.');
  await deps.store.updateIntent(intent.nonce, { signature, status: 'submitted', submitted_at: intent.submitted_at ?? new Date(now()).toISOString() });
  try { await deps.rpc.sendRaw(txB64); } catch (e: any) {
    const msg = String(e?.message || '');
    // Sending the same signed tx twice is harmless.
    if (/already been processed/i.test(msg)) return { http: 200, body: { status: 'submitted', signature } };
    if (isDefiniteSendFailure(e)) {
      await deps.store.updateIntent(intent.nonce, { signature: null, status: 'built', submitted_at: null });
      return fail(502, 'send_failed', /insufficient|0x1\b/i.test(msg) ? 'Your wallet does not have enough SOL for this launch.' : 'The network refused the transaction. Nothing was created. Try again.');
    }
    // Ambiguous (timeout / 5xx / network): the transaction may still land. Keep it bound to this
    // launch and let the client poll /register, which reports not_found once the blockhash expires.
    console.error('[submit] ambiguous send error', msg.slice(0, 200));
  }
  return { http: 200, body: { status: 'submitted', signature } };
}
