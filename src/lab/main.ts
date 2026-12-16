// Character Lab (overhaul branch only): showcase / animation sheet / stress test for generated-model characters.
// URL params: mode=showcase|anims|stress  n=20  anim=idle  angle=0  manual=1 (no RAF; driven by window.__lab.step)
import * as THREE from 'three';
import { Lighting2, labGround } from '../render/lighting2';
import { buildModelCharacter, registerModelBase, type ModelBaseSpec } from '../assets/modelCharacter';
import type { CharacterConfig } from '../game/characterConfig';
import { MODEL_SPECS } from '../assets/modelSpecs';

for (const [k, v] of Object.entries(MODEL_SPECS)) registerModelBase(k, v as ModelBaseSpec);

const qs = new URLSearchParams(location.search);
const mode = qs.get('mode') ?? 'showcase';
const base = qs.get('base') ?? 'elf';
const manual = qs.get('manual') === '1';
const hud = document.getElementById('hud')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: manual, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, qs.get('dpr') ? Number(qs.get('dpr')) : 2));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const light = new Lighting2(renderer, scene, { quality: (qs.get('q') as 'high') ?? 'high', shadowArea: mode === 'stress' ? 16 : 6 });
scene.add(labGround(mode === 'stress' ? 60 : 30));
const camera = new THREE.PerspectiveCamera(mode === 'stress' ? 40 : 30, innerWidth / innerHeight, 0.1, 200);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const cfg = (id: string, color?: string, weapon = 'default'): CharacterConfig => ({
  schema: 1, id, name: id, combatClass: 'knight' as any,
  look: { base: base as any, outfit: 'default', outfitColor: color ?? '', armor: 'none', weapon: weapon === 'default' ? 'sword_shield' : weapon, accessory: 'none' },
});

type Unit = { rig: Awaited<ReturnType<typeof buildModelCharacter>>; team: 0 | 1; hp: number; state: string; t: number; target?: Unit; speed: number; cd: number; dead: number };
const units: Unit[] = [];
let simTime = 0;

async function setup() {
  const spec = MODEL_SPECS[base]!;
  if (mode === 'showcase') {
    const rig = await buildModelCharacter(cfg('hero', qs.get('color') ?? ''), spec);
    rig.play((qs.get('anim') as any) ?? 'idle', { loop: true });
    if (qs.get('bind')) { rig.mixer?.stopAllAction(); rig.root.traverse((o) => { const sm = o as THREE.SkinnedMesh; if (sm.isSkinnedMesh) sm.skeleton.pose(); }); (rig as any).update = () => {}; }
    scene.add(rig.root); (rig as any).setCamera(camera);
    units.push({ rig, team: 0, hp: 1, state: 'show', t: 0, speed: 0, cd: 0, dead: 0 });
    const a = Number(qs.get('angle') ?? 25) * Math.PI / 180; const dist = Number(qs.get('dist') ?? 4.2);
    const h = spec.heightTiles;
    const ly = Number(qs.get('lookY') ?? 0.5); camera.position.set(Math.sin(a) * dist, h * Math.max(0.62, ly + 0.05), Math.cos(a) * dist); camera.lookAt(0, h * ly, 0);
    light.key.target.position.set(0, 0, 0);
  } else if (mode === 'anims') {
    const acts = ['idle', 'run', 'attack', 'hit', 'death', 'cheer'];
    for (let i = 0; i < acts.length; i++) {
      const rig = await buildModelCharacter(cfg('a' + i), spec);
      rig.root.position.x = (i - (acts.length - 1) / 2) * 1.25;
      rig.play(acts[i] as any, { loop: true }); (rig as any).setCamera(camera);
      scene.add(rig.root); units.push({ rig, team: 0, hp: 1, state: acts[i], t: 0, speed: 0, cd: 0, dead: 0 });
    }
    camera.fov = 22; camera.updateProjectionMatrix();
    camera.position.set(0, 1.6, 11); camera.lookAt(0, 0.5, 0);
  } else {
    const n = Number(qs.get('n') ?? 20);
    for (let i = 0; i < n; i++) {
      const team = (i % 2) as 0 | 1;
      const rig = await buildModelCharacter(cfg('u' + i, team ? '#c0392b' : ''), spec);
      rig.setTeamTint(team); (rig as any).setCamera(camera);
      const row = Math.floor(i / 2);
      rig.root.position.set(((row % 8) - 3.5) * 1.6 + (Math.random() - 0.5) * 0.4, 0, (team ? -1 : 1) * (9 + Math.floor(row / 8) * 1.5));
      scene.add(rig.root);
      units.push({ rig, team, hp: 100, state: 'run', t: 0, speed: 1.2 + Math.random() * 0.4, cd: Math.random(), dead: 0 });
      rig.play('run');
    }
    camera.position.set(0, 21, 19); camera.lookAt(0, 0, 0);
  }
}

const tmp = new THREE.Vector3();
function simStep(dt: number) {
  if (mode !== 'stress') return;
  for (const u of units) {
    if (u.state === 'dead') {
      u.dead += dt;
      if (u.dead > 3) { // respawn at own base
        u.hp = 100; u.dead = 0; u.state = 'run'; u.rig.root.position.set((Math.random() - 0.5) * 12, 0, (u.team ? -1 : 1) * 10); u.rig.play('run');
      }
      continue;
    }
    if (!u.target || u.target.state === 'dead') {
      let best: Unit | undefined, bd = 1e9;
      for (const o of units) if (o.team !== u.team && o.state !== 'dead') { const d = o.rig.root.position.distanceToSquared(u.rig.root.position); if (d < bd) { bd = d; best = o; } }
      u.target = best;
    }
    const tg = u.target; if (!tg) continue;
    tmp.subVectors(tg.rig.root.position, u.rig.root.position); tmp.y = 0; const d = tmp.length();
    u.rig.root.rotation.y = Math.atan2(tmp.x, tmp.z);
    if (d > 0.9) {
      if (u.state !== 'run') { u.state = 'run'; u.rig.play('run'); }
      u.rig.root.position.addScaledVector(tmp.normalize(), Math.min(d - 0.85, u.speed * dt));
    } else {
      if (u.state === 'run') { u.state = 'fight'; u.rig.play('idle'); }
      u.cd -= dt;
      if (u.cd <= 0) {
        u.cd = 1.1; u.rig.play('attack');
        tg.hp -= 34; if (tg.hp <= 0) { tg.state = 'dead'; tg.rig.play('death'); } else if (tg.state !== 'dead') tg.rig.play('hit');
      }
    }
  }
  // separation so crowds don't stack
  for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
    const a = units[i].rig.root.position, b = units[j].rig.root.position;
    const dx = a.x - b.x, dz = a.z - b.z, dd = dx * dx + dz * dz;
    if (dd < 0.36 && dd > 1e-6) { const k = (0.6 - Math.sqrt(dd)) * 0.5 / Math.sqrt(dd); a.x += dx * k; a.z += dz * k; b.x -= dx * k; b.z -= dz * k; }
  }
}

// metrics
const frameMs: number[] = [];
function step(dt: number) {
  const t0 = performance.now();
  simTime += dt; simStep(dt);
  if (mode === 'showcase' && qs.get('spin')) { const a = simTime * 0.6; const dist = Number(qs.get('dist') ?? 4.2); camera.position.set(Math.sin(a) * dist, camera.position.y, Math.cos(a) * dist); camera.lookAt(0, MODEL_SPECS[base]!.heightTiles * 0.5, 0); }
  for (const u of units) u.rig.update(dt);
  renderer.render(scene, camera);
  const ms = performance.now() - t0; frameMs.push(ms); if (frameMs.length > 240) frameMs.shift();
}
function metrics() {
  const s = [...frameMs].sort((a, b) => a - b);
  const mem = (performance as any).memory;
  return {
    units: units.length, alive: units.filter((u) => u.state !== 'dead').length,
    cpuFrameMsAvg: s.reduce((a, b) => a + b, 0) / Math.max(1, s.length), cpuFrameMsP95: s[Math.floor(s.length * 0.95)] ?? 0,
    drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
    jsHeapMB: mem ? mem.usedJSHeapSize / 1048576 : null,
  };
}
(window as any).__lab = { ready: false, step, metrics, camera, scene, renderer, units };

setup().then(() => {
  (window as any).__lab.ready = true;
  if (!manual) {
    let last = performance.now(); let fpsT = 0, fpsN = 0, fps = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt);
      fpsT += dt; fpsN++; if (fpsT > 0.5) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; const m = metrics(); hud.textContent = `${mode} ${base}  fps ${fps.toFixed(0)}  cpu ${m.cpuFrameMsAvg.toFixed(1)}ms\ndraws ${m.drawCalls}  tris ${(m.triangles / 1000).toFixed(0)}k  units ${m.alive}/${m.units}`; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } else hud.style.display = 'none';
});
