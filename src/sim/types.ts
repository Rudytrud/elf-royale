// Contract between the deterministic combat simulation and everything else
// (renderer, HUD, AI, future multiplayer server). The sim owns these objects;
// consumers treat them as read-only snapshots.
import type { CombatClass, TowerKind } from './config';

export type Team = 0 | 1; // 0 = bottom (local player), 1 = top (opponent)

export interface Vec2 { x: number; y: number }

export interface CardDef {
  characterId: string; // CharacterConfig.id
  combatClass: CombatClass;
  cost: number; // from CLASS_STATS (never cosmetics/market data)
}

export interface PlayerState {
  team: Team;
  spirit: number; // float, 0..max
  deck: CardDef[]; // length 8, fixed order
  hand: CardDef[]; // length 4
  next: CardDef; // next card into the hand
  queue: CardDef[]; // remaining rotation order (cycle)
  crowns: number; // towers destroyed (castle = 3)
  deployments: number;
}

export type UnitState = 'spawning' | 'moving' | 'attacking' | 'dead';

export interface Unit {
  id: number;
  team: Team;
  characterId: string;
  combatClass: CombatClass;
  pos: Vec2;
  facing: number; // radians, 0 = +x
  hp: number;
  maxHp: number;
  state: UnitState;
  targetId: number | null; // unit or tower id
  attackCooldown: number; // seconds until next attack
  lastAttackTick: number; // tick of most recent attack start (renderer triggers anim)
  lastHitTick: number; // tick last damaged (renderer: hit reaction)
  slowUntilTick: number;
  charging: boolean; // cavalry charge / elf dash active
  spawnTick: number;
  deathTick: number; // -1 while alive
}

export interface Tower {
  id: number; // towers use ids 1..6, units start at 100
  team: Team;
  kind: TowerKind;
  slot: 'L' | 'R' | 'C';
  pos: Vec2;
  hp: number;
  maxHp: number;
  radius: number;
  active: boolean; // castle activates when damaged or a side tower falls
  targetId: number | null;
  attackCooldown: number;
  lastAttackTick: number;
  destroyedTick: number; // -1 while standing
}

export interface Projectile {
  id: number;
  team: Team;
  kind: 'arrow' | 'magic' | 'cannonball' | 'snowball' | 'tower_bolt' | 'castle_bolt';
  from: Vec2;
  pos: Vec2;
  targetId: number;
  targetPos: Vec2; // last known target position
  speed: number;
  damage: number;
  splash: number;
  slows: boolean;
  spawnTick: number;
}

export type SimEvent =
  | { t: 'deploy'; tick: number; team: Team; characterId: string; pos: Vec2; unitIds: number[] }
  | { t: 'attack'; tick: number; sourceId: number; targetId: number; melee: boolean }
  | { t: 'damage'; tick: number; targetId: number; amount: number; pos: Vec2; crit: boolean }
  | { t: 'splash'; tick: number; pos: Vec2; radius: number; kind: Projectile['kind'] | 'cleave' | 'slam' }
  | { t: 'death'; tick: number; unitId: number; pos: Vec2 }
  | { t: 'tower_destroyed'; tick: number; towerId: number; team: Team; kind: TowerKind }
  | { t: 'ability'; tick: number; unitId: number; ability: string }
  | { t: 'phase'; tick: number; phase: MatchPhase }
  | { t: 'end'; tick: number; winner: Team | null; reason: EndReason };

export type MatchPhase = 'regular' | 'double' | 'overtime' | 'ended';
export type EndReason = 'castle' | 'crowns' | 'overtime_tower' | 'tiebreak_hp' | 'draw';

export interface MatchResult {
  winner: Team | null; // null = draw
  reason: EndReason;
  crowns: [number, number];
  durationTicks: number;
}

export interface SimState {
  tick: number;
  phase: MatchPhase;
  timeLeftSec: number; // regular time left, or overtime left during overtime
  players: [PlayerState, PlayerState];
  units: Unit[];
  towers: Tower[];
  projectiles: Projectile[];
  events: SimEvent[]; // events produced during the LAST step only
  result: MatchResult | null;
  seed: number;
}

export type Command =
  | { type: 'deploy'; team: Team; handIndex: number; pos: Vec2; clientSeq?: number };

export type CommandResult =
  | { ok: true }
  | { ok: false; reason: 'insufficient_spirit' | 'invalid_position' | 'invalid_card' | 'match_over' | 'rate_limited' | 'duplicate' };
