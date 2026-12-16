// Controlled skirmishes: one unit vs equal-Spirit groups, towers parked far away so only the units fight.
import { it } from 'vitest';
import { step } from '../../src/sim/sim';
import { CLASS_STATS, SIM, type CombatClass } from '../../src/sim/config';
import { newMatch, place } from '../../tests/unit/simHelpers';
import fs from 'node:fs';

const FOES: CombatClass[][] = [
  ['knight', 'archer'], ['warrior', 'mage'], ['assassin', 'knight'], ['cavalry', 'archer'], ['support', 'knight'],
  ['warrior', 'warrior', 'archer'], ['assassin', 'assassin'], ['mage', 'warrior'], ['tank'], ['cavalry', 'support'],
  ['warrior', 'warrior', 'warrior'], ['archer', 'archer'],
];
function duel(hero: CombatClass, foes: CombatClass[], seed: number) {
  const s = newMatch(seed);
  for (const t of s.towers) { t.pos = { x: -500, y: t.team === 0 ? -500 : 500 }; }
  let a = seed * 9301 + 49297; const rnd = () => ((a = (a * 233280 + 12345) % 2147483647) / 2147483647);
  const [h] = place(s, 0, hero, { x: 9 + (rnd() - 0.5) * 2, y: 13 + (rnd() - 0.5) });
  const fs_ = foes.flatMap((c, i) => place(s, 1, c, { x: 6.5 + i * 1.6 + (rnd() - 0.5) * 1.6, y: 18 + rnd() * 2.5 }));
  const spent = foes.reduce((a, c) => a + CLASS_STATS[c].cost, 0);
  for (let i = 0; i < 20 * 60; i++) {
    step(s);
    const heroAlive = h.state !== 'dead';
    const foesAlive = fs_.filter((u) => u.state !== 'dead');
    if (!heroAlive || foesAlive.length === 0) break;
  }
  const heroAlive = h.state !== 'dead';
  const leftFoeValue = fs_.filter((u) => u.state !== 'dead').reduce((a, u) => a + (CLASS_STATS[u.combatClass].cost / CLASS_STATS[u.combatClass].count) * (u.hp / u.maxHp), 0);
  // spirit-trade margin: +ve good for hero (value left on board after the fight, normalised by what each side paid)
  const heroLeft = heroAlive ? CLASS_STATS[hero].cost * (h.hp / h.maxHp) : 0;
  return { win: heroAlive, margin: (heroLeft - leftFoeValue) / ((CLASS_STATS[hero].cost + spent) / 2), spent };
}
it('duels', () => {
  const variants: Record<string, { heavy?: object; sim?: object }> = JSON.parse(process.env.VARIANTS ?? '{"current":{}}');
  const base = { ...CLASS_STATS.heavy }; const simBase = { ...SIM };
  const out: Record<string, unknown> = {};
  for (const [name, v] of Object.entries(variants)) {
    Object.assign(CLASS_STATS.heavy, base, v.heavy ?? {}); Object.assign(SIM as object, simBase, v.sim ?? {});
    const rows = FOES.map((f) => { let w = 0, m = 0; for (let sd = 1; sd <= 16; sd++) { const r = duel('heavy', f, sd); w += +r.win; m += r.margin; } return { foes: f.join('+'), spirit: f.reduce((a, c) => a + CLASS_STATS[c].cost, 0), winRate: +(w / 16).toFixed(2), margin: +(m / 16).toFixed(2) }; });
    // reference: Frost Golem (tank, cost 6) against the same sets
    out[name] = { stats: { ...CLASS_STATS.heavy, slamEvery: SIM.groundSlamEvery, stun: SIM.stunSec }, winRate: +(rows.reduce((a, r) => a + r.winRate, 0) / rows.length).toFixed(3), avgMargin: +(rows.reduce((a, r) => a + r.margin, 0) / rows.length).toFixed(3), rows };
  }
  Object.assign(CLASS_STATS.heavy, base); Object.assign(SIM as object, simBase);
  const ref: Record<string, number> = {};
  for (const c of ['tank', 'knight', 'mage'] as CombatClass[]) { let w = 0, n = 0; for (const f of FOES) for (let sd = 1; sd <= 3; sd++) { w += +duel(c, f, sd).win; n++; } ref[c] = +(w / n).toFixed(3); }
  out.referenceWinRates = ref;
  fs.writeFileSync(process.env.OUT ?? '/tmp/duels.json', JSON.stringify(out, null, 1));
  for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(k === 'referenceWinRates' ? v : { winRate: (v as any).winRate, avgMargin: (v as any).avgMargin }));
}, 1_800_000);
