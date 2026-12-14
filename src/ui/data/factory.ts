// Lazy access to the character factory (src/assets/characterFactory.ts, owned by
// the character agent). Resolves to null until that module exists.
import type { CharacterConfig } from '../../game/characterConfig';
import type * as THREE from 'three';

export interface CharacterRig {
  root: THREE.Object3D;
  play?: (action: any, opts?: unknown) => void;
  height?: number;
  update?: (dt: number) => void;
  dispose?: () => void;
  setTeamTint?: (team: number | null) => void;
}
interface FactoryMod {
  buildCharacter?: (c: CharacterConfig) => Promise<CharacterRig>;
  renderPortrait?: (c: CharacterConfig, size: number, opts?: { backdrop?: 'transparent' | 'navy'; framing?: 'bust' | 'full' }) => Promise<string> | string;
}
const loaders = import.meta.glob('../../assets/characterFactory.ts') as Record<string, () => Promise<FactoryMod>>;
const loader = Object.values(loaders)[0];
let modP: Promise<FactoryMod | null> | null = null;
export function loadFactory(): Promise<FactoryMod | null> {
  if (!loader) return Promise.resolve(null);
  if (!modP) modP = loader().catch((e) => { console.warn('[site] character factory failed to load', e); return null; });
  return modP;
}
export const HAS_FACTORY = !!loader;
