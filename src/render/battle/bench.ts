// Real-device benchmark. One page, no reloads (iOS Safari kills pages that reload a heavy WebGL scene repeatedly).
//
//   ?bench=suite      fixed scenes Balanced 10/20/40/60, High 10/20/40/60, Balanced 10 again (thermal-drift check),
//                     then a seeded dynamic AI-vs-AI combat run on Balanced. ~6 min.
//   ?bench=sustained  fixed scene, 40 troops, Balanced, 5 min measured, reported per 30 s window (thermals).
//   ?bench=combat     the seeded dynamic combat run only.
//   ?bench=<N>        one fixed scene with N troops on the current profile.
//
// Fixed scene: deterministic troop layout (spawnCrowd), no card deployments, troops/towers can't die, clock held —
// the troop count, positions and the ongoing fight are identical on every run and profile.
// Dynamic combat: fresh match, fixed seed, both sides played by the seeded AI (same deployment schedule each run).
// Every step: 12 s warm-up (excluded, reported) then the measured window. Shader programs compiled during the
// measured window are counted (progsDuring) so compilation hitches are visible. Asset loading happens before step 1.
// renderer.info is reset once per frame (autoReset off), so calls/tris include every pass of that frame
// (shadow map, scene, bloom, output).
import type * as THREE from 'three';
import type { QualityTier } from '../quality';

declare const __BUILD__: string;
export const BUILD_ID = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';

export type BenchKind = 'fixed' | 'combat' | 'sustained';
export interface BenchStep { timeline?: boolean; kind: BenchKind; profile: QualityTier['name']; troops: number; measureMs: number; label?: string; iso?: IsoToggle; warmMs?: number }
/** feature-isolation toggles (GPU cost by elimination; iOS has no GPU timer queries) */
export type IsoToggle = 'base' | 'nobloom' | 'nomsaa' | 'nopost' | 'nooutline' | 'nounits' | 'noenv' | 'dpr1' | 'noshadow' | 'noibl';
export const ISO_TOGGLES: IsoToggle[] = ['nobloom', 'nomsaa', 'nopost', 'nooutline', 'nounits', 'noenv', 'dpr1', 'noshadow', 'noibl'];
export interface BenchCfg { plan: BenchStep[]; name: string }

const WARM_MS = 12000; // all troops engaged + every projectile/effect type seen before measuring (validated Dec 16)
export const BENCH_COUNTS = [10, 20, 40, 60];

export function benchParams(): BenchCfg | null {
  try {
    const q = new URLSearchParams(location.search); const b = q.get('bench'); if (!b) return null;
    const prof = (q.get('quality') === 'high' ? 'high' : q.get('quality') === 'ultra' ? 'ultra' : 'balanced') as QualityTier['name'];
    if (b === 'suite') return { name: 'suite', plan: [
      ...BENCH_COUNTS.map((n) => ({ kind: 'fixed' as const, profile: 'balanced' as const, troops: n, measureMs: 20000 })),
      ...BENCH_COUNTS.map((n) => ({ kind: 'fixed' as const, profile: 'high' as const, troops: n, measureMs: 20000 })),
      { kind: 'fixed', profile: 'balanced', troops: 10, measureMs: 20000, label: 'repeat' },
      { kind: 'combat', profile: 'balanced', troops: 0, measureMs: 60000 },
    ] };
    if (b === 'isolate') {
      // Balanced, 40 troops, fixed scene. Every feature-off step sits between two baselines, so its saving is
      // measured against the average of its neighbours (cancels thermal drift). ~4 min.
      const plan: BenchStep[] = [];
      const base: BenchStep = { kind: 'fixed', profile: 'balanced', troops: 40, measureMs: 8000, iso: 'base', warmMs: 4000 };
      plan.push({ ...base, warmMs: 12000 });
      for (const t of ISO_TOGGLES) plan.push({ ...base, iso: t, label: t }, { ...base });
      return { name: 'isolate', plan };
    }
    if (b === 'timeline') {
      // 90 s on the 40-troop Balanced baseline, one log line per second; forces a shader/pipeline rebuild at 35 s and
      // 65 s to test whether the fast/slow frame-time states are reset by it.
      return { name: 'timeline', plan: [{ kind: 'fixed', profile: 'balanced', troops: 40, measureMs: 90000, warmMs: 5000, iso: 'base', timeline: true }] };
    }
    if (b === 'sustained') return { name: 'sustained', plan: [{ kind: 'sustained', profile: prof, troops: 40, measureMs: 300000 }] };
    if (b === 'combat') return { name: 'combat', plan: [{ kind: 'combat', profile: prof, troops: 0, measureMs: 60000 }] };
    return { name: 'fixed', plan: [{ kind: 'fixed', profile: prof, troops: Math.max(1, Math.min(120, Number(b) || 20)), measureMs: 20000 }] };
  } catch { return null; }
}

export interface BenchResult {
  build: string; test: string; profile: string; troops: number; device: string; dpr: number; res: string; msaa: number; shadow: number | 'off';
  loadMs: number; firstFrameMs: number; warmupAvgFps: number; progsDuring: number;
  avgFps: number; low1Fps: number; p50Ms: number; p95Ms: number; p99Ms: number; maxMs: number; frames: number; over33: number;
  avgCalls: number; avgTrisK: number; avgTroops: number; cpuSimMs: number; cpuViewMs: number; cpuSubmitMs: number;
  windows?: { t: number; avgFps: number; low1Fps: number }[]; when: string;
}

export interface BenchHost {
  renderer: THREE.WebGLRenderer;
  quality: () => QualityTier;
  cpu: () => { sim: number; view: number; submit: number };
  troops: () => number;
  apply: (step: BenchStep) => void;
  /** timeline diagnostics */
  diag?: () => Record<string, number>;
  poke?: (what: 'rebuild') => void;
}

const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
/** 1% low = frame rate of the average of the slowest 1% of frame times */
function low1(times: number[]) { const s = [...times].sort((a, b) => b - a); return 1000 / avg(s.slice(0, Math.max(1, Math.ceil(s.length * 0.01)))); }

export class BenchRunner {
  private i = 0; private t0 = -1; private first = -1; private times: number[] = []; private warm: number[] = [];
  private calls = 0; private tris = 0; private cs = 0; private cv = 0; private cr = 0; private troopsSum = 0; private n = 0; private progs0 = 0;
  private secBuf: number[] = []; private secSim = 0; private secN = 0; private secStart = -1; private tl: string[] = []; private poked = 0;
  private done = false; private el: HTMLDivElement; private results: BenchResult[] = []; private lastStatus = 0;
  constructor(hostEl: HTMLElement, private cfg: BenchCfg, private loadMs: number, private h: BenchHost) {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;left:6px;right:6px;top:calc(56px + env(safe-area-inset-top));z-index:45;font:600 11px/1.35 ui-monospace,Menlo,monospace;color:#e8f0ff;background:rgba(8,12,30,.86);border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:8px 10px;white-space:pre;overflow-x:auto;pointer-events:auto;contain:content';
    hostEl.appendChild(el); this.el = el;
    // keep the screen on for the whole run (iOS auto-lock paused a previous suite mid-step)
    const lock = () => { (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<unknown> } }).wakeLock?.request('screen').catch(() => {}); };
    lock(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lock(); });
    this.h.apply(this.step); this.status('loading…');
  }
  private get step() { return this.cfg.plan[this.i]; }
  private status(s: string) {
    const st = this.step;
    this.el.textContent = `BENCHMARK ${this.cfg.name} ${this.i + 1}/${this.cfg.plan.length} · build ${BUILD_ID}\n${st.kind}${st.label ? ` (${st.label})` : ''} · ${st.kind === 'combat' ? 'seeded AI vs AI' : `${st.troops} troops`} · ${this.h.quality().label}\n${s}`;
  }
  /** a manual profile change mid-step restarts this step's statistics */
  reset() { this.t0 = -1; this.first = -1; this.times = []; this.warm = []; this.calls = 0; this.tris = 0; this.cs = 0; this.cv = 0; this.cr = 0; this.troopsSum = 0; this.n = 0; }
  frame(now: number, dtMs: number) {
    if (this.done) return;
    if (this.first < 0) { this.first = dtMs; this.t0 = now; return; }
    const t = now - this.t0;
    if (t < (this.step.warmMs ?? WARM_MS)) { this.warm.push(dtMs); if (now - this.lastStatus > 1000) { this.lastStatus = now; this.status(`warming up ${(t / 1000).toFixed(0)}/${(this.step.warmMs ?? WARM_MS) / 1000} s`); } return; }
    if (this.times.length === 0) this.progs0 = this.h.renderer.info.programs?.length ?? 0;
    const info = this.h.renderer.info.render, c = this.h.cpu();
    if (this.step.timeline) this.timelineFrame(now, t - (this.step.warmMs ?? WARM_MS), dtMs, c.sim);
    this.times.push(dtMs); this.calls += info.calls; this.tris += info.triangles; this.cs += c.sim; this.cv += c.view; this.cr += c.submit; this.troopsSum += this.h.troops(); this.n++;
    // status text at most once a second (text layout is not free on phones)
    if (now - this.lastStatus > 1000) { this.lastStatus = now; this.status(`measuring ${((t - (this.step.warmMs ?? WARM_MS)) / 1000).toFixed(0)}/${this.step.measureMs / 1000} s`); }
    if (t >= (this.step.warmMs ?? WARM_MS) + this.step.measureMs) this.finishStep();
  }
  private timelineFrame(now: number, tm: number, dtMs: number, sim: number) {
    if (this.secStart < 0) this.secStart = now;
    this.secBuf.push(dtMs); this.secSim += sim; this.secN++;
    if (now - this.secStart >= 1000) {
      const f = [...this.secBuf].sort((a, b) => a - b), d = this.h.diag?.() ?? {};
      this.tl.push(`${String(Math.round(tm / 1000)).padStart(3)}s  p50 ${f[Math.floor(f.length / 2)].toFixed(0).padStart(3)}  max ${f[f.length - 1].toFixed(0).padStart(3)}  sim ${(this.secSim / this.secN).toFixed(2)}  ${Object.entries(d).map(([k, v]) => `${k} ${v}`).join('  ')}`);
      this.secBuf = []; this.secSim = 0; this.secN = 0; this.secStart = now;
    }
    if ((this.poked === 0 && tm > 35000) || (this.poked === 1 && tm > 65000)) { this.poked++; this.tl.push(`---- forced shader/pipeline rebuild ----`); this.h.poke?.('rebuild'); }
  }
  private finishStep() {
    const st = this.step, T = this.times, N = T.length;
    const s = [...T].sort((a, b) => a - b);
    const pct = (p: number) => s[Math.min(N - 1, Math.floor(N * p))];
    const q = this.h.quality(), cv = this.h.renderer.domElement;
    let windows: BenchResult['windows'];
    if (st.kind === 'sustained') {
      windows = []; let acc: number[] = [], el = 0;
      for (const d of T) { acc.push(d); el += d; if (el >= 30000) { windows.push({ t: windows.length * 30 + 30, avgFps: +(1000 / avg(acc)).toFixed(1), low1Fps: +low1(acc).toFixed(1) }); acc = []; el = 0; } }
    }
    const r: BenchResult = {
      build: BUILD_ID, test: st.iso ? (st.iso === 'base' ? 'base' : `off:${st.iso}`) : st.kind + (st.label ? `-${st.label}` : ''), profile: q.label, troops: Math.round(this.troopsSum / Math.max(1, this.n)),
      device: navigator.userAgent.replace(/^.*?\(([^)]*)\).*$/, '$1'), dpr: +this.h.renderer.getPixelRatio().toFixed(2), res: `${cv.width}x${cv.height}`, msaa: q.msaa, shadow: q.shadows ? q.shadowMapSize : 'off',
      loadMs: Math.round(this.loadMs), firstFrameMs: Math.round(this.first), warmupAvgFps: +(1000 / avg(this.warm)).toFixed(1),
      progsDuring: (this.h.renderer.info.programs?.length ?? 0) - this.progs0,
      avgFps: +(1000 / avg(T)).toFixed(1), low1Fps: +low1(T).toFixed(1), p50Ms: +pct(0.5).toFixed(1), p95Ms: +pct(0.95).toFixed(1), p99Ms: +pct(0.99).toFixed(1), maxMs: +s[N - 1].toFixed(1), frames: N,
      over33: +(100 * T.filter((d) => d > 33.4).length / N).toFixed(1),
      avgCalls: Math.round(this.calls / this.n), avgTrisK: Math.round(this.tris / this.n / 1000), avgTroops: +(this.troopsSum / this.n).toFixed(1),
      cpuSimMs: +(this.cs / this.n).toFixed(2), cpuViewMs: +(this.cv / this.n).toFixed(2), cpuSubmitMs: +(this.cr / this.n).toFixed(2), windows, when: new Date().toISOString(),
    };
    if (r.maxMs > 2000) r.test += ' INVALID: page paused (screen locked?)';
    this.results.push(r);
    try { localStorage.setItem('er-bench', JSON.stringify(this.results)); } catch { /* ignore */ }
    if (this.i + 1 < this.cfg.plan.length) {
      this.done = true;
      this.status(`done: ${r.avgFps} fps avg, 1% low ${r.low1Fps} · next…`);
      setTimeout(() => { this.i++; this.h.apply(this.step); this.reset(); this.done = false; }, 600);
      return;
    }
    this.done = true;
    this.showSummary();
  }
  private showSummary() {
    const rows = this.results;
    const head = 'test           profile  troops  avgFPS  1%low  p50  p95  p99   max  >33ms%  calls  tris(k)  cpu sim/view/submit ms  newShaders';
    const line = (r: BenchResult) => `${r.test.padEnd(14)} ${r.profile.padEnd(8)} ${String(r.avgTroops).padStart(6)} ${String(r.avgFps).padStart(7)} ${String(r.low1Fps).padStart(6)} ${String(r.p50Ms).padStart(4)} ${String(r.p95Ms).padStart(4)} ${String(r.p99Ms).padStart(4)} ${String(r.maxMs).padStart(5)} ${String(r.over33).padStart(7)} ${String(r.avgCalls).padStart(6)} ${String(r.avgTrisK).padStart(8)}  ${`${r.cpuSimMs}/${r.cpuViewMs}/${r.cpuSubmitMs}`.padStart(22)}  ${r.progsDuring}`;
    let iso = '';
    if (this.tl.length) iso += `\nTimeline (per second; ms):\n${this.tl.join('\n')}`;
    if (this.cfg.name === 'isolate') {
      // saving of each feature = mean(base before, base after) - with feature off (p50 frame ms)
      const lines: string[] = [];
      for (let i = 1; i < rows.length - 1; i++) if (rows[i].test.startsWith('off:')) {
        const b = (rows[i - 1].p50Ms + rows[i + 1].p50Ms) / 2;
        const unstable = Math.abs(rows[i - 1].p50Ms - rows[i + 1].p50Ms) > 0.25 * b;
        lines.push(`  ${rows[i].test.slice(4).padEnd(10)} base ${b.toFixed(1)} ms -> ${rows[i].p50Ms} ms  saves ${(b - rows[i].p50Ms).toFixed(1)} ms (${Math.round((100 * (b - rows[i].p50Ms)) / b)}%)${unstable ? '  UNRELIABLE: baselines disagree' : ''}`);
      }
      iso += `\nGPU cost by elimination (Balanced, 40 troops, p50 frame time):\n${lines.join('\n')}`;
    }
    const win = rows.filter((r) => r.windows).map((r) => `\nsustained windows (s: avg / 1% low):\n${r.windows!.map((w) => `  ${String(w.t).padStart(3)}s  ${w.avgFps} / ${w.low1Fps}`).join('\n')}`).join('');
    const r0 = rows[0];
    const text = `Merry Mayhem benchmark · build ${BUILD_ID} · ${r0?.device ?? ''}\nBalanced res ${rows.find((r) => r.profile === 'Balanced')?.res ?? '-'} · High res ${rows.find((r) => r.profile === 'High')?.res ?? '-'} · load ${r0?.loadMs ?? 0} ms\n${head}\n${rows.map(line).join('\n')}${win}${iso}`;
    this.el.textContent = text + '\n';
    const mk = (label: string, fn: (b: HTMLButtonElement) => void) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'margin:6px 6px 0 0;font:700 12px system-ui;padding:6px 10px;border-radius:8px;border:1px solid #8aa0d0;background:#1b2550;color:#fff'; b.onclick = (e) => { e.stopPropagation(); fn(b); }; this.el.appendChild(b); };
    mk('Copy results', (b) => { navigator.clipboard?.writeText(text).then(() => { b.textContent = 'Copied ✓'; }); });
    mk('Download JSON', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 1)], { type: 'application/json' })); a.download = `elf-royale-benchmark-${BUILD_ID}.json`; a.click(); });
    mk('Run again', () => location.reload());
    (window as unknown as { __benchResults?: BenchResult[]; __benchText?: string }).__benchResults = rows;
    (window as unknown as { __benchText?: string }).__benchText = text;
  }
  dispose() { this.el.remove(); }
}
