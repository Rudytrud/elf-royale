import { route, send, HttpError } from '../_lib/http.js';
import { BUCKETS } from '../_lib/rateLimit.js';
import { getStore } from '../_lib/store.js';
import { getRpc } from '../_lib/rpc.js';
import { registerLaunch } from '../_lib/register.js';
import { isSignature } from '../../src/solana/launchShared.js';

// POST /api/launch/register {nonce, signature}
// Verifies the on-chain create_v2 (confirmed, then finalized) and registers the
// character idempotently. Safe to poll.
export default route({ methods: ['POST'], bucket: BUCKETS.register }, async ({ res, env, body }) => {
  const store = env.serviceKey ? getStore(env) : null; const rpc = getRpc(env.rpcUrl); // writes need the service role key
  if (!store || !rpc) throw new HttpError(503, 'not_configured', 'Launch backend is not configured.');
  if (typeof body.nonce !== 'string' || body.nonce.length > 64) throw new HttpError(400, 'nonce', 'Missing launch id.');
  if (!isSignature(body.signature)) throw new HttpError(400, 'signature', 'Invalid transaction signature.');
  const r = await registerLaunch({ store, rpc }, body.nonce, body.signature);
  send(res, r.http, r.body);
});
