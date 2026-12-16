// Centralized, versioned balance configuration. Combat stats NEVER depend on
// token price, market cap, volume or holdings. Bump BALANCE_VERSION on any change.
export const BALANCE_VERSION = '1.2.0'; // see docs/GAME_DESIGN.md "Balance changelog"

// ---- Arena (tile units; 1 tile = 1 world unit). Team 0 = player (bottom), team 1 = enemy (top).
export const ARENA = {
  width: 18,
  height: 32,
  riverY0: 15, // river occupies y in [15,17]
  riverY1: 17,
  bridges: [
    { x: 3.5, halfWidth: 1.25 },
    { x: 14.5, halfWidth: 1.25 },
  ],
  // deployable: own half only (team0: y in [0.5, 14.5]); extended to enemy pocket when that side tower falls
  deployMarginY: 0.5,
} as const;

export const MATCH = {
  tickRate: 20, // fixed simulation timestep (Hz)
  durationSec: 180,
  doubleSpiritAtSec: 120, // final minute
  overtimeSec: 60, // sudden death: first tower destroyed wins
  maxSpirit: 10,
  startSpirit: 5,
  spiritRegenSec: 2.8, // 1 spirit per 2.8s; halved during final minute & overtime
  handSize: 4,
  deckSize: 8,
  deployCooldownTicks: 1, // anti-spam: one deploy per player per tick
} as const;

export type TowerKind = 'castle' | 'tower';
export const TOWERS = {
  tower: { hp: 2000, damage: 75, interval: 0.8, range: 7.5, radius: 1.5 },
  castle: { hp: 3600, damage: 95, interval: 1.0, range: 7, radius: 2.0 },
  // positions for team 0; team 1 mirrored (y -> height - y)
  layout: [
    { id: 'L', kind: 'tower' as TowerKind, x: 3.5, y: 6.5 },
    { id: 'R', kind: 'tower' as TowerKind, x: 14.5, y: 6.5 },
    { id: 'C', kind: 'castle' as TowerKind, x: 9, y: 3 },
  ],
} as const;

export type CombatClass =
  | 'warrior' | 'archer' | 'knight' | 'tank' | 'cavalry' | 'mage'
  | 'siege' | 'assassin' | 'heavy' | 'support';

export type TargetPriority = 'any' | 'structures' | 'ground-units-first' | 'low-hp';

export type AbilityId =
  | 'elf_charge'      // warrior: dash + 180% dmg + knockback on first hit
  | 'volley'          // archer: every 4th shot fires 2 arrows
  | 'shield_wall'     // knight: 30% damage reduction while above 50% hp
  | 'frost_slam'      // tank: structure hits slow nearby enemies
  | 'charge'          // cavalry: after 2.5 tiles of uninterrupted movement, 2x dmg on next hit + speed boost
  | 'starfall'        // mage: area damage splash r=1.5
  | 'cannonball'      // siege: long-range splash vs structures
  | 'backstab'        // assassin: +100% dmg vs units below 50% hp
  | 'cleave'          // (retired) heavy: area melee r=1.2
  | 'ground_slam'     // heavy (Royal Polar Bear): every 3rd swing slams the ground — area damage + brief stun
  | 'frostbite';      // support: attacks slow target 35% for 2s; aura slows enemies

export interface ClassStats {
  hp: number;
  damage: number;
  interval: number; // seconds between attacks
  speed: number; // tiles per second
  range: number; // tiles (melee ~0.8)
  radius: number; // collision radius
  cost: number; // Spirit 2..7
  count: number; // units spawned per card
  targets: TargetPriority;
  projectile: null | { speed: number; kind: 'arrow' | 'magic' | 'cannonball' | 'snowball' };
  splash: number; // 0 = single target
  ability: AbilityId;
  abilityName: string;
  abilityText: string;
}

export const CLASS_STATS: Record<CombatClass, ClassStats> = {
  warrior: { hp: 480, damage: 90, interval: 1.2, speed: 1.5, range: 0.8, radius: 0.45, cost: 2, count: 1, targets: 'any', projectile: null, splash: 0, ability: 'elf_charge', abilityName: 'Elf Charge', abilityText: 'Dashes at its first target, dealing 180% damage and knocking it back.' },
  archer: { hp: 240, damage: 50, interval: 1.1, speed: 1.2, range: 5.0, radius: 0.4, cost: 3, count: 2, targets: 'any', projectile: { speed: 10, kind: 'arrow' }, splash: 0, ability: 'volley', abilityName: 'Candy Volley', abilityText: 'Every fourth shot looses two candy-cane arrows.' },
  knight: { hp: 1100, damage: 128, interval: 1.2, speed: 1.0, range: 0.9, radius: 0.55, cost: 4, count: 1, targets: 'any', projectile: null, splash: 0, ability: 'shield_wall', abilityName: 'Nutcracker Guard', abilityText: 'Takes 30% less damage while above half health.' },
  tank: { hp: 3200, damage: 160, interval: 1.6, speed: 0.75, range: 1.0, radius: 0.85, cost: 6, count: 1, targets: 'structures', projectile: null, splash: 0, ability: 'frost_slam', abilityName: 'Frost Slam', abilityText: 'Marches on towers. Each slam slows enemies within 2 tiles.' },
  cavalry: { hp: 900, damage: 150, interval: 1.3, speed: 2.0, range: 0.9, radius: 0.6, cost: 4, count: 1, targets: 'any', projectile: null, splash: 0, ability: 'charge', abilityName: 'Sleigh Charge', abilityText: 'After running 2.5 tiles it charges: faster, and its next hit deals double damage.' },
  mage: { hp: 520, damage: 140, interval: 1.6, speed: 1.0, range: 5.0, radius: 0.45, cost: 5, count: 1, targets: 'any', projectile: { speed: 8, kind: 'magic' }, splash: 1.5, ability: 'starfall', abilityName: 'Starfall', abilityText: 'Magic bolts burst on impact, damaging everything nearby.' },
  siege: { hp: 700, damage: 260, interval: 2.5, speed: 0.6, range: 6.5, radius: 0.6, cost: 5, count: 1, targets: 'structures', projectile: { speed: 7, kind: 'cannonball' }, splash: 1.0, ability: 'cannonball', abilityName: 'Toy Barrage', abilityText: 'Rolls toward towers and shells them from long range.' },
  assassin: { hp: 450, damage: 95, interval: 0.7, speed: 1.8, range: 0.8, radius: 0.4, cost: 3, count: 1, targets: 'low-hp', projectile: null, splash: 0, ability: 'backstab', abilityName: 'Mischief', abilityText: 'Hunts weakened units and deals double damage to targets below half health.' },
  heavy: { hp: 2150, damage: 200, interval: 1.8, speed: 0.85, range: 1.0, radius: 0.75, cost: 7, count: 1, targets: 'any', projectile: null, splash: 0, ability: 'ground_slam', abilityName: 'Ground Slam', abilityText: 'Every third hammer swing slams the ground, damaging all nearby enemies and stunning them for 0.8 seconds.' },
  support: { hp: 700, damage: 55, interval: 1.2, speed: 0.9, range: 4.5, radius: 0.55, cost: 3, count: 1, targets: 'any', projectile: { speed: 9, kind: 'snowball' }, splash: 0, ability: 'frostbite', abilityName: 'Frostbite', abilityText: 'Snowballs slow their target by 35% for 2 seconds.' },
};

export const CLASS_LABEL: Record<CombatClass, string> = {
  warrior: 'Warrior', archer: 'Archer', knight: 'Knight', tank: 'Tank', cavalry: 'Cavalry',
  mage: 'Mage', siege: 'Siege', assassin: 'Assassin', heavy: 'Heavy', support: 'Support',
};

// ---- Simulation tuning constants (not per-class stats). Part of BALANCE_VERSION.
export const SIM = {
  sightRange: 5.5, // tiles: units acquire targets within this distance (edge distance)
  spawnDelaySec: 1.0, // deploy -> unit starts acting
  pocketDepth: 5, // tiles past the river a player may deploy once the enemy side tower in that lane falls
  towerProjectileSpeed: 14,
  retargetHysteresis: 0.5, // tiles: a new target must be this much closer to replace a non-committed one
  slowAmount: 0.35, // movement + attack speed reduction while slowed
  slowSec: 2.0,
  elfChargeRange: 4, // warrior starts dashing within this distance of its first target
  elfChargeSpeedMul: 2.0,
  elfChargeDamageMul: 1.8,
  knockback: 0.8, // tiles; units with radius >= 0.75 are immune
  cavalryChargeDist: 2.5,
  cavalryChargeSpeedMul: 1.5,
  cavalryChargeDamageMul: 2.0,
  shieldWallReduction: 0.3,
  backstabMul: 2.0,
  frostSlamRadius: 2.0,
  cleaveReach: 0.6, // cleave centre sits this far in front of the heavy's edge
  groundSlamEvery: 3, // heavy: every Nth swing is a Ground Slam
  groundSlamRadius: 1.8, // tiles from the bear's centre (plus target radius)
  groundSlamDamageMul: 1.25, // slam damage vs every enemy unit in the radius (and the main target)
  groundSlamTowerMul: 1.0, // towers in the radius take normal hit damage and are never stunned
  stunSec: 0.8,
  firstHitDelaySec: 0.2, // wind-up when a unit first enters attack range
  deadUnitLingerSec: 2.0, // dead units stay in state.units this long (death anim)
  stuckCheckSec: 3.0, // stuck detector: no 0.6-tile progress for this long -> nudge
} as const;
