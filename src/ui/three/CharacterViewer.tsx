// Character page showcase: the registered config built by the factory, idle
// animation, on a snowy pedestal; drag to rotate (OrbitControls, no pan).
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CharacterConfig } from '../../game/characterConfig';
import { buildRig, makeRenderer, normalize, pedestal, snowPoints, blobShadow, disposeTree, loop, stageLighting, groundGlow } from './common';
import type { CharacterRig } from '../data/factory';

export default function CharacterViewer({ config, onFail }: { config: CharacterConfig; onFail: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cvs = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [dragged, setDragged] = useState(false);
  const api = useRef<{ spin(d: number): void } | null>(null);
  useEffect(() => {
    const el = wrap.current, canvas = cvs.current; if (!el || !canvas) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = makeRenderer(canvas, 1.75); } catch { onFail(); return; }
    setLoaded(false);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    cam.position.set(0.85, 1.65, 5.0); // whole plinth in frame in square (portrait-panel) containers
    const lit = stageLighting(scene, renderer);
    const lamp = new THREE.PointLight(0xffaa50, 5, 7, 1.6); lamp.position.set(-1.8, 1.6, 1.6); scene.add(lamp);
    const ped = pedestal(0.85); scene.add(ped);
    // stone + gold plinth under the snowy pedestal
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.16, 0.26, 40), new THREE.MeshStandardMaterial({ color: '#56607e', roughness: 0.9 }));
    plinth.position.y = -0.81; scene.add(plinth);
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.11, 0.035, 8, 56), new THREE.MeshStandardMaterial({ color: '#e7b84a', metalness: 0.8, roughness: 0.3 }));
    band.rotation.x = Math.PI / 2; band.position.y = -0.7; scene.add(band);
    const glow = groundGlow(1.7, 0.55); glow.position.y = -0.935; scene.add(glow);
    const snow = snowPoints(reduce ? 0 : 120, new THREE.Vector3(5, 4.5, 3)); snow.points.position.y = -0.8; scene.add(snow.points);
    const holder = new THREE.Group(); scene.add(holder);
    holder.add(blobShadow(0.75, 0.5));
    const controls = new OrbitControls(cam, canvas);
    controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = 3.0; controls.maxDistance = 7.5;
    controls.minPolarAngle = 0.7; controls.maxPolarAngle = 1.62;
    controls.target.set(0, 0.82, 0);
    controls.autoRotate = !reduce; controls.autoRotateSpeed = 0.7;
    canvas.addEventListener('pointerdown', () => { controls.autoRotate = false; setDragged(true); });
    api.current = { spin: (d) => { controls.autoRotate = false; holder.rotation.y += d; } };

    let rig: CharacterRig | null = null, dead = false;
    lit.then(() => buildRig(config)).then((r) => {
      if (dead) { r.dispose?.(); return; }
      rig = r; holder.add(r.root); normalize(r.root, config.look.base === 'frost_golem' || config.look.base === 'polar_bear' ? 2.15 : 1.95);
      r.root.rotation.y = 0.35;
      setLoaded(true);
    }).catch(() => onFail());

    const resize = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    resize(); const ro = new ResizeObserver(resize); ro.observe(el);
    const stop = loop(el, (dt) => { rig?.update?.(dt); if (!reduce) snow.update(dt); controls.update(); renderer.render(scene, cam); }, 30);
    return () => {
      dead = true; stop(); ro.disconnect(); controls.dispose();
      if (rig) { holder.remove(rig.root); rig.dispose?.(); }
      disposeTree(scene); renderer.dispose();
    };
  }, [config]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={wrap} className={`viewer3d ${loaded ? 'is-loaded' : ''}`}>
      <canvas ref={cvs} role="img" tabIndex={0} aria-label={`${config.name} 3D model. Drag, or use the left and right arrow keys, to rotate.`}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setDragged(true); api.current?.spin(e.key === 'ArrowLeft' ? -0.4 : 0.4); } }} />
      <p className={`viewer3d__hint ${dragged ? 'is-gone' : ''}`} aria-hidden="true">Drag to rotate</p>
      {!loaded && <div className="viewer3d__loading" aria-live="polite">Summoning character…</div>}
    </div>
  );
}
