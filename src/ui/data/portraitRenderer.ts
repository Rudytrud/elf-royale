// Website portrait renderer: head-and-shoulders, face ~40% from the top of the
// card, with extra transparent HEADROOM above so hats/crowns/horns can break out
// of the card frame (CSS offsets the image upward by HEADROOM).
// Built on the factory (buildCharacter + characterEnvironment) so looks match.
import * as THREE from 'three';
import type { CharacterConfig } from '../../game/characterConfig';
import { loadFactory } from './factory';
import { buildModelCharacter } from '../../assets/modelCharacter';
import { MODEL_SPECS } from '../../assets/modelSpecs';

export const PORTRAIT_ASPECT = 4 / 5; // card window (w/h)
export const HEADROOM = 0; // bust renders sit fully inside the card (8–10% headroom inside the frame)

let R: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null;
async function rig() {
  if (R) return R;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0; // same tone curve as the battlefield
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight('#fff1e0', 2.2); // neutral, soft: no hot faces key.position.set(2.5, 3.5, 3.2);
  const rim = new THREE.DirectionalLight('#cfe2ff', 1.1); rim.position.set(-3, 2.5, -3);
  const fill = new THREE.HemisphereLight('#e6eeff', '#5a5266', 1.3);
  scene.add(key, rim, fill);
  const f = await loadFactory() as any;
  if (f?.characterEnvironment) { scene.environment = await f.characterEnvironment(renderer); (scene as any).environmentIntensity = 0.6; }
  R = { renderer, scene, cam: new THREE.PerspectiveCamera(24, 1, 0.05, 60) };
  return R;
}

// Per-base bust presets. span = window height as a fraction of the full figure
// height; pad = empty space above the tallest point (hat/crown/horns) as a fraction
// of the window; dx shifts the frame sideways (fraction of window width).
type Preset = { span: number; pad: number; dx?: number; full?: boolean };
const PRESETS: Record<string, Preset> = {
  elf: { span: 0.95, pad: 0.08, dx: 0.04 }, gingerbread: { span: 0.9, pad: 0.09 }, nutcracker: { span: 0.92, pad: 0.08 },
  santa: { span: 0.94, pad: 0.08, dx: 0.06 }, grump: { span: 0.97, pad: 0.09 }, polar_bear: { span: 0.9, pad: 0.08 },
  snowman: { span: 0.9, pad: 0.09 }, frost_golem: { span: 1.02, pad: 0.09 }, reindeer_rider: { span: 0.9, pad: 0.08 },
  toy_cannon: { span: 1, pad: 0.1, full: true },
};

export async function renderSitePortrait(c: CharacterConfig, width = 256): Promise<string | null> {
  const f = await loadFactory();
  if (!f?.buildCharacter) return null;
  const P = await rig();
  const win = { w: width, h: Math.round(width / PORTRAIT_ASPECT) };
  const imgH = win.h; // no breakout: the whole bust (with headroom) sits inside the card
  // overhaul: characters with generated models are portrayed from those models (same look as in battle)
  const mb = MODEL_SPECS[c.look.base];
  const r = mb ? await buildModelCharacter(c, mb) : await f.buildCharacter(c);
  if (mb) { r.setTeamTint?.(null); P.cam.position.set(0, 0.5, 2.5); (r as unknown as { setCamera(c: THREE.Camera): void }).setCamera(P.cam); }
  try { r.play?.('idle'); r.update?.(0.6); } catch { /* ignore */ }
  P.scene.add(r.root);
  r.root.rotation.y = 0.38; r.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(r.root, true); // precise: follows the skinned pose
  if (box.isEmpty()) { P.scene.remove(r.root); r.dispose?.(); return null; }
  const h = box.max.y - box.min.y, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const pr = PRESETS[c.look.base] ?? { span: 0.66, pad: 0.09 };
  let span: number, winCenter: number;
  if (pr.full) {
    span = Math.max(h, (box.max.x - box.min.x) / PORTRAIT_ASPECT) * 0.92;
    winCenter = (box.min.y + box.max.y) / 2;
  } else {
    span = h * pr.span;
    const winTop = box.max.y + span * pr.pad;
    winCenter = winTop - span / 2;
  }
  const fullSpan = span, imgCenter = winCenter;
  const x = cx + (pr.dx ?? 0) * span * PORTRAIT_ASPECT;
  P.cam.fov = 24; P.cam.aspect = win.w / imgH; P.cam.updateProjectionMatrix();
  const dist = fullSpan / (2 * Math.tan(THREE.MathUtils.degToRad(P.cam.fov / 2)));
  P.cam.position.set(x, imgCenter, cz + dist); P.cam.lookAt(x, imgCenter, cz);
  P.renderer.setPixelRatio(1); P.renderer.setSize(win.w, imgH, false);
  P.renderer.render(P.scene, P.cam);
  const url = P.renderer.domElement.toDataURL('image/png');
  P.scene.remove(r.root); r.dispose?.();
  return url;
}
