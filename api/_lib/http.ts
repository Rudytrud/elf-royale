// Minimal request/response helpers for @vercel/node functions.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readEnv, type ServerEnv } from './env.js';
import { takeToken, type Bucket } from './rateLimit.js';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export function clientIp(req: VercelRequest): string {
  // On Vercel, x-real-ip / x-forwarded-for are set by the edge (client-supplied values are overwritten).
  const real = String(req.headers['x-real-ip'] || '').trim();
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return (real || xff || 'unknown').slice(0, 64);
}

function setSecurityHeaders(res: VercelResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
}

export function send(res: VercelResponse, status: number, body: unknown, cache = 'no-store') {
  setSecurityHeaders(res);
  res.setHeader('Cache-Control', cache);
  res.status(status).send(JSON.stringify(body));
}

/** Same-origin by default: cross-origin POSTs must come from ALLOWED_ORIGINS. */
function checkOrigin(req: VercelRequest, env: ServerEnv) {
  if (req.method === 'GET') return;
  const origin = req.headers.origin as string | undefined;
  if (!origin) return; // non-browser clients; still rate limited and fully validated
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const sameOrigin = (() => { try { return new URL(origin).host === host; } catch { return false; } })();
  if (!sameOrigin && !env.allowedOrigins.includes(origin)) throw new HttpError(403, 'origin', 'Cross-origin request refused.');
}

export interface Handler { (ctx: { req: VercelRequest; res: VercelResponse; env: ServerEnv; body: any }): Promise<void> }

export function route(opts: { methods: string[]; bucket: Bucket; maxBody?: number }, h: Handler) {
  return async (req: VercelRequest, res: VercelResponse) => {
    try {
      if (!opts.methods.includes(req.method || '')) { res.setHeader('Allow', opts.methods.join(', ')); throw new HttpError(405, 'method', 'Method not allowed.'); }
      const env = readEnv();
      checkOrigin(req, env);
      const ok = await takeToken(env, `${opts.bucket.name}:${clientIp(req)}`, opts.bucket);
      if (!ok) { res.setHeader('Retry-After', '10'); throw new HttpError(429, 'rate_limited', 'Too many requests. Wait a few seconds and try again.'); }
      let body: any = undefined;
      if (req.method === 'POST') {
        const ct = String(req.headers['content-type'] || '');
        // Exact media type: "text/plain;application/json" is a CORS-simple type that would skip preflight.
        if (!/^application\/json\s*(;|$)/i.test(ct.trim())) throw new HttpError(415, 'content_type', 'Send JSON.');
        const len = Number(req.headers['content-length'] || 0);
        if (len > (opts.maxBody ?? 16_000)) throw new HttpError(413, 'too_large', 'Request body too large.');
        body = typeof req.body === 'string' ? safeJson(req.body) : req.body;
        if (!body || typeof body !== 'object') throw new HttpError(400, 'bad_json', 'Request body must be a JSON object.');
      }
      await h({ req, res, env, body });
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.code, message: e.message });
      console.error('[api]', req.url, e instanceof Error ? e.message : e);
      send(res, 500, { error: 'internal', message: 'Something went wrong on the server. Try again.' });
    }
  };
}

function safeJson(s: string) { try { return JSON.parse(s); } catch { return null; } }
