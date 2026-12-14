import { route, send } from './_lib/http.js';
import { BUCKETS } from './_lib/rateLimit.js';
import { getStore, type CharacterRow } from './_lib/store.js';
import type { RosterEntry } from '../src/game/characterConfig.js';

export function toRosterEntry(c: CharacterRow): RosterEntry {
  return {
    starter: false,
    config: { ...c.config, id: `tok:${c.mint}` },
    portraitUrl: c.portrait_url,
    token: { mint: c.mint, ticker: c.ticker, description: c.description ?? undefined, creatorWallet: c.creator_wallet, signature: c.signature, launchedAt: c.verified_at ?? c.created_at ?? '', website: c.website ?? undefined, x: c.x ?? undefined, telegram: c.telegram ?? undefined },
  };
}

// GET /api/roster -> verified launched characters only.
export default route({ methods: ['GET'], bucket: BUCKETS.read }, async ({ res, env }) => {
  const store = getStore(env);
  if (!store) return send(res, 200, { characters: [], configured: false }, 'public, s-maxage=30');
  const rows = await store.listVerified(500);
  send(res, 200, { characters: rows.map(toRosterEntry), configured: true }, 'public, s-maxage=30, stale-while-revalidate=120');
});
