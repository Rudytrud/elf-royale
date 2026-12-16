// Deterministic fixed-timestep combat simulation for Elf Royale.
// Pure TypeScript: no DOM, no three.js, no Date/Math.random. Same seed + same
// command sequence (applied at the same ticks) => identical state.
import { ARENA, CLASS_STATS, MATCH, SIM, TOWERS, type CombatClass } from './config';
import type {
  CardDef, Command, CommandResult, EndReason, MatchPhase, PlayerState, Projectile,
  SimEvent, SimState, Team, Tower, Unit, Vec2,
} from './types';
import type { RosterEntry } from '../game/characterConfig';

export const DT = 1 / MATCH.tickRate;
const W = ARENA.width;
const H = ARENA.height;
const RIVER0 = ARENA.riverY0;
const RIVER1 = ARENA.riverY1;
const BRIDGE_C = ARENA.bridges[0].halfWidth - 0.2; // max |x - bridge.x| for a unit centre on a bridge
const SPAWN_TICKS = Math.round(SIM.spawnDelaySec * MATCH.tickRate);
const DOUBLE_TICK = MATCH.doubleSpiritAtSec * MATCH.tickRate;
const REGULAR_END_TICK = MATCH.durationSec * MATCH.tickRate;
const OVERTIME_END_TICK = (MATCH.durationSec + MATCH.overtimeSec) * MATCH.tickRate;
const SLOW_TICKS = Math.round(SIM.slowSec * MATCH.tickRate);
const STUN_TICKS = Math.round(SIM.stunSec * MATCH.tickRate);
const LINGER_TICKS = Math.round(SIM.deadUnitLingerSec * MATCH.tickRate);
const STUCK_TICKS = Math.round(SIM.stuckCheckSec * MATCH.tickRate);
const FIRST_UNIT_ID = 100;

// ------------------------------------------------------------------ helpers

/** Build a playable card from a roster entry. Cost comes ONLY from CLASS_STATS. */
export function cardFromRoster(entry: RosterEntry): CardDef {
  const combatClass = entry.config.combatClass;
  return { characterId: entry.config.id, combatClass, cost: CLASS_STATS[combatClass].cost };
}

/** Cost of a card as the sim sees it (ignores any tampered `cost` field). */
export function cardCost(card: CardDef): number {
  return CLASS_STATS[card.combatClass].cost;
}

function rand(s: SimState): number {
  let t = (s.rngState = (s.rngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const other = (t: Team): Team => (t === 0 ? 1 : 0);
/** Converts a y coordinate in a team's own perspective (0 = own back line) to world y. */
export const ownY = (team: Team, y: number) => (team === 0 ? y : H - y);

export function towerId(team: Team, slot: 'L' | 'R' | 'C'): number {
  return team * 3 + (slot === 'L' ? 1 : slot === 'R' ? 2 : 3);
}

export function getTower(s: SimState, id: number): Tower | undefined {
  return id >= 1 && id <= 6 ? s.towers[id - 1] : undefined;
}

export function getUnit(s: SimState, id: number): Unit | undefined {
  // units are kept sorted by id; binary search
  const u = s.units;
  let lo = 0, hi = u.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (u[m].id === id) return u[m];
    if (u[m].id < id) lo = m + 1; else hi = m - 1;
  }
  return undefined;
}

type Entity = Unit | Tower;
const isTower = (e: Entity): e is Tower => (e as Tower).kind !== undefined;
const entRadius = (e: Entity) => (isTower(e) ? e.radius : e.radius);
export const isAlive = (e: Entity | undefined): boolean =>
  !!e && (isTower(e) ? e.destroyedTick < 0 && e.hp > 0 : e.state !== 'dead' && e.hp > 0);

export function getEntity(s: SimState, id: number): Entity | undefined {
  return id < FIRST_UNIT_ID ? getTower(s, id) : getUnit(s, id);
}

/** Spirit per second for the current phase. */
export function spiritRate(s: SimState): number {
  const base = 1 / MATCH.spiritRegenSec;
  return s.phase === 'double' || s.phase === 'overtime' ? base * 2 : base;
}

// ------------------------------------------------------------------ deploy zones

export interface Rect { x0: number; y0: number; x1: number; y1: number }

/** Rectangles (world coords) where `team` may currently deploy. Renderer draws these. */
export function deployZones(s: SimState, team: Team): Rect[] {
  const m = ARENA.deployMarginY;
  const zones: Rect[] = [];
  if (team === 0) zones.push({ x0: m, y0: m, x1: W - m, y1: RIVER0 - m });
  else zones.push({ x0: m, y0: RIVER1 + m, x1: W - m, y1: H - m });
  const enemy = other(team);
  for (const slot of ['L', 'R'] as const) {
    const t = getTower(s, towerId(enemy, slot))!;
    if (t.destroyedTick < 0) continue;
    const x0 = slot === 'L' ? m : W / 2;
    const x1 = slot === 'L' ? W / 2 : W - m;
    if (team === 0) zones.push({ x0, y0: RIVER1 + m, x1, y1: RIVER1 + SIM.pocketDepth });
    else zones.push({ x0, y0: RIVER0 - SIM.pocketDepth, x1, y1: RIVER0 - m });
  }
  return zones;
}

/** True if `pos` is a legal deploy point for `team` right now. */
export function isValidDeployPos(s: SimState, team: Team, pos: Vec2): boolean {
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return false;
  if (!deployZones(s, team).some((r) => pos.x >= r.x0 && pos.x <= r.x1 && pos.y >= r.y0 && pos.y <= r.y1)) return false;
  for (const t of s.towers) if (t.destroyedTick < 0 && dist(t.pos, pos) < t.radius + 0.25) return false;
  return true;
}

/** Validate a deploy without applying it (HUD previews, AI planning). */
export function canDeploy(s: SimState, cmd: Command): CommandResult {
  if (s.result) return { ok: false, reason: 'match_over' };
  if (!cmd || cmd.type !== 'deploy' || (cmd.team !== 0 && cmd.team !== 1)) return { ok: false, reason: 'invalid_card' };
  const p = s.players[cmd.team];
  if (cmd.clientSeq !== undefined && p.usedSeqs.includes(cmd.clientSeq)) return { ok: false, reason: 'duplicate' };
  if (!Number.isInteger(cmd.handIndex) || cmd.handIndex < 0 || cmd.handIndex >= p.hand.length) return { ok: false, reason: 'invalid_card' };
  if (p.lastDeployTick >= 0 && s.tick - p.lastDeployTick < MATCH.deployCooldownTicks) return { ok: false, reason: 'rate_limited' };
  if (!isValidDeployPos(s, cmd.team, cmd.pos)) return { ok: false, reason: 'invalid_position' };
  if (cardCost(p.hand[cmd.handIndex]) > p.spirit + 1e-9) return { ok: false, reason: 'insufficient_spirit' };
  return { ok: true };
}

// ------------------------------------------------------------------ creation

export interface CreateMatchOpts {
  seed: number;
  decks: [CardDef[], CardDef[]];
  /** Shuffle each deck's starting order with the seeded RNG. Default false: deck order = rotation order. */
  shuffle?: boolean;
}

export function createMatch(opts: CreateMatchOpts): SimState {
  const s: SimState = {
    tick: 0,
    phase: 'regular',
    timeLeftSec: MATCH.durationSec,
    players: [null as unknown as PlayerState, null as unknown as PlayerState],
    units: [],
    towers: [],
    projectiles: [],
    events: [],
    result: null,
    seed: opts.seed,
    rngState: (opts.seed ^ 0x9e3779b9) | 0,
    nextId: FIRST_UNIT_ID,
    pendingEvents: [],
  };
  for (const team of [0, 1] as Team[]) {
    const raw = opts.decks[team];
    if (!raw || raw.length !== MATCH.deckSize) throw new Error(`deck for team ${team} must have ${MATCH.deckSize} cards`);
    for (const c of raw) if (!CLASS_STATS[c.combatClass]) throw new Error(`unknown combat class ${c.combatClass}`);
    const deck = raw.map((c) => ({ characterId: c.characterId, combatClass: c.combatClass, cost: CLASS_STATS[c.combatClass].cost }));
    const order = deck.slice();
    if (opts.shuffle) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand(s) * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    s.players[team] = {
      team,
      spirit: MATCH.startSpirit,
      deck,
      hand: order.slice(0, MATCH.handSize),
      next: order[MATCH.handSize],
      queue: order.slice(MATCH.handSize + 1),
      crowns: 0,
      deployments: 0,
      lastDeployTick: -1,
      usedSeqs: [],
      spiritSpent: 0,
    };
    for (const l of TOWERS.layout) {
      const st = TOWERS[l.kind];
      s.towers.push({
        id: towerId(team, l.id as 'L' | 'R' | 'C'),
        team,
        kind: l.kind,
        slot: l.id as 'L' | 'R' | 'C',
        pos: { x: l.x, y: ownY(team, l.y) },
        hp: st.hp,
        maxHp: st.hp,
        radius: st.radius,
        active: l.kind !== 'castle',
        targetId: null,
        attackCooldown: 0,
        lastAttackTick: -1,
        destroyedTick: -1,
      });
    }
  }
  s.pendingEvents.push({ t: 'phase', tick: 0, phase: 'regular' });
  return s;
}

// ------------------------------------------------------------------ commands

export function applyCommand(s: SimState, cmd: Command): CommandResult {
  const v = canDeploy(s, cmd);
  if (!v.ok) return v;
  const p = s.players[cmd.team];
  const card = p.hand[cmd.handIndex];
  const cost = cardCost(card);
  p.spirit -= cost;
  p.spiritSpent += cost;
  // rotation: played card -> back of queue; `next` takes the same hand slot
  p.hand[cmd.handIndex] = p.next;
  p.queue.push(card);
  p.next = p.queue.shift()!;
  p.lastDeployTick = s.tick;
  p.deployments++;
  if (cmd.clientSeq !== undefined) {
    p.usedSeqs.push(cmd.clientSeq);
    if (p.usedSeqs.length > 512) p.usedSeqs.shift();
  }
  const ids = spawnCard(s, cmd.team, card, { x: cmd.pos.x, y: cmd.pos.y });
  s.pendingEvents.push({ t: 'deploy', tick: s.tick, team: cmd.team, characterId: card.characterId, pos: { x: cmd.pos.x, y: cmd.pos.y }, unitIds: ids });
  return { ok: true };
}

/** Test/benchmark only: spawn a card's units without spending Spirit (used by the ?crowd= stress scene). */
export function debugSpawnCard(s: SimState, team: Team, card: CardDef, pos: Vec2): number[] { return spawnCard(s, team, card, pos); }

function spawnCard(s: SimState, team: Team, card: CardDef, pos: Vec2): number[] {
  const st = CLASS_STATS[card.combatClass];
  const ids: number[] = [];
  const deployId = s.nextId;
  for (let i = 0; i < st.count; i++) {
    const off = st.count === 1 ? 0 : (i - (st.count - 1) / 2) * (st.radius * 2.2);
    const p = { x: clamp(pos.x + off, st.radius, W - st.radius), y: pos.y };
    const u: Unit = {
      id: s.nextId++,
      team,
      characterId: card.characterId,
      combatClass: card.combatClass,
      pos: p,
      facing: team === 0 ? Math.PI / 2 : -Math.PI / 2,
      hp: st.hp,
      maxHp: st.hp,
      state: 'spawning',
      targetId: null,
      attackCooldown: 0,
      lastAttackTick: -1,
      lastHitTick: -1,
      slowUntilTick: -1,
      stunUntilTick: -1,
      charging: false,
      spawnTick: s.tick,
      deathTick: -1,
      radius: st.radius,
      lane: p.x < W / 2 || (p.x === W / 2 && team === 0) ? 'L' : 'R',
      deployId,
      slowFactor: 0,
      moveDist: 0,
      shots: 0,
      firstHitDone: false,
      progressPos: { x: p.x, y: p.y },
      progressTick: s.tick,
      nudgeUntilTick: -1,
      nudgeDir: { x: 0, y: 0 },
      stuckNudges: 0,
      ghostUntilTick: -1,
      lastNudgeTick: -1,
      kills: 0,
      damageDealt: 0,
    };
    pushOutOfTowers(s, u);
    s.units.push(u);
    ids.push(u.id);
  }
  return ids;
}

// ------------------------------------------------------------------ step

export function step(s: SimState): void {
  s.events = s.pendingEvents;
  s.pendingEvents = [];
  if (s.result) return;
  s.tick++;
  const ev = s.events;

  // phase transitions that affect regen
  if (s.phase === 'regular' && s.tick >= DOUBLE_TICK) {
    s.phase = 'double';
    ev.push({ t: 'phase', tick: s.tick, phase: 'double' });
  }
  // spirit
  const regen = spiritRate(s) * DT;
  for (const p of s.players) p.spirit = Math.min(MATCH.maxSpirit, p.spirit + regen);

  const prev = new Map<number, Vec2>();
  for (const u of s.units) prev.set(u.id, { x: u.pos.x, y: u.pos.y });

  // spawning
  for (const u of s.units) {
    if (u.state === 'spawning' && s.tick - u.spawnTick >= SPAWN_TICKS) {
      u.state = 'moving';
      u.progressPos = { x: u.pos.x, y: u.pos.y };
      u.progressTick = s.tick;
      ev.push({ t: 'spawned', tick: s.tick, unitId: u.id });
    }
  }

  updateTowers(s);
  for (const u of s.units) if (u.state !== 'dead' && u.state !== 'spawning') updateUnit(s, u);
  updateProjectiles(s);
  separate(s);
  for (const u of s.units) if (u.state !== 'dead') legalize(s, u, prev.get(u.id) ?? u.pos);
  detectStuck(s);
  // drop references to anything that died this tick (no one keeps aiming at corpses)
  for (const u of s.units) {
    if (u.targetId !== null && (u.state === 'dead' || !isAlive(getEntity(s, u.targetId)))) {
      u.targetId = null;
      if (u.state === 'attacking') u.state = 'moving';
    }
  }
  for (const t of s.towers) if (t.targetId !== null && (t.destroyedTick >= 0 || !isAlive(getUnit(s, t.targetId)))) t.targetId = null;

  // purge long-dead units
  if (s.units.some((u) => u.state === 'dead' && s.tick - u.deathTick > LINGER_TICKS)) {
    s.units = s.units.filter((u) => !(u.state === 'dead' && s.tick - u.deathTick > LINGER_TICKS));
  }
  checkEnd(s);
  s.timeLeftSec = s.phase === 'overtime'
    ? Math.max(0, (OVERTIME_END_TICK - s.tick) / MATCH.tickRate)
    : s.phase === 'ended' ? 0 : Math.max(0, (REGULAR_END_TICK - s.tick) / MATCH.tickRate);
}

// ------------------------------------------------------------------ end conditions

/** Lowest hp fraction among a team's standing towers (castle included). 0 if none stand. */
export function lowestTowerHpFrac(s: SimState, team: Team): number {
  let m = Infinity;
  for (const t of s.towers) if (t.team === team && t.destroyedTick < 0) m = Math.min(m, t.hp / t.maxHp);
  return m === Infinity ? 0 : m;
}

function endMatch(s: SimState, winner: Team | null, reason: EndReason) {
  s.result = {
    winner,
    reason,
    crowns: [s.players[0].crowns, s.players[1].crowns],
    durationTicks: s.tick,
    lowestTowerHp: [lowestTowerHpFrac(s, 0), lowestTowerHpFrac(s, 1)],
  };
  setPhase(s, 'ended');
  s.events.push({ t: 'end', tick: s.tick, winner, reason });
}

function setPhase(s: SimState, phase: MatchPhase) {
  s.phase = phase;
  s.events.push({ t: 'phase', tick: s.tick, phase });
}

function checkEnd(s: SimState) {
  const c0 = getTower(s, towerId(0, 'C'))!.destroyedTick >= 0;
  const c1 = getTower(s, towerId(1, 'C'))!.destroyedTick >= 0;
  if (c0 && c1) return endMatch(s, null, 'draw');
  if (c1) return endMatch(s, 0, 'castle');
  if (c0) return endMatch(s, 1, 'castle');
  const [a, b] = [s.players[0].crowns, s.players[1].crowns];
  if (s.phase === 'overtime') {
    if (a !== b) return endMatch(s, a > b ? 0 : 1, 'overtime_tower');
    if (s.tick >= OVERTIME_END_TICK) {
      // Tiebreak: each team's weakest standing tower (lowest hp %) is compared;
      // the team whose weakest tower is LOWER loses. Exactly equal => draw.
      const h0 = lowestTowerHpFrac(s, 0), h1 = lowestTowerHpFrac(s, 1);
      if (Math.abs(h0 - h1) < 1e-9) return endMatch(s, null, 'draw');
      return endMatch(s, h0 > h1 ? 0 : 1, 'tiebreak_hp');
    }
    return;
  }
  if (s.tick >= REGULAR_END_TICK) {
    if (a !== b) return endMatch(s, a > b ? 0 : 1, 'crowns');
    setPhase(s, 'overtime');
  }
}

// ------------------------------------------------------------------ damage

function damage(s: SimState, target: Entity, amount: number, crit: boolean, sourceId: number) {
  if (!isAlive(target)) return;
  let amt = amount;
  if (!isTower(target) && CLASS_STATS[target.combatClass].ability === 'shield_wall' && target.hp > target.maxHp * 0.5) {
    amt *= 1 - SIM.shieldWallReduction;
  }
  amt = Math.max(1, Math.round(amt));
  target.hp = Math.max(0, target.hp - amt);
  s.events.push({ t: 'damage', tick: s.tick, targetId: target.id, amount: amt, pos: { x: target.pos.x, y: target.pos.y }, crit });
  const src = sourceId >= FIRST_UNIT_ID ? getUnit(s, sourceId) : undefined;
  if (src) src.damageDealt += amt;
  if (isTower(target)) {
    if (target.kind === 'castle' && !target.active) activate(s, target);
    if (target.hp <= 0) destroyTower(s, target);
  } else {
    target.lastHitTick = s.tick;
    if (target.hp <= 0) {
      target.state = 'dead';
      target.deathTick = s.tick;
      target.targetId = null;
      target.charging = false;
      if (src) src.kills++;
      s.events.push({ t: 'death', tick: s.tick, unitId: target.id, pos: { x: target.pos.x, y: target.pos.y } });
    }
  }
}

function activate(s: SimState, t: Tower) {
  if (t.active || t.destroyedTick >= 0) return;
  t.active = true;
  s.events.push({ t: 'tower_active', tick: s.tick, towerId: t.id });
}

function destroyTower(s: SimState, t: Tower) {
  if (t.destroyedTick >= 0) return;
  t.destroyedTick = s.tick;
  t.hp = 0;
  t.targetId = null;
  const enemy = s.players[other(t.team)];
  if (t.kind === 'castle') enemy.crowns = 3;
  else enemy.crowns = Math.min(3, enemy.crowns + 1);
  s.events.push({ t: 'tower_destroyed', tick: s.tick, towerId: t.id, team: t.team, kind: t.kind });
  if (t.kind !== 'castle') activate(s, getTower(s, towerId(t.team, 'C'))!);
}

function applySlow(s: SimState, u: Unit, amount: number) {
  if (u.state === 'dead') return;
  u.slowUntilTick = s.tick + SLOW_TICKS;
  u.slowFactor = Math.max(amount, u.slowUntilTick > s.tick ? u.slowFactor : 0);
  s.events.push({ t: 'slow', tick: s.tick, unitId: u.id, untilTick: u.slowUntilTick });
}

function applyStun(s: SimState, u: Unit) {
  const until = s.tick + STUN_TICKS;
  if (until <= u.stunUntilTick) return;
  u.stunUntilTick = until; u.charging = false;
  s.events.push({ t: 'stun', tick: s.tick, unitId: u.id, untilTick: until });
}

const slowMul = (s: SimState, u: Unit) => (u.slowUntilTick > s.tick ? 1 - u.slowFactor : 1);

/** Damage every enemy of `team` within `radius` of `c` (edge-inclusive). */
function splashDamage(s: SimState, team: Team, c: Vec2, radius: number, amount: number, crit: boolean, sourceId: number, primary: Entity | null) {
  if (primary && isAlive(primary)) damage(s, primary, amount, crit, sourceId);
  for (const u of s.units) {
    if (u.team === team || u === primary || u.state === 'dead') continue;
    if (dist(u.pos, c) <= radius + u.radius) damage(s, u, amount, crit, sourceId);
  }
  for (const t of s.towers) {
    if (t.team === team || t === primary || t.destroyedTick >= 0) continue;
    if (dist(t.pos, c) <= radius + t.radius) damage(s, t, amount, crit, sourceId);
  }
}

// ------------------------------------------------------------------ towers

function updateTowers(s: SimState) {
  for (const t of s.towers) {
    if (t.destroyedTick >= 0) continue;
    if (t.attackCooldown > 0) t.attackCooldown -= DT;
    if (!t.active) continue;
    const st = TOWERS[t.kind];
    let tgt = t.targetId !== null ? getUnit(s, t.targetId) : undefined;
    if (!tgt || !isAlive(tgt) || dist(tgt.pos, t.pos) - tgt.radius > st.range) {
      tgt = undefined;
      let best = Infinity;
      for (const u of s.units) {
        if (u.team === t.team || u.state === 'dead') continue;
        const d = dist(u.pos, t.pos) - u.radius;
        if (d <= st.range && d < best) { best = d; tgt = u; }
      }
    }
    t.targetId = tgt ? tgt.id : null;
    if (tgt && t.attackCooldown <= 0) {
      t.attackCooldown += st.interval;
      if (t.attackCooldown < 0) t.attackCooldown = st.interval;
      t.lastAttackTick = s.tick;
      s.events.push({ t: 'attack', tick: s.tick, sourceId: t.id, targetId: tgt.id, melee: false });
      fire(s, t.team, t.id, t.pos, tgt, t.kind === 'castle' ? 'castle_bolt' : 'tower_bolt', SIM.towerProjectileSpeed, st.damage, 0, false, false);
    } else if (!tgt && t.attackCooldown < 0) t.attackCooldown = 0;
  }
}

function fire(s: SimState, team: Team, sourceId: number, from: Vec2, tgt: Entity, kind: Projectile['kind'], speed: number, dmg: number, splash: number, slows: boolean, crit: boolean) {
  s.projectiles.push({
    id: s.nextId++, team, kind, from: { x: from.x, y: from.y }, pos: { x: from.x, y: from.y },
    targetId: tgt.id, targetPos: { x: tgt.pos.x, y: tgt.pos.y }, speed, damage: dmg, splash, slows,
    spawnTick: s.tick, sourceId, crit,
  });
}

function updateProjectiles(s: SimState) {
  if (!s.projectiles.length) return;
  const keep: Projectile[] = [];
  for (const p of s.projectiles) {
    const tgt = getEntity(s, p.targetId);
    const alive = isAlive(tgt);
    if (alive) p.targetPos = { x: tgt!.pos.x, y: tgt!.pos.y };
    const dx = p.targetPos.x - p.pos.x, dy = p.targetPos.y - p.pos.y;
    const d = Math.hypot(dx, dy);
    const stepLen = p.speed * DT;
    const hitDist = alive && tgt && isTower(tgt) ? tgt.radius * 0.6 : 0.15;
    if (d <= stepLen + hitDist) {
      p.pos = { x: p.targetPos.x, y: p.targetPos.y };
      impact(s, p, alive ? tgt! : null);
    } else {
      p.pos = { x: p.pos.x + (dx / d) * stepLen, y: p.pos.y + (dy / d) * stepLen };
      keep.push(p);
    }
  }
  s.projectiles = keep;
}

function impact(s: SimState, p: Projectile, tgt: Entity | null) {
  if (p.splash > 0) {
    s.events.push({ t: 'splash', tick: s.tick, pos: { x: p.pos.x, y: p.pos.y }, radius: p.splash, kind: p.kind });
    splashDamage(s, p.team, p.pos, p.splash, p.damage, p.crit, p.sourceId, tgt);
  } else if (tgt) {
    damage(s, tgt, p.damage, p.crit, p.sourceId);
  }
  if (p.slows && tgt && !isTower(tgt)) applySlow(s, tgt, SIM.slowAmount);
}

// ------------------------------------------------------------------ unit AI (targeting / movement / attacks)

const edgeDist = (u: Unit, e: Entity) => dist(u.pos, e.pos) - u.radius - entRadius(e);

/** Rough walking distance from `a` to `b` honoring the river (via the cheaper bridge). */
function pathDist(a: Vec2, b: Vec2): number {
  const sa = sideOf(a.y), sb = sideOf(b.y);
  if (sa === sb || sa === 2 || sb === 2) return dist(a, b);
  let best = Infinity;
  for (const br of ARENA.bridges) {
    const e = { x: br.x, y: sa === 0 ? RIVER0 : RIVER1 };
    const x = { x: br.x, y: sa === 0 ? RIVER1 : RIVER0 };
    best = Math.min(best, dist(a, e) + (RIVER1 - RIVER0) + dist(x, b));
  }
  return best;
}

/** 0 = bottom bank, 1 = top bank, 2 = river band. */
function sideOf(y: number): 0 | 1 | 2 {
  return y <= RIVER0 ? 0 : y >= RIVER1 ? 1 : 2;
}

function defaultTower(s: SimState, u: Unit): Tower | undefined {
  let best: Tower | undefined, bd = Infinity;
  for (const t of s.towers) {
    if (t.team === u.team || t.destroyedTick >= 0) continue;
    let d = pathDist(u.pos, t.pos);
    // stay in lane: prefer the lane tower until it falls
    if (t.kind !== 'castle' && t.slot !== u.lane) d += 6;
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

function canTarget(u: Unit, e: Entity): boolean {
  if (!isAlive(e) || e.team === u.team) return false;
  if (CLASS_STATS[u.combatClass].targets === 'structures' && !isTower(e)) return false;
  return true;
}

function chooseTarget(s: SimState, u: Unit, current: Entity | null): Entity | null {
  const st = CLASS_STATS[u.combatClass];
  let best: Entity | null = null;
  if (st.targets !== 'structures') {
    let bestScore = Infinity;
    for (const e of s.units) {
      if (e.team === u.team || e.state === 'dead') continue;
      const d = edgeDist(u, e);
      if (d > SIM.sightRange) continue;
      // crossing the river costs extra for melee (they must walk to a bridge)
      const eff = st.projectile || sideOf(e.pos.y) === sideOf(u.pos.y) ? d : pathDist(u.pos, e.pos) - u.radius - e.radius;
      if (eff > SIM.sightRange + 3) continue;
      const score = st.targets === 'low-hp' ? (e.hp / e.maxHp) * 100 + eff * 0.01 : eff;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (st.targets === 'any' && best) {
      // a tower in sight that is nearer than the nearest unit wins
      for (const t of s.towers) {
        if (t.team === u.team || t.destroyedTick >= 0) continue;
        const d = edgeDist(u, t);
        if (d <= SIM.sightRange && d < edgeDist(u, best)) best = t;
      }
    }
    if (st.targets === 'any' && !best) {
      for (const t of s.towers) {
        if (t.team === u.team || t.destroyedTick >= 0) continue;
        const d = edgeDist(u, t);
        if (d <= SIM.sightRange && (!best || d < edgeDist(u, best))) best = t;
      }
    }
  }
  if (!best) best = defaultTower(s, u) ?? null;
  // hysteresis: keep the current target unless the new one is clearly better
  if (current && best && current !== best && canTarget(u, current)) {
    const curIsUnit = !isTower(current), newIsUnit = !isTower(best);
    if (curIsUnit === newIsUnit && st.targets !== 'low-hp') {
      if (edgeDist(u, best) > edgeDist(u, current) - SIM.retargetHysteresis) return current;
    }
  }
  return best;
}

function updateUnit(s: SimState, u: Unit) {
  const st = CLASS_STATS[u.combatClass];
  if (u.stunUntilTick > s.tick) return; // stunned: frozen in place, attack timer paused
  let tgt: Entity | null = u.targetId !== null ? getEntity(s, u.targetId) ?? null : null;
  if (tgt && !canTarget(u, tgt)) tgt = null;
  // committed = already swinging at a target still in reach; otherwise free to retarget
  const committed = u.state === 'attacking' && tgt !== null && edgeDist(u, tgt) <= st.range + 0.25;
  if (!committed) tgt = chooseTarget(s, u, tgt);
  u.targetId = tgt ? tgt.id : null;
  const sm = slowMul(s, u);
  if (u.attackCooldown > 0) u.attackCooldown -= DT * sm;
  if (!tgt) { u.state = 'moving'; u.charging = false; return; }

  const d = edgeDist(u, tgt);
  if (d <= st.range) {
    if (u.state !== 'attacking') {
      u.state = 'attacking';
      u.attackCooldown = Math.max(u.attackCooldown, SIM.firstHitDelaySec);
    }
    u.facing = Math.atan2(tgt.pos.y - u.pos.y, tgt.pos.x - u.pos.x);
    if (u.attackCooldown <= 0) attack(s, u, tgt);
    return;
  }

  // ---- moving
  u.state = 'moving';
  if (st.ability === 'elf_charge' && !u.firstHitDone) {
    const want = d <= SIM.elfChargeRange;
    if (want && !u.charging) s.events.push({ t: 'ability', tick: s.tick, unitId: u.id, ability: 'elf_charge' });
    u.charging = want;
  }
  if (st.ability === 'charge' && !u.charging && u.moveDist >= SIM.cavalryChargeDist) {
    u.charging = true;
    s.events.push({ t: 'ability', tick: s.tick, unitId: u.id, ability: 'charge' });
  }
  let speed = st.speed * sm;
  if (u.charging) speed *= st.ability === 'elf_charge' ? SIM.elfChargeSpeedMul : SIM.cavalryChargeSpeedMul;
  let wp = waypoint(u, tgt.pos);
  if (!st.projectile && wp === tgt.pos && d < 3) wp = attackSlot(s, u, tgt, st.range);
  let dir = norm({ x: wp.x - u.pos.x, y: wp.y - u.pos.y });
  dir = steerAroundTowers(s, u, dir, wp, tgt);
  dir = steerAroundUnits(s, u, dir, tgt);
  if (u.nudgeUntilTick > s.tick) dir = norm({ x: dir.x + u.nudgeDir.x * 1.3, y: dir.y + u.nudgeDir.y * 1.3 });
  let stepLen = speed * DT;
  const remaining = d - st.range + 0.02;
  if (remaining < stepLen && dist(wp, tgt.pos) < 1e-6) stepLen = Math.max(0, remaining);
  u.pos.x += dir.x * stepLen;
  u.pos.y += dir.y * stepLen;
  if (dir.x || dir.y) u.facing = Math.atan2(dir.y, dir.x);
  u.moveDist += stepLen;
}

function attackSlot(s: SimState, u: Unit, tgt: Entity, range: number): Vec2 {
  const ring = entRadius(tgt) + u.radius + range * 0.7;
  let th = Math.atan2(u.pos.y - tgt.pos.y, u.pos.x - tgt.pos.x);
  for (const o of s.units) {
    if (o === u || o.team !== u.team || o.state === 'dead' || o.targetId !== tgt.id || CLASS_STATS[o.combatClass].projectile) continue;
    const od = dist(o.pos, tgt.pos);
    if (od > ring + o.radius + 1.0) continue;
    const need = 2 * Math.asin(Math.min(1, (u.radius + o.radius) * 1.6 / (2 * ring)));
    let dth = th - Math.atan2(o.pos.y - tgt.pos.y, o.pos.x - tgt.pos.x);
    dth = Math.atan2(Math.sin(dth), Math.cos(dth));
    if (Math.abs(dth) < need) th += (dth >= 0 ? 1 : -1) * (need - Math.abs(dth));
  }
  return { x: tgt.pos.x + Math.cos(th) * ring, y: tgt.pos.y + Math.sin(th) * ring };
}

function attack(s: SimState, u: Unit, tgt: Entity) {
  const st = CLASS_STATS[u.combatClass];
  u.attackCooldown += st.interval;
  if (u.attackCooldown < 0) u.attackCooldown = st.interval;
  u.lastAttackTick = s.tick;
  u.shots++;
  let dmg = st.damage;
  let crit = false;
  const isMelee = !st.projectile;
  s.events.push({ t: 'attack', tick: s.tick, sourceId: u.id, targetId: tgt.id, melee: isMelee });

  switch (st.ability) {
    case 'elf_charge':
      if (!u.firstHitDone) {
        u.firstHitDone = true;
        if (u.charging) { dmg *= SIM.elfChargeDamageMul; crit = true; }
        u.charging = false;
      }
      break;
    case 'charge':
      if (u.charging) {
        dmg *= SIM.cavalryChargeDamageMul; crit = true;
        s.events.push({ t: 'ability', tick: s.tick, unitId: u.id, ability: 'charge_hit' });
      }
      u.charging = false;
      break;
    case 'backstab':
      if (!isTower(tgt) && tgt.hp < tgt.maxHp * 0.5) {
        dmg *= SIM.backstabMul; crit = true;
        s.events.push({ t: 'ability', tick: s.tick, unitId: u.id, ability: 'backstab' });
      }
      break;
  }
  u.moveDist = 0;

  if (st.projectile) {
    fire(s, u.team, u.id, u.pos, tgt, st.projectile.kind, st.projectile.speed, dmg, st.splash, st.ability === 'frostbite', crit);
    if (st.ability === 'volley' && u.shots % 4 === 0) {
      // second arrow: another enemy in range if any, else the same target
      let alt: Entity = tgt, bd = Infinity;
      for (const e of s.units) {
        if (e === tgt || !canTarget(u, e)) continue;
        const d = edgeDist(u, e);
        if (d <= st.range && d < bd) { bd = d; alt = e; }
      }
      fire(s, u.team, u.id, { x: u.pos.x + 0.2, y: u.pos.y }, alt, st.projectile.kind, st.projectile.speed, dmg, 0, false, false);
      s.events.push({ t: 'ability', tick: s.tick, unitId: u.id, ability: 'volley' });
    }
    return;
  }

  // melee
  if (st.ability === 'ground_slam' && u.shots % SIM.groundSlamEvery === 0) {
    const slamDmg = dmg * SIM.groundSlamDamageMul;
    s.events.push({ t: 'splash', tick: s.tick, pos: { x: u.pos.x, y: u.pos.y }, radius: SIM.groundSlamRadius, kind: 'ground_slam' });
    s.events.push({ t: 'ability', tick: s.tick, unitId: u.id, ability: 'ground_slam' });
    for (const e of s.units) {
      if (e.team === u.team || e.state === 'dead') continue;
      if (dist(e.pos, u.pos) > SIM.groundSlamRadius + e.radius) continue;
      damage(s, e, slamDmg, true, u.id);
      if ((e.state as string) !== 'dead') applyStun(s, e);
    }
    if (isTower(tgt)) damage(s, tgt, dmg * SIM.groundSlamTowerMul, true, u.id);
  } else if (st.ability === 'cleave') {
    const dir = norm({ x: tgt.pos.x - u.pos.x, y: tgt.pos.y - u.pos.y });
    const c = { x: u.pos.x + dir.x * (u.radius + SIM.cleaveReach), y: u.pos.y + dir.y * (u.radius + SIM.cleaveReach) };
    s.events.push({ t: 'splash', tick: s.tick, pos: c, radius: st.splash, kind: 'cleave' });
    s.events.push({ t: 'ability', tick: s.tick, unitId: u.id, ability: 'cleave' });
    splashDamage(s, u.team, c, st.splash, dmg, crit, u.id, tgt);
  } else {
    damage(s, tgt, dmg, crit, u.id);
  }
  if (st.ability === 'elf_charge' && crit && !isTower(tgt) && tgt.radius < 0.75 && tgt.state !== 'dead') {
    const dir = norm({ x: tgt.pos.x - u.pos.x, y: tgt.pos.y - u.pos.y });
    const from = { x: tgt.pos.x, y: tgt.pos.y };
    tgt.pos.x += dir.x * SIM.knockback;
    tgt.pos.y += dir.y * SIM.knockback;
    legalize(s, tgt, from);
    s.events.push({ t: 'knockback', tick: s.tick, unitId: tgt.id, from, to: { x: tgt.pos.x, y: tgt.pos.y } });
  }
  if (st.ability === 'frost_slam') {
    s.events.push({ t: 'splash', tick: s.tick, pos: { x: u.pos.x, y: u.pos.y }, radius: SIM.frostSlamRadius, kind: 'slam' });
    s.events.push({ t: 'ability', tick: s.tick, unitId: u.id, ability: 'frost_slam' });
    for (const e of s.units) {
      if (e.team !== u.team && e.state !== 'dead' && dist(e.pos, u.pos) <= SIM.frostSlamRadius + e.radius) applySlow(s, e, SIM.slowAmount);
    }
  }
}

// ------------------------------------------------------------------ navigation

function norm(v: Vec2): Vec2 {
  const l = Math.hypot(v.x, v.y);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l } : { x: 0, y: 0 };
}

function nearestBridge(x: number) {
  return Math.abs(x - ARENA.bridges[0].x) <= Math.abs(x - ARENA.bridges[1].x) ? ARENA.bridges[0] : ARENA.bridges[1];
}

/** Next point to walk toward on the way to `dest`, crossing the river only via bridges. */
function waypoint(u: Unit, dest: Vec2): Vec2 {
  const su = sideOf(u.pos.y), sd = sideOf(dest.y);
  if (su === 2) {
    const b = nearestBridge(u.pos.x);
    if (sd === 2 && Math.abs(dest.x - b.x) <= BRIDGE_C) return dest;
    const up = dest.y >= u.pos.y;
    return { x: b.x + clamp(u.pos.x - b.x, -BRIDGE_C * 0.6, BRIDGE_C * 0.6), y: up ? RIVER1 + 0.6 : RIVER0 - 0.6 };
  }
  if (su === sd) return dest;
  if (sd === 2 && Math.abs(dest.x - nearestBridge(dest.x).x) <= BRIDGE_C && Math.abs(u.pos.x - nearestBridge(dest.x).x) <= BRIDGE_C) return dest;
  // choose the bridge with the shorter total walk
  let best: { x: number; halfWidth: number } = ARENA.bridges[0], bc = Infinity;
  for (const b of ARENA.bridges) {
    const ey = su === 0 ? RIVER0 - 0.4 : RIVER1 + 0.4;
    const xy = su === 0 ? RIVER1 + 0.4 : RIVER0 - 0.4;
    const c = Math.hypot(u.pos.x - b.x, u.pos.y - ey) + Math.hypot(dest.x - b.x, dest.y - xy);
    if (c < bc) { bc = c; best = b; }
  }
  const edgeY = su === 0 ? RIVER0 : RIVER1;
  const nearEdge = Math.abs(u.pos.y - edgeY) <= 1.2;
  if (nearEdge && Math.abs(u.pos.x - best.x) <= BRIDGE_C * 0.8) {
    return { x: u.pos.x, y: su === 0 ? RIVER1 + 0.6 : RIVER0 - 0.6 };
  }
  return { x: best.x, y: su === 0 ? RIVER0 - 0.4 : RIVER1 + 0.4 };
}

function steerAroundTowers(s: SimState, u: Unit, dir: Vec2, wp: Vec2, tgt: Entity): Vec2 {
  if (!dir.x && !dir.y) return dir;
  const toWp = dist(u.pos, wp);
  let hit: Tower | null = null, hitProj = Infinity, hitLat = 0;
  for (const t of s.towers) {
    if (t.destroyedTick >= 0 || t === tgt) continue;
    const cx = t.pos.x - u.pos.x, cy = t.pos.y - u.pos.y;
    const R = t.radius + u.radius + 0.15;
    const proj = cx * dir.x + cy * dir.y;
    if (proj <= 0 || proj > toWp + R) continue;
    const lat = dir.x * cy - dir.y * cx;
    if (Math.abs(lat) >= R) continue;
    if (proj < hitProj) { hitProj = proj; hit = t; hitLat = lat; }
  }
  if (!hit) return dir;
  const cx = hit.pos.x - u.pos.x, cy = hit.pos.y - u.pos.y;
  const d = Math.hypot(cx, cy);
  const R = hit.radius + u.radius + 0.15;
  const base = Math.atan2(cy, cx);
  const side = hitLat > 0 ? -1 : hitLat < 0 ? 1 : (u.pos.x < hit.pos.x ? 1 : -1) * (u.team === 0 ? 1 : -1);
  const off = d <= R ? Math.PI / 2 : Math.asin(R / d);
  const a = base + side * off;
  return { x: Math.cos(a), y: Math.sin(a) };
}

function steerAroundUnits(s: SimState, u: Unit, dir: Vec2, tgt: Entity): Vec2 {
  if (!dir.x && !dir.y) return dir;
  let ax = 0, ay = 0;
  for (const o of s.units) {
    if (o === u || o === tgt || o.state === 'dead') continue;
    const cx = o.pos.x - u.pos.x, cy = o.pos.y - u.pos.y;
    if (Math.abs(cx) > 3 || Math.abs(cy) > 3) continue;
    const R = o.radius + u.radius;
    const proj = cx * dir.x + cy * dir.y;
    if (proj <= 0 || proj > R + 0.9) continue;
    const blocking = o.state !== 'moving' || o.team !== u.team || CLASS_STATS[o.combatClass].speed < CLASS_STATS[u.combatClass].speed * 0.9;
    if (!blocking) continue;
    const lat = dir.x * cy - dir.y * cx;
    if (Math.abs(lat) >= R) continue;
    // sidestep to the side away from the blocker
    const side = lat > 0.02 ? -1 : lat < -0.02 ? 1 : (u.id % 2 ? 1 : -1);
    const w = (1 - Math.abs(lat) / R) * (1.2 - proj / (R + 0.9));
    ax += -dir.y * side * w;
    ay += dir.x * side * w;
  }
  if (!ax && !ay) return dir;
  return norm({ x: dir.x + ax, y: dir.y + ay });
}

// spawning units are planted; attacking units resist a little; big movers shove small ones
const MASS_MUL: Record<Unit['state'], number> = { spawning: 4, attacking: 1.5, moving: 1, dead: 1 };

function separate(s: SimState) {
  const us = s.units;
  for (let i = 0; i < us.length; i++) {
    const a = us[i];
    if (a.state === 'dead') continue;
    for (let j = i + 1; j < us.length; j++) {
      const b = us[j];
      if (b.state === 'dead') continue;
      if (a.ghostUntilTick > s.tick || b.ghostUntilTick > s.tick) continue;
      const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y;
      const R = a.radius + b.radius;
      if (Math.abs(dx) >= R || Math.abs(dy) >= R) continue;
      let d = Math.hypot(dx, dy);
      if (d >= R) continue;
      let nx: number, ny: number;
      if (d < 1e-6) { nx = (a.id + b.id) % 2 ? 1 : -1; ny = 0; d = 0; } else { nx = dx / d; ny = dy / d; }
      const overlap = (R - d) * 0.5;
      const ma = a.radius * a.radius * MASS_MUL[a.state];
      const mb = b.radius * b.radius * MASS_MUL[b.state];
      const wa = mb / (ma + mb), wb = ma / (ma + mb);
      a.pos.x -= nx * overlap * wa; a.pos.y -= ny * overlap * wa;
      b.pos.x += nx * overlap * wb; b.pos.y += ny * overlap * wb;
    }
  }
}

function pushOutOfTowers(s: SimState, u: Unit) {
  for (const t of s.towers) {
    if (t.destroyedTick >= 0) continue;
    const R = t.radius + u.radius;
    const dx = u.pos.x - t.pos.x, dy = u.pos.y - t.pos.y;
    const d = Math.hypot(dx, dy);
    if (d >= R) continue;
    if (d < 1e-6) { u.pos.y = t.pos.y + (t.team === 0 ? R : -R); continue; }
    u.pos.x = t.pos.x + (dx / d) * R;
    u.pos.y = t.pos.y + (dy / d) * R;
  }
}

/** Keep a unit inside the arena, out of tower footprints and off the river (except bridges). */
function legalize(s: SimState, u: Unit, prev: Vec2) {
  if (!Number.isFinite(u.pos.x) || !Number.isFinite(u.pos.y)) { u.pos.x = prev.x; u.pos.y = prev.y; }
  pushOutOfTowers(s, u);
  u.pos.x = clamp(u.pos.x, u.radius, W - u.radius);
  u.pos.y = clamp(u.pos.y, u.radius, H - u.radius);
  if (u.pos.y > RIVER0 && u.pos.y < RIVER1) {
    const b = nearestBridge(u.pos.x);
    if (Math.abs(u.pos.x - b.x) > BRIDGE_C) {
      if (prev.y <= RIVER0) u.pos.y = RIVER0;
      else if (prev.y >= RIVER1) u.pos.y = RIVER1;
      else u.pos.x = clamp(u.pos.x, b.x - BRIDGE_C, b.x + BRIDGE_C);
    }
  }
}

function detectStuck(s: SimState) {
  for (const u of s.units) {
    if (u.state !== 'moving') {
      u.progressPos = { x: u.pos.x, y: u.pos.y };
      u.progressTick = s.tick;
      continue;
    }
    if (dist(u.pos, u.progressPos) > 0.6) {
      u.progressPos = { x: u.pos.x, y: u.pos.y };
      u.progressTick = s.tick;
    } else if (s.tick - u.progressTick > STUCK_TICKS) {
      const tgt = u.targetId !== null ? getEntity(s, u.targetId) : undefined;
      const to = tgt ? norm({ x: tgt.pos.x - u.pos.x, y: tgt.pos.y - u.pos.y }) : { x: 0, y: u.team === 0 ? 1 : -1 };
      const side = rand(s) < 0.5 ? -1 : 1;
      u.nudgeDir = { x: -to.y * side, y: to.x * side };
      u.nudgeUntilTick = s.tick + 25;
      // second strike within a short window: ghost through other units briefly (head-on bridge jams)
      if (u.stuckNudges > 0 && s.tick - u.lastNudgeTick < STUCK_TICKS * 3) u.ghostUntilTick = s.tick + 40;
      u.lastNudgeTick = s.tick;
      u.progressTick = s.tick;
      u.stuckNudges++;
    }
  }
}

// ------------------------------------------------------------------ convenience

/** Advance until the match ends or `maxTicks` elapse. Optional per-tick hook (AI). */
export function runUntilEnd(s: SimState, maxTicks = OVERTIME_END_TICK + 10, onTick?: (s: SimState) => void): void {
  for (let i = 0; i < maxTicks && !s.result; i++) {
    onTick?.(s);
    step(s);
  }
}

export const MATCH_TICKS = { double: DOUBLE_TICK, regularEnd: REGULAR_END_TICK, overtimeEnd: OVERTIME_END_TICK, spawn: SPAWN_TICKS } as const;
export type { CombatClass };
