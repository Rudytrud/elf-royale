import { describe, it, expect } from 'vitest';
import { validateDeck, averageCost, buildDeck, starterDeck, starterDeckIds, initialRotation, rotateAfterPlay, upcomingCards, randomDeckIds } from '../../src/game/deck';
import { STARTERS, STARTER_DECK } from '../../src/game/starters';
import { createMatch, applyCommand } from '../../src/sim/sim';
import { CLASS_STATS } from '../../src/sim/config';

describe('deck validation', () => {
  it('accepts the starter deck', () => {
    expect(validateDeck(STARTER_DECK, STARTERS)).toEqual({ ok: true, errors: [] });
    expect(starterDeck()).toHaveLength(8);
    expect(starterDeckIds()).toEqual(STARTER_DECK);
  });
  it('requires exactly 8 cards', () => {
    expect(validateDeck(STARTER_DECK.slice(0, 7)).errors[0].code).toBe('size');
    expect(validateDeck([...STARTER_DECK, 'starter:royal-polar-bear']).ok).toBe(false);
  });
  it('rejects duplicates', () => {
    const ids = [...STARTER_DECK.slice(0, 7), STARTER_DECK[0]];
    const v = validateDeck(ids);
    expect(v.ok).toBe(false);
    expect(v.errors.some((e) => e.code === 'duplicate')).toBe(true);
  });
  it('rejects ids missing from the roster', () => {
    const ids = [...STARTER_DECK.slice(0, 7), 'tok:unknown'];
    expect(validateDeck(ids, STARTERS).errors.some((e) => e.code === 'unknown')).toBe(true);
    expect(() => buildDeck(ids)).toThrow();
  });
});

describe('average cost', () => {
  it('computes the starter deck average from CLASS_STATS', () => {
    const expected = STARTER_DECK.reduce((a, id) => a + CLASS_STATS[STARTERS.find((r) => r.config.id === id)!.config.combatClass].cost, 0) / 8;
    expect(averageCost(starterDeck())).toBe(Math.round(expected * 10) / 10);
    expect(averageCost(STARTER_DECK)).toBe(averageCost(starterDeck()));
    expect(averageCost(STARTERS.slice(0, 2))).toBe((CLASS_STATS.warrior.cost + CLASS_STATS.archer.cost) / 2);
  });
  it('is 0 for an empty deck and ignores tampered card costs', () => {
    expect(averageCost([])).toBe(0);
    expect(averageCost(starterDeck().map((c) => ({ ...c, cost: 99 })))).toBe(averageCost(starterDeck()));
  });
});

describe('rotation preview', () => {
  it('matches the sim rotation exactly', () => {
    const deck = starterDeck();
    let r = initialRotation(deck);
    const s = createMatch({ seed: 1, decks: [deck, starterDeck()] });
    expect(r.hand).toEqual(s.players[0].hand);
    for (const idx of [2, 0, 3, 1, 1]) {
      s.players[0].spirit = 10;
      s.players[0].lastDeployTick = -1;
      expect(applyCommand(s, { type: 'deploy', team: 0, handIndex: idx, pos: { x: 9, y: 10 } }).ok).toBe(true);
      r = rotateAfterPlay(r, idx);
      expect(r.hand).toEqual(s.players[0].hand);
      expect(r.next).toEqual(s.players[0].next);
      expect(r.queue).toEqual(s.players[0].queue);
    }
    expect(upcomingCards(s.players[0])).toHaveLength(4);
  });
  it('random decks are 8 unique ids', () => {
    let a = 1;
    const ids = randomDeckIds(() => ((a = (a * 16807) % 2147483647) / 2147483647));
    expect(new Set(ids).size).toBe(8);
    expect(validateDeck(ids, STARTERS).ok).toBe(true);
  });
});
