// Deck helpers: pure functions only (no localStorage — persistence lives in the UI layer).
import { CLASS_STATS, MATCH } from '../sim/config';
import type { CardDef, PlayerState } from '../sim/types';
import { cardFromRoster } from '../sim/sim';
import type { RosterEntry } from './characterConfig';
import { STARTERS, STARTER_DECK } from './starters';

export const DECK_SIZE = MATCH.deckSize;

export type DeckError =
  | { code: 'size'; message: string }
  | { code: 'duplicate'; message: string; id: string }
  | { code: 'unknown'; message: string; id: string };

export interface DeckValidation { ok: boolean; errors: DeckError[] }

/**
 * A deck is valid when it has exactly 8 unique character ids, all of which
 * exist in `roster` (if a roster is given).
 */
export function validateDeck(ids: readonly string[], roster?: readonly RosterEntry[]): DeckValidation {
  const errors: DeckError[] = [];
  if (!Array.isArray(ids) || ids.length !== DECK_SIZE) {
    errors.push({ code: 'size', message: `A deck needs exactly ${DECK_SIZE} characters (has ${Array.isArray(ids) ? ids.length : 0}).` });
  }
  const seen = new Set<string>();
  for (const id of ids ?? []) {
    if (seen.has(id)) errors.push({ code: 'duplicate', message: `Duplicate character: ${id}`, id });
    seen.add(id);
    if (roster && !roster.some((r) => r.config.id === id)) errors.push({ code: 'unknown', message: `Unknown character: ${id}`, id });
  }
  return { ok: errors.length === 0, errors };
}

/** Resolve ids to cards (in order). Throws if the deck is invalid. */
export function buildDeck(ids: readonly string[], roster: readonly RosterEntry[] = STARTERS): CardDef[] {
  const v = validateDeck(ids, roster);
  if (!v.ok) throw new Error(v.errors.map((e) => e.message).join(' '));
  return ids.map((id) => cardFromRoster(roster.find((r) => r.config.id === id)!));
}

/** Average Spirit cost, rounded to one decimal (0 for an empty deck). Costs come from CLASS_STATS. */
export function averageCost(cards: readonly (CardDef | RosterEntry | string)[], roster: readonly RosterEntry[] = STARTERS): number {
  if (!cards.length) return 0;
  let sum = 0;
  let n = 0;
  for (const c of cards) {
    let cls;
    if (typeof c === 'string') cls = roster.find((r) => r.config.id === c)?.config.combatClass;
    else if ('config' in c) cls = c.config.combatClass;
    else cls = c.combatClass;
    if (!cls) continue;
    sum += CLASS_STATS[cls].cost;
    n++;
  }
  return n ? Math.round((sum / n) * 10) / 10 : 0;
}

/** The built-in starter deck (ids). */
export function starterDeckIds(): string[] {
  return STARTER_DECK.slice();
}

/** The built-in starter deck as cards. */
export function starterDeck(): CardDef[] {
  return buildDeck(STARTER_DECK, STARTERS);
}

export interface RotationPreview { hand: CardDef[]; next: CardDef; queue: CardDef[] }

/**
 * Initial rotation for a deck in its saved order (the sim's default, unshuffled):
 * cards 1-4 in hand, card 5 next, cards 6-8 queued.
 */
export function initialRotation(deck: readonly CardDef[]): RotationPreview {
  return { hand: deck.slice(0, MATCH.handSize), next: deck[MATCH.handSize], queue: deck.slice(MATCH.handSize + 1) };
}

/** Rotation after playing hand slot `handIndex` (same rule as the sim's applyCommand). */
export function rotateAfterPlay(r: RotationPreview, handIndex: number): RotationPreview {
  const hand = r.hand.slice();
  const played = hand[handIndex];
  hand[handIndex] = r.next;
  const queue = [...r.queue, played];
  const next = queue.shift()!;
  return { hand, next, queue };
}

/** Upcoming cards for a live player, in the order they will enter the hand. */
export function upcomingCards(p: Pick<PlayerState, 'next' | 'queue'>): CardDef[] {
  return [p.next, ...p.queue];
}

/** Pick `n` unique random roster ids with a caller-supplied RNG (deterministic for tests/sims). */
export function randomDeckIds(rng: () => number, roster: readonly RosterEntry[] = STARTERS, n = DECK_SIZE): string[] {
  const ids = roster.map((r) => r.config.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, n);
}
