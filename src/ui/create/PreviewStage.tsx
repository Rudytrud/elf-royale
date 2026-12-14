// Live 3D preview: the configured character on a snowy stone pedestal, teal
// spotlight backdrop, drag-to-rotate + rotate buttons. Rebuilds through the
// shared character factory whenever the config changes.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import type { CharacterConfig } from '../../game/characterConfig';
import { serializeConfig } from '../../game/characterConfig';
import { buildRig, makeRenderer, normalize, blobShadow, snowPoints, disposeTree, loop, webglAvailable } from '../three/common';
import { loadFactory, type CharacterRig } from '../data/factory';
import { BASES } from '../../assets/parts';
import { RotateIcon } from './icons';

export interface PreviewHandle { snapshot(size?: number): string | null }

export const PreviewStage = forwardRef<PreviewHandle, { config: CharacterConfig; className?: string }>(function PreviewStage({ config, className = '' }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ setConfig(c: CharacterConfig): void; rotate(d: number): void; snapshot(size: number): string | null } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'nogl'>('loading');
  const key = serializeConfig(config);

  useImperativeHandle(ref, () => ({ snapshot: (size = 512) => api.current?.snapshot(size) ?? null }), []);

  useEffect(() => {
    const el = wrap.current!, cv = canvas.current!;
    if (!webglAvailable()) { setStatus('nogl'); return; }
    const renderer = makeRenderer(cv, 1.5);
    renderer.shadowMap.enabled = false;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    scene.add(new THREE.HemisphereLight('#bfe6ff', '#1a2448', 1.1));
    const key = new THREE.DirectionalLight('#ffd49a', 2.4); key.position.set(2.5, 4, 3.5); scene.add(key);
    const rim = new THREE.DirectionalLight('#7fe8ff', 2.0); rim.position.set(-3, 2.5, -3); scene.add(rim);
    const fill = new THREE.PointLight('#ffb35c', 6, 6); fill.position.set(-1.6, 1, 2); scene.add(fill);

    const ped = stonePedestal(); ped.scale.set(0.78, 0.9, 0.78); scene.add(ped);
    const turntable = new THREE.Group(); turntable.position.y = 0.085; scene.add(turntable); // feet (and low-held weapons) sit on top of the snow, not in it
    turntable.add(blobShadow(0.7, 0.5));
    const snow = snowPoints(90, new THREE.Vector3(4.5, 3.6, 2.5)); snow.points.position.set(0, -0.2, -0.6); scene.add(snow.points);

    // Image-based lighting from the factory so gold/metal parts reflect.
    void loadFactory().then(async (f) => {
      const env = (f as unknown as { characterEnvironment?: (r: THREE.WebGLRenderer) => Promise<THREE.Texture> | THREE.Texture } | null)?.characterEnvironment;
      if (env) { try { scene.environment = await env(renderer); scene.environmentIntensity = 0.6; } catch { /* lights only */ } }
    });
    let rig: CharacterRig | null = null;
    let height = 1.5;
    let yaw = -0.35, target = -0.35, vel = 0;
    let token = 0;
    const frame = (h: number) => {
      // Frame the whole figure + pedestal top; taller bases get a wider shot.
      const w = Math.max(1, el.clientWidth), hh = Math.max(1, el.clientHeight);
      cam.aspect = w / hh;
      // Show the whole figure plus the pedestal's stone drum (top at y=0, base at -0.84).
      const top = h + 0.32, bottom = -0.44, fit = top - bottom, cy = (top + bottom) / 2;
      const vfit = cam.aspect < 1 ? fit / Math.max(0.62, cam.aspect) : fit;
      const dist = (vfit / 2) / Math.tan((cam.fov * Math.PI) / 360) * 1.0;
      cam.position.set(0, cy + dist * 0.2, dist);
      cam.lookAt(0, cy, 0);
      cam.updateProjectionMatrix();
    };
    const resize = () => { renderer.setSize(el.clientWidth, el.clientHeight, false); frame(height); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    const setConfig = async (c: CharacterConfig) => {
      const my = ++token;
      setStatus((s) => (s === 'ready' ? 'ready' : 'loading'));
      const next = await buildRig(c);
      if (my !== token) { next.dispose?.(); return; }
      if (rig) { turntable.remove(rig.root); rig.dispose ? rig.dispose() : disposeTree(rig.root); }
      rig = next;
      height = 1.45 * Math.min(1.35, BASES[c.look.base]?.scale ?? 1);
      normalize(rig.root, height);
      turntable.add(rig.root);
      frame(height);
      setStatus('ready');
    };

    const stop = loop(el, (dt) => {
      if (Math.abs(vel) > 0.0001) { target += vel * dt; vel *= Math.pow(0.04, dt); }
      yaw += (target - yaw) * Math.min(1, dt * 8);
      turntable.rotation.y = yaw;
      rig?.update?.(dt);
      snow.update(dt);
      renderer.render(scene, cam);
    }, 30);

    // drag-rotate
    let dragging = false, lastX = 0, lastT = 0;
    const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastT = performance.now(); vel = 0; cv.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX; const now = performance.now();
      target += dx * 0.012; vel = (dx * 0.012) / Math.max(0.008, (now - lastT) / 1000) * 0.6;
      lastX = e.clientX; lastT = now;
    };
    const up = () => { dragging = false; };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

    api.current = {
      setConfig: (c) => { void setConfig(c); },
      rotate: (d) => { vel = 0; target += d; },
      snapshot: (size) => {
        try {
          renderer.render(scene, cam);
          const out = document.createElement('canvas'); out.width = out.height = size;
          const ctx = out.getContext('2d')!;
          const g = ctx.createRadialGradient(size / 2, size * 0.42, size * 0.05, size / 2, size * 0.5, size * 0.72);
          g.addColorStop(0, '#1f6f78'); g.addColorStop(0.55, '#123a52'); g.addColorStop(1, '#081833');
          ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
          const s = Math.min(cv.width, cv.height) * 0.92;
          ctx.drawImage(cv, (cv.width - s) / 2, (cv.height - s) / 2 - s * 0.02, s, s, 0, 0, size, size);
          return out.toDataURL('image/png');
        } catch { return null; }
      },
    };
    return () => {
      token++; stop(); ro.disconnect();
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up);
      if (rig) { rig.dispose ? rig.dispose() : disposeTree(rig.root); }
      disposeTree(scene); renderer.dispose(); api.current = null;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => api.current?.setConfig(config), 120);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={wrap} className={`stage ${className}`}>
      <div className="stage__glow" aria-hidden="true" />
      <svg className="stage__castle" viewBox="0 0 600 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <path d="M0 160V96h22V78h14v18h20V70h12V52l10-14 10 14v18h12v26h26V84h14v12h22V60h10V44l12-16 12 16v16h10v36h24V82h16v14h30V64h12V40l16-22 16 22v24h12v32h30V86h14v10h22V72h12V56l10-14 10 14v16h12v24h24V80h14v16h20v64z" />
        <g className="stage__windows"><rect x="96" y="80" width="5" height="9" rx="2.5" /><rect x="194" y="70" width="5" height="9" rx="2.5" /><rect x="296" y="58" width="6" height="11" rx="3" /><rect x="406" y="72" width="5" height="9" rx="2.5" /><rect x="510" y="84" width="5" height="9" rx="2.5" /></g>
      </svg>
      <canvas ref={canvas} className="stage__canvas" role="img" aria-label={`3D preview of ${config.name}. Drag to rotate.`} />
      {status === 'loading' && <div className="stage__loading" aria-live="polite"><span className="stage__spinner" />Building {config.name}…</div>}
      {status === 'nogl' && <div className="stage__loading">3D preview needs WebGL. Your choices are still saved.</div>}
      <button type="button" className="stage__rot stage__rot--l" aria-label="Rotate left" onClick={() => api.current?.rotate(-Math.PI / 4)}><RotateIcon dir="left" /></button>
      <button type="button" className="stage__rot stage__rot--r" aria-label="Rotate right" onClick={() => api.current?.rotate(Math.PI / 4)}><RotateIcon dir="right" /></button>
    </div>
  );
});

// Octagonal carved-stone plinth with a lumpy snow cap that spills over the rim
// (lathe + displaced geometry; smooth shaded, no raw primitives).
function stonePedestal() {
  const g = new THREE.Group();
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#6c7590'; ctx.fillRect(0, 0, 512, 128);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) {
    const x = i * 64 - (row % 2) * 32, y = row * 64;
    const l = 92 + rnd() * 30; ctx.fillStyle = `rgb(${l - 8},${l},${l + 22})`;
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, 58, 58, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x + 6, y + 5, 50, 6);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(3, 1);
  const stone = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, color: '#c9d2ea' });
  const prof = [[0, -0.42], [0.86, -0.42], [0.9, -0.38], [0.9, -0.3], [0.84, -0.26], [0.84, -0.06], [0.88, -0.03], [0.88, 0.0], [0, 0.0]].map(([x, y]) => new THREE.Vector2(x, y));
  const drum = new THREE.Mesh(new THREE.LatheGeometry(prof, 8), stone); drum.rotation.y = Math.PI / 8; g.add(drum);
  const gold = new THREE.MeshStandardMaterial({ color: '#e7b84a', metalness: 0.85, roughness: 0.3, emissive: '#3a2406', emissiveIntensity: 0.4 });
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.875, 0.022, 8, 8), gold); band.rotation.x = Math.PI / 2; band.rotation.z = Math.PI / 8; band.position.y = -0.27; band.scale.set(1.035, 1.035, 1); g.add(band);
  const band2 = band.clone(); band2.position.y = -0.4; band2.scale.set(1.06, 1.06, 1); g.add(band2);
  // snow cap: lathe blanket, rounded over the rim, with soft lobes that spill over the edge
  const snowMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.78, emissive: '#1c2b57', emissiveIntensity: 0.16, side: THREE.DoubleSide });
  const capProf = [[0.85, -0.06], [0.92, -0.04], [0.94, -0.005], [0.92, 0.025], [0.8, 0.045], [0.5, 0.055], [0.2, 0.06], [0, 0.06]].map(([x, y]) => new THREE.Vector2(x, y));
  const cap = new THREE.LatheGeometry(capProf, 72);
  const pos = cap.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i); const r = Math.hypot(x, z); if (r < 1e-4) continue;
    const a = Math.atan2(z, x);
    const lobe = 1 + (0.035 * Math.sin(a * 6) + 0.02 * Math.sin(a * 11 + 1.3)) * Math.min(1, r / 0.6);
    const sag = y < 0 ? (0.5 + 0.5 * Math.sin(a * 6)) * -0.05 : 0;
    pos.setXYZ(i, x * lobe, y + sag, z * lobe);
  }
  cap.computeVertexNormals();
  // cool blue shading toward the rim and on the overhang, bright where the light pools
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i)); const y = pos.getY(i);
    const t = Math.min(1, Math.max(0, (r - 0.45) / 0.5)) * 0.6 + (y < 0 ? 0.35 : 0);
    col[i * 3] = 0.95 - t * 0.28; col[i * 3 + 1] = 0.97 - t * 0.2; col[i * 3 + 2] = 1.0 - t * 0.06;
  }
  cap.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(new THREE.Mesh(cap, snowMat));
  // soft drifts on top so the surface is not a flat plate
  const lumpMat = new THREE.MeshStandardMaterial({ color: '#eef3fd', roughness: 0.8, emissive: '#1c2b57', emissiveIntensity: 0.16 });
  [[-0.55, 0.3, 0.26], [0.5, 0.42, 0.22], [0.62, -0.25, 0.2], [-0.4, -0.5, 0.18], [0.05, 0.66, 0.2], [-0.68, -0.05, 0.16]].forEach(([x, z, r]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), lumpMat);
    m.scale.set(1.25, 0.22, 1); m.position.set(x * 1.08, 0.03, z * 1.08); g.add(m);
  });
  return g;
}
