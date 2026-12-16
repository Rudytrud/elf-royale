// Character configuration: the single serializable description of a character's
// look + combat class. The same config renders in the creator, Explore, deck
// builder, character page AND in battle. Cosmetics never change combat stats.
import type { CombatClass } from '../sim/config';

export type BaseModelId =
  | 'elf' | 'gingerbread' | 'nutcracker' | 'frost_golem' | 'reindeer_rider'
  | 'santa' | 'toy_cannon' | 'grump' | 'polar_bear' | 'snowman';

export interface CharacterLook {
  base: BaseModelId;
  outfit: string; // outfit variant id, valid for base (see parts registry)
  outfitColor: string; // hex '#rrggbb'
  armor: string; // armor id or 'none'
  weapon: string; // weapon id compatible with class
  accessory: string; // accessory id or 'none'
}

export interface CharacterConfig {
  schema: 1;
  id: string; // stable id (starter: 'starter:royal-elf'; launched: 'tok:<mint>')
  name: string;
  combatClass: CombatClass;
  look: CharacterLook;
}

export interface TokenInfo {
  mint: string;
  ticker: string;
  description?: string;
  creatorWallet: string;
  signature: string;
  launchedAt: string; // ISO
  website?: string;
  x?: string;
  telegram?: string;
}

/** A character available to play. Starters have no token. */
export interface RosterEntry {
  config: CharacterConfig;
  starter: boolean;
  token?: TokenInfo;
  portraitUrl?: string;
}

export function serializeConfig(c: CharacterConfig): string {
  const { schema, id, name, combatClass, look } = c;
  return JSON.stringify({ schema, id, name, combatClass, look: { base: look.base, outfit: look.outfit, outfitColor: look.outfitColor, armor: look.armor, weapon: look.weapon, accessory: look.accessory } });
}

export function parseConfig(s: string): CharacterConfig {
  const o = JSON.parse(s);
  if (o?.schema !== 1 || typeof o.id !== 'string' || typeof o.name !== 'string' || !o.look) throw new Error('invalid character config');
  if (o.look.base === 'krampus') { o.look.base = 'polar_bear'; if (o.look.weapon === 'great_axe') o.look.weapon = 'war_hammer'; } // Krampus retired → Royal Polar Bear
  return o as CharacterConfig;
}
