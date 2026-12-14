import { route, send } from '../_lib/http.js';
import { BUCKETS } from '../_lib/rateLimit.js';
import { launchStatus } from '../_lib/env.js';

// GET /api/launch/status -> whether launches are open (no secrets exposed).
export default route({ methods: ['GET'], bucket: BUCKETS.read }, async ({ res, env }) => {
  send(res, 200, launchStatus(env), 'public, s-maxage=30');
});
