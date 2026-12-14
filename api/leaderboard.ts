import { route, send } from './_lib/http.js';
import { BUCKETS } from './_lib/rateLimit.js';
import { getStore } from './_lib/store.js';

export const MIN_WIN_RATE_SAMPLE = 20;

// GET /api/leaderboard -> competitive rankings from server-verified match results only.
// Empty until online multiplayer exists; AI practice results are never included.
export default route({ methods: ['GET'], bucket: BUCKETS.read }, async ({ res, env }) => {
  const store = getStore(env);
  const data = store ? await store.leaderboard() : { players: [], characters: [] };
  send(res, 200, { competitive: true, minWinRateSample: MIN_WIN_RATE_SAMPLE, players: data.players, characters: data.characters, note: 'Rankings appear once server-verified competitive matches exist.' }, 'public, s-maxage=60');
});
