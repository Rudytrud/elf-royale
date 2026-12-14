import { createMatch, applyCommand, step, getUnit } from '../../src/sim/sim';
import { CLASS_STATS, type CombatClass } from '../../src/sim/config';
import type { CardDef, SimState, Team, Unit, Vec2 } from '../../src/sim/types';
import { starterDeck } from '../../src/game/deck';

export function newMatch(seed = 1): SimState {
  return createMatch({ seed, decks: [starterDeck(), starterDeck()] });
}

export const card = (cls: CombatClass): CardDef => ({ characterId: `test:${cls}`, combatClass: cls, cost: CLASS_STATS[cls].cost });

/** Test helper: put a unit of `cls` on the board for `team` at `pos`, already done spawning. */
export function place(s: SimState, team: Team, cls: CombatClass, pos: Vec2): Unit[] {
  const p = s.players[team];
  p.hand[0] = card(cls);
  p.spirit = 10;
  p.lastDeployTick = -1;
  const deployPos = team === 0 ? { x: 9, y: 10 } : { x: 9, y: 22 };
  const r = applyCommand(s, { type: 'deploy', team, handIndex: 0, pos: deployPos });
  if (!r.ok) throw new Error('place failed: ' + r.reason);
  const units = s.units.slice(-CLASS_STATS[cls].count);
  units.forEach((u, i) => {
    u.pos = { x: pos.x + i * 0.9, y: pos.y };
    u.progressPos = { ...u.pos };
    u.state = 'moving';
  });
  return units;
}

export function run(s: SimState, ticks: number, each?: (s: SimState) => void) {
  for (let i = 0; i < ticks && !s.result; i++) { step(s); each?.(s); }
}

export { getUnit };
