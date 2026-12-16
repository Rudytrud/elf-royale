// Dev route /dev/chars — character lab.
//   /dev/chars                              lineup of all 10 starters on snowy pedestals
//   /dev/chars?char=<starter-id|base>&anim=<idle|run|attack|hit|death|cheer|spawn>&t=<sec>   isolated close-up
//      optional look overrides: &color=%23rrggbb &outfit= &armor= &weapon= &acc= &class=
//   /dev/chars?view=portraits               portrait sheet (renderPortrait, the same images cards use)
//   /dev/chars?view=variants&char=<id>      every colour swatch / outfit / armor / accessory / weapon for one base
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { STARTERS } from '../../game/starters';
import type { CharacterConfig } from '../../game/characterConfig';
import { buildCharacter, renderPortrait, characterEnvironment, type CharacterRig, type RigAction } from '../../assets/characterFactory';
import { BASES, SWATCHES, WEAPONS, sanitizeLook } from '../../assets/parts';
import { cached, displace, lathe, smoothProfile } from '../../assets/geo';
import { mat } from '../../assets/materials';
import type { CombatClass } from '../../sim/config';

const Q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const ORDER = ['snowman', 'nutcracker', 'gingerbread-archer', 'frost-golem', 'royal-elf', 'santa-king', 'reindeer-rider', 'royal-polar-bear', 'the-grump', 'toy-cannon'];

function findConfig(id: string): CharacterConfig {
  const s = STARTERS.find((e) => e.config.id === `starter:${id}` || e.config.look.base === id) ?? STARTERS[0];
  const c: CharacterConfig = JSON.parse(JSON.stringify(s.config));
  const cls = (Q.get('class') as CombatClass) || c.combatClass;
  const look = { ...c.look };
  if (Q.get('color')) look.outfitColor = Q.get('color')!;
  if (Q.get('outfit')) look.outfit = Q.get('outfit')!;
  if (Q.get('armor')) look.armor = Q.get('armor')!;
  if (Q.get('weapon')) look.weapon = Q.get('weapon')!;
  if (Q.get('acc')) look.accessory = Q.get('acc')!;
  return { ...c, combatClass: cls, look: sanitizeLook(look, cls) };
}

function pedestal(r: number): THREE.Group {
  const g = new THREE.Group();
  const stone = cached('ped-stone' + r, () => displace(lathe(smoothProfile([[0.0001, 0.42], [r * 0.95, 0.42], [r, 0.38], [r * 1.02, 0.08], [r * 1.08, 0.0], [0.0001, 0]], 12), 40), 0.025, 3, 5, 2));
  g.add(new THREE.Mesh(stone, mat({ color: '#5d6680', rough: 0.9, rim: 0.2 })));
  const snow = cached('ped-snow' + r, () => { const s = new THREE.SphereGeometry(r * 1.04, 40, 10, 0, Math.PI * 2, 0, Math.PI * 0.18); s.scale(1, 0.55, 1); s.translate(0, 0.42 - r * 1.04 * 0.55 * Math.cos(Math.PI * 0.18) + 0.0, 0); return displace(s, 0.03, 4, 9, 2); });
  const sm = new THREE.Mesh(snow, mat({ color: '#c9d6ea', rough: 0.85, rim: 0.3 })); sm.receiveShadow = true; g.add(sm);
  g.traverse((o) => { (o as THREE.Mesh).receiveShadow = true; (o as THREE.Mesh).castShadow = true; });
  return g;
}

function setupScene(el: HTMLDivElement, w: number, h: number) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(1); renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0d1836'); scene.fog = new THREE.Fog('#0d1836', 14, 30);
  const key = new THREE.DirectionalLight('#ffd9a8', 3.0); key.position.set(4, 7, 6); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -9, right: 9, top: 6, bottom: -3, near: 1, far: 25 }); key.shadow.bias = -0.0015; key.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight('#8fb8ff', 1.1); fill.position.set(-6, 3, 2);
  const rim = new THREE.DirectionalLight('#b8dcff', 2.2); rim.position.set(-2, 4, -6);
  scene.add(key, fill, rim, new THREE.HemisphereLight('#ffeacc', '#3f5080', 1.0));
  characterEnvironment(renderer).then((t) => { scene.environment = t; scene.environmentIntensity = 0.55; });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 48).rotateX(-Math.PI / 2), mat({ color: '#3b4868', rough: 0.95 }));
  ground.receiveShadow = true; ground.position.y = -0.001; scene.add(ground);
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.05, 80);
  return { renderer, scene, cam };
}

function useLab(build: (env: ReturnType<typeof setupScene>) => Promise<{ rigs: CharacterRig[]; after?: () => void; render?: () => void }>, w: number, h: number) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const env = setupScene(ref.current!, w, h);
    let raf = 0, alive = true; const rigs: CharacterRig[] = []; let last = performance.now(); let custom: (() => void) | undefined;
    build(env).then((r) => { rigs.push(...r.rigs); r.after?.(); custom = r.render; (window as any).__labReady = true; });
    const tick = () => { if (!alive) return; const now = performance.now(); const dt = Math.min((now - last) / 1000, 0.1); last = now; rigs.forEach((r) => r.update(dt)); if (custom) custom(); else env.renderer.render(env.scene, env.cam); raf = requestAnimationFrame(tick); };
    tick();
    return () => { alive = false; cancelAnimationFrame(raf); rigs.forEach((r) => r.dispose()); env.renderer.dispose(); env.renderer.domElement.remove(); };
  }, []);
  return ref;
}

function Lineup() {
  const [labels, setLabels] = useState<{ name: string; x: number; y: number }[]>([]);
  const W = 1600, H = 900;
  const ref = useLab(async ({ scene, cam }) => {
    cam.position.set(0, 3.0, 9.0); cam.lookAt(0, 1.3, -0.5);
    const anim = (Q.get('anim') as RigAction) || 'idle';
    const rigs = await Promise.all(ORDER.map((id) => buildCharacter(findConfig(id))));
    const out: { name: string; x: number; y: number }[] = [];
    // two rows like the homepage line-up: big units on a raised back wall, heroes in front
    const BACK = ['nutcracker', 'frost-golem', 'santa-king', 'reindeer-rider', 'royal-polar-bear'];
    const FRONT = ['snowman', 'gingerbread-archer', 'royal-elf', 'the-grump', 'toy-cannon'];
    const riser = new THREE.Mesh(cached('riser', () => displace(new THREE.BoxGeometry(10, 1.1, 1.6, 40, 6, 8), 0.02, 3, 7, 2)), mat({ color: '#4f5872', rough: 0.9 }));
    riser.position.set(0, 0.55, -1.75); riser.receiveShadow = true; scene.add(riser);
    const riserSnow = new THREE.Mesh(cached('risersnow', () => displace(new THREE.BoxGeometry(10.1, 0.12, 1.7, 40, 2, 8), 0.035, 3, 8, 2)), mat({ color: '#c9d6ea', rough: 0.85, rim: 0.3 }));
    riserSnow.position.set(0, 1.12, -1.75); riserSnow.receiveShadow = true; scene.add(riserSnow);
    rigs.forEach((rig, i) => {
      const id = ORDER[i]; const back = BACK.includes(id); const row = back ? BACK : FRONT; const k = row.indexOf(id);
      const x = (k - 2) * (back ? 1.85 : 1.6) + (back ? 0.45 : -0.45); const z = back ? -1.75 : 0.45; const y0 = back ? 1.18 : 0;
      const big = ['frost-golem', 'reindeer-rider', 'toy-cannon'].includes(id);
      if (!back) { const ped = pedestal(big ? 0.62 : 0.5); ped.position.set(x, 0, z); scene.add(ped); }
      rig.root.position.set(x, back ? y0 : 0.42, z); rig.root.rotation.y = -x * 0.05 + (id === 'toy-cannon' ? -0.5 : id === 'reindeer-rider' ? 0.45 : 0); scene.add(rig.root);
      rig.play(anim); rig.update(0.3 + i * 0.13);
      const p = new THREE.Vector3(x, back ? y0 + rig.height + 0.32 : 0.15, z).project(cam);
      out.push({ name: findConfig(id).name, x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H });
    });
    setLabels(out);
    return { rigs };
  }, W, H);
  return (
    <div style={{ position: 'relative', width: W, height: H }}>
      <div ref={ref} />
      {labels.map((l) => <div key={l.name} style={{ position: 'absolute', left: l.x - 70, top: l.y + 18, width: 140, textAlign: 'center', font: '700 15px Nunito, sans-serif', color: '#ffe7a3', textShadow: '0 2px 3px #000' }}>{l.name}</div>)}
    </div>
  );
}

function Single() {
  const W = +(Q.get('w') ?? 900), H = +(Q.get('h') ?? 900);
  const ref = useLab(async ({ scene, cam }) => {
    const cfg = findConfig(Q.get('char') ?? 'royal-elf');
    const rig = await buildCharacter(cfg);
    const big = ['frost_golem', 'reindeer_rider', 'toy_cannon'].includes(cfg.look.base);
    const ped = pedestal(big ? 0.8 : 0.6); scene.add(ped);
    rig.root.position.y = 0.42; rig.root.rotation.y = +(Q.get('rot') ?? 0.5); scene.add(rig.root);
    const anim = (Q.get('anim') as RigAction) || 'idle';
    rig.play(anim, { loop: Q.get('loop') ? true : undefined }); rig.update(+(Q.get('t') ?? 0.35));
    if (Q.get('freeze')) { const u = rig.update; rig.update = () => {}; void u; }
    const h = rig.height + 0.42; const dist = (h * 1.25) / (2 * Math.tan(THREE.MathUtils.degToRad(15)));
    cam.position.set(0, h * 0.62, dist); cam.lookAt(0, h * 0.5, 0);
    return { rigs: [rig] };
  }, W, H);
  return <div ref={ref} />;
}

function Variants() {
  const W = 1600, H = 1000;
  const base = (Q.get('char') ?? 'elf') as keyof typeof BASES;
  const b = BASES[base] ?? BASES.elf;
  const starter = STARTERS.find((s) => s.config.look.base === b.id)!.config;
  const rows: { label: string; cfgs: { name: string; cfg: CharacterConfig }[] }[] = [];
  const mk = (patch: Partial<CharacterConfig['look']>, cls?: CombatClass) => { const c = cls ?? starter.combatClass; return { ...starter, combatClass: c, look: sanitizeLook({ ...starter.look, ...patch }, c) }; };
  rows.push({ label: 'Colour', cfgs: SWATCHES.map((s) => ({ name: s.id, cfg: mk({ outfitColor: s.hex }) })) });
  rows.push({ label: 'Outfit', cfgs: b.outfits.map((o) => ({ name: o.id, cfg: mk({ outfit: o.id }) })) });
  rows.push({ label: 'Armor', cfgs: b.armors.map((o) => ({ name: o.id, cfg: mk({ armor: o.id }) })) });
  rows.push({ label: 'Accessory', cfgs: b.accessories.map((o) => ({ name: o.id, cfg: mk({ accessory: o.id }) })) });
  rows.push({ label: 'Weapon', cfgs: WEAPONS.filter((w) => w.rigs.includes(b.rig) && w.classes.some((c) => b.classes.includes(c))).slice(0, 9).map((w) => { const cls = w.classes.find((c) => b.classes.includes(c))!; return { name: `${w.id} (${cls})`, cfg: mk({ weapon: w.id }, cls) }; }) });
  const [labels, setLabels] = useState<{ name: string; x: number; y: number }[]>([]);
  const ref = useLab(async ({ scene, renderer }) => {
    const rigs: CharacterRig[] = []; const out: typeof labels = [];
    const RH = H / rows.length; const cams: THREE.PerspectiveCamera[] = [];
    scene.fog = null;
    for (let r = 0; r < rows.length; r++) {
      const cam = new THREE.PerspectiveCamera(22, W / RH, 0.05, 60); const z0 = r * 40;
      cam.position.set(0, 0.85, z0 + 4.9); cam.lookAt(0, 0.55, z0); cams.push(cam);
      const n = rows[r].cfgs.length;
      for (let i = 0; i < n; i++) {
        const rig = await buildCharacter(rows[r].cfgs[i].cfg);
        const x = (i - (n - 1) / 2) * 1.25;
        rig.root.position.set(x, 0, z0); rig.root.rotation.y = 0.35; scene.add(rig.root); rig.update(0.3 + i * 0.1); rigs.push(rig);
        const p = new THREE.Vector3(x, -0.08, z0).project(cam); out.push({ name: rows[r].cfgs[i].name, x: (p.x * 0.5 + 0.5) * W, y: r * RH + (-p.y * 0.5 + 0.5) * RH });
      }
    }
    setLabels(out);
    renderer.setScissorTest(true);
    const render = () => { for (let r = 0; r < rows.length; r++) { const y = H - (r + 1) * RH; renderer.setViewport(0, y, W, RH); renderer.setScissor(0, y, W, RH); renderer.render(scene, cams[r]); } };
    return { rigs, render };
  }, W, H);
  return (
    <div style={{ position: 'relative', width: W, height: H }}>
      <div ref={ref} />
      {labels.map((l, i) => <div key={i} style={{ position: 'absolute', left: l.x - 70, top: l.y, width: 140, textAlign: 'center', font: '700 12px Nunito, sans-serif', color: '#ffe7a3', textShadow: '0 1px 2px #000' }}>{l.name}</div>)}
      <div style={{ position: 'absolute', left: 12, top: 8, font: '700 18px Nunito', color: '#ffe7a3' }}>{b.label} — variants (rows: colour, outfit, armor, accessory, weapon)</div>
    </div>
  );
}

function Portraits() {
  const [imgs, setImgs] = useState<{ name: string; url: string }[]>([]);
  useEffect(() => {
    (async () => {
      const out: { name: string; url: string }[] = [];
      for (const id of ORDER) { const c = findConfig(id); out.push({ name: c.name, url: await renderPortrait(c, 256, { backdrop: Q.get('bg') === 'navy' ? 'navy' : 'transparent', framing: Q.get('framing') === 'full' ? 'full' : 'bust' }) }); setImgs([...out]); }
      (window as any).__labReady = true;
    })();
  }, []);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 270px)', gap: 16, padding: 20, background: '#0b1530', minHeight: '100vh' }}>
      {imgs.map((i) => (
        <div key={i.name} style={{ background: 'radial-gradient(circle at 50% 40%, #24407f, #0b1530)', border: '3px solid #e0a93b', borderRadius: 16, textAlign: 'center', paddingBottom: 6 }}>
          <img src={i.url} width={256} height={256} alt={i.name} />
          <div style={{ font: '700 16px Nunito', color: '#ffe7a3' }}>{i.name}</div>
        </div>
      ))}
    </div>
  );
}


function BattleSheet() {
  const W = 1400, H = 300;
  const [gray, setGray] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true; ref.current!.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#cfdbe9');
    const key = new THREE.DirectionalLight('#ffe2bf', 3); key.position.set(3, 8, 5); key.castShadow = true; Object.assign(key.shadow.camera, { left: -10, right: 10, top: 4, bottom: -4 });
    scene.add(key, new THREE.HemisphereLight('#ffeacc', '#4a5a88', 1.2));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 10).rotateX(-Math.PI / 2), mat({ color: '#dfe7f1', rough: 0.95 })); floor.receiveShadow = true; scene.add(floor);
    // battlefield camera: ~57° pitch, 1 tile ≈ 80 px
    const cam = new THREE.PerspectiveCamera(19, W / H, 0.1, 100); const d = 13.5; const pitch = THREE.MathUtils.degToRad(57);
    cam.position.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d); cam.lookAt(0, 0.45, 0);
    let alive = true;
    (async () => {
      scene.environment = await characterEnvironment(renderer); scene.environmentIntensity = 0.55;
      const rigs = await Promise.all(ORDER.map((id) => buildCharacter(findConfig(id), { lod: 'battle' })));
      rigs.forEach((r, i) => { r.root.position.set((i - 4.5) * 1.75, 0, 0); r.root.rotation.y = 0.25; r.setTeamTint(i % 2 ? 1 : 0); r.update(0.4); scene.add(r.root); });
      renderer.render(scene, cam);
      if (alive) setGray(renderer.domElement.toDataURL('image/png'));
      (window as any).__labReady = true;
    })();
    return () => { alive = false; renderer.dispose(); renderer.domElement.remove(); };
  }, []);
  return (
    <div style={{ background: '#0b1530', padding: 8 }}>
      <div style={{ font: '700 14px Nunito', color: '#ffe7a3' }}>Battle scale (1 tile ≈ 80 px, ~57° pitch) — colour</div>
      <div ref={ref} />
      <div style={{ font: '700 14px Nunito', color: '#ffe7a3', marginTop: 6 }}>Grayscale value/shape check</div>
      {gray && <img src={gray} width={W} height={H} style={{ filter: 'grayscale(1)' }} alt="grayscale" />}
    </div>
  );
}


function PerfView() {
  const [rows, setRows] = useState<string[]>([]);
  useEffect(() => {
    (async () => {
      const renderer = new THREE.WebGLRenderer({ antialias: false }); renderer.setSize(256, 256);
      const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight('#fff', '#444', 1));
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50); cam.position.set(0, 1, 6); cam.lookAt(0, 0.5, 0);
      const lods = (Q.get('lods') ?? 'full,battle').split(',');
      const out: any[] = [];
      for (const lod of lods) for (const id of ORDER) {
        const cfg = findConfig(id);
        const t0 = performance.now();
        const rig = await (buildCharacter as any)(cfg, { lod });
        const ms = performance.now() - t0;
        rig.setTeamTint(null); rig.update(0.1); scene.add(rig.root);
        renderer.info.reset(); renderer.info.autoReset = false; renderer.render(scene, cam);
        let meshes = 0, outlineTris = 0; rig.root.traverse((o: any) => { if (o.isMesh && o.visible) { meshes++; if (o.userData.outline) outlineTris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
        out.push({ id, lod, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, meshTris: renderer.info.render.triangles - outlineTris, outlineTris, meshes, buildMs: Math.round(ms) });
        scene.remove(rig.root); rig.dispose();
      }
      (window as any).__perf = out; (window as any).__labReady = true;
      setRows(out.map((r) => JSON.stringify(r)));
      renderer.dispose();
    })();
  }, []);
  return <pre style={{ color: '#fff', font: '12px monospace' }}>{rows.join('\n')}</pre>;
}

export default function CharLab() {
  const view = Q.get('view');
  if (view === 'portraits') return <Portraits />;
  if (view === 'variants') return <Variants />;
  if (view === 'battle') return <BattleSheet />;
  if (view === 'perf') return <PerfView />;
  if (Q.get('char')) return <Single />;
  return <Lineup />;
}
