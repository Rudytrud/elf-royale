// Device quality tiers + frame-time monitor with automatic downgrade.
export interface QualityTier {
  name: 'ultra' | 'high' | 'balanced';
  label: string;
  pixelRatio: number;
  /** MSAA samples on the scene pass */
  msaa: number;
  shadows: boolean;
  shadowMapSize: number;
  /** PCF soft-shadow blur radius (softer = larger) */
  shadowRadius: number;
  anisotropy: number;
  /** multiplies character LOD switch distances (higher = more detail kept on screen) */
  lodScale: number;
  unitShadows: boolean;
  bloom: boolean;
  snowCount: number;
  pointLights: boolean;
  antialias: boolean;
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
}

/** Profiles (Dec 16, after the owner's iPhone ran 40 troops smoothly at the old "high"): favour fidelity.
 *  High is the default; the PerfMonitor steps Ultra -> High -> Balanced on sustained slow frames, never lower. */
export const QUALITY_ORDER: QualityTier['name'][] = ['ultra', 'high', 'balanced'];
export function pickQuality(override?: string | null): QualityTier {
  const mobile = isMobileDevice();
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const tiers: Record<QualityTier['name'], QualityTier> = {
    ultra: { name: 'ultra', label: 'Ultra', pixelRatio: Math.min(dpr, mobile ? 3 : 2.5), msaa: 4, shadows: true, shadowMapSize: 2048, shadowRadius: 6, anisotropy: 16, lodScale: 3, unitShadows: true, bloom: true, snowCount: mobile ? 900 : 1600, pointLights: true, antialias: true },
    high: { name: 'high', label: 'High', pixelRatio: Math.min(dpr, 2), msaa: 4, shadows: true, shadowMapSize: 2048, shadowRadius: 4, anisotropy: 8, lodScale: 2, unitShadows: true, bloom: true, snowCount: mobile ? 700 : 1100, pointLights: true, antialias: true },
    balanced: { name: 'balanced', label: 'Balanced', pixelRatio: Math.min(dpr, 1.5), msaa: 4, shadows: true, shadowMapSize: 1024, shadowRadius: 4, anisotropy: 4, lodScale: 1, unitShadows: false, bloom: true, snowCount: mobile ? 350 : 600, pointLights: false, antialias: true },
  };
  const o = override === 'medium' || override === 'low' ? 'balanced' : override;
  if (o && o in tiers) return tiers[o as QualityTier['name']];
  try { if (new URLSearchParams(location.search).get('resetq') === '1') { localStorage.removeItem('er-quality'); localStorage.removeItem('er-quality-pinned'); } } catch { /* ignore */ }
  try { const saved = localStorage.getItem('er-quality'); if (saved && saved in tiers) return tiers[saved as QualityTier['name']]; } catch { /* private mode */ }
  // Owner's iPhone 17 Max test (Dec 16): Balanced was the steadiest (avg 50, 1% low 20); High avg 43 / 1% low 8.
  // Balanced is the provisional mobile default until High is shown sustainable; Ultra is never chosen automatically.
  return mobile ? tiers.balanced : tiers.high;
}

export interface PerfSample { t: number; fps: number; frameMs: number }
declare global { interface Window { __elfPerf?: { samples: PerfSample[]; tier: string; downgrades: number; avgFps: () => number } } }

/** Frame-time monitor with refresh-rate-aware, hysteresis-protected automatic step-down.
 *  - 3 s warm-up (shader compiles), then the display interval is measured from the median frame time
 *    (60 Hz, 120 Hz ProMotion, or 30 Hz in Low Power Mode) and the budget is 1.35x that interval.
 *  - A second is "slow" when its average exceeds the budget or its p90 exceeds 1.25x the budget.
 *  - 5 slow seconds (slow +1, good -0.5) step down one tier; 5 s grace after any change; never steps up.
 *  - Catches thermal throttling late in a match (40-50 fps on a 60 Hz budget counts as slow). */
export class PerfMonitor {
  private frames: number[] = [];
  private startT = -1;
  private lastSample = 0;
  private slow = 0;
  private graceUntil = 0;
  private warm: number[] = [];
  intervalMs = 0;
  downgrades = 0;
  constructor(private tier: string, private onDowngrade: () => void, public enabled = true) {
    window.__elfPerf = { samples: [], tier, downgrades: 0, avgFps: () => { const s = window.__elfPerf!.samples; return s.length ? s.reduce((a, b) => a + b.fps, 0) / s.length : 0; } };
  }
  setTier(t: string) { this.tier = t; if (window.__elfPerf) window.__elfPerf.tier = t; }
  /** call after a tier change: ignore the recompile hitch */
  grace(now: number, ms = 5000) { this.graceUntil = now + ms; this.slow = 0; }
  frame(now: number, dtMs: number) {
    if (this.startT < 0) { this.startT = now; this.graceUntil = now + 3000; }
    this.frames.push(dtMs);
    if (now - this.startT < 3000) { this.warm.push(dtMs); return; }
    if (!this.intervalMs && this.warm.length > 20) {
      const w = [...this.warm].sort((a, b) => a - b); const med = w[Math.floor(w.length / 2)];
      this.intervalMs = med < 11 ? 1000 / 120 : med < 20 ? 1000 / 60 : 1000 / 30; // snap to the display cadence
    }
    if (now - this.lastSample < 1000) return;
    this.lastSample = now;
    const f = this.frames; this.frames = [];
    if (!f.length) return;
    const avg = f.reduce((a, b) => a + b, 0) / f.length;
    const p90 = [...f].sort((a, b) => a - b)[Math.floor(f.length * 0.9)];
    const fps = 1000 / Math.max(1, avg);
    const p = window.__elfPerf!;
    p.samples.push({ t: Math.round(now), fps: Math.round(fps * 10) / 10, frameMs: Math.round(avg * 10) / 10 });
    if (p.samples.length > 600) p.samples.shift();
    if (!this.enabled || now < this.graceUntil || !this.intervalMs) return;
    // 30 Hz (Low Power Mode) is a cap we cannot beat by lowering quality: judge against 60 Hz budget only when not capped
    const budget = Math.max(this.intervalMs, 1000 / 60) * 1.35;
    if (avg > budget || p90 > budget * 1.25) this.slow += 1; else this.slow = Math.max(0, this.slow - 0.5);
    if (this.slow >= 5) { this.slow = 0; this.downgrades++; p.downgrades = this.downgrades; this.graceUntil = now + 5000; this.onDowngrade(); }
  }
}

/**
 * Dynamic resolution with hysteresis. Adjusts the render pixel ratio in small steps between `min` and `max`:
 *  - judged on 2 s windows of frame times (not single frames), against a 60 Hz budget (33 ms when capped at 30 Hz);
 *  - goes DOWN one step after 2 consecutive slow windows (p90 > 1.2 × budget);
 *  - goes UP one step only after 5 consecutive comfortable windows (p90 < 0.85 × budget);
 *  - 6 s cooldown after every change (covers the render-target reallocation hitch), never more than one step at a time.
 * The result: resolution can't oscillate faster than once per 6–10 s and only ever moves by 0.125×.
 */
export class DynamicResolution {
  private buf: number[] = []; private winStart = -1; private slowW = 0; private goodW = 0; private cooldownUntil = 0;
  changes = 0;
  constructor(public scale: number, public min: number, public max: number, private apply: (dpr: number) => void, public enabled = true, private step = 0.125) {}
  setRange(scale: number, min: number, max: number) { this.scale = scale; this.min = min; this.max = max; this.slowW = this.goodW = 0; }
  hold(now: number, ms = 6000) { this.cooldownUntil = now + ms; this.slowW = this.goodW = 0; this.buf = []; this.winStart = now; }
  frame(now: number, dtMs: number, intervalMs: number) {
    if (!this.enabled || this.max <= this.min) return;
    if (this.winStart < 0) this.winStart = now;
    this.buf.push(dtMs);
    if (now - this.winStart < 2000) return;
    const f = this.buf.sort((a, b) => a - b); this.buf = []; this.winStart = now;
    if (now < this.cooldownUntil || f.length < 10) return;
    const p90 = f[Math.floor(f.length * 0.9)];
    const budget = Math.max(intervalMs || 1000 / 60, 1000 / 60);
    if (p90 > budget * 1.2) { this.slowW++; this.goodW = 0; } else if (p90 < budget * 0.85) { this.goodW++; this.slowW = 0; } else { this.slowW = 0; this.goodW = 0; }
    let next = this.scale;
    if (this.slowW >= 2 && this.scale > this.min) next = Math.max(this.min, this.scale - this.step);
    else if (this.goodW >= 5 && this.scale < this.max) next = Math.min(this.max, this.scale + this.step);
    if (next !== this.scale) { this.scale = next; this.changes++; this.apply(next); this.hold(now); }
  }
}
