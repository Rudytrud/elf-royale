// Merry Mayhem presentation layer for the real game roster.
// Game data (ids, classes, Spirit costs, abilities) always comes from the game registry + sim config;
// this file only adds the approved portrait art and the approved short descriptions for the 10 starters,
// plus the mapping from the standalone design's temporary ids to real registry ids (for saved decks/drafts).
import type { RosterEntry } from '../../game/characterConfig';
import { CLASS_STATS } from '../../sim/config';

/** design id (standalone frontend) -> real registry id */
export const LEGACY_ID: Record<string, string> = {
  elf: 'starter:royal-elf', bear: 'starter:royal-polar-bear', gingerbread: 'starter:gingerbread-archer', nutcracker: 'starter:nutcracker',
  golem: 'starter:frost-golem', reindeer: 'starter:reindeer-rider', santa: 'starter:santa-king', cannon: 'starter:toy-cannon',
  grump: 'starter:the-grump', snowman: 'starter:snowman',
};
const ART: Record<string, string> = Object.fromEntries(Object.entries(LEGACY_ID).map(([k, v]) => [v, `/mm/${k}.webp`]));

/** approved short descriptions (design copy; gameplay facts come from CLASS_STATS) */
const DESC: Record<string, string> = {
  'starter:royal-elf': 'An agile frontline fighter with a royal sword and shield.',
  'starter:royal-polar-bear': 'A mighty armored guardian with a massive war hammer.',
  'starter:gingerbread-archer': 'A nimble ranged fighter armed with a candy cane bow.',
  'starter:nutcracker': 'A disciplined armored soldier who holds the line.',
  'starter:frost-golem': 'A towering ice guardian that absorbs incoming damage.',
  'starter:reindeer-rider': 'A swift champion that charges through the winter battlefield.',
  'starter:santa-king': 'The king of Christmas casts powerful seasonal magic.',
  'starter:toy-cannon': 'A festive artillery unit that targets enemy structures.',
  'starter:the-grump': 'A mischievous original Christmas rogue with a coal shovel and a sack of coal.',
  'starter:snowman': 'A frosty friend who supports the kingdom in battle.',
};

export const CLASS_LABEL: Record<string, string> = {
  warrior: 'Warrior', archer: 'Archer', knight: 'Knight', tank: 'Tank', cavalry: 'Cavalry', mage: 'Mage',
  siege: 'Siege', assassin: 'Assassin', heavy: 'Heavy fighter', support: 'Support',
};

/** Order of the design's home/explore grid (champions first) */
export const DESIGN_ORDER = ['elf', 'bear', 'gingerbread', 'nutcracker', 'golem', 'reindeer', 'santa', 'cannon', 'grump', 'snowman'].map((k) => LEGACY_ID[k]);

export interface MMChar {
  id: string; name: string; role: string; cost: number; abilityName: string; abilityText: string;
  desc: string; art: string | null; entry: RosterEntry; starter: boolean;
}

export function mmChar(e: RosterEntry): MMChar {
  const c = e.config; const st = CLASS_STATS[c.combatClass];
  return {
    id: c.id, name: c.name, role: CLASS_LABEL[c.combatClass] ?? c.combatClass, cost: st.cost,
    abilityName: st.abilityName, abilityText: st.abilityText,
    desc: DESC[c.id] ?? (e.token as { description?: string } | undefined)?.description ?? 'A character in the Merry Mayhem registry.',
    art: ART[c.id] ?? null, entry: e, starter: c.id.startsWith('starter:'),
  };
}

/** sort: approved design order for starters, then everything else in registry order */
export function sortMM(list: MMChar[]) {
  const rank = (c: MMChar) => { const i = DESIGN_ORDER.indexOf(c.id); return i < 0 ? 100 : i; };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

/** map any legacy/design ids in a list to real ids; drop unknown, keep order, unique */
export function migrateIds(ids: unknown[], known: Set<string>): string[] {
  const out: string[] = [];
  for (const v of ids) {
    if (typeof v !== 'string') continue;
    const id = known.has(v) ? v : LEGACY_ID[v];
    if (id && known.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}
