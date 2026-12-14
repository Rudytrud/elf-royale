// Deck resolution shared by /play and /battle (no three.js imports here).
import { STARTERS, STARTER_DECK } from '../../game/starters';
import type { RosterEntry } from '../../game/characterConfig';
import { MATCH } from '../../sim/config';

/** Player deck: localStorage 'elfroyale.activeDeck' (8 ids) if every id is in the roster, else STARTER_DECK. */
export function resolveDeck(roster: RosterEntry[]): RosterEntry[] {
  const byId = new Map(roster.map((e) => [e.config.id, e]));
  let ids: string[] = STARTER_DECK;
  try {
    const raw = JSON.parse(localStorage.getItem('elfroyale.activeDeck') || 'null');
    if (Array.isArray(raw) && raw.length === MATCH.deckSize && new Set(raw).size === MATCH.deckSize && raw.every((id) => typeof id === 'string' && byId.has(id))) ids = raw;
  } catch { /* fall back to the starter deck */ }
  return ids.map((id) => byId.get(id) ?? STARTERS.find((s) => s.config.id === id)!).filter(Boolean);
}

/** AI deck: 8 of the starter characters, rotated by seed (AI never uses market data). */
export function aiDeckFor(seed: number): RosterEntry[] {
  const k = Math.abs(seed) % STARTERS.length;
  return Array.from({ length: MATCH.deckSize }, (_, i) => STARTERS[(k + i) % STARTERS.length]);
}

