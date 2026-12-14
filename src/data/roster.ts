// Playable roster = built-in starters + verified launched characters from /api/roster.
// Works offline (starters only). Cached in memory and localStorage for 5 minutes.
import { useEffect, useSyncExternalStore } from 'react';
import { STARTERS } from '../game/starters';
import type { RosterEntry } from '../game/characterConfig';

const LS = 'elfroyale.rosterCache';
const TTL = 5 * 60_000;

type State = { entries: RosterEntry[]; launched: RosterEntry[]; loading: boolean; error: string | null; fetchedAt: number };
let state: State = { entries: STARTERS, launched: [], loading: false, error: null, fetchedAt: 0 };
const subs = new Set<() => void>();
const emit = (s: Partial<State>) => { state = { ...state, ...s }; subs.forEach((f) => f()); };

export function isValidRosterEntry(e: any): e is RosterEntry {
  return !!e && e.starter === false && e.config?.schema === 1 && typeof e.config.id === 'string' && e.config.id.startsWith('tok:')
    && typeof e.config.name === 'string' && !!e.config.look && typeof e.token?.mint === 'string' && typeof e.token?.ticker === 'string';
}

export function mergeRoster(launched: RosterEntry[]): RosterEntry[] {
  const seen = new Set<string>();
  return [...STARTERS, ...launched].filter((e) => (seen.has(e.config.id) ? false : (seen.add(e.config.id), true)));
}

(function hydrate() {
  try {
    const c = JSON.parse(localStorage.getItem(LS) || 'null');
    if (c && Array.isArray(c.launched)) { const l = c.launched.filter(isValidRosterEntry); state = { ...state, launched: l, entries: mergeRoster(l), fetchedAt: c.at || 0 }; }
  } catch { /* no storage */ }
})();

let inflight: Promise<void> | null = null;
export function refreshRoster(force = false): Promise<void> {
  if (!force && Date.now() - state.fetchedAt < TTL) return Promise.resolve();
  if (inflight) return inflight;
  emit({ loading: true });
  inflight = (async () => {
    try {
      const r = await fetch('/api/roster', { signal: AbortSignal.timeout(8000) });
      if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw new Error('offline');
      const j = await r.json();
      const launched = (Array.isArray(j.characters) ? j.characters : []).filter(isValidRosterEntry);
      emit({ launched, entries: mergeRoster(launched), loading: false, error: null, fetchedAt: Date.now() });
      try { localStorage.setItem(LS, JSON.stringify({ at: Date.now(), launched })); } catch { /* ignore */ }
    } catch {
      emit({ loading: false, error: 'Launched characters could not be loaded. Showing built-in characters.', fetchedAt: Date.now() - TTL + 30_000 });
    } finally { inflight = null; }
  })();
  return inflight;
}

export function getRoster(): RosterEntry[] { return state.entries; }

/** All playable characters (starters first). Never empty. */
export function useRoster(): RosterEntry[] & { loading?: boolean } {
  const s = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state, () => state);
  useEffect(() => { void refreshRoster(); }, []);
  return s.entries;
}

export function useRosterStatus() {
  const s = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state, () => state);
  return { loading: s.loading, error: s.error, launchedCount: s.launched.length };
}
