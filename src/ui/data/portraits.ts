// Portrait cache: renders each character once through the factory (serial queue,
// software WebGL is slow), caches in memory + localStorage. Until a portrait is
// ready, cards show an illustrated class emblem instead.
import { useEffect, useState } from 'react';
import type { CharacterConfig } from '../../game/characterConfig';
import { serializeConfig } from '../../game/characterConfig';
// the 3D portrait renderer (three.js + models) is loaded only when a portrait actually has to be rendered
const renderSitePortrait = async (c: CharacterConfig, size: number) => (await import('./portraitRenderer')).renderSitePortrait(c, size);

const mem = new Map<string, string>();
const waiters = new Map<string, Set<(u: string) => void>>();
let queue: Promise<void> = Promise.resolve();
const VERSION = 'p12'; // p12: Santa cape fix + Grump shovel/sack (Dec 17)

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
const keyOf = (c: CharacterConfig, size: number) => `elfroyale.portrait.${VERSION}.${size}.${hash(serializeConfig(c))}`;

function request(c: CharacterConfig, size: number) {
  const k = keyOf(c, size);
  if (waiters.has(k)) return;
  waiters.set(k, new Set());
  queue = queue.then(async () => {
    try {
      const url = await renderSitePortrait(c, size);
      if (typeof url === 'string' && url.startsWith('data:')) {
        mem.set(k, url);
        try { if (url.length < 260_000) localStorage.setItem(k, url); } catch { /* quota */ }
        waiters.get(k)?.forEach((fn) => fn(url));
      }
    } catch (e) { console.warn('[site] portrait failed', c.id, e); }
  });
}

export function usePortrait(c: CharacterConfig | undefined, size = 256, explicit?: string): string | undefined {
  const k = c ? keyOf(c, size) : '';
  const initial = explicit ?? (c ? mem.get(k) ?? (() => { try { const v = localStorage.getItem(k); if (v) mem.set(k, v); return v ?? undefined; } catch { return undefined; } })() : undefined);
  const [url, setUrl] = useState<string | undefined>(initial);
  useEffect(() => {
    if (explicit) { setUrl(explicit); return; }
    if (!c) return;
    const have = mem.get(k);
    if (have) { setUrl(have); return; }
    setUrl(undefined);
    request(c, size);
    const fn = (u: string) => setUrl(u);
    waiters.get(k)?.add(fn);
    return () => { waiters.get(k)?.delete(fn); };
  }, [k, explicit]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}
