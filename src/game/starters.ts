// Built-in starter characters. These are GAME characters, not launched coins:
// they have no token, no ticker, no market data, and must be labelled that way.
import type { RosterEntry } from './characterConfig';

const s = (id: string, name: string, combatClass: RosterEntry['config']['combatClass'], look: RosterEntry['config']['look']): RosterEntry => ({
  starter: true,
  config: { schema: 1, id: `starter:${id}`, name, combatClass, look },
});

export const STARTERS: RosterEntry[] = [
  s('royal-elf', 'Royal Elf', 'warrior', { base: 'elf', outfit: 'tunic', outfitColor: '#1f7a3a', armor: 'leather', weapon: 'sword_shield', accessory: 'crown' }),
  s('gingerbread-archer', 'Gingerbread Archer', 'archer', { base: 'gingerbread', outfit: 'icing', outfitColor: '#ffffff', armor: 'none', weapon: 'candy_bow', accessory: 'none' }),
  s('nutcracker', 'Nutcracker', 'knight', { base: 'nutcracker', outfit: 'guard_coat', outfitColor: '#b3202a', armor: 'gold_trim', weapon: 'sabre_shield', accessory: 'shako' }),
  s('frost-golem', 'Frost Golem', 'tank', { base: 'frost_golem', outfit: 'ice', outfitColor: '#bfe6ff', armor: 'ice_crystals', weapon: 'fists', accessory: 'none' }),
  s('reindeer-rider', 'Reindeer Rider', 'cavalry', { base: 'reindeer_rider', outfit: 'rider_coat', outfitColor: '#c8102e', armor: 'leather', weapon: 'lance', accessory: 'bell_harness' }),
  s('santa-king', 'Santa King', 'mage', { base: 'santa', outfit: 'royal_robe', outfitColor: '#c1121f', armor: 'none', weapon: 'snowflake_staff', accessory: 'crown' }),
  s('toy-cannon', 'Toy Cannon', 'siege', { base: 'toy_cannon', outfit: 'painted', outfitColor: '#1f7a3a', armor: 'brass', weapon: 'cannon', accessory: 'bow_ribbon' }),
  s('the-grump', 'The Grump', 'assassin', { base: 'grump', outfit: 'tattered_coat', outfitColor: '#7a1f2b', armor: 'none', weapon: 'twin_daggers', accessory: 'none' }),
  s('royal-polar-bear', 'Royal Polar Bear', 'heavy', { base: 'polar_bear', outfit: 'royal_armor', outfitColor: '#1f5a32', armor: 'gold_trim', weapon: 'war_hammer', accessory: 'none' }),
  s('snowman', 'Snowman', 'support', { base: 'snowman', outfit: 'scarf', outfitColor: '#c1121f', armor: 'none', weapon: 'snowballs', accessory: 'top_hat' }),
];

export const STARTER_DECK = ['royal-elf', 'gingerbread-archer', 'nutcracker', 'frost-golem', 'reindeer-rider', 'santa-king', 'snowman', 'the-grump'].map((x) => `starter:${x}`);
