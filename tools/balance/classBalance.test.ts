// Balance harness (not part of the CI suite): headless AI-vs-AI matches.
// 1) deck-inclusion win rate per class over random decks
// 2) swap test: starter deck with one card replaced by the Royal Polar Bear vs the plain starter deck
// run: npx vitest run tools/balance --config vitest.config.ts --reporter=verbose
import { it } from 'vitest';
import { createMatch, applyCommand, runUntilEnd } from '../../src/sim/sim';
import { createAI } from '../../src/ai/ai';
import { buildDeck, randomDeckIds, starterDeckIds } from '../../src/game/deck';
import { STARTERS } from '../../src/game/starters';
import { CLASS_STATS, SIM } from '../../src/sim/config';
import fs from 'node:fs';

function mulberry(a: number) { return () => { let t = (a = (a + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const N = Number(process.env.N ?? 300);
const LEVEL = (process.env.AI ?? 'hard') as 'hard';

function play(seed: number, d0: string[], d1: string[]) {
  const s = createMatch({ seed, decks: [buildDeck(d0), buildDeck(d1)], shuffle: true });
  const ais = [createAI(LEVEL, 0, { seed: seed * 7 + 1 }), createAI(LEVEL, 1, { seed: seed * 13 + 5 })];
  runUntilEnd(s, undefined, (st) => { for (const ai of ais) { const c = ai.decide(st); if (c) applyCommand(st, c); } });
  return s.result?.winner ?? null;
}
const cls = (id: string) => STARTERS.find((x) => x.config.id === id)!.config.combatClass;

it('class balance', () => {
  if (process.env.HEAVY) Object.assign(CLASS_STATS.heavy, JSON.parse(process.env.HEAVY));
  if (process.env.SIMOVR) Object.assign(SIM as any, JSON.parse(process.env.SIMOVR));
  const inc: Record<string, { w: number; g: number }> = {};
  for (let i = 0; i < N; i++) {
    const rng = mulberry(1000 + i);
    const d0 = randomDeckIds(rng), d1 = randomDeckIds(rng);
    const w = play(1000 + i, d0, d1);
    for (const [deck, team] of [[d0, 0], [d1, 1]] as const) {
      for (const id of deck) { const c = cls(id); inc[c] ??= { w: 0, g: 0 }; inc[c].g++; if (w === team) inc[c].w++; else if (w === null) inc[c].w += 0.5; }
    }
  }
  const base = starterDeckIds();
  const swaps: Record<string, number> = {};
  const M = Math.max(20, Math.round(N / 6));
  for (const out of base) {
    const deck = base.map((x) => (x === out ? 'starter:royal-polar-bear' : x));
    let w = 0;
    for (let i = 0; i < M; i++) { const side = i % 2; const r = side ? play(5000 + i, base, deck) : play(5000 + i, deck, base); if (r === null) w += 0.5; else if (r === (side ? 1 : 0)) w++; }
    swaps[out] = w / M;
  }
  const rows = Object.entries(inc).map(([c, v]) => ({ class: c, cost: CLASS_STATS[c as 'heavy'].cost, games: v.g, inclusionWinRate: +(v.w / v.g).toFixed(3) })).sort((a, b) => b.inclusionWinRate - a.inclusionWinRate);
  const out = { N, ai: LEVEL, heavy: CLASS_STATS.heavy, inclusion: rows, bearSwapWinRateVsStarter: swaps };
  console.log(JSON.stringify(out, null, 1));
  fs.writeFileSync(process.env.OUT ?? '/tmp/balance.json', JSON.stringify(out, null, 1));
}, 3_600_000);
