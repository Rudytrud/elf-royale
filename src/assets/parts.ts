// Character parts registry: for every BaseModelId, which KayKit base mesh /
// rig it uses, which outfit, armor, weapon and accessory variants exist, their
// class compatibility and the animation set each weapon drives. Pure data (no
// three.js import) so it can be used by the sim/UI/tests and the server.
import type { BaseModelId, CharacterLook } from '../game/characterConfig';
import type { CombatClass } from '../sim/config';

/** Animation sets. Each maps to a family of clips in public/models/anims.glb (see characterFactory CLIP_SETS). */
export type AnimSet = '1h' | 'dual' | '2h' | 'bow' | 'spell' | 'throw' | 'unarmed' | 'lance' | 'cannon';
export type RigKind = 'humanoid' | 'golem' | 'rider' | 'snowman' | 'cannon';
export type KayKitMesh = 'rogue' | 'rogue_hooded' | 'knight' | 'mage' | 'barbarian';

export interface OptionDef { id: string; label: string; desc?: string }
export interface WeaponDef extends OptionDef { animSet: AnimSet; classes: CombatClass[]; rigs: RigKind[] }
export interface ColorSwatch { id: string; label: string; hex: string }

export interface BaseDef {
  id: BaseModelId;
  label: string;
  /** KayKit Rig_Medium mesh used as the body (null = fully code-sculpted, procedural animation). */
  kaykit: KayKitMesh | null;
  rig: RigKind;
  /** Scale multiplier relative to a standard humanoid (~1 tile tall). */
  scale: number;
  defaultClass: CombatClass;
  classes: CombatClass[];
  outfits: OptionDef[];
  armors: OptionDef[];
  accessories: OptionDef[];
  /** Named colour slots driven by look.outfitColor (all slots get derived shades). */
  colorSlots: string[];
  defaultLook: Omit<CharacterLook, 'base'>;
}

/** The six creator swatches from design-reference/04 (plus the starter defaults are any hex). */
export const SWATCHES: ColorSwatch[] = [
  { id: 'green', label: 'Evergreen', hex: '#1f7a3a' },
  { id: 'red', label: 'Royal Red', hex: '#c1121f' },
  { id: 'blue', label: 'Frost Blue', hex: '#2a5aa8' },
  { id: 'gold', label: 'Gold', hex: '#d9a02b' },
  { id: 'purple', label: 'Plum', hex: '#6d2f9e' },
  { id: 'black', label: 'Midnight', hex: '#25252d' },
];

const HUMANOID_CLASSES: CombatClass[] = ['warrior', 'knight', 'archer', 'mage', 'assassin', 'heavy', 'support', 'tank'];

export const WEAPONS: WeaponDef[] = [
  { id: 'sword_shield', label: 'Sword & Snowflake Shield', animSet: '1h', classes: ['warrior', 'knight'], rigs: ['humanoid'] },
  { id: 'sabre_shield', label: 'Guard Sabre & Shield', animSet: '1h', classes: ['knight', 'warrior'], rigs: ['humanoid'] },
  { id: 'candy_sword', label: 'Candy-Cane Sword', animSet: '1h', classes: ['warrior', 'knight', 'assassin'], rigs: ['humanoid'] },
  { id: 'twin_daggers', label: 'Twin Icicle Daggers', animSet: 'dual', classes: ['assassin', 'warrior'], rigs: ['humanoid'] },
  { id: 'great_axe', label: 'Great Axe', animSet: '2h', classes: ['heavy', 'tank'], rigs: ['humanoid', 'golem'] },
  { id: 'war_hammer', label: 'Royal War Hammer', animSet: '2h', classes: ['heavy', 'tank', 'knight'], rigs: ['humanoid', 'golem'] },
  { id: 'candy_hammer', label: 'Peppermint Maul', animSet: '2h', classes: ['heavy', 'tank'], rigs: ['humanoid', 'golem'] },
  { id: 'fists', label: 'Bare Fists', animSet: 'unarmed', classes: ['tank', 'heavy'], rigs: ['humanoid', 'golem'] },
  { id: 'candy_bow', label: 'Candy-Cane Bow', animSet: 'bow', classes: ['archer'], rigs: ['humanoid'] },
  { id: 'crossbow', label: 'Toy Crossbow', animSet: 'bow', classes: ['archer'], rigs: ['humanoid'] },
  { id: 'snowflake_staff', label: 'Snowflake Staff', animSet: 'spell', classes: ['mage', 'support'], rigs: ['humanoid'] },
  { id: 'star_wand', label: 'Star Wand', animSet: 'spell', classes: ['mage', 'support'], rigs: ['humanoid'] },
  { id: 'snowballs', label: 'Snowballs', animSet: 'throw', classes: ['support', 'archer'], rigs: ['humanoid', 'snowman'] },
  { id: 'lance', label: 'Candy Lance', animSet: 'lance', classes: ['cavalry'], rigs: ['rider'] },
  { id: 'rider_sword', label: 'Rider Sabre', animSet: '1h', classes: ['cavalry'], rigs: ['rider'] },
  { id: 'cannon', label: 'Long Barrel', animSet: 'cannon', classes: ['siege'], rigs: ['cannon'] },
  { id: 'mortar', label: 'Stubby Mortar', animSet: 'cannon', classes: ['siege'], rigs: ['cannon'] },
];

const HUMAN_ARMOR: OptionDef[] = [
  { id: 'none', label: 'None' },
  { id: 'leather', label: 'Leather Pauldrons' },
  { id: 'gold_trim', label: 'Gold Epaulettes' },
  { id: 'plate', label: 'Silver Plate' },
  { id: 'ice_crystals', label: 'Ice Crystals' },
  { id: 'chains', label: 'Iron Chains' },
];
const HEAD_ACC: OptionDef[] = [
  { id: 'none', label: 'None' },
  { id: 'crown', label: 'Gold Crown' },
  { id: 'santa_hat', label: 'Santa Hat' },
  { id: 'shako', label: 'Guard Shako' },
  { id: 'top_hat', label: 'Top Hat' },
  { id: 'horns', label: 'Goat Horns' },
  { id: 'antlers', label: 'Antler Band' },
  { id: 'holly', label: 'Holly Sprig' },
];
const fit = (ids: string[]) => HEAD_ACC.filter((a) => ids.includes(a.id));
const generic = (first: OptionDef): OptionDef[] => [first,
  { id: 'fur_coat', label: 'Fur-Trimmed Coat', desc: 'Long coat with white fur hem, cuffs and collar' },
  { id: 'royal_cape', label: 'Royal Cape', desc: 'Flowing cape with fur collar and gold clasp' },
  { id: 'winter_wrap', label: 'Winter Wrap', desc: 'Knitted scarf wrap and mittens' },
];

export const BASES: Record<BaseModelId, BaseDef> = {
  elf: {
    id: 'elf', label: 'Royal Elf', kaykit: 'rogue', rig: 'humanoid', scale: 1, defaultClass: 'warrior', classes: HUMANOID_CLASSES,
    outfits: generic({ id: 'tunic', label: 'Elf Tunic', desc: 'Belted tunic, red scarf, floppy elf hat' }),
    armors: HUMAN_ARMOR, accessories: fit(['none', 'crown', 'holly', 'antlers', 'santa_hat']), colorSlots: ['outfit', 'hat'],
    defaultLook: { outfit: 'tunic', outfitColor: '#1f7a3a', armor: 'leather', weapon: 'sword_shield', accessory: 'crown' },
  },
  gingerbread: {
    id: 'gingerbread', label: 'Gingerbread', kaykit: 'rogue', rig: 'humanoid', scale: 1.25, defaultClass: 'archer', classes: HUMANOID_CLASSES,
    outfits: [{ id: 'icing', label: 'Icing Trims', desc: 'Piped icing cuffs and gumdrop buttons' }, ...generic({ id: 'icing', label: '' }).slice(1)],
    armors: HUMAN_ARMOR, accessories: fit(['none', 'crown', 'santa_hat', 'top_hat', 'holly']), colorSlots: ['icing'],
    defaultLook: { outfit: 'icing', outfitColor: '#ffffff', armor: 'none', weapon: 'candy_bow', accessory: 'none' },
  },
  nutcracker: {
    id: 'nutcracker', label: 'Nutcracker', kaykit: 'knight', rig: 'humanoid', scale: 1.12, defaultClass: 'knight', classes: HUMANOID_CLASSES,
    outfits: generic({ id: 'guard_coat', label: 'Guard Coat', desc: 'Toy-soldier tunic with gold frogging' }),
    armors: HUMAN_ARMOR, accessories: fit(['none', 'shako', 'crown', 'top_hat']), colorSlots: ['coat'],
    defaultLook: { outfit: 'guard_coat', outfitColor: '#b3202a', armor: 'gold_trim', weapon: 'sabre_shield', accessory: 'shako' },
  },
  frost_golem: {
    id: 'frost_golem', label: 'Frost Golem', kaykit: 'barbarian', rig: 'golem', scale: 1.7, defaultClass: 'tank', classes: ['tank', 'heavy'],
    outfits: [{ id: 'ice', label: 'Frost Fur' }, { id: 'glacier', label: 'Glacier Shell', desc: 'Denser blue ice plating' }, { id: 'snowdrift', label: 'Snowdrift', desc: 'Shaggy snow coat' }],
    armors: [{ id: 'none', label: 'None' }, { id: 'ice_crystals', label: 'Crystal Spikes' }, { id: 'chains', label: 'Frozen Chains' }],
    accessories: fit(['none', 'crown', 'holly']), colorSlots: ['frost'],
    defaultLook: { outfit: 'ice', outfitColor: '#bfe6ff', armor: 'ice_crystals', weapon: 'fists', accessory: 'none' },
  },
  reindeer_rider: {
    id: 'reindeer_rider', label: 'Reindeer Rider', kaykit: 'rogue', rig: 'rider', scale: 1, defaultClass: 'cavalry', classes: ['cavalry'],
    outfits: generic({ id: 'rider_coat', label: 'Rider Coat', desc: 'Short riding coat with fur collar' }),
    armors: HUMAN_ARMOR, accessories: [{ id: 'none', label: 'None' }, { id: 'bell_harness', label: 'Bell Harness' }, { id: 'holly_garland', label: 'Holly Garland' }, { id: 'crown', label: 'Rider Crown' }],
    colorSlots: ['coat', 'saddle'],
    defaultLook: { outfit: 'rider_coat', outfitColor: '#2a5aa8', armor: 'leather', weapon: 'lance', accessory: 'bell_harness' },
  },
  santa: {
    id: 'santa', label: 'Santa King', kaykit: 'mage', rig: 'humanoid', scale: 1.05, defaultClass: 'mage', classes: HUMANOID_CLASSES,
    outfits: generic({ id: 'royal_robe', label: 'Royal Robe', desc: 'Long robe with fur trim and black belt' }),
    armors: HUMAN_ARMOR, accessories: fit(['none', 'crown', 'santa_hat', 'holly']), colorSlots: ['robe'],
    defaultLook: { outfit: 'royal_robe', outfitColor: '#c1121f', armor: 'none', weapon: 'snowflake_staff', accessory: 'crown' },
  },
  toy_cannon: {
    id: 'toy_cannon', label: 'Toy Cannon', kaykit: null, rig: 'cannon', scale: 1, defaultClass: 'siege', classes: ['siege'],
    outfits: [{ id: 'painted', label: 'Painted Lacquer' }, { id: 'candy_stripe', label: 'Candy Stripe', desc: 'Spiral peppermint barrel' }, { id: 'gilded', label: 'Gilded', desc: 'Gold scrollwork barrel' }],
    armors: [{ id: 'none', label: 'None' }, { id: 'brass', label: 'Brass Fittings' }, { id: 'iron', label: 'Iron Bands' }],
    accessories: [{ id: 'none', label: 'None' }, { id: 'bow_ribbon', label: 'Ribbon Bow' }, { id: 'holly', label: 'Holly Sprig' }, { id: 'flag', label: 'Pennant Flag' }],
    colorSlots: ['paint'],
    defaultLook: { outfit: 'painted', outfitColor: '#1f7a3a', armor: 'brass', weapon: 'cannon', accessory: 'bow_ribbon' },
  },
  grump: {
    id: 'grump', label: 'The Grump', kaykit: 'rogue', rig: 'humanoid', scale: 0.9, defaultClass: 'assassin', classes: HUMANOID_CLASSES,
    outfits: generic({ id: 'tattered_coat', label: 'Patched Coat', desc: 'Sooty patched coat, nightcap and coal sack' }),
    armors: HUMAN_ARMOR, accessories: fit(['none', 'santa_hat', 'crown', 'holly']), colorSlots: ['coat'],
    defaultLook: { outfit: 'tattered_coat', outfitColor: '#7a1f2b', armor: 'none', weapon: 'twin_daggers', accessory: 'none' },
  },
  polar_bear: {
    id: 'polar_bear', label: 'Royal Polar Bear', kaykit: 'barbarian', rig: 'humanoid', scale: 1.32, defaultClass: 'heavy', classes: ['heavy', 'tank', 'knight'],
    outfits: generic({ id: 'royal_armor', label: 'Royal Armor', desc: 'Forest-green and antique-gold plate with a red Christmas scarf' }),
    armors: HUMAN_ARMOR, accessories: fit(['none', 'crown', 'holly', 'santa_hat']), colorSlots: ['armor'],
    defaultLook: { outfit: 'royal_armor', outfitColor: '#1f5a32', armor: 'gold_trim', weapon: 'war_hammer', accessory: 'none' },
  },
  snowman: {
    id: 'snowman', label: 'Snowman', kaykit: null, rig: 'snowman', scale: 1, defaultClass: 'support', classes: ['support', 'archer'],
    outfits: [{ id: 'scarf', label: 'Knitted Scarf' }, { id: 'long_scarf', label: 'Long Striped Scarf' }, { id: 'mittens', label: 'Scarf & Mittens' }],
    armors: [{ id: 'none', label: 'None' }, { id: 'pot_helmet', label: 'Bucket Helm' }, { id: 'holly_belt', label: 'Holly Wreath' }],
    accessories: [{ id: 'none', label: 'None' }, { id: 'top_hat', label: 'Top Hat & Holly' }, { id: 'santa_hat', label: 'Santa Hat' }, { id: 'crown', label: 'Gold Crown' }],
    colorSlots: ['scarf'],
    defaultLook: { outfit: 'scarf', outfitColor: '#c1121f', armor: 'none', weapon: 'snowballs', accessory: 'top_hat' },
  },
};

export const BASE_IDS = Object.keys(BASES) as BaseModelId[];

export function weaponDef(id: string): WeaponDef | undefined { return WEAPONS.find((w) => w.id === id); }

/** Weapons usable by a base with a given combat class (cosmetic choice only — never changes stats). */
export function compatibleWeapons(base: BaseModelId, cls: CombatClass): WeaponDef[] {
  const rig = BASES[base].rig;
  return WEAPONS.filter((w) => w.rigs.includes(rig) && w.classes.includes(cls));
}

export function defaultLook(base: BaseModelId): CharacterLook {
  return { base, ...BASES[base].defaultLook };
}

/** Default weapon for a base+class (first compatible, preferring the base default). */
export function defaultWeapon(base: BaseModelId, cls: CombatClass): string | null {
  const ws = compatibleWeapons(base, cls);
  const d = BASES[base].defaultLook.weapon;
  return ws.find((w) => w.id === d)?.id ?? ws[0]?.id ?? null;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Returns a list of human-readable errors; empty = valid. */
export function validateLook(look: CharacterLook, combatClass: CombatClass): string[] {
  const errs: string[] = [];
  const b = BASES[look?.base as BaseModelId];
  if (!b) return [`Unknown base model "${look?.base}"`];
  if (!b.classes.includes(combatClass)) errs.push(`${b.label} cannot use the ${combatClass} class (allowed: ${b.classes.join(', ')})`);
  if (!b.outfits.some((o) => o.id === look.outfit)) errs.push(`Outfit "${look.outfit}" is not available for ${b.label}`);
  if (typeof look.outfitColor !== 'string' || !HEX.test(look.outfitColor)) errs.push(`Outfit colour must be a #rrggbb hex string`);
  if (!b.armors.some((o) => o.id === look.armor)) errs.push(`Armor "${look.armor}" is not available for ${b.label}`);
  if (!b.accessories.some((o) => o.id === look.accessory)) errs.push(`Accessory "${look.accessory}" is not available for ${b.label}`);
  const w = weaponDef(look.weapon);
  if (!w) errs.push(`Unknown weapon "${look.weapon}"`);
  else {
    if (!w.rigs.includes(b.rig)) errs.push(`${w.label} cannot be held by ${b.label}`);
    if (!w.classes.includes(combatClass)) errs.push(`${w.label} is not compatible with the ${combatClass} class (its ${w.animSet} animations don't match)`);
  }
  return errs;
}

/** Fix up a look so it validates (used when the creator switches base/class). */
export function sanitizeLook(look: CharacterLook, combatClass: CombatClass): CharacterLook {
  const b = BASES[look.base] ?? BASES.elf;
  const d = b.defaultLook;
  const out: CharacterLook = { ...look, base: b.id };
  if (!b.outfits.some((o) => o.id === out.outfit)) out.outfit = d.outfit;
  if (!HEX.test(out.outfitColor ?? '')) out.outfitColor = d.outfitColor;
  if (!b.armors.some((o) => o.id === out.armor)) out.armor = d.armor;
  if (!b.accessories.some((o) => o.id === out.accessory)) out.accessory = d.accessory;
  const cls = b.classes.includes(combatClass) ? combatClass : b.defaultClass;
  const w = weaponDef(out.weapon);
  if (!w || !w.rigs.includes(b.rig) || !w.classes.includes(cls)) out.weapon = defaultWeapon(b.id, cls) ?? d.weapon;
  return out;
}
