// AI opponent for Elf Royale. Plays by exactly the same rules as a human:
// it only returns Commands that the caller passes to applyCommand(), it reads
// only what a player can see on screen (board, own hand/Spirit, tower hp) and
// never the opponent's hand or Spirit. Difficulty changes decision quality
// (reaction time, placement precision, counter choice, Spirit discipline),
// never stats or resources. Deterministic: its RNG is seeded from state.seed.
import { ARENA, CLASS_STATS, type CombatClass } from '../sim/config';
import type { Command, SimState, Team, Unit, Vec2 } from '../sim/types';
import { applyCommand, canDeploy, cardCost, getTower, ownY, spiritRate, step, towerId } from '../sim/sim';

const LOOKAHEAD_TICKS = 120;

export type AILevel = 'easy' | 'normal' | 'hard';

export interface AIController {
  level: AILevel;
  team: Team;
  /** Called once per tick before step(). Returns a deploy command or null. */
  decide(state: SimState): Command | null;
}

export interface AIParams {
  reactionTicks: number; // delay before an enemy deployment is "noticed"
  thinkEvery: number; // ticks between evaluations
  actionGap: number; // min ticks between own deploys (hand speed)
  noise: number; // placement noise (tiles)
  attackSpirit: number; // Spirit needed before starting a push
  doubleAttackSpirit: number; // same, during double Spirit / overtime
  quality: number; // 0..1 chance to pick the best counter (else random-ish)
  efficiency: number; // penalty per Spirit over-spent on defense
  idleChance: number; // chance to skip a non-urgent decision (Spirit leaking)
  leakGuard: boolean; // plays something when Spirit is about to cap
  supportPushes: boolean; // adds support behind its own tanks
  punish: boolean; // attacks the other lane after a heavy enemy spend / when the opponent is low
  lookahead: number; // defensive answers checked with a short forward simulation of the visible board (0 = off)
}

export const AI_PARAMS: Record<AILevel, AIParams> = {
  easy: { reactionTicks: 50, thinkEvery: 10, actionGap: 50, noise: 2.0, attackSpirit: 10, doubleAttackSpirit: 9.5, quality: 0.35, efficiency: 0, idleChance: 0.55, leakGuard: false, supportPushes: false, punish: false, lookahead: 0 },
  normal: { reactionTicks: 24, thinkEvery: 4, actionGap: 20, noise: 0.6, attackSpirit: 8.5, doubleAttackSpirit: 6.5, quality: 0.75, efficiency: 0.2, idleChance: 0.08, leakGuard: true, supportPushes: true, punish: true, lookahead: 0 },
  hard: { reactionTicks: 10, thinkEvery: 2, actionGap: 8, noise: 0.15, attackSpirit: 7.5, doubleAttackSpirit: 5, quality: 1, efficiency: 0.35, idleChance: 0, leakGuard: true, supportPushes: true, punish: true, lookahead: 3 },
};

// How well `defender` handles `attacker` (per Spirit of attacker value). 0 = useless.
const C = (o: Partial<Record<CombatClass, number>>) => o as Record<CombatClass, number>;
const COUNTER: Record<CombatClass, Record<CombatClass, number>> = {
  warrior: C({ warrior: 1.0, archer: 1.4, knight: 0.6, tank: 0.9, cavalry: 0.6, mage: 1.3, siege: 1.6, assassin: 1.0, heavy: 0.4, support: 1.2 }),
  archer: C({ warrior: 1.3, archer: 0.9, knight: 1.0, tank: 1.1, cavalry: 1.0, mage: 0.6, siege: 0.9, assassin: 1.3, heavy: 0.9, support: 0.8 }),
  knight: C({ warrior: 1.5, archer: 1.1, knight: 1.0, tank: 1.2, cavalry: 1.3, mage: 0.8, siege: 1.3, assassin: 1.5, heavy: 0.8, support: 1.0 }),
  tank: C({ warrior: 0, archer: 0, knight: 0, tank: 0, cavalry: 0, mage: 0, siege: 0, assassin: 0, heavy: 0, support: 0 }),
  cavalry: C({ warrior: 1.0, archer: 1.4, knight: 0.8, tank: 1.1, cavalry: 1.0, mage: 1.5, siege: 1.6, assassin: 1.0, heavy: 0.6, support: 1.3 }),
  mage: C({ warrior: 1.4, archer: 1.6, knight: 0.9, tank: 0.8, cavalry: 1.0, mage: 0.9, siege: 1.0, assassin: 1.3, heavy: 0.8, support: 1.0 }),
  siege: C({ warrior: 0, archer: 0, knight: 0, tank: 0, cavalry: 0, mage: 0, siege: 0, assassin: 0, heavy: 0, support: 0 }),
  assassin: C({ warrior: 0.9, archer: 1.5, knight: 0.6, tank: 1.0, cavalry: 0.7, mage: 1.5, siege: 1.5, assassin: 1.0, heavy: 0.5, support: 1.2 }),
  heavy: C({ warrior: 1.6, archer: 1.3, knight: 1.4, tank: 1.3, cavalry: 1.4, mage: 1.0, siege: 1.2, assassin: 1.5, heavy: 1.0, support: 1.1 }),
  support: C({ warrior: 1.0, archer: 0.7, knight: 1.0, tank: 1.2, cavalry: 1.2, mage: 0.6, siege: 0.9, assassin: 0.9, heavy: 1.1, support: 0.8 }),
};
// How good a card is at starting a push (win condition value).
const PUSH_VALUE: Record<CombatClass, number> = { tank: 3, heavy: 2.5, siege: 2.2, cavalry: 2, knight: 1.6, mage: 1.3, assassin: 1.2, warrior: 1.0, archer: 1.0, support: 0.8 };

const LANE_X = { L: ARENA.bridges[0].x, R: ARENA.bridges[1].x } as const;
type Lane = 'L' | 'R';
const laneOf = (x: number): Lane => (x < ARENA.width / 2 ? 'L' : 'R');
const unitValue = (u: Unit) => (CLASS_STATS[u.combatClass].cost / CLASS_STATS[u.combatClass].count) * (u.hp / u.maxHp);

function mulberry(seed: number) {
  let a = seed | 0;
  return () => {
    let t = (a = (a + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createAI(level: AILevel, team: Team, opts: { seed?: number; params?: Partial<AIParams> } = {}): AIController {
  const P: AIParams = { ...AI_PARAMS[level], ...opts.params };
  let rng: (() => number) | null = null;
  let seq = 1;
  let nextActionTick = 0;
  let nextLookTick = 0;
  let lastObserveTick = 0;
  let enemySpiritEst = 5; // Spirit counting from visible deploys (what a skilled human does)
  const firstSeen = new Map<number, number>(); // enemy unit id -> tick first seen
  const seenDeploys = new Set<number>();
  const enemyLaneSpend: Record<Lane, number> = { L: 0, R: 0 };
  let punishUntil = -1;
  let punishLane: Lane = 'L';
  const supported = new Set<number>(); // own deployIds already supported
  const enemy: Team = team === 0 ? 1 : 0;
  const oy = (y: number) => ownY(team, y); // world <-> own perspective (involution)

  function observe(s: SimState) {
    if (s.tick !== lastObserveTick) enemySpiritEst = Math.min(10, enemySpiritEst + spiritRate(s) * (s.tick - lastObserveTick) / 20);
    lastObserveTick = s.tick;
    for (const u of s.units) {
      if (u.team !== enemy || firstSeen.has(u.id)) continue;
      firstSeen.set(u.id, s.tick);
      if (!seenDeploys.has(u.deployId)) {
        seenDeploys.add(u.deployId);
        const cost = CLASS_STATS[u.combatClass].cost;
        enemySpiritEst = Math.max(0, enemySpiritEst - cost);
        const lane = laneOf(u.pos.x);
        enemyLaneSpend[lane] += cost;
        if (cost >= 5) { punishUntil = s.tick + 7 * 20; punishLane = lane === 'L' ? 'R' : 'L'; }
      }
    }
    if (firstSeen.size > 400) {
      const alive = new Set(s.units.map((u) => u.id));
      for (const id of firstSeen.keys()) if (!alive.has(id)) firstSeen.delete(id);
    }
  }

  function jitter(p: Vec2): Vec2 {
    if (!P.noise) return p;
    return { x: p.x + (rng!() * 2 - 1) * P.noise, y: p.y + (rng!() * 2 - 1) * P.noise };
  }

  /** Converts an own-perspective point to world coords, clamped to the own half. */
  function toWorld(p: Vec2, allowPocket = false): Vec2 {
    const x = Math.min(17.4, Math.max(0.6, p.x));
    const y = allowPocket ? p.y : Math.min(14.4, Math.max(0.6, p.y));
    return { x, y: oy(y) };
  }

  function tryCmd(s: SimState, handIndex: number, ownPos: Vec2, allowPocket = false, consumeSeq = true): Command | null {
    const base = toWorld(jitter(ownPos), allowPocket);
    const offsets = [[0, 0], [0.8, 0], [-0.8, 0], [0, -0.8], [0, 0.8], [1.5, -1], [-1.5, -1], [0, -2]];
    for (const [dx, dy] of offsets) {
      const pos = { x: base.x + dx, y: base.y + (team === 0 ? dy : -dy) };
      const cmd: Command = { type: 'deploy', team, handIndex, pos, clientSeq: seq };
      if (canDeploy(s, cmd).ok) { if (consumeSeq) seq++; return cmd; }
    }
    return null;
  }


  /** Candidate own-perspective drop points for a defender `st` against lane leader `l`. */
  function placements(s: SimState, st: (typeof CLASS_STATS)[CombatClass], lane: Lane, l: Unit): Vec2[] {
    const T = getTower(s, towerId(team, lane))!;
    const tOwn = T.destroyedTick < 0 ? { x: T.pos.x, y: 6.5 } : { x: 9, y: 3 };
    const leadY = oy(l.pos.y);
    const leadOwn = { x: l.pos.x, y: leadY };
    const leadSt = CLASS_STATS[l.combatClass];
    const behind = { x: tOwn.x + (9 - tOwn.x) * 0.3, y: tOwn.y - 2 };
    const atLead = { x: leadOwn.x + (tOwn.x - leadOwn.x) * 0.25, y: Math.min(14, leadOwn.y - 1.5) };
    const pull = { x: lane === 'L' ? 7 : 11, y: Math.max(8, Math.min(12, leadY - 3.5)) };
    if (st.projectile) return [behind, pull, atLead];
    if (leadSt.targets === 'structures' || leadSt.projectile) return [atLead, pull, behind];
    return [pull, atLead, behind];
  }

  /** Value of the board for this AI after `cmd` (or nothing) and ~6s of play. */
  function lookahead(s: SimState, cmd: Command | null): number {
    const c: SimState = structuredClone({ ...s, events: [], pendingEvents: [] });
    c.players[enemy].spirit = 0; // never peek at the opponent's resources
    if (cmd && !applyCommand(c, { ...cmd, clientSeq: undefined }).ok) return -Infinity;
    for (let i = 0; i < LOOKAHEAD_TICKS && !c.result; i++) step(c);
    if (c.result) return c.result.winner === team ? 1e6 : c.result.winner === null ? 0 : -1e6;
    let v = c.players[team].spirit * 0.9;
    for (const u of c.units) {
      if (u.state === 'dead') continue;
      const val = unitValue(u);
      v += u.team === team ? val : -val * (oy(u.pos.y) < 16 ? 1.4 : 1);
    }
    for (const t of c.towers) {
      const hv = t.destroyedTick >= 0 ? -12 : t.hp / 100;
      v += t.team === team ? hv : -hv;
    }
    return v;
  }

  return {
    level,
    team,
    decide(s: SimState): Command | null {
      const r = rng ?? (rng = mulberry((opts.seed ?? s.seed) ^ (team + 1) * 0x9e3779b1 ^ (level === 'easy' ? 11 : level === 'normal' ? 23 : 37)));
      void r;
      if (s.result) return null;
      observe(s);
      if (s.tick % P.thinkEvery !== team % P.thinkEvery) return null;
      if (s.tick < nextActionTick) return null;
      const me = s.players[team];
      const spirit = me.spirit;
      const double = s.phase === 'double' || s.phase === 'overtime';

      // ---- perception: enemies noticed at least reactionTicks ago
      const threat: Record<Lane, number> = { L: 0, R: 0 };
      const lead: Record<Lane, Unit | null> = { L: null, R: null };
      const enemiesByLane: Record<Lane, Unit[]> = { L: [], R: [] };
      for (const u of s.units) {
        if (u.team !== enemy || u.state === 'dead') continue;
        if (s.tick - (firstSeen.get(u.id) ?? s.tick) < P.reactionTicks) continue;
        const y = oy(u.pos.y);
        if (y > 21) continue;
        const lane = laneOf(u.pos.x);
        threat[lane] += unitValue(u) * (y < 15 ? 1.5 : 1);
        enemiesByLane[lane].push(u);
        if (!lead[lane] || y < oy(lead[lane]!.pos.y)) lead[lane] = u;
      }
      const defense: Record<Lane, number> = { L: 0, R: 0 };
      for (const u of s.units) {
        if (u.team !== team || u.state === 'dead') continue;
        if (CLASS_STATS[u.combatClass].targets === 'structures') continue;
        if (oy(u.pos.y) > 18) continue;
        defense[laneOf(u.pos.x)] += unitValue(u);
      }
      const hand = me.hand.map((c, i) => ({ c, i, cost: cardCost(c), st: CLASS_STATS[c.combatClass] }));
      const affordable = hand.filter((h) => h.cost <= spirit + 1e-9);
      const act = (cmd: Command | null) => { if (cmd) nextActionTick = s.tick + P.actionGap; return cmd; };

      // ---- 1. defend the most threatened lane
      const lanes: Lane[] = threat.L - defense.L * 0.9 >= threat.R - defense.R * 0.9 ? ['L', 'R'] : ['R', 'L'];
      for (const lane of lanes) {
        const need = threat[lane] - defense[lane] * 0.9;
        const l = lead[lane];
        if (!l || need < 1.0) continue;
        const leadY = oy(l.pos.y);
        if (leadY > 19.5) continue; // not close enough yet: wait for it to commit
        if (level === 'easy' && rng() < 0.4) continue; // easy misses some threats
        let best: (typeof hand)[number] | null = null, bestScore = -Infinity;
        for (const h of affordable) {
          let score = 0;
          for (const e of enemiesByLane[lane]) score += COUNTER[h.c.combatClass][e.combatClass] * unitValue(e);
          if (enemiesByLane[lane].length >= 3 && h.st.splash > 0) score += enemiesByLane[lane].length * 0.6;
          if (h.st.targets === 'structures') score = -5;
          score -= P.efficiency * Math.max(0, h.cost - need);
          if (rng() > P.quality) score += rng() * 4;
          if (score > bestScore) { bestScore = score; best = h; }
        }
        const towerDanger = leadY < 12;
        if (!best || bestScore <= 0) {
          if (!towerDanger) continue;
        }
        if (!best) continue;
        if (P.lookahead > 0) {
          // Hard: try the best few answers in a short forward simulation of the
          // visible board (no enemy hand/Spirit is used) and keep the best trade.
          if (s.tick < nextLookTick) continue;
          const ranked = affordable
            .filter((h) => h.st.targets !== 'structures')
            .map((h) => ({ h, sc: enemiesByLane[lane].reduce((a, e) => a + COUNTER[h.c.combatClass][e.combatClass] * unitValue(e), 0) }))
            .sort((a, b) => b.sc - a.sc)
            .slice(0, P.lookahead);
          const baseScore = lookahead(s, null);
          let bestCmd: Command | null = null, bestVal = baseScore + 0.75;
          for (const { h } of ranked) {
            for (const pos of placements(s, h.st, lane, l)) {
              const cmd = tryCmd(s, h.i, pos, false, false);
              if (!cmd) continue;
              const v = lookahead(s, cmd);
              if (v > bestVal) { bestVal = v; bestCmd = cmd; }
            }
          }
          if (!bestCmd) { nextLookTick = s.tick + 10; continue; }
          bestCmd.clientSeq = seq++;
          return act(bestCmd);
        }
        // not enough Spirit for a good answer yet and no immediate danger: wait
        if (!towerDanger && bestScore < need * 0.5 && spirit < 9) continue;
        return act(tryCmd(s, best.i, placements(s, best.st, lane, l)[0]));
      }

      // ---- 2. support an own push that is about to cross the river
      if (P.supportPushes) {
        for (const u of s.units) {
          if (u.team !== team || u.state === 'dead' || supported.has(u.deployId)) continue;
          if (!['tank', 'heavy', 'knight', 'cavalry'].includes(u.combatClass)) continue;
          const y = oy(u.pos.y);
          if (y < 7 || y > 16) continue;
          const sup = affordable
            .filter((h) => h.st.targets !== 'structures' && h.cost <= spirit - (level === 'hard' ? 0 : 1))
            .sort((a, b) => (b.st.projectile ? 1 : 0) - (a.st.projectile ? 1 : 0) || a.cost - b.cost)[0];
          if (!sup) break;
          supported.add(u.deployId);
          return act(tryCmd(s, sup.i, { x: u.pos.x, y: Math.max(2, Math.min(14, y - 2.5)) }));
        }
      }

      // ---- 3. start a push
      const crownsDiff = me.crowns - s.players[enemy].crowns;
      let threshold = double ? P.doubleAttackSpirit : P.attackSpirit;
      if (s.timeLeftSec < 45 && crownsDiff < 0) threshold -= 1.5; // behind late: press
      if (s.timeLeftSec < 45 && crownsDiff > 0 && s.phase !== 'overtime') threshold += 1; // ahead late: hold
      const punishing = P.punish && (s.tick < punishUntil || (enemySpiritEst < 2.5 && spirit >= 4));
      if (punishing) threshold = Math.min(threshold, 5);
      if (spirit + 1e-9 >= Math.min(threshold, 10) && !(rng() < P.idleChance)) {
        // lane: punish lane, else weaker enemy tower, else where the opponent invests less
        const eL = getTower(s, towerId(enemy, 'L'))!, eR = getTower(s, towerId(enemy, 'R'))!;
        const hpL = eL.destroyedTick >= 0 ? 0 : eL.hp / eL.maxHp, hpR = eR.destroyedTick >= 0 ? 0 : eR.hp / eR.maxHp;
        let lane: Lane;
        if (punishing) lane = punishLane;
        else if (Math.abs(hpL - hpR) > 0.08) lane = hpL < hpR ? 'L' : 'R';
        else if (Math.abs(enemyLaneSpend.L - enemyLaneSpend.R) > 4) lane = enemyLaneSpend.L < enemyLaneSpend.R ? 'L' : 'R';
        else lane = rng() < 0.5 ? 'L' : 'R';
        const opts = affordable
          .map((h) => ({ ...h, v: PUSH_VALUE[h.c.combatClass] + (level === 'easy' ? r() * 2 : 0) }))
          .sort((a, b) => b.v - a.v);
        const pick = opts[0];
        if (pick) {
          const x = LANE_X[lane];
          const pocket = (lane === 'L' ? eL : eR).destroyedTick >= 0;
          let pos: Vec2;
          let allowPocket = false;
          if (pick.c.combatClass === 'tank' || pick.c.combatClass === 'heavy') pos = { x: lane === 'L' ? 5.5 : 12.5, y: 1.2 };
          else if (pick.st.projectile && pick.st.targets !== 'structures') pos = { x: x + (lane === 'L' ? 1.5 : -1.5), y: 10.5 };
          else if (pocket && !pick.st.projectile) { pos = { x: lane === 'L' ? 6 : 12, y: 19.5 }; allowPocket = true; }
          else pos = { x, y: 13.8 };
          const cmd = tryCmd(s, pick.i, pos, allowPocket) ?? (allowPocket ? tryCmd(s, pick.i, { x, y: 13.8 }) : null);
          return act(cmd);
        }
      }

      // ---- 4. never sit on full Spirit
      if (P.leakGuard && spirit >= 9.7 && affordable.length) {
        const cheap = affordable.slice().sort((a, b) => a.cost - b.cost)[0];
        const lane: Lane = enemyLaneSpend.L <= enemyLaneSpend.R ? 'L' : 'R';
        return act(tryCmd(s, cheap.i, { x: LANE_X[lane], y: cheap.st.projectile ? 8 : 11 }));
      }
      return null;
    },
  };
}

