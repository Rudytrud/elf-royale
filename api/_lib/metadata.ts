import { mmlRpc } from './store.js';
// Token metadata hosting on Supabase Storage (public bucket). Upload path per
// @supabase/storage-js: POST {SUPABASE_URL}/storage/v1/object/{bucket}/{path};
// public URL: {SUPABASE_URL}/storage/v1/object/public/{bucket}/{path} (Supabase docs).
// The JSON follows the common Metaplex-style off-chain metadata shape that
// pump.fun coins use (name/symbol/description/image + socials). Whether the
// pump.fun website renders a non-IPFS image URI is UNVERIFIED — see research doc.
import type { TokenForm } from '../../src/solana/launchShared.js';

export const MAX_PORTRAIT_BYTES = 600_000;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function decodePortrait(dataUrl: unknown): Uint8Array | null {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) return null;
  const b64 = dataUrl.slice('data:image/png;base64,'.length);
  if (b64.length > Math.ceil(MAX_PORTRAIT_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return null;
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  if (bytes.length < 64 || PNG_MAGIC.some((b, i) => bytes[i] !== b)) return null;
  // IHDR width/height sanity (bytes 16..24, big-endian).
  const dv = new DataView(bytes.buffer, bytes.byteOffset);
  const w = dv.getUint32(16), h = dv.getUint32(20);
  if (w < 64 || h < 64 || w > 1024 || h > 1024) return null;
  return bytes;
}

export function buildMetadataJson(token: TokenForm, imageUrl: string) {
  return {
    name: token.name,
    symbol: token.ticker,
    description: token.description,
    image: imageUrl,
    showName: true,
    createdOn: 'Merry Mayhem',
    ...(token.website ? { website: token.website } : {}),
    ...(token.x ? { twitter: token.x } : {}),
    ...(token.telegram ? { telegram: token.telegram } : {}),
  };
}

export async function putAsset(env: { supabaseUrl: string | null; anonKey: string | null; mmSecret: string | null; siteUrl: string | null }, id: string, body: Uint8Array | string, contentType: 'image/png' | 'application/json'): Promise<string> {
  if (!env.siteUrl) throw new Error('SITE_URL not configured');
  const b64 = Buffer.from(typeof body === 'string' ? Buffer.from(body, 'utf8') : body).toString('base64');
  await mmlRpc(env, 'mml_asset_put', { p_id: id, p_type: contentType, p_b64: b64 }, 10_000);
  return `${env.siteUrl}/api/asset/${id}`;
}

export async function uploadObject(env: { supabaseUrl: string; serviceKey: string; bucket: string }, path: string, body: Uint8Array | string, contentType: string): Promise<string> {
  const r = await fetch(`${env.supabaseUrl}/storage/v1/object/${env.bucket}/${path}`, {
    method: 'POST',
    headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, 'Content-Type': contentType, 'x-upsert': 'false', 'cache-control': 'max-age=31536000' },
    body: typeof body === 'string' ? body : Buffer.from(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`storage upload ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return `${env.supabaseUrl}/storage/v1/object/public/${env.bucket}/${path}`;
}
