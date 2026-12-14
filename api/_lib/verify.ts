// Pure verification of a confirmed launch transaction against its intent.
// Input is the RPC `getTransaction` result fetched with encoding "base64".
import { VersionedTransaction, PublicKey } from '@solana/web3.js';
import { PUMP_PROGRAM_ID, CREATE_V2_ACCOUNT, base58Encode, decodeCreateV2Data, hasDefaultCreateFlags, type CreateV2Args } from '../../src/solana/launchShared.js';
import type { LaunchIntent } from './store.js';

export interface RpcTxResult {
  transaction: [string, 'base64'] | string[];
  meta: { err: unknown; loadedAddresses?: { writable: string[]; readonly: string[] } } | null;
  slot?: number;
  blockTime?: number | null;
}

export type VerifyResult =
  | { ok: true; mint: string; creator: string; args: CreateV2Args }
  | { ok: false; failed: boolean; reason: string };

export function verifyLaunchTx(r: RpcTxResult, intent: Pick<LaunchIntent, 'wallet' | 'mint' | 'metadata_uri' | 'token'>, signature: string): VerifyResult {
  if (!r.meta) return { ok: false, failed: false, reason: 'Transaction metadata not available yet.' };
  if (r.meta.err) return { ok: false, failed: true, reason: 'The transaction failed on-chain, so no coin was created.' };
  let tx: VersionedTransaction;
  try { tx = VersionedTransaction.deserialize(Buffer.from(String(r.transaction[0]), 'base64')); } catch { return { ok: false, failed: true, reason: 'Transaction could not be decoded.' }; }
  if (!tx.signatures[0] || base58Encode(tx.signatures[0]) !== signature) return { ok: false, failed: true, reason: 'Signature does not match the transaction.' };
  return checkLaunchMessage(tx, intent, [...(r.meta.loadedAddresses?.writable ?? []), ...(r.meta.loadedAddresses?.readonly ?? [])]);
}

/** Structural check of a (signed or unsigned) launch transaction against its intent. Used before relaying and after confirmation. */
export function checkLaunchMessage(tx: VersionedTransaction, intent: Pick<LaunchIntent, 'wallet' | 'mint' | 'metadata_uri' | 'token'>, loaded: string[] = []): VerifyResult {
  const msg = tx.message;
  const keys = [...msg.staticAccountKeys.map((k) => k.toBase58()), ...loaded];
  const nSigners = msg.header.numRequiredSignatures;
  const creates = msg.compiledInstructions.filter((ix) => keys[ix.programIdIndex] === PUMP_PROGRAM_ID && decodeCreateV2Data(ix.data) !== null);
  if (creates.length !== 1) return { ok: false, failed: true, reason: 'Transaction does not contain exactly one pump.fun create_v2 instruction.' };
  const ix = creates[0];
  const args = decodeCreateV2Data(ix.data)!;
  const mint = keys[ix.accountKeyIndexes[CREATE_V2_ACCOUNT.mint]];
  const user = keys[ix.accountKeyIndexes[CREATE_V2_ACCOUNT.user]];
  const userIdx = msg.staticAccountKeys.findIndex((k) => k.toBase58() === intent.wallet);
  if (!intent.mint || mint !== intent.mint) return { ok: false, failed: true, reason: 'Mint does not match the prepared launch.' };
  if (user !== intent.wallet || userIdx < 0 || userIdx >= nSigners) return { ok: false, failed: true, reason: 'Transaction was not signed by the launching wallet.' };
  if (args.creator !== intent.wallet) return { ok: false, failed: true, reason: 'Coin creator is not the launching wallet.' };
  if (args.uri !== intent.metadata_uri) return { ok: false, failed: true, reason: 'Metadata does not match the prepared launch.' };
  if (args.symbol !== intent.token.ticker || args.name !== intent.token.name) return { ok: false, failed: true, reason: 'Token name or ticker does not match the prepared launch.' };
  if (!hasDefaultCreateFlags(args)) return { ok: false, failed: true, reason: 'Coin options do not match the prepared launch.' };
  try { new PublicKey(mint); } catch { return { ok: false, failed: true, reason: 'Invalid mint.' }; }
  return { ok: true, mint, creator: args.creator, args };
}
