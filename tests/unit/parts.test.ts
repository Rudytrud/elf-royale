import { describe, it, expect } from 'vitest';
import { BASES, BASE_IDS, validateLook, defaultLook, sanitizeLook, compatibleWeapons, SWATCHES } from '../../src/assets/parts';
import { STARTERS } from '../../src/game/starters';

describe('character parts registry', () => {
  it('every starter look validates', () => {
    for (const s of STARTERS) expect(validateLook(s.config.look, s.config.combatClass)).toEqual([]);
  });
  it('defaultLook validates for every base with its default class', () => {
    for (const b of BASE_IDS) expect(validateLook(defaultLook(b), BASES[b].defaultClass)).toEqual([]);
  });
  it('rejects incompatible weapon/class and base/class', () => {
    expect(validateLook({ ...defaultLook('elf'), weapon: 'candy_bow' }, 'warrior').length).toBeGreaterThan(0);
    expect(validateLook(defaultLook('toy_cannon'), 'warrior').length).toBeGreaterThan(0);
    expect(validateLook({ ...defaultLook('elf'), outfitColor: 'red' }, 'warrior').length).toBeGreaterThan(0);
  });
  it('sanitizeLook repairs any class switch', () => {
    for (const b of BASE_IDS) for (const c of BASES[b].classes) {
      const fixed = sanitizeLook(defaultLook(b), c);
      expect(validateLook(fixed, c)).toEqual([]);
      expect(compatibleWeapons(b, c).length).toBeGreaterThan(0);
    }
  });
  it('has the six creator swatches', () => expect(SWATCHES.map((s) => s.id)).toEqual(['green', 'red', 'blue', 'gold', 'purple', 'black']));
});
