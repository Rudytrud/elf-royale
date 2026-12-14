// Unlaunched custom characters saved on this device for "Try in battle".
// These are previews, NOT coins: never shown in Explore, never registered.
import type { CharacterConfig, RosterEntry } from '../game/characterConfig';
import { validateConfig } from '../solana/launchShared';

export const CUSTOM_KEY = 'elfroyale.customCharacters';
const MAX = 12;

export interface CustomCharacter { config: CharacterConfig; savedAt: number; portrait?: string }

export function loadCustomCharacters(): CustomCharacter[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
    return (Array.isArray(raw) ? raw : []).flatMap((c: any) => {
      const v = validateConfig(c?.config);
      return v.config && typeof c.config.id === 'string' && c.config.id.startsWith('custom:') ? [{ config: { ...v.config, id: c.config.id }, savedAt: Number(c.savedAt) || 0, portrait: typeof c.portrait === 'string' && c.portrait.startsWith('data:image/') ? c.portrait : undefined }] : [];
    });
  } catch { return []; }
}

export function saveCustomCharacter(config: CharacterConfig, portrait?: string): CustomCharacter {
  const id = config.id.startsWith('custom:') ? config.id : `custom:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const entry: CustomCharacter = { config: { ...config, id }, savedAt: Date.now(), portrait };
  const list = [entry, ...loadCustomCharacters().filter((c) => c.config.id !== id)].slice(0, MAX);
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)); } catch {
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list.map((c) => ({ ...c, portrait: undefined })))); } catch { /* storage full */ }
  }
  return entry;
}

/** As roster entries for the battle screen; clearly flagged as unlaunched previews. */
export function customAsRoster(): (RosterEntry & { preview: true })[] {
  return loadCustomCharacters().map((c) => ({ config: c.config, starter: false, preview: true as const, portraitUrl: c.portrait }));
}
