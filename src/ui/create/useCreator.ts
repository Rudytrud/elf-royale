// Creator draft state (persisted locally so a refresh never loses work).
import { create } from 'zustand';
import type { BaseModelId, CharacterConfig, CharacterLook } from '../../game/characterConfig';
import type { CombatClass } from '../../sim/config';
import { BASES, compatibleWeapons, defaultLook, sanitizeLook, validateLook } from '../../assets/parts';
import { setPartsValidator, type TokenForm } from '../../solana/launchShared';

// Server and client share the parts registry's compatibility rules.
setPartsValidator((c) => validateLook(c.look, c.combatClass)[0] ?? null);

export type Step = 1 | 2 | 3 | 4;
export type Category = 'outfit' | 'armor' | 'weapon' | 'accessory' | 'color';

const KEY = 'elfroyale.creatorDraft';

interface Draft { name: string; combatClass: CombatClass; look: CharacterLook; token: TokenForm }
interface CreatorState extends Draft {
  step: Step;
  tab: Category;
  nameTouched: boolean;
  setStep(s: Step): void;
  setTab(t: Category): void;
  setBase(b: BaseModelId): void;
  setName(n: string): void;
  setClass(c: CombatClass): void;
  cycleClass(dir: 1 | -1): void;
  setPart(k: Exclude<Category, 'color'>, id: string): void;
  setColor(hex: string): void;
  setToken(p: Partial<TokenForm>): void;
  config(): CharacterConfig;
}

function initial(): Draft {
  const look = defaultLook('elf');
  const d: Draft = { name: 'Royal Elf', combatClass: BASES.elf.defaultClass, look, token: { name: '', ticker: '', description: '' } };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && BASES[s.look?.base as BaseModelId] && typeof s.name === 'string') {
      const cls: CombatClass = BASES[s.look.base as BaseModelId].classes.includes(s.combatClass) ? s.combatClass : BASES[s.look.base as BaseModelId].defaultClass;
      return { name: s.name.slice(0, 24), combatClass: cls, look: sanitizeLook(s.look, cls), token: { name: String(s.token?.name ?? ''), ticker: String(s.token?.ticker ?? ''), description: String(s.token?.description ?? ''), website: s.token?.website, x: s.token?.x, telegram: s.token?.telegram } };
    }
  } catch { /* no storage */ }
  return d;
}

const persist = (s: Draft) => { try { localStorage.setItem(KEY, JSON.stringify({ name: s.name, combatClass: s.combatClass, look: s.look, token: s.token })); } catch { /* ignore */ } };

export const useCreator = create<CreatorState>((set, get) => {
  const upd = (p: Partial<CreatorState>) => { set(p); persist(get()); };
  return {
    ...initial(), step: 1, tab: 'outfit', nameTouched: false,
    setStep: (step) => set({ step }),
    setTab: (tab) => set({ tab }),
    setBase(b) {
      const base = BASES[b];
      const s = get();
      const cls = base.classes.includes(s.combatClass) ? s.combatClass : base.defaultClass;
      upd({ look: sanitizeLook(defaultLook(b), cls), combatClass: cls, name: s.nameTouched ? s.name : base.label });
    },
    setName: (n) => upd({ name: n.slice(0, 24), nameTouched: true }),
    setClass(c) { const s = get(); if (!BASES[s.look.base].classes.includes(c)) return; upd({ combatClass: c, look: sanitizeLook(s.look, c) }); },
    cycleClass(dir) {
      const s = get(); const list = BASES[s.look.base].classes;
      const i = list.indexOf(s.combatClass);
      const c = list[(i + dir + list.length) % list.length];
      upd({ combatClass: c, look: sanitizeLook(s.look, c) });
    },
    setPart(k, id) { const s = get(); upd({ look: sanitizeLook({ ...s.look, [k]: id }, s.combatClass) }); },
    setColor: (hex) => upd({ look: { ...get().look, outfitColor: hex } }),
    setToken: (p) => upd({ token: { ...get().token, ...p } }),
    config(): CharacterConfig {
      const s = get();
      return { schema: 1, id: 'draft', name: s.name.trim() || BASES[s.look.base].label, combatClass: s.combatClass, look: s.look };
    },
  };
});

export function optionsFor(cat: Exclude<Category, 'color'>, base: BaseModelId, cls: CombatClass): { id: string; label: string; desc?: string }[] {
  const b = BASES[base];
  if (cat === 'outfit') return b.outfits;
  if (cat === 'armor') return b.armors;
  if (cat === 'accessory') return b.accessories;
  return compatibleWeapons(base, cls);
}
