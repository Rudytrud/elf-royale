import { randomBytes } from 'node:crypto';
import { route, send, HttpError } from '../_lib/http.js';
import { BUCKETS } from '../_lib/rateLimit.js';
import { launchStatus } from '../_lib/env.js';
import { getStore } from '../_lib/store.js';
import { buildMetadataJson, decodePortrait, uploadObject, putAsset } from '../_lib/metadata.js';
import { isPubkey, sanitizeToken, validateConfig, type PrepareResponse } from '../../src/solana/launchShared.js';

export const INTENT_TTL_MS = 30 * 60_000;

// POST /api/launch/prepare {wallet, config, token, portrait}
// Validates + sanitises, uploads portrait and metadata JSON, stores a launch intent.
export default route({ methods: ['POST'], bucket: BUCKETS.launch, maxBody: 900_000 }, async ({ res, env, body }) => {
  const errors: Record<string, string> = {};
  if (!isPubkey(body.wallet)) errors.wallet = 'Connect a Solana wallet first.';
  const { config, error } = validateConfig(body.config);
  if (error) errors.config = error;
  const { token, errors: tErr } = sanitizeToken(body.token);
  Object.assign(errors, tErr);
  const portrait = decodePortrait(body.portrait);
  if (!portrait) errors.portrait = 'Portrait image is missing or invalid (PNG, 64–1024 px).';
  if (Object.keys(errors).length) return send(res, 400, { status: 'invalid', errors } satisfies PrepareResponse);

  const st = launchStatus(env);
  if (!st.enabled) return send(res, 503, { status: 'blocked', reasons: st.reasons, message: st.message } satisfies PrepareResponse);
  const store = getStore(env);
  if (!store || !env.supabaseUrl) throw new HttpError(503, 'no_database', 'Database not configured.');

  // The nonce is the launch's bearer secret (build/submit/register). The metadata URI goes on-chain and is
  // public, so storage paths use a separate random id that reveals nothing about the nonce.
  const nonce = randomBytes(18).toString('base64url');
  const assetId = randomBytes(16).toString('base64url');
  let portraitUrl: string, metadataUri: string;
  if (env.serviceKey) {
    const storage = { supabaseUrl: env.supabaseUrl, serviceKey: env.serviceKey, bucket: env.storageBucket };
    portraitUrl = await uploadObject(storage, `portraits/${assetId}.png`, portrait!, 'image/png');
    metadataUri = await uploadObject(storage, `metadata/${assetId}.json`, JSON.stringify(buildMetadataJson(token, portraitUrl)), 'application/json');
  } else {
    // no service key: assets live in the database and are served by /api/asset/<id>
    portraitUrl = await putAsset(env, `${assetId}.png`, portrait!, 'image/png');
    metadataUri = await putAsset(env, `${assetId}.json`, JSON.stringify(buildMetadataJson(token, portraitUrl)), 'application/json');
  }
  const expiresAt = new Date(Date.now() + INTENT_TTL_MS).toISOString();
  await store.insertIntent({ nonce, wallet: body.wallet, config: config!, token, metadata_uri: metadataUri, portrait_url: portraitUrl, mint: null, signature: null, status: 'prepared', fail_reason: null, expires_at: expiresAt });
  send(res, 200, { status: 'ready', nonce, metadataUri, portraitUrl, expiresAt, token, config: config! } satisfies PrepareResponse);
});
