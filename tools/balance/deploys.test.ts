import { it } from 'vitest';
import { createMatch, applyCommand, runUntilEnd } from '../../src/sim/sim';
import { createAI } from '../../src/ai/ai';
import { buildDeck, randomDeckIds } from '../../src/game/deck';
function mulberry(a: number) { return () => { let t = (a = (a + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
it('deploy counts per class', () => {
  const cnt: Record<string, number> = {}; const inDeck: Record<string, number> = {};
  for (let i = 0; i < 60; i++) {
    const rng = mulberry(1000 + i); const d = [randomDeckIds(rng), randomDeckIds(rng)];
    const s = createMatch({ seed: 1000 + i, decks: [buildDeck(d[0]), buildDeck(d[1])], shuffle: true });
    for (const dk of d) for (const c of buildDeck(dk)) inDeck[c.combatClass] = (inDeck[c.combatClass] ?? 0) + 1;
    const ais = [createAI('hard', 0), createAI('hard', 1)]; const seen = new Set<number>();
    runUntilEnd(s, undefined, (st) => { for (const ai of ais) { const c = ai.decide(st); if (c) applyCommand(st, c); } for (const u of st.units) if (!seen.has(u.id)) { seen.add(u.id); cnt[u.combatClass] = (cnt[u.combatClass] ?? 0) + 1; } });
  }
  console.log(JSON.stringify(Object.fromEntries(Object.keys(inDeck).map((k) => [k, { decks: inDeck[k], deploysPerDeck: +((cnt[k] ?? 0) / inDeck[k]).toFixed(2) }]))));
}, 600000);
