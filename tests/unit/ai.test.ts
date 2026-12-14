import { describe, it, expect } from 'vitest';
import { createMatch, applyCommand, step, runUntilEnd } from '../../src/sim/sim';
import { createAI, AI_PARAMS, type AILevel } from '../../src/ai/ai';
import { buildDeck, randomDeckIds, starterDeck } from '../../src/game/deck';
import type { Command } from '../../src/sim/types';
import { newMatch, place } from './simHelpers';

function mulberry(seed: number) {
  let a = seed | 0;
  return () => { let t = (a = (a + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function playMatch(seed: number, l0: AILevel, l1: AILevel) {
  const rng = mulberry(seed);
  const s = createMatch({ seed, decks: [buildDeck(randomDeckIds(rng)), buildDeck(randomDeckIds(rng))], shuffle: true });
  const ais = [createAI(l0, 0), createAI(l1, 1)];
  const cmds: Command[] = [];
  let rejected = 0;
  runUntilEnd(s, undefined, (st) => {
    for (const ai of ais) {
      const c = ai.decide(st);
      if (!c) continue;
      cmds.push(c);
      if (!applyCommand(st, c).ok) rejected++;
    }
  });
  return { s, cmds, rejected };
}

describe('AI', () => {
  for (const lvl of ['easy', 'normal', 'hard'] as AILevel[]) {
    it(`${lvl}: only issues legal commands and finishes the match`, () => {
      const { s, cmds, rejected } = playMatch(11, lvl, lvl);
      expect(rejected).toBe(0);
      expect(cmds.length).toBeGreaterThan(5);
      expect(s.result).not.toBeNull();
    });
  }

  it('is deterministic for a given seed', () => {
    const a = playMatch(5, 'hard', 'normal');
    const b = playMatch(5, 'hard', 'normal');
    expect(JSON.stringify(a.cmds)).toBe(JSON.stringify(b.cmds));
    expect(a.s.result).toEqual(b.s.result);
  });

  it('defends a threatened lane quickly (hard)', () => {
    const s = newMatch(3);
    const ai = createAI('hard', 1);
    s.players[1].spirit = 10;
    // enemy knight + archers walking at the AI's left tower
    place(s, 0, 'knight', { x: 3.5, y: 18.5 });
    place(s, 0, 'archer', { x: 4.5, y: 17.6 });
    s.players[0].spirit = 0;
    let cmd: Command | null = null;
    for (let i = 0; i < 40 && !cmd; i++) {
      cmd = ai.decide(s);
      if (!cmd) step(s);
    }
    expect(cmd).not.toBeNull();
    expect(cmd!.pos.x).toBeLessThan(9); // same lane
    expect(applyCommand(s, cmd!).ok).toBe(true);
  });

  it('reacts slower on easy than on hard', () => {
    const delay = (lvl: AILevel) => {
      const s = newMatch(4);
      const ai = createAI(lvl, 1, { params: { idleChance: 0, attackSpirit: 99, doubleAttackSpirit: 99, leakGuard: false, punish: false } });
      s.players[1].spirit = 10;
      place(s, 0, 'knight', { x: 3.5, y: 18.5 });
      for (let i = 0; i < 200; i++) {
        s.players[1].spirit = 9;
        const c = ai.decide(s);
        if (c) return i;
        step(s);
      }
      return 999;
    };
    expect(delay('hard')).toBeLessThan(delay('easy'));
    expect(AI_PARAMS.easy.reactionTicks).toBeGreaterThan(AI_PARAMS.normal.reactionTicks);
    expect(AI_PARAMS.normal.reactionTicks).toBeGreaterThan(AI_PARAMS.hard.reactionTicks);
  });

  it('never reads more Spirit than it has (no hidden resources)', () => {
    const s = createMatch({ seed: 8, decks: [starterDeck(), starterDeck()] });
    const ai = createAI('hard', 0);
    runUntilEnd(s, 20 * 60, (st) => {
      const before = st.players[0].spirit;
      const c = ai.decide(st);
      if (c) {
        const cost = st.players[0].hand[c.handIndex].cost;
        expect(cost).toBeLessThanOrEqual(before + 1e-9);
        applyCommand(st, c);
      }
    });
  });

  it('hard beats easy in most matches', () => {
    let wins = 0;
    for (let i = 0; i < 6; i++) {
      const swap = i % 2 === 1;
      const { s } = playMatch(100 + i, swap ? 'easy' : 'hard', swap ? 'hard' : 'easy');
      if (s.result!.winner === (swap ? 1 : 0)) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(4);
  }, 60000);
});
