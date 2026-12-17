// One-time import of decks saved by the standalone Merry Mayhem preview ('elf-royale-deck').
import { describe, it, expect } from 'vitest';
import { importLegacyDeck, isComplete, starterDeck, K_LEGACY_DECK, K_LEGACY_NAME, K_LEGACY_DONE, type Stored } from '../../src/ui/data/decks';
import { LEGACY_ID } from '../../src/ui/mm/roster';
import { STARTERS } from '../../src/game/starters';

const known = new Set(STARTERS.map((e) => e.config.id));
const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m };
};
const base = (): Stored => ({ version: 1, decks: [{ ...starterDeck(), id: 'mine', name: 'My Deck' }], activeId: 'mine' });
const design = ['elf', 'bear', 'gingerbread', 'nutcracker', 'golem', 'reindeer', 'santa', 'cannon'];

describe('legacy deck import', () => {
  it('maps 8 design ids to real ids and adds a complete extra deck without touching existing decks', () => {
    const kv = mem({ [K_LEGACY_DECK]: JSON.stringify(design), [K_LEGACY_NAME]: JSON.stringify('Winter Guard') });
    const s = base();
    const r = importLegacyDeck(s, kv, known);
    expect(r.imported).toBeDefined();
    expect(r.stored.decks).toHaveLength(2);
    expect(r.stored.decks[0]).toEqual(s.decks[0]);
    expect(r.stored.activeId).toBe('mine');
    expect(r.imported!.name).toBe('Winter Guard');
    expect(r.imported!.cards).toEqual(design.map((d) => LEGACY_ID[d]));
    expect(isComplete(r.imported!)).toBe(true);
    expect(kv.m.get(K_LEGACY_DONE)).toBe('1');
    expect(kv.m.get(K_LEGACY_DECK)).toBe(JSON.stringify(design)); // legacy keys are never wiped
  });
  it('runs only once', () => {
    const kv = mem({ [K_LEGACY_DECK]: JSON.stringify(design) });
    const first = importLegacyDeck(base(), kv, known);
    const second = importLegacyDeck(first.stored, kv, known);
    expect(second.imported).toBeUndefined();
    expect(second.stored.decks).toHaveLength(2);
  });
  it('keeps short / invalid / duplicate lists as an incomplete draft', () => {
    const kv = mem({ [K_LEGACY_DECK]: JSON.stringify(['elf', 'elf', 'krampus', 42, 'starter:snowman', 'bear']) });
    const r = importLegacyDeck(base(), kv, known);
    expect(r.imported!.cards).toEqual(['starter:royal-elf', 'starter:snowman', 'starter:royal-polar-bear', null, null, null, null, null]);
    expect(isComplete(r.imported!)).toBe(false);
    expect(r.imported!.name).toBe('Imported deck');
  });
  it('activates the import only for a first-time visitor with a complete deck', () => {
    const fresh = importLegacyDeck(base(), mem({ [K_LEGACY_DECK]: JSON.stringify(design) }), known, true);
    expect(fresh.stored.activeId).toBe(fresh.imported!.id);
    const partial = importLegacyDeck(base(), mem({ [K_LEGACY_DECK]: JSON.stringify(design.slice(0, 3)) }), known, true);
    expect(partial.stored.activeId).toBe('mine');
  });
  it('ignores missing or corrupt legacy data', () => {
    const none = mem();
    expect(importLegacyDeck(base(), none, known).imported).toBeUndefined();
    expect(none.m.has(K_LEGACY_DONE)).toBe(false);
    for (const raw of ['{oops', '"elf"', '[]', '["nope"]']) {
      const kv = mem({ [K_LEGACY_DECK]: raw });
      const r = importLegacyDeck(base(), kv, known);
      expect(r.imported).toBeUndefined();
      expect(r.stored.decks).toHaveLength(1);
      expect(kv.m.get(K_LEGACY_DONE)).toBe('1');
    }
  });
});
