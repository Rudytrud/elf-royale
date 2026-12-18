// Owns the WebGL renderer, the arena, the battle renderer, the deterministic sim and the AI.
// Fixed 20 Hz simulation via an accumulator, decoupled from the render frame rate.
import * as THREE from 'three';
import { debugSpawnCard, createMatch, applyCommand, step, canDeploy, deployZones, isValidDeployPos, cardFromRoster, DT } from '../../sim/sim';
import { createAI, type AIController, type AILevel } from '../../ai/ai';
import type { SimState, Team, Command, CommandResult, Vec2 } from '../../sim/types';
import { MATCH } from '../../sim/config';
import type { RosterEntry, CharacterConfig } from '../../game/characterConfig';
import { setModelLodCamera } from '../../assets/modelCharacter';
import { ArenaScene } from '../arena/ArenaScene';
import { BattleRenderer, type SfxName } from './BattleRenderer';
import { preloadRigs, getPortrait } from './adapters';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { applyRenderSettings } from '../renderSettings';
import { PerfOverlay } from './perfOverlay';
import { BenchRunner, benchParams, type BenchStep } from './bench';
import { buildComposer, configureRenderer, DEFAULT_PIPELINE, type PipelineOptions } from '../pipeline';

import { QUALITY_ORDER, pickQuality, PerfMonitor, DynamicResolution, isMobileDevice, type QualityTier } from '../quality';
import { audio } from '../../audio/audio';
import { simToWorld, setViewFlip } from '../coords';
import type { Lockstep } from '../../net/lockstep';
import { applyTickInputs, quantize, SERVER_LEAD } from '../../net/replay';

export interface BattleOptions {
  deck: RosterEntry[]; // 8 entries, player
  aiDeck: RosterEntry[]; // 8 entries, opponent
  roster: RosterEntry[];
  aiLevel: AILevel;
  seed: number;
  demo?: boolean; // both sides controlled by AI (screenshots / attract mode)
  freezeAt?: number | null; // seconds: fast-forward then pause the sim at this time
  quality?: string | null;
  hudInsets?: () => { top: number; bottom: number };
  /** online battle: `deck` is seat 0, `aiDeck` is seat 1; this device plays `net.me` */
  net?: Lockstep | null;
}

export interface HudSnapshot {
  tick: number; spirit: number; maxSpirit: number; hand: string[]; next: string; costs: number[]; nextCost: number;
  timeLeft: number; phase: SimState['phase']; crowns: [number, number]; result: SimState['result']; paused: boolean;
  /** online: hand slots whose card is being placed (takes effect shortly) and whether we are waiting for the opponent */
  placing: number[]; waiting: boolean;
}

export class BattleController {
  renderer: THREE.WebGLRenderer;
  arena: ArenaScene;
  view: BattleRenderer;
  state: SimState;
  private ais: (AIController | null)[];
  private acc = 0;
  private last = 0;
  private raf = 0;
  private quality: QualityTier;
  private perf: PerfMonitor;
  private configs = new Map<string, CharacterConfig>();
  paused = false;
  private endHandled = false;
  private endAt = 0;
  private seq = 1;
  private w = 1; private h = 1;
  onEnd: ((r: NonNullable<SimState['result']>) => void) | null = null;
  onShowResult: ((r: NonNullable<SimState['result']>) => void) | null = null;
  deploymentsByChar: Record<string, number> = {};

  /** the team this device controls (0 offline; 0 or 1 online) */
  readonly me: Team;
  private net: Lockstep | null;

  constructor(private host: HTMLElement, private overlay: HTMLElement, private opts: BattleOptions) {
    this.net = opts.net ?? null;
    this.me = (this.net?.me ?? 0) as Team;
    setViewFlip(this.me === 1); // before any scene is built: seat 1 sees the arena rotated, own side at the bottom
    this.quality = pickQuality(opts.quality);
    applyRenderSettings(this.quality);
    // MSAA lives on the composer's scene target; a multisampled canvas would only receive the final quad (wasted memory)
    const r = new THREE.WebGLRenderer({ antialias: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.info.autoReset = false;
    configureRenderer(r, { pixelRatio: this.fixedDpr || this.quality.pixelRatio, shadows: this.quality.shadows, exposure: this.pipe.exposure, tone: this.pipe.tone });
    r.domElement.className = 'er-canvas';
    r.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); try { localStorage.setItem('er-quality', 'balanced'); } catch { /* ignore */ } setTimeout(() => location.reload(), 300); });
    host.appendChild(r.domElement);
    this.renderer = r;
    for (const e of opts.roster) this.configs.set(e.config.id, e.config);
    for (const e of [...opts.deck, ...opts.aiDeck]) this.configs.set(e.config.id, e.config);
    const legacyArena = typeof location !== 'undefined' && new URLSearchParams(location.search).has('legacy');
    this.arena = new ArenaScene({ quality: this.quality, generated: !legacyArena });
    this.arena.useEnvironment(r);
    setModelLodCamera(this.arena.camera);
    this.view = new BattleRenderer(this.arena, overlay, (id) => this.configs.get(id), (n: SfxName, v?: number) => audio.play(n, v));
    this.view.unitShadows = this.quality.unitShadows;
    this.state = createMatch({ seed: opts.seed, decks: [opts.deck.map(cardFromRoster), opts.aiDeck.map(cardFromRoster)], shuffle: true });
    const crowd = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('crowd') || 0) : 0;
    const bp = benchParams();
    if (bp) this.benchCfg = bp; // the runner applies its first step
    else if (crowd > 0) this.spawnCrowd(Math.min(120, crowd));
    this.ais = this.net ? [null, null] : [opts.demo ? createAI('hard', 0, { seed: opts.seed + 1 }) : null, createAI(opts.demo ? 'hard' : opts.aiLevel, 1, { seed: opts.seed + 2 })];
    if (bp) this.ais = [null, null]; // fixed-scene benchmark: no card deployments (combat steps re-enable seeded AIs)
    this.buildComposer();
    const autoq = typeof location === 'undefined' || new URLSearchParams(location.search).get('autoq') !== '0';
    let pinned = false; try { pinned = localStorage.getItem('er-quality-pinned') === '1'; } catch { /* ignore */ }
    this.perf = new PerfMonitor(this.quality.name, () => this.downgrade(), !opts.quality && autoq && !pinned);
    {
      const [mn, mx] = this.dprRange(this.quality);
      const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
      this.dynres = new DynamicResolution(this.quality.pixelRatio, mn, mx, (d) => { this.renderer.setPixelRatio(d); this.resize(); },
        !this.benchCfg && !this.fixedDpr && qs?.get('dynres') !== '0');
    }
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('perf') === '1') this.overlayPerf = new PerfOverlay(this.overlay, () => this.quality, (n) => this.setQualityProfile(n), () => this.perf);
    this.resize();
    this.view.onStep(this.state);
  }

  /** benchmark feature isolation: restore every default, then switch one feature off */
  private isoPipe: PipelineOptions | null = null; private isoEnv: THREE.Texture | null | undefined = undefined; private isoActive: string | null = null;
  private applyIso(iso: string | null) {
    if (!iso && !this.isoActive) return;
    const scene = this.arena.scene;
    if (this.isoPipe) { this.pipe = this.isoPipe; } else this.isoPipe = { ...this.pipe };
    if (this.isoEnv === undefined) this.isoEnv = scene.environment;
    // defaults
    scene.environment = this.isoEnv;
    for (const c of scene.children) c.visible = true;
    this.view.group.visible = true;
    scene.traverse((o) => { if (o.userData.isOutline || o.userData.outline) o.visible = true; });
    this.renderer.shadowMap.enabled = this.quality.shadows; this.dirtyShadows();
    this.renderer.setPixelRatio(this.fixedDpr || this.quality.pixelRatio);
    let rebuild = this.isoActive === 'nobloom' || this.isoActive === 'nomsaa' || this.isoActive === 'nopost';
    let matsDirty = this.isoActive === 'noshadow' || this.isoActive === 'noibl';
    // one feature off
    switch (iso) {
      case 'nobloom': this.pipe = { ...this.pipe, bloom: false }; rebuild = true; break;
      case 'nomsaa': this.pipe = { ...this.pipe, msaa: 0 }; rebuild = true; break;
      case 'nooutline': scene.traverse((o) => { if (o.userData.isOutline || o.userData.outline) o.visible = false; }); break;
      case 'nounits': this.view.group.visible = false; break;
      case 'noenv': for (const c of scene.children) if (c !== this.view.group && !(c as THREE.Light).isLight && !(c as THREE.Camera).isCamera) c.visible = false; break;
      case 'dpr1': this.renderer.setPixelRatio(1); break;
      case 'noshadow': this.renderer.shadowMap.enabled = false; matsDirty = true; break;
      case 'noibl': scene.environment = null; matsDirty = true; break;
    }
    if (matsDirty) scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const mm of Array.isArray(m) ? m : [m]) mm.needsUpdate = true; });
    if (rebuild || iso === 'dpr1' || this.isoActive === 'dpr1') this.buildComposer();
    if (iso === 'nopost') { if (this.composer) { for (const p of this.composer.passes) (p as { dispose?: () => void }).dispose?.(); this.composer.dispose(); } this.composer = null; }
    this.resize();
    this.isoActive = iso && iso !== 'base' ? iso : null;
  }

  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  /** dev/diagnostics: ?grade=1, ?msaa=0|2|4, ?bloom=0, ?exposure=x override the pipeline defaults */
  private pipe: PipelineOptions = (() => {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
    return { msaa: q.has('msaa') ? Number(q.get('msaa')) : DEFAULT_PIPELINE.msaa, bloom: q.get('bloom') !== '0' && DEFAULT_PIPELINE.bloom, grade: q.get('grade') === '1', warmGrade: q.get('wgrade') !== '0', exposure: q.has('exposure') ? Number(q.get('exposure')) : DEFAULT_PIPELINE.exposure, tone: q.get('tone') === 'aces' ? 'aces' : DEFAULT_PIPELINE.tone };
  })();
  private buildComposer() {
    if (this.composer) for (const p of this.composer.passes) (p as { dispose?: () => void }).dispose?.(); // bloom targets leak otherwise
    this.composer?.dispose();
    this.composer = null; this.bloom = null;
    const { composer, bloom } = buildComposer(this.renderer, this.arena.scene, this.arena.camera, { ...this.pipe, bloom: this.pipe.bloom && this.quality.bloom, msaa: Math.min(this.pipe.msaa, this.quality.msaa) });
    this.composer = composer; this.bloom = bloom;
  }

  private downgrade() {
    const order = QUALITY_ORDER;
    const i = order.indexOf(this.quality.name);
    if (i >= order.length - 1) return;
    const q = pickQuality(order[i + 1]);
    try { localStorage.setItem('er-quality', q.name); } catch { /* ignore */ }
    this.quality = q;
    applyRenderSettings(q);
    this.view.unitShadows = q.unitShadows;
    this.arena.key.shadow.radius = q.shadowRadius;
    this.perf.setTier(q.name);
    this.renderer.setPixelRatio(this.fixedDpr || q.pixelRatio); this.syncDynres();
    this.renderer.shadowMap.enabled = q.shadows;
    this.arena.key.castShadow = q.shadows;
    if (q.shadows) { this.arena.key.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize); this.arena.key.shadow.map?.dispose(); this.arena.key.shadow.map = null as unknown as THREE.WebGLRenderTarget; }
    this.arena.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    this.buildComposer();
    this.resize();
    this.perf.grace(performance.now());
  }

  resize() {
    const rect = this.host.getBoundingClientRect();
    this.w = Math.max(1, rect.width); this.h = Math.max(1, rect.height);
    this.renderer.setSize(this.w, this.h, false);
    this.dirtyShadows();
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(this.w, this.h); }
    this.bloom?.resolution.set(this.w / 2, this.h / 2);
    const ins = this.opts.hudInsets?.() ?? (this.w / this.h < 0.9 ? { top: 0.085, bottom: 0.235 } : { top: 0.01, bottom: 0.15 });
    this.arena.frame(this.w, this.h, ins);
    this.view.unitScaleMul = this.w / this.h < 0.9 ? 1.05 : 1;
    this.view.fx.setScale(this.h / (2 * Math.tan(THREE.MathUtils.degToRad(this.arena.camera.fov) / 2)));
  }

  /** Preload character assets (shows the loading screen meanwhile). */
  async prepare() {
    const cfgs = [...this.opts.deck, ...this.opts.aiDeck].map((e) => e.config);
    // render the arena while assets stream in
    this.renderer.render(this.arena.scene, this.arena.camera);
    await preloadRigs(cfgs);
    // card art for the whole player deck before the first deal: a card entering the hand never shows an empty frame
    await Promise.all((this.me === 0 ? this.opts.deck : this.opts.aiDeck).flatMap((e) => [getPortrait(e.config, 160).catch(() => null), getPortrait(e.config, 128).catch(() => null)]));
  }

  start() {
    this.last = performance.now();
    this.dirtyShadows(6000); // late-arriving scenery
    if (this.benchCfg) {
      this.perf.enabled = false;
      this.bench = new BenchRunner(this.overlay, this.benchCfg, performance.now() - this.bornAt, {
        renderer: this.renderer, quality: () => this.quality, cpu: () => this.cpuTiming,
        troops: () => this.state.units.reduce((n, u) => n + (u.hp > 0 ? 1 : 0), 0),
        apply: (st) => this.benchStep(st),
        diag: () => {
          const m = this.renderer.info.memory;
          return { dom: document.getElementsByTagName('*').length, anims: (document.getAnimations?.() ?? []).length, progs: this.renderer.info.programs?.length ?? 0, geo: m.geometries, tex: m.textures, proj: this.state.projectiles.length, units: this.state.units.length };
        },
        poke: () => { this.arena.scene.traverse((o) => { const mm = (o as THREE.Mesh).material; if (mm) for (const x of Array.isArray(mm) ? mm : [mm]) x.needsUpdate = true; }); this.buildComposer(); this.resize(); },
      });
    }
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const rawMs = now - this.last;
      const dtMs = Math.min(250, rawMs);
      this.last = now;
      this.perf.frame(now, dtMs);
      this.dynres.frame(now, dtMs, this.perf.intervalMs);
      this.renderer.info.reset(); // counted per frame across all passes (autoReset is off)
      this.updateShadowCache(now);
      this.frame(dtMs / 1000);
      this.overlayPerf?.frame(dtMs, now, this.renderer, this.state.units.reduce((n, u) => n + (u.hp > 0 ? 1 : 0), 0));
      if (this.bench) { if (this.benchHold) this.holdBenchScene(); this.bench.frame(now, rawMs); }
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Stress / camera-test scene: N units placed deterministically at bridges, towers and lanes (dev only, ?crowd=N). */
  private spawnCrowd(n: number) {
    const s = this.state;
    const spots: [number, number][] = [[3.5, 14], [14.5, 14], [3.5, 18.5], [14.5, 18.5], [3.5, 8], [14.5, 8], [3.5, 24], [14.5, 24], [6, 11], [12, 11], [6, 21], [12, 21], [9, 6], [9, 26], [2.5, 12], [15.5, 20]];
    let placed = 0;
    for (let i = 0; placed < n && i < n * 4; i++) {
      const team = (i % 2) as 0 | 1;
      const deck = team === 0 ? this.opts.deck : this.opts.aiDeck;
      const card = cardFromRoster(deck[Math.floor(i / 2) % deck.length]);
      const [x, y] = spots[Math.floor(i / 2) % spots.length];
      const ring = Math.floor(i / spots.length / 2);
      const jx = ((i * 37) % 7 - 3) * 0.35 * (1 + ring * 0.5), jy = ((i * 53) % 5 - 2) * 0.35;
      const yy = team === 0 ? Math.min(y, 14.4) - (y > 16 ? 0 : 0) : Math.max(y, 17.6);
      placed += debugSpawnCard(s, team, card, { x: Math.max(0.8, Math.min(17.2, x + jx)), y: Math.max(1, Math.min(31, (team === 0 ? yy : yy) + jy)) }).length;
    }
  }

  /** benchmark: identical scene for the whole run — troops and towers can't die, the clock never runs out */
  private holdBenchScene() {
    const s = this.state;
    for (const u of s.units) u.hp = u.maxHp;
    for (const t of s.towers) t.hp = t.maxHp;
    if (s.timeLeftSec < 120) s.timeLeftSec = 170;
  }
  private benchHold = false;
  /** benchmark: set up one step in the same page (reloading a WebGL page repeatedly crashes iOS Safari) */
  private benchStep(st: BenchStep) {
    if (st.kind === 'combat') {
      // fresh seeded match, both sides played by the seeded AI: the same deployment schedule on every run
      const seed = this.opts.seed;
      this.state = createMatch({ seed, decks: [this.opts.deck.map(cardFromRoster), this.opts.aiDeck.map(cardFromRoster)], shuffle: true });
      this.ais = [createAI('hard', 0, { seed: seed + 1 }), createAI('hard', 1, { seed: seed + 2 })];
      this.acc = 0; this.benchHold = false;
    } else {
      const s = this.state;
      s.units.length = 0; s.projectiles.length = 0; s.timeLeftSec = 170;
      this.ais = [null, null]; this.benchHold = true;
      this.spawnCrowd(st.troops);
    }
    const profile = st.profile;
    if (profile !== this.quality.name) {
      const q = pickQuality(profile);
      this.quality = q; applyRenderSettings(q); this.view.unitShadows = q.unitShadows;
      this.renderer.setPixelRatio(this.fixedDpr || q.pixelRatio); this.syncDynres();
      this.renderer.shadowMap.enabled = q.shadows; this.arena.key.castShadow = q.shadows; this.arena.key.shadow.radius = q.shadowRadius;
      if (q.shadows) { this.arena.key.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize); this.arena.key.shadow.map?.dispose(); this.arena.key.shadow.map = null as unknown as THREE.WebGLRenderTarget; }
      this.buildComposer(); this.resize();
    }
    this.applyIso(st.iso ?? null);
    this.view.onStep(this.state);
  }

  /** dev/recording only (?speed=N): advance the sim N times faster than real time (timelapse captures on slow machines) */
  private simSpeed = typeof location !== 'undefined' ? Math.max(1, Math.min(16, Number(new URLSearchParams(location.search).get('speed') || 1))) : 1;

  private overlayPerf: PerfOverlay | null = null;
  private benchCfg: ReturnType<typeof benchParams> = null;
  private bench: BenchRunner | null = null;
  private bornAt = performance.now();
  private dynres!: DynamicResolution;
  /** ?dpr=1.75 pins the render pixel ratio (controlled resolution tests); disables dynamic resolution */
  private fixedDpr = (() => { try { const v = Number(new URLSearchParams(location.search).get('dpr')); return v > 0 ? Math.min(v, window.devicePixelRatio || 1) : 0; } catch { return 0; } })();
  /** dynamic-resolution range per profile (never above the profile's own ratio + 0.25, never above the device) */
  private dprRange(q: QualityTier): [number, number] {
    const dev = window.devicePixelRatio || 1;
    if (q.name === 'balanced') return [Math.min(dev, 1.25), Math.min(dev, 1.75)];
    if (q.name === 'high') return [Math.min(dev, 1.5), Math.min(dev, 2)];
    return [q.pixelRatio, q.pixelRatio];
  }
  /**
   * Static shadow cache: when units don't cast shadows (Balanced) every shadow caster is static scenery, so the shadow
   * map is rendered only while something static changes (asset loading, resize, profile change, tower collapse) instead
   * of every frame. Identical pixels; saves the whole shadow pass (~50 draw calls, ~340k triangles at 40 troops).
   */
  private shadowDirtyUntil = 0;
  dirtyShadows(ms = 1500) { this.shadowDirtyUntil = Math.max(this.shadowDirtyUntil, performance.now() + ms); }
  private updateShadowCache(now: number) {
    const sm = this.renderer.shadowMap;
    if (!sm.enabled) return;
    if (this.quality.unitShadows) { sm.autoUpdate = true; return; }
    sm.autoUpdate = false;
    if (now < this.shadowDirtyUntil) sm.needsUpdate = true;
  }
  private syncDynres() { this.dirtyShadows(); const [mn, mx] = this.dprRange(this.quality); this.dynres?.setRange(this.quality.pixelRatio, mn, mx); this.dynres?.hold(performance.now()); }
  /** CPU ms of the last frame: sim step, scene/unit update, render submission (GPU time is not visible to JS) */
  readonly cpuTiming = { sim: 0, view: 0, submit: 0 };
  /** switch profile live (perf overlay buttons); remembered on this device */
  setQualityProfile(name: QualityTier['name']) {
    try { localStorage.setItem('er-quality', name); localStorage.setItem('er-quality-pinned', '1'); } catch { /* ignore */ }
    this.perf.enabled = false; // picked by hand: never auto-downgrade it
    const q = pickQuality(name);
    this.quality = q; applyRenderSettings(q); this.perf.setTier(q.name);
    this.view.unitShadows = q.unitShadows;
    this.renderer.setPixelRatio(this.fixedDpr || q.pixelRatio); this.syncDynres();
    this.renderer.shadowMap.enabled = q.shadows; this.arena.key.castShadow = q.shadows; this.arena.key.shadow.radius = q.shadowRadius;
    if (q.shadows) { this.arena.key.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize); this.arena.key.shadow.map?.dispose(); this.arena.key.shadow.map = null as unknown as THREE.WebGLRenderTarget; }
    this.arena.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    this.buildComposer(); this.resize();
    this.bench?.reset();
  }

  private freezeTick() { return this.opts.freezeAt != null ? Math.round(this.opts.freezeAt * MATCH.tickRate) : Infinity; }

  /** returns false when an online match must wait for the opponent before this tick */
  private simStep(): boolean {
    const s = this.state;
    if (this.net) {
      const inputs = this.net.inputsFor(s.tick);
      if (!inputs) return false;
      for (const d of applyTickInputs(s, inputs)) if (d.seat === this.me) this.deploymentsByChar[d.characterId] = (this.deploymentsByChar[d.characterId] ?? 0) + 1;
      step(s);
      for (const e of s.events) if (e.t === 'tower_destroyed') this.dirtyShadows(4000);
      this.view.onStep(s);
      return true;
    }
    for (const ai of this.ais) {
      if (!ai) continue;
      const cmd = ai.decide(s);
      if (cmd) {
        const card = s.players[cmd.team].hand[cmd.handIndex];
        const r = applyCommand(s, cmd);
        if (r.ok && card && cmd.team === 0) this.deploymentsByChar[card.characterId] = (this.deploymentsByChar[card.characterId] ?? 0) + 1;
      }
    }
    if (this.benchHold) this.holdBenchScene();
    step(s);
    if (this.benchHold) this.holdBenchScene();
    for (const e of s.events) if (e.t === 'tower_destroyed') this.dirtyShadows(4000); // collapse animation
    this.view.onStep(s);
    return true;
  }

  private frame(dt: number) {
    const s = this.state;
    const ft = this.freezeTick();
    if (!this.paused && !s.result) {
      if (s.tick < ft && ft !== Infinity && s.tick < ft - 2) {
        // deterministic fast-forward for screenshots
        const t0 = performance.now();
        this.view.fastForward = true;
        while (s.tick < ft && !s.result && performance.now() - t0 < 120) this.simStep();
        this.view.fastForward = s.tick < ft - 30;
        this.acc = 0;
      } else if (s.tick < ft) {
        this.acc += dt * this.simSpeed;
        // online: follow the server clock; far behind (tab was hidden, page reloaded) -> catch up quickly
        const behind = this.net ? this.net.horizon() - s.tick : 0;
        if (this.net && behind > 0) this.acc = Math.max(this.acc, Math.min(behind, 200) * DT);
        let n = 0; const cap = (this.net ? (behind > 40 ? 60 : 8) : 5) * this.simSpeed;
        const tS = performance.now();
        this.waiting = false;
        while (this.acc >= DT && n < cap && !s.result && s.tick < ft) {
          if (!this.simStep()) { this.waiting = true; this.acc = Math.min(this.acc, DT * 3); break; } // keep a little slack, never run ahead
          this.acc -= DT; n++;
        }
        this.cpuTiming.sim = performance.now() - tS;
        if (n === cap) this.acc = 0; // spiral-of-death guard
      }
    }
    if (s.result && !this.endHandled) {
      this.endHandled = true;
      this.endAt = performance.now();
      const r = s.result;
      const loser: Team | null = r.winner === null ? null : r.winner === 0 ? 1 : 0;
      // show the true end state: every destroyed tower collapsed; a fallen castle takes its side towers with it (3 crowns)
      for (const t of s.towers) {
        const tv = this.arena.towerAt(t.team, t.slot);
        if (!tv || tv.destroyed) continue;
        if (t.destroyedTick >= 0 || (r.reason === 'castle' && t.team === loser)) tv.collapse();
      }
      const castleDown = s.towers.find((t) => t.kind === 'castle' && t.destroyedTick >= 0);
      const focus = castleDown ? castleDown : loser !== null ? s.towers.find((t) => t.kind === 'castle' && t.team === loser)! : null;
      if (focus) this.arena.pushIn(simToWorld(focus.pos.x, focus.pos.y));
      this.view.celebrate(r.winner);
      const local = this.localResult(r);
      this.onEnd?.(local);
      window.setTimeout(() => this.onShowResult?.(local), 2600);
    }
    const alpha = this.paused || s.result || s.tick >= ft ? 1 : Math.min(1, this.acc / DT);
    const tA = performance.now();
    this.arena.update(this.paused ? 0 : dt);
    this.view.render(alpha, this.paused ? 0 : dt, this.w, this.h);
    this.view.syncIndicators();
    const tB = performance.now();
    if (this.composer) this.composer.render(); else this.renderer.render(this.arena.scene, this.arena.camera);
    this.cpuTiming.view = tB - tA; this.cpuTiming.submit = performance.now() - tB;
  }

  // ---------------------------------------------------------------- player input
  tryDeploy(handIndex: number, pos: Vec2): CommandResult {
    const s = this.state;
    if (this.net) return this.tryDeployOnline(handIndex, pos);
    if (this.paused) return { ok: false, reason: 'match_over' };
    const cmd: Command = { type: 'deploy', team: 0, handIndex, pos, clientSeq: this.seq++ };
    const card = s.players[0].hand[handIndex];
    const r = applyCommand(s, cmd);
    if (r.ok && card) this.deploymentsByChar[card.characterId] = (this.deploymentsByChar[card.characterId] ?? 0) + 1;
    return r;
  }
  /** Online: the move goes to the server, which schedules it ~SERVER_LEAD ticks ahead; Spirit is reserved until it lands. */
  onNetError: ((msg: string) => void) | null = null;
  private tryDeployOnline(handIndex: number, pos: Vec2): CommandResult {
    const s = this.state, net = this.net!;
    if (s.result) return { ok: false, reason: 'match_over' };
    const pending = net.pendingMine();
    if (pending.some((c) => c.h === handIndex)) return { ok: false, reason: 'rate_limited' };
    const q = { x: quantize(pos.x), y: quantize(pos.y) };
    const v = canDeploy(s, { type: 'deploy', team: this.me, handIndex, pos: q });
    if (!v.ok && v.reason !== 'rate_limited') return v;
    const p = s.players[this.me];
    const reserved = pending.reduce((a, c) => a + (p.hand[c.h]?.cost ?? 0), 0);
    if ((p.hand[handIndex]?.cost ?? 99) > p.spirit - reserved + 1e-9) return { ok: false, reason: 'insufficient_spirit' };
    const mark = ++this.markSeq;
    this.view.setPlacing(mark, q, s.tick + SERVER_LEAD + 10); // provisional until the server answers
    net.send(handIndex, q.x, q.y).then((tick) => this.view.setPlacing(mark, q, tick))
      .catch((e: Error) => { this.view.setPlacing(mark, q, 0); this.onNetError?.(e?.message || 'Your move did not reach the server.'); });
    return { ok: true };
  }
  check(handIndex: number, pos: Vec2): CommandResult { return canDeploy(this.state, { type: 'deploy', team: this.me, handIndex, pos }); }
  validPos(pos: Vec2) { return isValidDeployPos(this.state, this.me, pos); }
  zones() { return deployZones(this.state, this.me); }
  /** result as this device sees it: winner 0 = you, crowns [yours, theirs] */
  localResult(r: NonNullable<SimState['result']>): NonNullable<SimState['result']> {
    if (this.me === 0) return r;
    return { ...r, winner: r.winner === null ? null : (r.winner === 1 ? 0 : 1), crowns: [r.crowns[1], r.crowns[0]], lowestTowerHp: r.lowestTowerHp ? [r.lowestTowerHp[1], r.lowestTowerHp[0]] : undefined };
  }
  waiting = false;
  private markSeq = 0;

  snapshot(): HudSnapshot {
    const s = this.state, me = this.me, p = s.players[me];
    const pending = this.net ? this.net.pendingMine() : [];
    const reserved = pending.reduce((a, c) => a + (p.hand[c.h]?.cost ?? 0), 0);
    return {
      tick: s.tick, spirit: Math.max(0, p.spirit - reserved), maxSpirit: MATCH.maxSpirit, hand: p.hand.map((c) => c.characterId), next: p.next.characterId,
      costs: p.hand.map((c) => c.cost), nextCost: p.next.cost, timeLeft: s.result ? endTimeLeft(s.result.durationTicks) : s.timeLeftSec, phase: s.phase,
      crowns: [s.players[me].crowns, s.players[me === 0 ? 1 : 0].crowns], result: s.result ? this.localResult(s.result) : null, paused: this.paused,
      placing: pending.map((c) => c.h), waiting: false,
    };
  }
  configOf(id: string) { return this.configs.get(id); }
  isMobile() { return isMobileDevice(); }

  dispose() {
    cancelAnimationFrame(this.raf);
    setViewFlip(false);
    this.view.dispose();
    this.arena.dispose();
    if (this.composer) for (const p of this.composer.passes) (p as { dispose?: () => void }).dispose?.(); // bloom targets leak otherwise
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** Remaining clock at the end of a match, derived from the same durationTicks the result stats use. */
export function endTimeLeft(durationTicks: number): number {
  const t = durationTicks / MATCH.tickRate;
  return t <= MATCH.durationSec ? MATCH.durationSec - t : Math.max(0, MATCH.durationSec + MATCH.overtimeSec - t);
}
