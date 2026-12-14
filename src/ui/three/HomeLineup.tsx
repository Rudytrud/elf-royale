// Homepage hero: the starter lineup standing on a snowy castle wall, idle
// animations, drifting camera, falling snow, waving banners. Lazy-loaded.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { RosterEntry } from '../../game/characterConfig';
import { buildRig, makeRenderer, normalize, snowyWall, snowPoints, wavingFlag, blobShadow, disposeTree, loop, stageLighting, groundGlow } from './common';
import type { CharacterRig } from '../data/factory';

// [id, x, z, height, yaw]
const SLOTS: [string, number, number, number, number][] = [
  ['starter:snowman', -3.45, -0.25, 1.45, 0.45],
  ['starter:nutcracker', -2.45, -0.5, 1.75, 0.35],
  ['starter:gingerbread-archer', -1.4, 0.15, 1.3, 0.25],
  ['starter:royal-elf', 0, 0.7, 2.6, 0],
  ['starter:santa-king', 1.45, -0.9, 1.75, -0.25],
  ['starter:reindeer-rider', 2.55, -0.35, 1.75, -0.35],
  ['starter:krampus', 3.5, -0.6, 1.85, -0.6],
];

export default function HomeLineup({ roster, onFail, onReady }: { roster: RosterEntry[]; onFail: () => void; onReady?: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cvs = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = wrap.current, canvas = cvs.current; if (!el || !canvas) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = makeRenderer(canvas, 1.5); } catch { onFail(); return; }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    const lit = stageLighting(scene, renderer);
    const warm = new THREE.PointLight(0xffb060, 6, 9, 1.6); warm.position.set(0, 2.2, 2.5); scene.add(warm);

    const wall = snowyWall(24, 2.6, 1.6); wall.position.set(0, 0, -0.1); scene.add(wall);
    // banners on the wall's back edge, waving above the lineup
    const flags = [wavingFlag(), wavingFlag()];
    flags[0].group.position.set(-3.1, 0, -1.4); flags[1].group.position.set(3.0, 0, -1.4);
    flags.forEach((f) => f.group.scale.setScalar(0.85));
    flags.forEach((f) => scene.add(f.group));
    const snow = snowPoints(reduce ? 0 : 260, new THREE.Vector3(14, 6, 6)); snow.points.position.set(0, -0.6, 1); scene.add(snow.points);

    const rigs: { rig: CharacterRig; holder: THREE.Group; born: number }[] = [];
    let dead = false, t = 0;
    const byId = new Map(roster.map((r) => [r.config.id, r]));
    (async () => {
      // hero first so the focal point appears earliest
      const narrowAtMount = window.innerWidth <= 1100;
      // phones: the five central characters, spaced wider, read better than seven tiny ones
      const slots = narrowAtMount ? SLOTS.filter(([id]) => id !== 'starter:snowman' && id !== 'starter:krampus').map(([id, x, z, h, yaw]) => [id, x * 1.2, z, id === 'starter:royal-elf' ? h * 1.25 : h, yaw] as typeof SLOTS[number]) : SLOTS;
      const order = [...slots].sort((a, b) => (a[0] === 'starter:royal-elf' ? -1 : b[0] === 'starter:royal-elf' ? 1 : 0));
      await lit;
      for (const [id, x, z, h, yaw] of order) {
        const entry = byId.get(id); if (!entry || dead) continue;
        const rig = await buildRig(entry.config); if (dead) { rig.dispose?.(); return; }
        const holder = new THREE.Group();
        holder.add(rig.root); normalize(rig.root, h);
        holder.position.set(x * 0.83, 0.1, z); holder.rotation.y = yaw;
        holder.add(blobShadow(h * 0.34));
        if (id === 'starter:royal-elf') holder.add(groundGlow(1.1, 0.7));
        scene.add(holder);
        rigs.push({ rig, holder, born: t });
      }
      if (!dead) { onReady?.(); (window as any).__elfLineupReady = true; }
    })().catch(() => onFail());

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false); cam.aspect = w / h;
      // keep the whole lineup in frame on narrow screens
      const narrow = window.innerWidth <= 1100;
      cam.fov = narrow ? 32 : 30;
      // desktop: the canvas spans the whole hero; shift the lineup into the left ~60%
      if (narrow) cam.clearViewOffset(); else cam.setViewOffset(w, h, w * 0.2, 0, w, h);
      cam.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(el);

    const stop = loop(el, (dt) => {
      t += dt;
      const narrow = window.innerWidth <= 1100;
      const dx = reduce ? 0 : Math.sin(t * 0.18) * 0.4, dy = reduce ? 0 : Math.sin(t * 0.13) * 0.12;
      cam.position.set(dx * 0.6, (narrow ? 1.5 : 1.95) + dy, narrow ? 8.4 : 11.6);
      cam.lookAt(dx * 0.2, narrow ? 1.25 : 1.25, 0);
      for (const r of rigs) {
        r.rig.update?.(dt);
        const k = Math.min(1, (t - r.born) / 0.45); const s = 0.85 + 0.15 * (1 - Math.pow(1 - k, 3));
        r.holder.scale.setScalar(s);
      }
      if (!reduce) { flags.forEach((f) => f.update(dt)); snow.update(dt); }
      renderer.render(scene, cam);
    }, 30);

    return () => {
      dead = true; stop(); ro.disconnect();
      rigs.forEach((r) => { r.holder.remove(r.rig.root); r.rig.dispose?.(); }); // factory owns rig resources
      disposeTree(scene); renderer.dispose();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={wrap} className="lineup3d"><canvas ref={cvs} aria-label="The starter characters standing on a snowy castle wall" role="img" /></div>;
}
