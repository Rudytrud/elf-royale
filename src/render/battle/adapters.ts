import { renderSitePortrait } from '../../ui/data/portraitRenderer';
import { buildModelCharacter, hasModelBase, registerModelBase } from '../../assets/modelCharacter';
import { MODEL_SPECS } from '../../assets/modelSpecs';
// Adapter for the character factory (src/assets/characterFactory.ts, built by another agent).
// Uses import.meta.glob so this compiles whether or not the module exists yet; falls back to a
// code-sculpted rig. Sim + AI are imported directly (they have landed).
import * as THREE from 'three';
import type { CharacterConfig } from '../../game/characterConfig';
import type { Team } from '../../sim/types';
import { buildFallbackCharacter } from './fallbackCharacter';

export type AnimName = 'idle' | 'run' | 'attack' | 'hit' | 'death' | 'cheer' | 'spawn';
export interface CharacterRig {
  root: THREE.Object3D;
  play(name: AnimName): void;
  update(dt: number): void;
  setTeamTint(team: Team | number | null): void;
  dispose(): void;
}

type FactoryModule = {
  buildCharacter?: (config: CharacterConfig, opts?: { lod?: 'full' | 'battle' }) => Promise<CharacterRig> | CharacterRig;
  renderPortrait?: (config: CharacterConfig, size?: number, opts?: { framing?: 'bust' | 'full'; backdrop?: 'transparent' | 'navy' }) => Promise<unknown> | unknown;
  preloadCharacters?: () => Promise<void>;
};
const factoryGlob = import.meta.glob('../../assets/characterFactory.ts');
let factoryP: Promise<FactoryModule | null> | null = null;
export function loadFactory(): Promise<FactoryModule | null> {
  if (!factoryP) {
    const k = Object.keys(factoryGlob)[0];
    factoryP = k ? (factoryGlob[k]() as Promise<FactoryModule>).catch((e) => { console.warn('[battle] characterFactory failed to load, using fallback rigs', e); return null; }) : Promise.resolve(null);
  }
  return factoryP;
}
export function factoryAvailable(): boolean { return Object.keys(factoryGlob).length > 0; }

for (const [k, v] of Object.entries(MODEL_SPECS)) registerModelBase(k, v);

export async function buildRig(config: CharacterConfig): Promise<CharacterRig & { fromFactory?: boolean }> {
  // overhaul: bases with generated, rigged GLB models use the new pipeline
  if (hasModelBase(config.look.base)) {
    try { return await buildModelCharacter(config, MODEL_SPECS[config.look.base]!, { instanceProps: true }); } catch (e) { console.warn('[battle] generated model failed for', config.id, e); }
  }
  const f = await loadFactory();
  if (f?.buildCharacter) {
    try { const r = await f.buildCharacter(config, { lod: 'battle' }); return Object.assign(r, { fromFactory: true }); } catch (e) { console.warn('[battle] buildCharacter failed for', config.id, e); }
  }
  return buildFallbackCharacter(config);
}

// ---- portraits
let portraitRenderer: THREE.WebGLRenderer | null = null;
async function fallbackPortrait(config: CharacterConfig, size: number): Promise<string> {
  if (!portraitRenderer) {
    portraitRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    portraitRenderer.outputColorSpace = THREE.SRGBColorSpace;
    portraitRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  const r = portraitRenderer;
  r.setSize(size, size, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x5a4a6a, 1.6));
  const d = new THREE.DirectionalLight(0xffe2c0, 2.4); d.position.set(2, 3, 4); scene.add(d);
  const rig = buildFallbackCharacter(config);
  rig.update(0.01);
  scene.add(rig.root);
  const box = new THREE.Box3().setFromObject(rig.root);
  const h = box.max.y - box.min.y;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const cy = box.min.y + h * 0.62;
  cam.position.set(0.5, cy + 0.15, h * 2.0 + 0.5);
  cam.lookAt(0, cy, 0);
  r.setClearColor(0x000000, 0);
  r.render(scene, cam);
  const url = r.domElement.toDataURL('image/png');
  rig.dispose();
  return url;
}

const portraitCache = new Map<string, Promise<string>>();
/** Returns an image URL (data: or blob:) for a card portrait. */
export function getPortrait(config: CharacterConfig, size = 192): Promise<string> {
  const key = config.id + '@' + size;
  if (!portraitCache.has(key)) {
    portraitCache.set(key, (async () => {
      if (hasModelBase(config.look.base)) {
        try { const u = await renderSitePortrait(config, size); if (u) return u; } catch (e) { console.warn('[battle] model portrait failed', e); }
      }
      const f = await loadFactory();
      if (f?.renderPortrait) {
        try {
          const out = await f.renderPortrait(config, size, { framing: 'bust', backdrop: 'transparent' });
          if (typeof out === 'string') return out;
          if (out instanceof HTMLCanvasElement) return out.toDataURL('image/png');
          if (out instanceof Blob) return URL.createObjectURL(out);
          if (out && typeof out === 'object' && 'url' in (out as Record<string, unknown>)) return String((out as { url: string }).url);
        } catch (e) { console.warn('[battle] renderPortrait failed', e); }
      }
      return fallbackPortrait(config, size);
    })());
  }
  return portraitCache.get(key)!;
}
export function disposePortraitRenderer() { portraitRenderer?.dispose(); portraitRenderer = null; }

/** Warm GLB/clip caches and build one rig per config so battle spawns are instant. */
export async function preloadRigs(configs: CharacterConfig[], timeoutMs = 20000): Promise<void> {
  const work = (async () => {
    const f = await loadFactory();
    if (f?.preloadCharacters) { try { await f.preloadCharacters(); } catch (e) { console.warn('[battle] preload failed', e); } }
    const seen = new Set<string>();
    await Promise.all(configs.filter((c) => !seen.has(c.id) && seen.add(c.id)).map(async (c) => { try { const r = await buildRig(c); r.dispose(); } catch { /* fallback later */ } }));
  })();
  await Promise.race([work, new Promise((r) => setTimeout(r, timeoutMs))]);
}
