import type { RosterEntry } from '../../game/characterConfig';
export function charPath(e: RosterEntry) {
  if (e.token?.mint) return `/character/${e.token.mint}`;
  return `/character/${encodeURIComponent(e.config.id.replace(/^starter:/, ''))}`;
}
export function findByParam(roster: RosterEntry[], p: string | undefined) {
  if (!p) return undefined;
  const d = decodeURIComponent(p);
  return roster.find((r) => r.config.id === d || r.config.id === `starter:${d}` || r.token?.mint === d || r.config.id === `tok:${d}`);
}
