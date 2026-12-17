// One-time import of the standalone Merry Mayhem design's creator draft (localStorage 'elf-royale-draft')
// into the real creator store. Only real, compatible option ids survive; an existing real draft is never
// overwritten. Runs through the store's own setters so every value goes through sanitizeLook / class rules.
import { BASES, compatibleWeapons } from '../../../assets/parts';
import type { BaseModelId } from '../../../game/characterConfig';
import { STARTERS } from '../../../game/starters';
import { cleanTicker, LIMITS } from '../../../solana/launchShared';
import type { CombatClass } from '../../../sim/config';
import { useCreator } from '../../create/useCreator';
import { CLASS_LABEL, LEGACY_ID } from '../roster';

const LEGACY_KEY = 'elf-royale-draft';
const REAL_KEY = 'elfroyale.creatorDraft';
const DONE_KEY = 'elfroyale.legacyDraftImported';
const HEX = /^#[0-9a-f]{6}$/i;

// design labels -> candidate real ids (first one available for the chosen base/class wins)
const ALIAS: Record<'outfit' | 'weapon' | 'accessory', Record<string, string[]>> = {
  outfit: { winter: ['winter_wrap'], festive: ['fur_coat'] },
  weapon: { sword: ['sword_shield', 'sabre_shield', 'candy_sword', 'rider_sword'], hammer: ['war_hammer', 'candy_hammer'], 'candy cane': ['candy_sword', 'candy_bow'], staff: ['snowflake_staff'], shield: ['sword_shield', 'sabre_shield'] },
  accessory: { 'royal crown': ['crown'], 'festive hat': ['santa_hat'] },
};

function pick(kind: keyof typeof ALIAS, v: unknown, options: { id: string; label: string }[]): string | null {
  if (typeof v !== 'string' || !v) return null;
  const low = v.trim().toLowerCase();
  const direct = options.find((o) => o.id === v || o.label.toLowerCase() === low);
  if (direct) return direct.id;
  for (const id of ALIAS[kind][low] ?? []) if (options.some((o) => o.id === id)) return id;
  return null;
}

function legacyBase(v: unknown): BaseModelId | null {
  if (typeof v !== 'string') return null;
  if (BASES[v as BaseModelId]) return v as BaseModelId;
  const starter = STARTERS.find((e) => e.config.id === LEGACY_ID[v] || e.config.id === v);
  return starter ? starter.config.look.base : null;
}

function legacyClass(v: unknown): CombatClass | null {
  if (typeof v !== 'string') return null;
  const low = v.trim().toLowerCase();
  const hit = Object.entries(CLASS_LABEL).find(([id, label]) => id === low || label.toLowerCase() === low);
  return hit ? (hit[0] as CombatClass) : null;
}

/** Returns true when a legacy draft was imported. Safe to call repeatedly (imports at most once). */
export function importLegacyDraft(): boolean {
  let raw: string | null;
  try {
    if (localStorage.getItem(DONE_KEY)) return false;
    raw = localStorage.getItem(LEGACY_KEY);
    if (raw === null) return false;
    localStorage.setItem(DONE_KEY, '1');
    if (localStorage.getItem(REAL_KEY) !== null) return false; // never overwrite an existing draft
  } catch { return false; }
  let d: Record<string, unknown>;
  try { d = JSON.parse(raw); } catch { return false; }
  if (!d || typeof d !== 'object') return false;

  const s = useCreator.getState();
  const base = legacyBase(d.base) ?? 'elf';
  s.setBase(base);
  const cls = legacyClass(d.role);
  if (cls) useCreator.getState().setClass(cls); // ignored by the store when the base can't use it
  const b = BASES[base];
  const st = () => useCreator.getState();
  const outfit = pick('outfit', d.outfit, b.outfits); if (outfit) st().setPart('outfit', outfit);
  const accessory = pick('accessory', d.accessory, b.accessories); if (accessory) st().setPart('accessory', accessory);
  const weapon = pick('weapon', d.weapon, compatibleWeapons(base, st().combatClass)); if (weapon) st().setPart('weapon', weapon);
  if (typeof d.color === 'string' && HEX.test(d.color)) st().setColor(d.color.toLowerCase());
  if (typeof d.name === 'string' && d.name.trim()) st().setName(d.name.trim().slice(0, LIMITS.charName));
  st().setToken({
    ticker: cleanTicker(d.ticker),
    description: typeof d.description === 'string' ? Array.from(d.description).slice(0, LIMITS.description).join('') : '',
  });
  return true;
}
