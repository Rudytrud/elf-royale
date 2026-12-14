// Idempotent launch registration: confirmed -> structurally verified -> pending
// row; finalized -> verified (visible in /api/roster via RLS + status filter).
import type { RegisterResponse } from '../../src/solana/launchShared.js';
import { DuplicateError, type Store, type CharacterRow } from './store.js';
import type { Rpc } from './rpc.js';
import { verifyLaunchTx } from './verify.js';

export const NOT_FOUND_GRACE_MS = 120_000; // blockhash lifetime is ~60–90 s

export async function registerLaunch(deps: { store: Store; rpc: Rpc; now?: () => number }, nonce: string, signature: string): Promise<{ http: number; body: RegisterResponse }> {
  const now = deps.now ?? Date.now;
  const intent = await deps.store.getIntent(nonce);
  if (!intent) return { http: 404, body: { status: 'failed', reason: 'This launch was not found. Start again from the creator.' } };

  // Already registered with this signature? Idempotent success.
  const existing = await deps.store.getCharacterBySignature(signature);
  if (existing && existing.mint !== intent.mint) return { http: 409, body: { status: 'failed', reason: 'This transaction is already registered to another launch.' } };
  if (existing?.status === 'verified') return { http: 200, body: { status: 'registered', characterId: existing.config.id, mint: existing.mint, signature } };

  if (intent.signature && intent.signature !== signature) return { http: 409, body: { status: 'failed', reason: 'A different transaction was already submitted for this launch.' } };
  if (intent.status === 'failed') return { http: 200, body: { status: 'failed', reason: intent.fail_reason || 'This launch failed.' } };
  // The signature is only bound to the intent after it verifies on-chain (or via /submit,
  // which checks the signed transaction first) so a guessed nonce cannot be squatted.

  const confirmed = await deps.rpc.getTransaction(signature, 'confirmed');
  if (!confirmed) {
    const since = intent.submitted_at ? now() - Date.parse(intent.submitted_at) : 0;
    if (since > NOT_FOUND_GRACE_MS) return { http: 200, body: { status: 'not_found', reason: 'The network has no record of this transaction. It most likely expired before landing — nothing was charged except possibly the network fee. You can try the launch again.' } };
    return { http: 202, body: { status: 'pending', signature } };
  }

  const v = verifyLaunchTx(confirmed, intent, signature);
  if (!v.ok) {
    // Only a tx bound to this intent (same mint) can fail the intent; an unrelated signature cannot.
    if (v.failed && intent.signature === signature) await deps.store.updateIntent(nonce, { status: 'failed', fail_reason: v.reason });
    return { http: v.failed ? 422 : 202, body: { status: v.failed ? 'failed' : 'pending', reason: v.reason, signature } };
  }
  if (!intent.signature) await deps.store.updateIntent(nonce, { signature, status: 'submitted', submitted_at: intent.submitted_at ?? new Date(now()).toISOString() });

  const row: CharacterRow = {
    mint: v.mint, creator_wallet: intent.wallet, name: intent.token.name, ticker: intent.token.ticker,
    description: intent.token.description || null, website: intent.token.website || null, x: intent.token.x || null, telegram: intent.token.telegram || null,
    combat_class: intent.config.combatClass, config: { ...intent.config, id: `tok:${v.mint}` },
    portrait_url: intent.portrait_url, metadata_uri: intent.metadata_uri, signature, status: 'pending',
  };
  let stored: CharacterRow;
  try { stored = (await deps.store.insertCharacterIfAbsent(row)).row; } catch (e) {
    if (e instanceof DuplicateError) return { http: 409, body: { status: 'failed', reason: 'This coin is already registered as a character.' } };
    throw e;
  }

  const fin = await deps.rpc.getTransaction(signature, 'finalized');
  if (!fin) return { http: 202, body: { status: 'confirmed', mint: v.mint, signature } };
  await deps.store.markCharacterVerified(signature, new Date(now()).toISOString());
  await deps.store.updateIntent(nonce, { status: 'registered' });
  return { http: 200, body: { status: 'registered', characterId: stored.config.id, mint: v.mint, signature } };
}
