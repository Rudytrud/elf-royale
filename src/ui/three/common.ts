// Shared three.js helpers for the website's 3D views (home lineup, character page).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CharacterConfig } from '../../game/characterConfig';
import { loadFactory, type CharacterRig } from '../data/factory';

export { webglAvailable } from './webgl';

export function makeRenderer(canvas: HTMLCanvasElement, maxDpr = 1.5) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(maxDpr, window.devicePixelRatio || 1));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.1;
  r.setClearColor(0x000000, 0);
  return r;
}

/** Scale + ground an object so its bounding box is `height` tall with feet at y=0. */
export function normalize(obj: THREE.Object3D, height: number) {
  obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(obj);
  const h = b.max.y - b.min.y;
  if (h > 0.0001 && Number.isFinite(h)) { const s = height / h; obj.scale.multiplyScalar(s); }
  obj.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(obj);
  if (Number.isFinite(b2.min.y)) obj.position.y -= b2.min.y;
}

// Placeholder figure used ONLY until the character factory exists.
function fallbackRig(c: CharacterConfig): CharacterRig {
  const g = new THREE.Group();
  const outfit = new THREE.MeshStandardMaterial({ color: c.look.outfitColor, roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: '#f1c7a1', roughness: 0.7 });
  const pts = [[0, 0], [0.32, 0], [0.36, 0.1], [0.3, 0.55], [0.22, 0.8], [0, 0.82]].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), outfit); g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 16), skin); head.position.y = 1.02; g.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 20), outfit); hat.position.y = 1.36; g.add(hat);
  let t = Math.random() * 6;
  return { root: g, update: (dt) => { t += dt; g.position.y = Math.abs(Math.sin(t * 2)) * 0.02; }, dispose: () => { g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); }); } };
}

export async function buildRig(c: CharacterConfig): Promise<CharacterRig> {
  // Same generated, rigged models as the battle (src/assets/modelSpecs.ts); the legacy factory only for bases
  // without a generated model. Loaded on demand, so pages without a 3D viewer never pull these modules.
  const [{ MODEL_SPECS }, mc] = await Promise.all([import('../../assets/modelSpecs'), import('../../assets/modelCharacter')]);
  const spec = MODEL_SPECS[c.look.base];
  if (spec) {
    try {
      const rig = await mc.buildModelCharacter(c, spec);
      try { rig.play?.('idle' as never, { loop: true } as never); } catch { /* default pose */ }
      return rig as unknown as CharacterRig;
    } catch (e) { console.warn('[site] generated model failed for', c.id, e); }
  }
  const f = await loadFactory();
  if (f?.buildCharacter) {
    try {
      const rig = await f.buildCharacter(c);
      try { rig.play?.('idle'); } catch { /* clip naming differs; factory default pose */ }
      return rig;
    } catch (e) { console.warn('[site] buildCharacter failed for', c.id, e); }
  }
  return fallbackRig(c);
}

export function blobShadow(radius = 0.6, opacity = 0.45) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const ctx = cv.getContext('2d')!; const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(8,14,40,${opacity})`); gr.addColorStop(1, 'rgba(8,14,40,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.01; m.renderOrder = -1;
  return m;
}

const stoneMat = () => new THREE.MeshStandardMaterial({ color: '#5d6684', roughness: 0.92, metalness: 0 });
const snowMat = () => new THREE.MeshStandardMaterial({ color: '#f2f6ff', roughness: 0.75, emissive: '#1b2a55', emissiveIntensity: 0.18 });

/** Lumpy snow blanket: overlapping flattened spheres merged into one instanced mesh. */
export function snowBlanket(width: number, depth: number, y: number, lumps = 40, seed = 1) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const geo = new THREE.SphereGeometry(1, 14, 10);
  const inst = new THREE.InstancedMesh(geo, snowMat(), lumps);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion();
  for (let i = 0; i < lumps; i++) {
    const x = (i / (lumps - 1) - 0.5) * width + (rnd() - 0.5) * 0.3;
    const z = (rnd() - 0.5) * depth * 0.6;
    const r = 0.35 + rnd() * 0.35;
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(r * 1.5, r * 0.32, Math.max(depth * 0.55, r)));
    inst.setMatrixAt(i, m);
  }
  return inst;
}

/** Snowy stone wall built from bevelled blocks (instanced) + a lumpy snow top. */
export function snowyWall(width: number, height: number, depth: number) {
  const g = new THREE.Group();
  const bw = 0.74, bh = 0.36;
  const rows = Math.ceil(height / bh), cols = Math.ceil(width / bw) + 1;
  const geo = new RoundedBoxGeometry(bw * 0.97, bh * 0.94, depth, 2, 0.06);
  const mat = stoneMat();
  const inst = new THREE.InstancedMesh(geo, mat, rows * cols);
  const m = new THREE.Matrix4(); const c = new THREE.Color(); let k = 0;
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
    const x = -width / 2 + i * bw + (r % 2 ? bw / 2 : 0);
    if (x > width / 2 + bw * 0.2) continue;
    m.makeTranslation(x, -bh / 2 - r * bh, 0);
    inst.setMatrixAt(k, m);
    const v = 0.82 + ((r * 7 + i * 13) % 9) / 40;
    inst.setColorAt(k, c.setRGB(v, v, v * 1.05));
    k++;
  }
  inst.count = k;
  g.add(inst);
  const top = new THREE.Mesh(new RoundedBoxGeometry(width + 0.4, 0.18, depth + 0.3, 2, 0.08), snowMat());
  top.position.y = 0.02; g.add(top);
  g.add(snowBlanket(width + 0.6, depth + 0.2, 0.12, Math.round(width * 2.2), 7));
  return g;
}

/** Snowy stone pedestal (lathe profile) for single-character showcases. */
export function pedestal(radius = 1) {
  const g = new THREE.Group();
  const prof = [[0, 0], [1.0, 0], [1.06, 0.08], [1.06, 0.18], [0.96, 0.26], [0.9, 0.62], [0.98, 0.7], [1.02, 0.8], [0, 0.8]].map(([x, y]) => new THREE.Vector2(x * radius, y * radius));
  const base = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), stoneMat());
  base.position.y = -0.8 * radius; g.add(base);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.04, radius * 1.04, 0.08 * radius, 40), snowMat());
  cap.position.y = 0.0; g.add(cap);
  // gold trim band + a few soft snow lumps on the rim (stone stays readable)
  const trim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.93, 0.03 * radius, 8, 48), new THREE.MeshStandardMaterial({ color: '#e7b84a', metalness: 0.7, roughness: 0.35 }));
  trim.rotation.x = Math.PI / 2; trim.position.y = -0.5 * radius; g.add(trim);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const lump = new THREE.Mesh(new THREE.SphereGeometry(0.16 * radius, 12, 8), snowMat());
    lump.scale.set(1.4, 0.38, 1); lump.position.set(Math.cos(a) * radius * 0.98, 0.03, Math.sin(a) * radius * 0.98);
    g.add(lump);
  }
  return g;
}

export function snowPoints(count: number, box: THREE.Vector3) {
  const pos = new Float32Array(count * 3); const spd = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos[i * 3] = (Math.random() - 0.5) * box.x; pos[i * 3 + 1] = Math.random() * box.y; pos[i * 3 + 2] = (Math.random() - 0.5) * box.z; spd[i] = 0.3 + Math.random() * 0.5; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; const ctx = cv.getContext('2d')!;
  const gr = ctx.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, 32, 32);
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, opacity: 0.9 }));
  let t = 0;
  const update = (dt: number) => {
    t += dt; const a = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      let y = a.getY(i) - spd[i] * dt; if (y < -0.5) y = box.y;
      a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(t + i) * 0.002);
    }
    a.needsUpdate = true;
  };
  return { points: pts, update };
}

/** Waving cloth banner on a gold pole (vertex wave, cheap). */
export function wavingFlag(w = 0.9, h = 0.55) {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: '#e7b84a', metalness: 0.7, roughness: 0.35 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.2, 10), poleMat); pole.position.y = 1.1; g.add(pole);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), poleMat); knob.position.y = 2.24; g.add(knob);
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160; const ctx = cv.getContext('2d')!;
  const gr = ctx.createLinearGradient(0, 0, 0, 160); gr.addColorStop(0, '#d8332a'); gr.addColorStop(1, '#9a1912');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#f2c255'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, 246, 150);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; ctx.beginPath(); ctx.moveTo(128, 80); ctx.lineTo(128 + Math.cos(a) * 46, 80 + Math.sin(a) * 46); ctx.stroke();
    for (const t of [0.55]) { const bx = 128 + Math.cos(a) * 46 * t, by = 80 + Math.sin(a) * 46 * t; for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a + sgn * 0.8) * 16, by + Math.sin(a + sgn * 0.8) * 16); ctx.stroke(); } } }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(w, h, 16, 6);
  const base = Float32Array.from((geo.attributes.position as THREE.BufferAttribute).array as Float32Array);
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 }));
  cloth.position.set(w / 2 + 0.03, 1.9, 0); g.add(cloth);
  let t = Math.random() * 10;
  const update = (dt: number) => {
    t += dt; const a = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) {
      const x = base[i * 3] + w / 2; const k = x / w;
      a.setZ(i, Math.sin(x * 6 - t * 3.2) * 0.09 * k + Math.sin(x * 11 - t * 5) * 0.025 * k);
      a.setY(i, base[i * 3 + 1] - k * k * 0.06);
    }
    a.needsUpdate = true; geo.computeVertexNormals();
  };
  return { group: g, update };
}

export function disposeTree(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    m.geometry?.dispose?.();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((mm) => { Object.values(mm).forEach((v) => { if (v instanceof THREE.Texture) v.dispose(); }); mm.dispose(); });
  });
}

/** Render loop with visibility + offscreen pausing and an fps cap. */
export function loop(el: HTMLElement, frame: (dt: number) => void, fps = 30) {
  let raf = 0, last = performance.now(), acc = 0, visible = true;
  const step = 1 / fps;
  const tick = (t: number) => {
    raf = 0;
    const dt = Math.min(0.1, (t - last) / 1000); last = t; acc += dt;
    if (acc >= step) { frame(acc); acc = 0; }
    schedule();
  };
  const schedule = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(tick); };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = performance.now(); schedule(); } }, { threshold: 0.01 });
  io.observe(el);
  const vis = () => { last = performance.now(); schedule(); };
  document.addEventListener('visibilitychange', vis);
  schedule();
  return () => { cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('visibilitychange', vis); };
}

/** Site lighting rig: warm key, cool rim (#9fd4ff), sky/ground fill, plus the
 *  factory's environment map so gold trims and crowns reflect. */
export async function stageLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.add(new THREE.HemisphereLight(0xb8d0ff, 0x2a2848, 1.0));
  const key = new THREE.DirectionalLight(0xffd6a0, 2.6); key.position.set(3, 5, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd4ff, 2.0); rim.position.set(-4, 3.5, -5); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0x9fd4ff, 1.2); rim2.position.set(4, 3, -5); scene.add(rim2);
  const f = (await loadFactory()) as { characterEnvironment?: (r: THREE.WebGLRenderer) => Promise<THREE.Texture> } | null;
  if (f?.characterEnvironment) {
    try { scene.environment = await f.characterEnvironment(renderer); (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.55; } catch { /* env optional */ }
  }
}

/** Soft additive glow disc on the ground (gold centre -> teal edge). */
export function groundGlow(radius = 1.2, opacity = 0.75) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const ctx = cv.getContext('2d')!; const gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,205,110,0.9)'); gr.addColorStop(0.45, 'rgba(255,170,60,0.35)'); gr.addColorStop(0.75, 'rgba(60,220,200,0.18)'); gr.addColorStop(1, 'rgba(60,220,200,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.renderOrder = -1;
  return m;
}
