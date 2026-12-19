// Serves launch portraits and token metadata JSON stored in the database (migration 0005).
// Assets are immutable once written, so the CDN may cache them for a year.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readEnv } from '../_lib/env.js';
import { mmlRpc } from '../_lib/store.js';

const ID = /^[A-Za-z0-9_-]{8,40}\.(png|json)$/;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const id = String(req.query.id || '');
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
  if (!ID.test(id)) return res.status(404).json({ error: 'not_found' });
  const env = readEnv();
  if (!env.supabaseUrl || !env.anonKey || !env.mmSecret) return res.status(404).json({ error: 'not_found' });
  try {
    const a = await mmlRpc<{ type: string; b64: string } | null>(env, 'mml_asset_get', { p_id: id });
    if (!a) { res.setHeader('Cache-Control', 'public, s-maxage=30'); return res.status(404).json({ error: 'not_found' }); }
    const buf = Buffer.from(a.b64, 'base64');
    res.setHeader('Content-Type', a.type);
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', String(buf.length));
    return res.status(200).end(req.method === 'HEAD' ? undefined : buf);
  } catch (e) {
    console.error('[asset]', e instanceof Error ? e.message : e);
    return res.status(502).json({ error: 'unavailable' });
  }
}
