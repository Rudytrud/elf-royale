// Website portrait renderer: head-and-shoulders, face ~40% from the top of the
// card, with extra transparent HEADROOM above so hats/crowns/horns can break out
// of the card frame (CSS offsets the image upward by HEADROOM).
// Built on the factory (buildCharacter + characterEnvironment) so looks match.
import * as THREE from 'three';
import type { CharacterConfig } from '../../game/characterConfig';
import { loadFactory } from './factory';

export const PORTRAIT_ASPECT = 4 / 5; // card window (w/h)
export const HEADROOM = 0.22; // extra image height above the window, as a fraction of window height

let R: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null;
async function rig() {
  if (R) return R;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight('#ffd9a8', 3.0); key.position.set(2.5, 3.5, 3.2);
  const rim = new THREE.DirectionalLight('#9fd4ff', 2.2); rim.position.set(-3, 2.5, -3);
  const fill = new THREE.HemisphereLight('#bcd4ff', '#2a2040', 1.1);
  scene.add(key, rim, fill);
  const f = await loadFactory() as any;
  if (f?.characterEnvironment) { scene.environment = await f.characterEnvironment(renderer); (scene as any).environmentIntensity = 0.6; }
  R = { renderer, scene, cam: new THREE.PerspectiveCamera(24, 1, 0.05, 60) };
  return R;
}

// Wide bodies (no single face to centre) get a fuller frame.
const WIDE = new Set(['toy_cannon', 'reindeer_rider', 'frost_golem']);

export async function renderSitePortrait(c: CharacterConfig, width = 256): Promise<string | null> {
  const f = await loadFactory();
  if (!f?.buildCharacter) return null;
  const P = await rig();
  const win = { w: width, h: Math.round(width / PORTRAIT_ASPECT) };
  const imgH = Math.round(win.h * (1 + HEADROOM));
  const r = await f.buildCharacter(c);
  try { r.play?.('idle'); r.update?.(0.6); } catch { /* ignore */ }
  P.scene.add(r.root);
  r.root.rotation.y = 0.42; r.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(r.root);
  const h = box.max.y - box.min.y, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  let head: THREE.Object3D | undefined;
  r.root.traverse((o) => { if (!head && /^head$|head$/i.test(o.name) && !/headgear|hat/i.test(o.name)) head = o; });
  const wide = WIDE.has(c.look.base);
  let faceY: number, span: number;
  if (wide) { span = Math.max(h, (box.max.x - box.min.x) * 1.0) * 1.0; faceY = box.min.y + h * 0.62; }
  else if (head) { const p = new THREE.Vector3(); head.getWorldPosition(p); faceY = p.y + h * 0.05; span = h * 0.82; }
  else { faceY = box.min.y + h * 0.7; span = h * 0.85; }
  // window: face at 40% from the top -> centre of window is 10% of span below the face
  const winCenter = faceY - span * 0.1;
  const fullSpan = span * (1 + HEADROOM);
  const imgCenter = winCenter + (span * HEADROOM) / 2;
  P.cam.fov = 24; P.cam.aspect = win.w / imgH; P.cam.updateProjectionMatrix();
  const dist = fullSpan / (2 * Math.tan(THREE.MathUtils.degToRad(P.cam.fov / 2)));
  P.cam.position.set(cx, imgCenter + fullSpan * 0.04, cz + dist); P.cam.lookAt(cx, imgCenter, cz);
  P.renderer.setPixelRatio(1); P.renderer.setSize(win.w, imgH, false);
  P.renderer.render(P.scene, P.cam);
  const url = P.renderer.domElement.toDataURL('image/png');
  P.scene.remove(r.root); r.dispose?.();
  return url;
}
