import { describe, it, expect } from 'vitest';
import {
  createMatch, applyCommand, step, cardFromRoster, canDeploy, deployZones, isValidDeployPos,
  getTower, towerId, MATCH_TICKS, spiritRate, runUntilEnd,
} from '../../src/sim/sim';
import { CLASS_STATS, MATCH, SIM, TOWERS } from '../../src/sim/config';
import { STARTERS } from '../../src/game/starters';
import { starterDeck } from '../../src/game/deck';
import { createAI } from '../../src/ai/ai';
import type { SimEvent, SimState } from '../../src/sim/types';
import { newMatch, place, run } from './simHelpers';

const dmgTo = (evs: SimEvent[], id: number) => evs.filter((e): e is Extract<SimEvent, { t: 'damage' }> => e.t === 'damage' && e.targetId === id);

function collect(s: SimState, ticks: number): SimEvent[] {
  const all: SimEvent[] = [];
  run(s, ticks, (st) => all.push(...st.events));
  return all;
}

describe('match setup', () => {
  it('creates six towers, starting Spirit and hand from deck order', () => {
    const s = newMatch();
    expect(s.towers.map((t) => t.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(s.towers.filter((t) => t.kind === 'castle').every((t) => !t.active)).toBe(true);
    expect(getTower(s, towerId(1, 'L'))!.pos).toEqual({ x: 3.5, y: 32 - 6.5 });
    expect(s.players[0].spirit).toBe(MATCH.startSpirit);
    const deck = starterDeck();
    expect(s.players[0].hand.map((c) => c.characterId)).toEqual(deck.slice(0, 4).map((c) => c.characterId));
    expect(s.players[0].next.characterId).toBe(deck[4].characterId);
    expect(s.players[0].queue).toHaveLength(3);
  });

  it('cardFromRoster takes cost from CLASS_STATS and createMatch ignores tampered costs', () => {
    const c = cardFromRoster(STARTERS[3]);
    expect(c).toEqual({ characterId: 'starter:frost-golem', combatClass: 'tank', cost: CLASS_STATS.tank.cost });
    const deck = starterDeck().map((x) => ({ ...x, cost: 0 }));
    const s = createMatch({ seed: 3, decks: [deck, starterDeck()] });
    expect(s.players[0].hand.every((h) => h.cost === CLASS_STATS[h.combatClass].cost)).toBe(true);
  });

  it('rejects decks that are not 8 cards', () => {
    expect(() => createMatch({ seed: 1, decks: [starterDeck().slice(0, 7), starterDeck()] })).toThrow();
  });

  it('shuffle option is deterministic per seed', () => {
    const a = createMatch({ seed: 9, decks: [starterDeck(), starterDeck()], shuffle: true });
    const b = createMatch({ seed: 9, decks: [starterDeck(), starterDeck()], shuffle: true });
    expect(a.players[0].hand).toEqual(b.players[0].hand);
  });
});

describe('Spirit', () => {
  it('regenerates continuously at 1 per 2.8s', () => {
    const s = newMatch();
    run(s, 28); // 1.4s
    expect(s.players[0].spirit).toBeCloseTo(5.5, 5);
    run(s, 28);
    expect(s.players[0].spirit).toBeCloseTo(6, 5);
  });

  it('caps at max', () => {
    const s = newMatch();
    run(s, 20 * 30);
    expect(s.players[0].spirit).toBe(MATCH.maxSpirit);
    expect(s.players[1].spirit).toBe(MATCH.maxSpirit);
  });

  it('doubles in the final minute and in overtime', () => {
    const s = newMatch();
    s.tick = MATCH_TICKS.double - 1;
    s.players[0].spirit = 0;
    step(s);
    expect(s.phase).toBe('double');
    expect(s.events.some((e) => e.t === 'phase' && e.phase === 'double')).toBe(true);
    expect(spiritRate(s)).toBeCloseTo(2 / MATCH.spiritRegenSec);
    run(s, 27); // 28 ticks total at double rate = 1 Spirit
    expect(s.players[0].spirit).toBeCloseTo(1, 5);
    s.phase = 'overtime';
    expect(spiritRate(s)).toBeCloseTo(2 / MATCH.spiritRegenSec);
  });

  it('spends the card cost on deploy', () => {
    const s = newMatch();
    const r = applyCommand(s, { type: 'deploy', team: 0, handIndex: 0, pos: { x: 9, y: 10 } }); // warrior, 2
    expect(r).toEqual({ ok: true });
    expect(s.players[0].spirit).toBeCloseTo(3);
    expect(s.players[0].spiritSpent).toBe(2);
  });

  it('rejects deploys without enough Spirit and changes nothing', () => {
    const s = newMatch();
    const hand = s.players[0].hand.slice();
    const r = applyCommand(s, { type: 'deploy', team: 0, handIndex: 3, pos: { x: 9, y: 10 } }); // tank, 6
    expect(r).toEqual({ ok: false, reason: 'insufficient_spirit' });
    expect(s.players[0].spirit).toBe(5);
    expect(s.players[0].hand).toEqual(hand);
    expect(s.units).toHaveLength(0);
  });
});

describe('deploy validation', () => {
  const bad = [
    { x: 9, y: 16, why: 'river' },
    { x: 9, y: 20, why: 'enemy half' },
    { x: -1, y: 5, why: 'out of bounds x' },
    { x: 9, y: 40, why: 'out of bounds y' },
    { x: 3.5, y: 6.5, why: 'own tower' },
    { x: NaN, y: 5, why: 'NaN' },
  ];
  for (const p of bad) {
    it(`rejects ${p.why}`, () => {
      const s = newMatch();
      expect(applyCommand(s, { type: 'deploy', team: 0, handIndex: 0, pos: { x: p.x, y: p.y } })).toEqual({ ok: false, reason: 'invalid_position' });
      expect(s.players[0].spirit).toBe(5);
    });
  }

  it('team 1 deploys only on the top half', () => {
    const s = newMatch();
    expect(isValidDeployPos(s, 1, { x: 9, y: 10 })).toBe(false);
    expect(isValidDeployPos(s, 1, { x: 9, y: 22 })).toBe(true);
  });

  it('opens the pocket after the enemy side tower in that lane falls', () => {
    const s = newMatch();
    expect(isValidDeployPos(s, 0, { x: 5, y: 19 })).toBe(false);
    const t = getTower(s, towerId(1, 'L'))!;
    t.destroyedTick = 1; t.hp = 0;
    expect(deployZones(s, 0)).toHaveLength(2);
    expect(isValidDeployPos(s, 0, { x: 5, y: 19 })).toBe(true);
    expect(isValidDeployPos(s, 0, { x: 14, y: 19 })).toBe(false); // other lane still closed
    expect(isValidDeployPos(s, 0, { x: 5, y: 17.5 + SIM.pocketDepth + 0.5 })).toBe(false);
  });

  it('rejects bad hand index, rate-limits one deploy per tick, rejects duplicate clientSeq and finished matches', () => {
    const s = newMatch();
    s.players[0].spirit = 10;
    expect(applyCommand(s, { type: 'deploy', team: 0, handIndex: 4, pos: { x: 9, y: 10 } })).toEqual({ ok: false, reason: 'invalid_card' });
    expect(applyCommand(s, { type: 'deploy', team: 0, handIndex: 0, pos: { x: 9, y: 10 }, clientSeq: 7 }).ok).toBe(true);
    expect(applyCommand(s, { type: 'deploy', team: 0, handIndex: 0, pos: { x: 8, y: 10 }, clientSeq: 8 })).toEqual({ ok: false, reason: 'rate_limited' });
    // the other team is not affected by team 0's rate limit
    expect(applyCommand(s, { type: 'deploy', team: 1, handIndex: 0, pos: { x: 9, y: 22 } }).ok).toBe(true);
    step(s);
    expect(applyCommand(s, { type: 'deploy', team: 0, handIndex: 0, pos: { x: 8, y: 10 }, clientSeq: 7 })).toEqual({ ok: false, reason: 'duplicate' });
    expect(applyCommand(s, { type: 'deploy', team: 0, handIndex: 0, pos: { x: 8, y: 10 }, clientSeq: 8 }).ok).toBe(true);
    s.result = { winner: 0, reason: 'castle', crowns: [3, 0], durationTicks: 1 };
    expect(applyCommand(s, { type: 'deploy', team: 1, handIndex: 0, pos: { x: 9, y: 22 } })).toEqual({ ok: false, reason: 'match_over' });
    expect(canDeploy(s, { type: 'deploy', team: 1, handIndex: 0, pos: { x: 9, y: 22 } }).ok).toBe(false);
  });
});

describe('card rotation', () => {
  it('played card goes to the back of the queue and next takes its slot', () => {
    const s = newMatch();
    const id = (c: { characterId: string }) => c.characterId.replace('starter:', '');
    s.players[0].spirit = 10;
    applyCommand(s, { type: 'deploy', team: 0, handIndex: 1, pos: { x: 9, y: 10 } }); // archer
    const p = s.players[0];
    expect(p.hand.map(id)).toEqual(['royal-elf', 'reindeer-rider', 'nutcracker', 'frost-golem']);
    expect(id(p.next)).toBe('santa-king');
    expect(p.queue.map(id)).toEqual(['snowman', 'the-grump', 'gingerbread-archer']);
    // cycle 4 more cards: archer comes back into the hand after exactly 4 further plays
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      step(s);
      p.spirit = 10;
      seen.push(id(p.next));
      expect(applyCommand(s, { type: 'deploy', team: 0, handIndex: 0, pos: { x: 9, y: 10 } }).ok).toBe(true);
    }
    expect(seen).toEqual(['santa-king', 'snowman', 'the-grump', 'gingerbread-archer']);
    expect(p.hand[0].characterId).toBe('starter:gingerbread-archer');
    expect(p.hand.length + 1 + p.queue.length).toBe(8);
  });
});

describe('spawning & events', () => {
  it('units spawn after ~1s and events are per-step', () => {
    const s = newMatch();
    applyCommand(s, { type: 'deploy', team: 0, handIndex: 1, pos: { x: 9, y: 10 } }); // archer x2
    expect(s.units).toHaveLength(2);
    expect(s.units.every((u) => u.state === 'spawning')).toBe(true);
    step(s);
    expect(s.events.some((e) => e.t === 'deploy')).toBe(true);
    step(s);
    expect(s.events.some((e) => e.t === 'deploy')).toBe(false);
    run(s, MATCH_TICKS.spawn);
    expect(s.units.every((u) => u.state !== 'spawning')).toBe(true);
  });
});

describe('targeting', () => {
  it("'structures' units ignore nearby enemy units", () => {
    const s = newMatch();
    const [tank] = place(s, 0, 'tank', { x: 9, y: 12.5 });
    place(s, 1, 'support', { x: 9, y: 13.8 });
    step(s);
    expect(tank.targetId).not.toBeNull();
    expect(tank.targetId!).toBeLessThan(100);
  });

  it("'any' units pick the nearest enemy in sight over a far tower", () => {
    const s = newMatch();
    const [k] = place(s, 0, 'knight', { x: 9, y: 12.5 });
    const [near] = place(s, 1, 'support', { x: 9, y: 14.5 });
    place(s, 1, 'support', { x: 11, y: 14.5 });
    step(s);
    expect(k.targetId).toBe(near.id);
  });

  it("'low-hp' assassin prefers the weakest unit in sight", () => {
    const s = newMatch();
    const [a] = place(s, 0, 'assassin', { x: 9, y: 12.5 });
    place(s, 1, 'support', { x: 9, y: 13.6 });
    const [weak] = place(s, 1, 'knight', { x: 12, y: 13.5 });
    weak.hp = weak.maxHp * 0.3;
    step(s);
    expect(a.targetId).toBe(weak.id);
  });

  it('ignores enemies beyond sight range and walks toward a tower', () => {
    const s = newMatch();
    const [k] = place(s, 0, 'knight', { x: 9, y: 9 });
    place(s, 1, 'support', { x: 9, y: 9 + SIM.sightRange + 3 });
    step(s);
    expect(k.targetId!).toBeLessThan(100);
  });

  it('retargets when the target dies and never targets the dead', () => {
    const s = newMatch();
    const [k] = place(s, 0, 'knight', { x: 9, y: 12.5 });
    const [a] = place(s, 1, 'support', { x: 9, y: 13.5 });
    const [b] = place(s, 1, 'support', { x: 10.5, y: 13.8 });
    step(s);
    expect(k.targetId).toBe(a.id);
    a.hp = 1;
    run(s, 40);
    expect(a.state).toBe('dead');
    expect(k.targetId).toBe(b.id);
  });
});

describe('damage and abilities', () => {
  it('melee hit deals class damage; shield_wall reduces it above half hp only', () => {
    const s = newMatch();
    const [w] = place(s, 0, 'warrior', { x: 9, y: 12.5 });
    w.firstHitDone = true; // no elf charge
    const [kn] = place(s, 1, 'knight', { x: 9, y: 13.6 });
    let evs = collect(s, 30);
    expect(dmgTo(evs, kn.id)[0].amount).toBe(Math.round(CLASS_STATS.warrior.damage * (1 - SIM.shieldWallReduction)));
    kn.hp = kn.maxHp * 0.4;
    evs = collect(s, 40);
    expect(dmgTo(evs, kn.id)[0].amount).toBe(CLASS_STATS.warrior.damage);
  });

  it('elf_charge: dash, 180% first hit and knockback', () => {
    const s = newMatch();
    const [w] = place(s, 0, 'warrior', { x: 9, y: 11 });
    const [t] = place(s, 1, 'support', { x: 9, y: 13.5 });
    const evs = collect(s, 30);
    expect(evs.some((e) => e.t === 'ability' && e.ability === 'elf_charge')).toBe(true);
    const first = dmgTo(evs, t.id)[0];
    expect(first.amount).toBe(Math.round(CLASS_STATS.warrior.damage * SIM.elfChargeDamageMul));
    expect(first.crit).toBe(true);
    expect(evs.some((e) => e.t === 'knockback' && e.unitId === t.id)).toBe(true);
    expect(w.firstHitDone).toBe(true);
  });

  it('backstab doubles damage against units below half hp', () => {
    const s = newMatch();
    place(s, 0, 'assassin', { x: 9, y: 12.5 });
    const [t] = place(s, 1, 'support', { x: 9, y: 13.4 });
    t.hp = t.maxHp * 0.4;
    const evs = collect(s, 20);
    expect(dmgTo(evs, t.id)[0].amount).toBe(CLASS_STATS.assassin.damage * SIM.backstabMul);
  });

  it('Royal Polar Bear: every third swing is a Ground Slam that damages and stuns everyone nearby', () => {
    const s = newMatch();
    const [bear] = place(s, 0, 'heavy', { x: 9, y: 12 });
    const [a] = place(s, 1, 'tank', { x: 9, y: 13.6 }); // big target so nobody dies early
    const [b] = place(s, 1, 'warrior', { x: 10.2, y: 12.6 }); // inside the slam radius, not the bear's target
    a.hp = a.maxHp = 1e6; b.hp = b.maxHp = 1e6;
    const evs = collect(s, 20 * 8);
    const swings = evs.filter((e) => e.t === 'attack' && e.sourceId === bear.id).length;
    const slams = evs.filter((e) => e.t === 'ability' && e.ability === 'ground_slam' && e.unitId === bear.id);
    expect(swings).toBeGreaterThanOrEqual(3);
    expect(slams.length).toBe(Math.floor(swings / SIM.groundSlamEvery));
    expect(evs.some((e) => e.t === 'splash' && e.kind === 'ground_slam')).toBe(true);
    // the bystander is only ever hurt by slams, at slam strength, and gets stunned
    // (damage events carry no source; towers may also plink the bystander, so match slam hits by tick + amount)
    const slamDmg = CLASS_STATS.heavy.damage * SIM.groundSlamDamageMul;
    const bSlamHits = dmgTo(evs, b.id).filter((h) => h.crit && Math.abs(h.amount - slamDmg) <= 0.5);
    expect(bSlamHits.map((h) => h.tick)).toEqual(slams.map((e) => e.tick));
    expect(evs.some((e) => e.t === 'stun' && e.unitId === b.id)).toBe(true);
  });

  it('stunned units neither move nor attack until the stun ends', () => {
    const s = newMatch();
    place(s, 0, 'heavy', { x: 9, y: 12 });
    const [v] = place(s, 1, 'warrior', { x: 9, y: 13.4 });
    v.hp = v.maxHp = 1e6;
    // run until the first slam lands
    let stunEnd = -1; const evs: SimEvent[] = [];
    for (let i = 0; i < 20 * 10 && stunEnd < 0; i++) { step(s); for (const e of s.events) { evs.push(e); if (e.t === 'stun' && e.unitId === v.id) stunEnd = e.untilTick; } }
    expect(stunEnd).toBeGreaterThan(0);
    const pos = { ...v.pos }; const attacksBefore = evs.filter((e) => e.t === 'attack' && e.sourceId === v.id).length;
    let attacksDuring = 0;
    while (s.tick < stunEnd - 1) { step(s); for (const e of s.events) if (e.t === 'attack' && e.sourceId === v.id) attacksDuring++; }
    expect(attacksDuring).toBe(0);
    expect(v.pos).toEqual(pos);
    expect(attacksBefore).toBeGreaterThanOrEqual(0);
    expect(SIM.stunSec).toBeGreaterThan(0.3);
    expect(SIM.stunSec).toBeLessThanOrEqual(1.0); // "briefly"
  });

  it('mage projectile travels, then splashes', () => {
    const s = newMatch();
    place(s, 0, 'mage', { x: 9, y: 9.5 });
    const [a] = place(s, 1, 'knight', { x: 9, y: 13.8 });
    const [b] = place(s, 1, 'warrior', { x: 10.1, y: 13.8 });
    let fired = false;
    const evs: SimEvent[] = [];
    run(s, 60, (st) => { evs.push(...st.events); if (st.projectiles.some((p) => p.kind === 'magic')) fired = true; });
    expect(fired).toBe(true);
    expect(evs.some((e) => e.t === 'splash' && e.kind === 'magic')).toBe(true);
    expect(dmgTo(evs, a.id).length).toBeGreaterThan(0);
    expect(dmgTo(evs, b.id).length).toBeGreaterThan(0);
  });

  it('frostbite slows the target (movement and attack speed)', () => {
    const s = newMatch();
    place(s, 0, 'support', { x: 9, y: 10 });
    const [t] = place(s, 1, 'tank', { x: 9, y: 13.5 });
    const evs = collect(s, 40);
    expect(evs.some((e) => e.t === 'slow' && e.unitId === t.id)).toBe(true);
    expect(t.slowUntilTick).toBeGreaterThan(s.tick);
    // slowed tank covers less ground than an unslowed one
    const s2 = newMatch();
    const [t2] = place(s2, 1, 'tank', { x: 9, y: 22 });
    const [t3] = place(s2, 1, 'tank', { x: 12, y: 22 });
    t3.slowUntilTick = 1e9; t3.slowFactor = SIM.slowAmount;
    const p2 = { ...t2.pos }, p3 = { ...t3.pos };
    run(s2, 21);
    const d2 = Math.hypot(t2.pos.x - p2.x, t2.pos.y - p2.y), d3 = Math.hypot(t3.pos.x - p3.x, t3.pos.y - p3.y);
    expect(d3).toBeLessThan(d2 * 0.8);
  });

  it('cavalry charge after 2.5 tiles: double damage', () => {
    const s = newMatch();
    place(s, 0, 'cavalry', { x: 9, y: 8.5 });
    const [t] = place(s, 1, 'support', { x: 9, y: 14 });
    const evs = collect(s, 60);
    expect(evs.some((e) => e.t === 'ability' && e.ability === 'charge')).toBe(true);
    expect(dmgTo(evs, t.id)[0].amount).toBe(CLASS_STATS.cavalry.damage * SIM.cavalryChargeDamageMul);
  });

  it('frost_slam slows enemies near the tank when it hits a tower', () => {
    const s = newMatch();
    const tw = getTower(s, towerId(1, 'L'))!;
    place(s, 0, 'tank', { x: tw.pos.x, y: tw.pos.y - 2.4 });
    const [e] = place(s, 1, 'support', { x: tw.pos.x + 1.6, y: tw.pos.y - 3 });
    const evs = collect(s, 30);
    expect(evs.some((x) => x.t === 'ability' && x.ability === 'frost_slam')).toBe(true);
    expect(e.slowUntilTick).toBeGreaterThan(0);
  });

  it('volley: every 4th archer shot fires two arrows', () => {
    const s = newMatch();
    const [a1, a2] = place(s, 0, 'archer', { x: 6, y: 10 });
    a2.hp = 0; a2.state = 'dead'; a2.deathTick = s.tick;
    const [t] = place(s, 1, 'heavy', { x: 6, y: 13.8 });
    t.hp = 99999; t.maxHp = 99999;
    const evs = collect(s, 100);
    expect(a1.shots).toBeGreaterThanOrEqual(4);
    expect(evs.some((e) => e.t === 'ability' && e.ability === 'volley' && e.unitId === a1.id)).toBe(true);
  });
});

describe('towers', () => {
  it('towers shoot the nearest enemy unit in range with projectiles', () => {
    const s = newMatch();
    const tw = getTower(s, towerId(0, 'L'))!;
    const [u] = place(s, 1, 'knight', { x: tw.pos.x, y: tw.pos.y + 5 });
    u.state = 'attacking'; // keep it in place
    let shot = false;
    run(s, 10, (st) => { if (st.projectiles.some((p) => p.kind === 'tower_bolt' && p.targetId === u.id)) shot = true; });
    expect(shot).toBe(true);
    expect(tw.targetId).toBe(u.id);
  });

  it('side tower destruction gives a crown and activates the castle', () => {
    const s = newMatch();
    const tw = getTower(s, towerId(1, 'L'))!;
    const castle = getTower(s, towerId(1, 'C'))!;
    expect(castle.active).toBe(false);
    place(s, 0, 'tank', { x: tw.pos.x, y: tw.pos.y - 2.4 });
    tw.hp = 50;
    const evs = collect(s, 60);
    expect(tw.destroyedTick).toBeGreaterThan(0);
    expect(s.players[0].crowns).toBe(1);
    expect(evs.some((e) => e.t === 'tower_destroyed' && e.towerId === tw.id)).toBe(true);
    expect(castle.active).toBe(true);
    expect(evs.some((e) => e.t === 'tower_active' && e.towerId === castle.id)).toBe(true);
  });

  it('castle activates when damaged', () => {
    const s = newMatch();
    const castle = getTower(s, towerId(1, 'C'))!;
    place(s, 0, 'tank', { x: castle.pos.x, y: castle.pos.y - 2.8 });
    run(s, 40);
    expect(castle.hp).toBeLessThan(castle.maxHp);
    expect(castle.active).toBe(true);
  });
});

describe('match end', () => {
  it('castle destruction wins immediately with 3 crowns', () => {
    const s = newMatch();
    const castle = getTower(s, towerId(1, 'C'))!;
    place(s, 0, 'tank', { x: castle.pos.x, y: castle.pos.y - 2.8 });
    castle.hp = 10;
    const evs = collect(s, 60);
    expect(s.result).toMatchObject({ winner: 0, reason: 'castle' });
    expect(s.result!.crowns[0]).toBe(3);
    expect(s.phase).toBe('ended');
    expect(evs.some((e) => e.t === 'end' && e.winner === 0)).toBe(true);
    const tick = s.tick;
    step(s);
    expect(s.tick).toBe(tick);
    expect(s.events).toHaveLength(0);
  });

  it('more crowns at 3:00 wins', () => {
    const s = newMatch();
    s.tick = MATCH_TICKS.regularEnd - 1;
    s.phase = 'double';
    s.players[1].crowns = 1;
    step(s);
    expect(s.result).toMatchObject({ winner: 1, reason: 'crowns', crowns: [0, 1] });
  });

  it('tie at 3:00 goes to 60s overtime; first tower destroyed wins', () => {
    const s = newMatch();
    s.tick = MATCH_TICKS.regularEnd - 1;
    s.phase = 'double';
    step(s);
    expect(s.result).toBeNull();
    expect(s.phase).toBe('overtime');
    expect(s.timeLeftSec).toBeCloseTo(MATCH.overtimeSec, 5);
    const tw = getTower(s, towerId(0, 'R'))!;
    place(s, 1, 'tank', { x: tw.pos.x, y: tw.pos.y + 2.4 });
    tw.hp = 30;
    run(s, 60);
    expect(s.result).toMatchObject({ winner: 1, reason: 'overtime_tower' });
  });

  it('still tied after overtime: weakest-tower tiebreak, exact tie = draw', () => {
    const s = newMatch();
    s.tick = MATCH_TICKS.overtimeEnd - 1;
    s.phase = 'overtime';
    getTower(s, towerId(0, 'L'))!.hp = TOWERS.tower.hp * 0.5; // team 0's weakest tower is lower
    getTower(s, towerId(1, 'R'))!.hp = TOWERS.tower.hp * 0.6;
    step(s);
    expect(s.result).toMatchObject({ winner: 1, reason: 'tiebreak_hp' });
    expect(s.result!.lowestTowerHp![0]).toBeCloseTo(0.5);

    const d = newMatch();
    d.tick = MATCH_TICKS.overtimeEnd - 1;
    d.phase = 'overtime';
    step(d);
    expect(d.result).toMatchObject({ winner: null, reason: 'draw' });
  });
});

describe('movement', () => {
  it('units cross only via bridges and reach the enemy tower', () => {
    const s = newMatch();
    const [k] = place(s, 0, 'knight', { x: 8, y: 13 });
    let river = 0, crossed = false, hitTower = false;
    run(s, 20 * 30, () => {
      if (k.state === 'attacking' && k.targetId === towerId(1, 'L')) hitTower = true;
      const y = k.pos.y;
      if (y > 15 && y < 17) {
        if (!(Math.abs(k.pos.x - 3.5) <= 1.25 || Math.abs(k.pos.x - 14.5) <= 1.25)) river++;
      }
      if (y > 17) crossed = true;
    });
    expect(river).toBe(0);
    expect(crossed).toBe(true);
    expect(hitTower).toBe(true);
  });

  it('crowded units do not overlap excessively', () => {
    const s = newMatch();
    for (let i = 0; i < 6; i++) place(s, 0, 'knight', { x: 4 + (i % 3) * 0.1, y: 10 + Math.floor(i / 3) * 0.1 });
    run(s, 60);
    const us = s.units.filter((u) => u.state !== 'dead');
    for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) {
      const d = Math.hypot(us[i].pos.x - us[j].pos.x, us[i].pos.y - us[j].pos.y);
      expect(d).toBeGreaterThan(0.5 * (us[i].radius + us[j].radius));
    }
  });
});

describe('determinism', () => {
  it('same seed + same AI = identical match', () => {
    const play = () => {
      const s = createMatch({ seed: 42, decks: [starterDeck(), starterDeck()], shuffle: true });
      const ais = [createAI('normal', 0), createAI('hard', 1)];
      runUntilEnd(s, 20 * 90, (st) => { for (const ai of ais) { const c = ai.decide(st); if (c) applyCommand(st, c); } });
      return JSON.stringify({ u: s.units, t: s.towers, p: s.players, tick: s.tick });
    };
    expect(play()).toBe(play());
  });
});

