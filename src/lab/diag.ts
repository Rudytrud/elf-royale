// Rendering diagnostics (overhaul only): the REAL battlefield scene + pipeline with one knob changed at a time.
// diag.html?view=castle|elf|bridge|pine|game&light=evening|neutral|balanced&assets=fixed|orig
//          &q=balanced|high|ultra&dpr=1|1.5|2|3&msaa=0|2|4&shadows=0|1&grade=0|1&bloom=0|1&exposure=1&w=390&h=844
// window.__diag.ready resolves after assets load and a frame has rendered (captures use the same camera per view).
import * as THREE from 'three';
import { ArenaScene, type LightingPreset } from '../render/arena/ArenaScene';
import { setEnvDir, placeInstanced } from '../render/arena/generatedEnv';
import { pickQuality } from '../render/quality';
import { applyRenderSettings } from '../render/renderSettings';
import { buildComposer, configureRenderer, DEFAULT_PIPELINE } from '../render/pipeline';
import { buildModelCharacter, registerModelBase, setModelLodCamera, type ModelBaseSpec } from '../assets/modelCharacter';
import { MODEL_SPECS } from '../assets/modelSpecs';
import { simToWorld } from '../render/coords';

const qs = new URLSearchParams(location.search);
const orig = qs.get('assets') === 'orig';
if (orig) setEnvDir('env_orig');
for (const [k, v] of Object.entries(MODEL_SPECS)) registerModelBase(k, (orig ? { ...v, file: v.file.replace('chars2/', 'chars2_orig/') } : v) as ModelBaseSpec);

const q = pickQuality(qs.get('q') ?? 'high');
if (qs.has('dpr')) q.pixelRatio = Number(qs.get('dpr'));
if (qs.has('shadows')) q.shadows = qs.get('shadows') === '1';
applyRenderSettings(q);
const pipe = { ...DEFAULT_PIPELINE, msaa: qs.has('msaa') ? Number(qs.get('msaa')) : q.msaa, bloom: qs.has('bloom') ? qs.get('bloom') === '1' : q.bloom, grade: qs.get('grade') === '1', exposure: qs.has('exposure') ? Number(qs.get('exposure')) : DEFAULT_PIPELINE.exposure, tone: (qs.get('tone') === 'aces' ? 'aces' : DEFAULT_PIPELINE.tone) as 'aces' | 'neutral' };

const W = Number(qs.get('w') ?? innerWidth), H = Number(qs.get('h') ?? innerHeight);
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
configureRenderer(renderer, { pixelRatio: q.pixelRatio, shadows: q.shadows, exposure: pipe.exposure, tone: pipe.tone });
renderer.setSize(W, H);
document.body.appendChild(renderer.domElement);

const arena = new ArenaScene({ quality: q, generated: true });
arena.setLighting((qs.get('light') as LightingPreset) ?? 'balanced');
arena.key.castShadow = q.shadows;
arena.useEnvironment(renderer);
const cam = arena.camera;
setModelLodCamera(cam);
cam.aspect = W / H;

// fixed close-up cameras (identical across comparisons)
const views: Record<string, () => void> = {
  castle: () => { cam.fov = 34; cam.position.set(7.5, 11.5, 1.0); cam.lookAt(0, 2.4, -13.0); },
  elf: () => { cam.fov = 26; const p = simToWorld(5.0, 21.0); cam.position.set(p.x + 2.2, 2.6, p.z + 4.6); cam.lookAt(p.x, 0.9, p.z); },
  bridge: () => { cam.fov = 32; cam.position.set(-1.0, 6.5, 6.5); cam.lookAt(-5.5, 0, 0); },
  closeup: () => { const p = simToWorld(5.0, 21.0); cam.fov = 26; cam.position.set(p.x + 3.2, 3.6, p.z + 9.5); cam.lookAt(p.x, 1.7, p.z); },
  pine: () => { cam.fov = 30; cam.position.set(-6.0, 4.0, 7.5); cam.lookAt(-6.5, 1.6, 2.0); },
  game: () => { arena.frame(W, H, W / H < 0.9 ? { top: 0.06, bottom: 0.17 } : { top: 0.06, bottom: 0.16 }); },
};
const view = qs.get('view') ?? 'castle';

async function setup() {
  await arena.ready;
  // the same Royal Elf in every view, beside the red left tower near the bridge
  // ?char=polar_bear&weapon=war_hammer&anim=attack&at=0.4 : any generated character, posed at a clip time
  const cb = qs.get('char') ?? 'elf', cw = qs.get('weapon') ?? (cb === 'elf' ? 'sword_shield' : (MODEL_SPECS[cb] as ModelBaseSpec).defaultProps?.[0] ?? 'none');
  const elf = await buildModelCharacter({ schema: 1, id: 'diag', name: 'diag', combatClass: 'warrior' as never, look: { base: cb as never, outfit: 'default', outfitColor: '', armor: 'none', weapon: cw, accessory: 'none' } } as never, MODEL_SPECS[cb] as ModelBaseSpec);
  const p = simToWorld(5.0, 21.0);
  elf.root.position.copy(p); elf.root.scale.setScalar(2.7); elf.root.rotation.y = 0.5;
  elf.setTeamTint(1); elf.play((qs.get('anim') ?? 'idle') as never, { loop: true }); elf.update(Number(qs.get('at') ?? 0.8));
  if (qs.get('char')) elf.root.rotation.y = Number(qs.get('ry') ?? 0.5);
  arena.scene.add(elf.root);
  // one known pine inside the frame for the foliage view
  await placeInstanced(arena.scene, 'pine', [{ x: -6.5, y: 0, z: 2.0, h: 3.4, ry: 0.6 }], true);
  (views[view] ?? views.castle)();
  cam.updateProjectionMatrix();
  const { composer } = buildComposer(renderer, arena.scene, cam, pipe);
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H);
  const t0 = performance.now();
  composer.render();
  const ms = performance.now() - t0;
  composer.render();
  const info = { view, tone: pipe.tone, light: arena.lighting, assets: orig ? 'orig' : 'fixed', q: q.name, dpr: q.pixelRatio, msaa: pipe.msaa, shadows: q.shadows, grade: pipe.grade, bloom: pipe.bloom, firstFrameMs: Math.round(ms), buffer: `${renderer.domElement.width}x${renderer.domElement.height}` };
  (document.getElementById('hud') as HTMLElement).textContent = Object.entries(info).map(([k, v]) => `${k}: ${v}`).join('\n');
  if (qs.get('hud') === '0') (document.getElementById('hud') as HTMLElement).style.display = 'none';
  return info;
}
(window as unknown as { __diag: { ready: Promise<unknown> } }).__diag = { ready: setup() };
