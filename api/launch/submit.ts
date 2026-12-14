import { route, send, HttpError } from '../_lib/http.js';
import { BUCKETS } from '../_lib/rateLimit.js';
import { launchStatus } from '../_lib/env.js';
import { getStore } from '../_lib/store.js';
import { getRpc } from '../_lib/rpc.js';
import { submitLaunchTx } from '../_lib/submit.js';

// POST /api/launch/submit {nonce, transaction(base64, fully signed)}
// Relays a wallet-signed transaction through the server RPC (keeps the RPC key private).
// Refuses anything that is not exactly the prepared launch (see api/_lib/submit.ts).
export default route({ methods: ['POST'], bucket: BUCKETS.launch, maxBody: 8_000 }, async ({ res, env, body }) => {
  const st = launchStatus(env);
  if (!st.enabled) return send(res, 503, { status: 'blocked', reasons: st.reasons, message: st.message });
  const store = getStore(env)!; const rpc = getRpc(env.rpcUrl)!;
  if (typeof body.nonce !== 'string' || body.nonce.length > 64 || typeof body.transaction !== 'string' || body.transaction.length > 3000) throw new HttpError(400, 'bad_request', 'Missing transaction.');
  const r = await submitLaunchTx({ store, rpc }, body.nonce, body.transaction);
  send(res, r.http, r.body);
});
