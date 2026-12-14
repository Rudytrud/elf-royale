// Device quality tiers + frame-time monitor with automatic downgrade.
export interface QualityTier {
  name: 'high' | 'medium' | 'low';
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  snowCount: number;
  pointLights: boolean;
  antialias: boolean;
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
}

export function pickQuality(override?: string | null): QualityTier {
  const mobile = isMobileDevice();
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const tiers: Record<QualityTier['name'], QualityTier> = {
    high: { name: 'high', pixelRatio: Math.min(dpr, mobile ? 1.5 : 2), shadows: true, shadowMapSize: mobile ? 1024 : 2048, snowCount: mobile ? 500 : 1100, pointLights: true, antialias: true },
    medium: { name: 'medium', pixelRatio: Math.min(dpr, mobile ? 1.25 : 1.5), shadows: true, shadowMapSize: 1024, snowCount: mobile ? 300 : 600, pointLights: false, antialias: !mobile },
    low: { name: 'low', pixelRatio: 1, shadows: false, shadowMapSize: 512, snowCount: 200, pointLights: false, antialias: false },
  };
  if (override && override in tiers) return tiers[override as QualityTier['name']];
  return tiers.high;
}

export interface PerfSample { t: number; fps: number; frameMs: number }
declare global { interface Window { __elfPerf?: { samples: PerfSample[]; tier: string; downgrades: number; avgFps: () => number } } }

/** Rolling frame-time monitor; calls onDowngrade when sustained frame time is too high. */
export class PerfMonitor {
  private frames: number[] = [];
  private lastSample = 0;
  private slowSeconds = 0;
  downgrades = 0;
  constructor(private tier: string, private onDowngrade: () => void, private enabled = true) {
    window.__elfPerf = { samples: [], tier, downgrades: 0, avgFps: () => { const s = window.__elfPerf!.samples; return s.length ? s.reduce((a, b) => a + b.fps, 0) / s.length : 0; } };
  }
  setTier(t: string) { this.tier = t; if (window.__elfPerf) window.__elfPerf.tier = t; }
  frame(now: number, dtMs: number) {
    this.frames.push(dtMs);
    if (now - this.lastSample < 1000) return;
    this.lastSample = now;
    const avg = this.frames.reduce((a, b) => a + b, 0) / Math.max(1, this.frames.length);
    this.frames.length = 0;
    const fps = 1000 / Math.max(1, avg);
    const p = window.__elfPerf!;
    p.samples.push({ t: Math.round(now), fps: Math.round(fps * 10) / 10, frameMs: Math.round(avg * 10) / 10 });
    if (p.samples.length > 120) p.samples.shift();
    if (!this.enabled) return;
    if (avg > 40) this.slowSeconds++; else this.slowSeconds = Math.max(0, this.slowSeconds - 1);
    if (this.slowSeconds >= 4) { this.slowSeconds = 0; this.downgrades++; p.downgrades = this.downgrades; this.onDowngrade(); }
  }
}
