// Deterministic benchmark (?bench=10|20|40|60, or ?bench=suite to run balanced/high x 10/20/40/60 automatically).
// Identical conditions every run: fixed seed, fixed troop layout (spawnCrowd), same camera/lighting/effects, troops
// made invulnerable so the fight (attacks, projectiles, hit effects) continues at a constant troop count.
// Asset loading and the first frames (shader compilation) are reported separately and excluded; a 5 s warm-up is
// excluded; then 20 s are measured. Results: on-screen panel with Copy / Download, and stored in localStorage.
import type * as THREE from 'three';
import type { QualityTier } from '../quality';

export const BENCH_COUNTS = [10, 20, 40, 60];
export const BENCH_SUITE_PROFILES: QualityTier['name'][] = ['balanced', 'high'];
const WARM_MS = 5000, MEASURE_MS = 20000;

export interface BenchResult {
  profile: string; troops: number; device: string; dpr: number; res: string; msaa: number; shadow: number | 'off';
  loadMs: number; firstFrameMs: number; warmupAvgFps: number;
  avgFps: number; low1Fps: number; p50Ms: number; p95Ms: number; p99Ms: number; maxMs: number; frames: number;
  avgCalls: number; avgTrisK: number; when: string;
}

export function benchParams(): { troops: number; suite: boolean; step: number } | null {
  try {
    const q = new URLSearchParams(location.search); const b = q.get('bench'); if (!b) return null;
    if (b === 'suite') { const step = Number(q.get('step') ?? 0); return { troops: BENCH_COUNTS[step % BENCH_COUNTS.length], suite: true, step }; }
    return { troops: Math.max(1, Math.min(120, Number(b) || 20)), suite: false, step: 0 };
  } catch { return null; }
}

export class BenchRunner {
  private t0 = -1; private first = -1; private times: number[] = []; private warm: number[] = []; private calls = 0; private tris = 0; private n = 0;
  private done = false; private el: HTMLDivElement;
  constructor(private host: HTMLElement, private cfg: { troops: number; suite: boolean; step: number }, private loadMs: number, private getQ: () => QualityTier, private renderer: THREE.WebGLRenderer) {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;left:6px;right:6px;top:calc(56px + env(safe-area-inset-top));z-index:45;font:600 12px/1.4 ui-monospace,Menlo,monospace;color:#e8f0ff;background:rgba(8,12,30,.86);border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:8px 10px;white-space:pre-wrap;pointer-events:auto';
    host.appendChild(el); this.el = el; this.status('loading…');
  }
  private status(s: string) { this.el.textContent = `BENCHMARK ${this.cfg.suite ? `suite step ${this.cfg.step + 1}/${BENCH_COUNTS.length * BENCH_SUITE_PROFILES.length} · ` : ''}${this.cfg.troops} troops · ${this.getQ().label}\n${s}`; }
  /** reset when the profile changes mid-run */
  reset() { this.t0 = -1; this.times = []; this.warm = []; this.calls = 0; this.tris = 0; this.n = 0; this.done = false; }
  frame(now: number, dtMs: number) {
    if (this.done) return;
    if (this.first < 0) { this.first = dtMs; }
    if (this.t0 < 0) { this.t0 = now; return; }
    const t = now - this.t0;
    if (t < WARM_MS) { this.warm.push(dtMs); if (this.warm.length % 30 === 0) this.status(`warming up ${(t / 1000).toFixed(0)}/${WARM_MS / 1000} s`); return; }
    this.times.push(dtMs); this.calls += this.renderer.info.render.calls; this.tris += this.renderer.info.render.triangles; this.n++;
    if (this.times.length % 30 === 0) this.status(`measuring ${((t - WARM_MS) / 1000).toFixed(0)}/${MEASURE_MS / 1000} s`);
    if (t >= WARM_MS + MEASURE_MS) this.finish();
  }
  private finish() {
    this.done = true;
    const s = [...this.times].sort((a, b) => a - b), N = s.length;
    const pct = (p: number) => s[Math.min(N - 1, Math.floor(N * p))];
    const avg = this.times.reduce((a, b) => a + b, 0) / N;
    const worst1 = s.slice(Math.floor(N * 0.99)); const low1 = worst1.reduce((a, b) => a + b, 0) / Math.max(1, worst1.length);
    const q = this.getQ(); const c = this.renderer.domElement;
    const r: BenchResult = {
      profile: q.label, troops: this.cfg.troops, device: navigator.userAgent.replace(/^.*?\(([^)]*)\).*$/, '$1'), dpr: +this.renderer.getPixelRatio().toFixed(2), res: `${c.width}x${c.height}`, msaa: q.msaa, shadow: q.shadows ? q.shadowMapSize : 'off',
      loadMs: Math.round(this.loadMs), firstFrameMs: Math.round(this.first), warmupAvgFps: +(1000 / (this.warm.reduce((a, b) => a + b, 0) / Math.max(1, this.warm.length))).toFixed(1),
      avgFps: +(1000 / avg).toFixed(1), low1Fps: +(1000 / low1).toFixed(1), p50Ms: +pct(0.5).toFixed(1), p95Ms: +pct(0.95).toFixed(1), p99Ms: +pct(0.99).toFixed(1), maxMs: +s[N - 1].toFixed(1), frames: N,
      avgCalls: Math.round(this.calls / this.n), avgTrisK: Math.round(this.tris / this.n / 1000), when: new Date().toISOString(),
    };
    let all: BenchResult[] = []; try { all = JSON.parse(localStorage.getItem('er-bench') || '[]'); } catch { /* ignore */ }
    if (this.cfg.suite && this.cfg.step === 0) all = [];
    all.push(r); try { localStorage.setItem('er-bench', JSON.stringify(all.slice(-40))); } catch { /* ignore */ }
    const total = BENCH_COUNTS.length * BENCH_SUITE_PROFILES.length;
    if (this.cfg.suite && this.cfg.step + 1 < total) {
      const next = this.cfg.step + 1; const u = new URL(location.href);
      u.searchParams.set('step', String(next)); u.searchParams.set('quality', BENCH_SUITE_PROFILES[Math.floor(next / BENCH_COUNTS.length)]);
      this.status(`done (${r.avgFps} fps avg, 1% low ${r.low1Fps}) · next run in 2 s…`);
      setTimeout(() => { location.href = u.toString(); }, 2000); return;
    }
    this.showSummary(this.cfg.suite ? all : [r]);
  }
  private showSummary(rows: BenchResult[]) {
    const head = 'profile  troops  avgFPS  1%low  p50  p95  p99   max  calls  tris(k)  res        load  1stframe';
    const line = (r: BenchResult) => `${r.profile.padEnd(8)} ${String(r.troops).padStart(6)} ${String(r.avgFps).padStart(7)} ${String(r.low1Fps).padStart(6)} ${String(r.p50Ms).padStart(4)} ${String(r.p95Ms).padStart(4)} ${String(r.p99Ms).padStart(4)} ${String(r.maxMs).padStart(5)} ${String(r.avgCalls).padStart(6)} ${String(r.avgTrisK).padStart(8)}  ${r.res.padEnd(10)} ${String(r.loadMs).padStart(5)} ${String(r.firstFrameMs).padStart(8)}`;
    const text = `Elf Royale benchmark · ${rows[0]?.device ?? ''}\n${head}\n${rows.map(line).join('\n')}`;
    this.el.textContent = text + '\n';
    const mk = (label: string, fn: () => void) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'margin:6px 6px 0 0;font:700 12px system-ui;padding:6px 10px;border-radius:8px;border:1px solid #8aa0d0;background:#1b2550;color:#fff'; b.onclick = (e) => { e.stopPropagation(); fn(); }; this.el.appendChild(b); };
    mk('Copy results', () => { navigator.clipboard?.writeText(text).then(() => { this.el.lastElementChild!.textContent = 'Copied ✓'; }); });
    mk('Download JSON', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 1)], { type: 'application/json' })); a.download = 'elf-royale-benchmark.json'; a.click(); });
    mk('Run again', () => location.reload());
    (window as unknown as { __benchResults?: BenchResult[] }).__benchResults = rows;
  }
  dispose() { this.el.remove(); }
}
