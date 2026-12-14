import { route, send, HttpError } from '../_lib/http.js';
import { BUCKETS } from '../_lib/rateLimit.js';
import { launchStatus } from '../_lib/env.js';
import { getStore } from '../_lib/store.js';
import { getRpc } from '../_lib/rpc.js';
import { buildCreateTx } from '../_lib/pump.js';
import { isPubkey, type BuildResponse } from '../../src/solana/launchShared.js';

// POST /api/launch/build {nonce, mint}
// The browser generates the throwaway mint keypair and sends only its PUBLIC key.
// Returns an unsigned v0 transaction (ComputeBudget + pump create_v2) for the wallet to review.
export default route({ methods: ['POST'], bucket: BUCKETS.launch }, async ({ res, env, body }) => {
  const st = launchStatus(env);
  if (!st.enabled) return send(res, 503, { status: 'blocked', reasons: st.reasons, message: st.message });
  const store = getStore(env)!; const rpc = getRpc(env.rpcUrl)!;
  if (typeof body.nonce !== 'string' || body.nonce.length > 64) throw new HttpError(400, 'nonce', 'Missing launch id.');
  if (!isPubkey(body.mint)) throw new HttpError(400, 'mint', 'Invalid coin address.');
  const intent = await store.getIntent(body.nonce);
  if (!intent) throw new HttpError(404, 'not_found', 'Launch not found. Start again.');
  if (Date.parse(intent.expires_at) < Date.now()) throw new HttpError(410, 'expired', 'This launch expired. Start again from the token form.');
  if (intent.signature || intent.status === 'submitted' || intent.status === 'registered') throw new HttpError(409, 'already_submitted', 'This launch was already signed. Check its status instead.');
  // Re-building (e.g. a fresh mint after a rejected signature) is allowed until something is submitted.
  if (await store.getCharacterByMint(body.mint)) throw new HttpError(409, 'mint_taken', 'That coin address is already registered.');
  const built = await buildCreateTx(rpc, { wallet: intent.wallet, mint: body.mint, name: intent.token.name, ticker: intent.token.ticker, uri: intent.metadata_uri, computeUnitLimit: env.computeUnitLimit, priorityMicroLamports: env.priorityMicroLamports });
  await store.updateIntent(intent.nonce, { mint: body.mint, status: 'built' });
  send(res, 200, { status: built.simulationError ? 'simulation_failed' : 'ready', mint: body.mint, ...built } satisfies BuildResponse);
});
