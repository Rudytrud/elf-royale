import { route, send } from './_lib/http.js';
import { BUCKETS } from './_lib/rateLimit.js';
import { getRpc } from './_lib/rpc.js';
import { cachedMarket } from './_lib/market.js';
import { bondingCurveAddress } from './_lib/pump.js';
import { isPubkey } from '../src/solana/launchShared.js';

// GET /api/market?mint=<base58>
export default route({ methods: ['GET'], bucket: BUCKETS.market }, async ({ req, res, env }) => {
  const mint = String(req.query.mint ?? '');
  if (!isPubkey(mint)) return send(res, 400, { status: 'unavailable', reason: 'Invalid coin address.' });
  const rpc = getRpc(env.rpcUrl);
  const data = await cachedMarket(mint, {
    fetchJson: async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { accept: 'application/json' } }); if (!r.ok) throw new Error(`http ${r.status}`); return r.json(); },
    getAccount: rpc ? (a) => rpc.getAccountInfo(a) : null,
    curveAddress: bondingCurveAddress,
  });
  send(res, 200, data, 'public, s-maxage=15, stale-while-revalidate=30');
});
