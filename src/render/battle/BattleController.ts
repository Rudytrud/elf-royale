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
import { preloadRigs } from './adapters';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** Cheap colour grade in display space: saturation 1.15, warm highlights, teal shadows. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.2);
      c = (c - 0.5) * 1.08 + 0.5;
      c += vec3(0.035, 0.018, -0.02) * smoothstep(0.55, 1.0, l);
      c += vec3(-0.02, 0.012, 0.03) * (1.0 - smoothstep(0.0, 0.45, l));
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`,
};
import { pickQuality, PerfMonitor, isMobileDevice, type QualityTier } from '../quality';
import { audio } from '../../audio/audio';
import { simToWorld } from '../coords';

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
}

export interface HudSnapshot {
  tick: number; spirit: number; maxSpirit: number; hand: string[]; next: string; costs: number[]; nextCost: number;
  timeLeft: number; phase: SimState['phase']; crowns: [number, number]; result: SimState['result']; paused: boolean;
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

  constructor(private host: HTMLElement, private overlay: HTMLElement, private opts: BattleOptions) {
    this.quality = pickQuality(opts.quality);
    const r = new THREE.WebGLRenderer({ antialias: this.quality.antialias, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(this.quality.pixelRatio);
    r.shadowMap.enabled = this.quality.shadows;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.domElement.className = 'er-canvas';
    host.appendChild(r.domElement);
    this.renderer = r;
    for (const e of opts.roster) this.configs.set(e.config.id, e.config);
    for (const e of [...opts.deck, ...opts.aiDeck]) this.configs.set(e.config.id, e.config);
    const legacyArena = typeof location !== 'undefined' && new URLSearchParams(location.search).has('legacy');
    this.arena = new ArenaScene({ quality: this.quality, generated: !legacyArena });
    this.arena.useEnvironment(r);
    setModelLodCamera(this.arena.camera);
    this.view = new BattleRenderer(this.arena, overlay, (id) => this.configs.get(id), (n: SfxName, v?: number) => audio.play(n, v));
    this.view.unitShadows = this.quality.name === 'high';
    this.state = createMatch({ seed: opts.seed, decks: [opts.deck.map(cardFromRoster), opts.aiDeck.map(cardFromRoster)], shuffle: true });
    const crowd = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('crowd') || 0) : 0;
    if (crowd > 0) this.spawnCrowd(Math.min(120, crowd));
    this.ais = [opts.demo ? createAI('hard', 0, { seed: opts.seed + 1 }) : null, createAI(opts.demo ? 'hard' : opts.aiLevel, 1, { seed: opts.seed + 2 })];
    this.buildComposer();
    this.perf = new PerfMonitor(this.quality.name, () => this.downgrade(), !opts.quality);
    this.resize();
    this.view.onStep(this.state);
  }

  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private buildComposer() {
    this.composer?.dispose();
    this.composer = null; this.bloom = null;
    if (this.quality.name === 'low') return;
    const c = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.arena.scene, this.arena.camera));
    if (this.quality.name === 'high') {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.85);
      c.addPass(this.bloom);
    }
    c.addPass(new OutputPass());
    c.addPass(new ShaderPass(GradeShader));
    this.composer = c;
  }

  private downgrade() {
    const order = ['high', 'medium', 'low'];
    const i = order.indexOf(this.quality.name);
    if (i >= order.length - 1) return;
    const q = pickQuality(order[i + 1]);
    this.quality = q;
    this.perf.setTier(q.name);
    this.renderer.setPixelRatio(q.pixelRatio);
    this.renderer.shadowMap.enabled = q.shadows;
    this.arena.key.castShadow = q.shadows;
    if (q.shadows) { this.arena.key.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize); this.arena.key.shadow.map?.dispose(); this.arena.key.shadow.map = null as unknown as THREE.WebGLRenderTarget; }
    this.arena.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    this.buildComposer();
    this.resize();
  }

  resize() {
    const rect = this.host.getBoundingClientRect();
    this.w = Math.max(1, rect.width); this.h = Math.max(1, rect.height);
    this.renderer.setSize(this.w, this.h, false);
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
  }

  start() {
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dtMs = Math.min(250, now - this.last);
      this.last = now;
      this.perf.frame(now, dtMs);
      this.frame(dtMs / 1000);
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

  /** dev/recording only (?speed=N): advance the sim N times faster than real time (timelapse captures on slow machines) */
  private simSpeed = typeof location !== 'undefined' ? Math.max(1, Math.min(16, Number(new URLSearchParams(location.search).get('speed') || 1))) : 1;

  private freezeTick() { return this.opts.freezeAt != null ? Math.round(this.opts.freezeAt * MATCH.tickRate) : Infinity; }

  private simStep() {
    const s = this.state;
    for (const ai of this.ais) {
      if (!ai) continue;
      const cmd = ai.decide(s);
      if (cmd) {
        const card = s.players[cmd.team].hand[cmd.handIndex];
        const r = applyCommand(s, cmd);
        if (r.ok && card && cmd.team === 0) this.deploymentsByChar[card.characterId] = (this.deploymentsByChar[card.characterId] ?? 0) + 1;
      }
    }
    step(s);
    this.view.onStep(s);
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
        let n = 0; const cap = 5 * this.simSpeed;
        while (this.acc >= DT && n < cap && !s.result && s.tick < ft) { this.simStep(); this.acc -= DT; n++; }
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
      this.onEnd?.(r);
      window.setTimeout(() => this.onShowResult?.(r), 2600);
    }
    const alpha = this.paused || s.result || s.tick >= ft ? 1 : Math.min(1, this.acc / DT);
    this.arena.update(this.paused ? 0 : dt);
    this.view.render(alpha, this.paused ? 0 : dt, this.w, this.h);
    if (this.composer) this.composer.render(); else this.renderer.render(this.arena.scene, this.arena.camera);
  }

  // ---------------------------------------------------------------- player input
  tryDeploy(handIndex: number, pos: Vec2): CommandResult {
    const s = this.state;
    if (this.paused) return { ok: false, reason: 'match_over' };
    const cmd: Command = { type: 'deploy', team: 0, handIndex, pos, clientSeq: this.seq++ };
    const card = s.players[0].hand[handIndex];
    const r = applyCommand(s, cmd);
    if (r.ok && card) this.deploymentsByChar[card.characterId] = (this.deploymentsByChar[card.characterId] ?? 0) + 1;
    return r;
  }
  check(handIndex: number, pos: Vec2): CommandResult { return canDeploy(this.state, { type: 'deploy', team: 0, handIndex, pos }); }
  validPos(pos: Vec2) { return isValidDeployPos(this.state, 0, pos); }
  zones() { return deployZones(this.state, 0); }

  snapshot(): HudSnapshot {
    const s = this.state, p = s.players[0];
    return {
      tick: s.tick, spirit: p.spirit, maxSpirit: MATCH.maxSpirit, hand: p.hand.map((c) => c.characterId), next: p.next.characterId,
      costs: p.hand.map((c) => c.cost), nextCost: p.next.cost, timeLeft: s.result ? endTimeLeft(s.result.durationTicks) : s.timeLeftSec, phase: s.phase,
      crowns: [s.players[0].crowns, s.players[1].crowns], result: s.result, paused: this.paused,
    };
  }
  configOf(id: string) { return this.configs.get(id); }
  isMobile() { return isMobileDevice(); }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.view.dispose();
    this.arena.dispose();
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
