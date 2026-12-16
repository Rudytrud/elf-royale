// Optional on-device diagnostics overlay (?perf=1). Off during normal play.
// Shows FPS (instant / average / 1% low), frame time, internal render resolution, troops, draw calls,
// triangles and the active quality profile, with buttons to switch profile live (persisted in localStorage).
import type * as THREE from 'three';
import type { QualityTier } from '../quality';

export class PerfOverlay {
  private el: HTMLDivElement;
  private times: number[] = [];
  private all: number[] = [];
  private lastShow = 0;
  constructor(host: HTMLElement, private getQuality: () => QualityTier, onPick: (name: QualityTier['name']) => void, private getMon: () => { intervalMs: number; downgrades: number; enabled: boolean }) {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;left:6px;top:calc(56px + env(safe-area-inset-top));z-index:40;font:600 11px/1.35 ui-monospace,Menlo,monospace;color:#e8f0ff;background:rgba(8,12,30,.78);border:1px solid rgba(255,255,255,.18);border-radius:8px;padding:6px 8px;pointer-events:auto;min-width:150px;white-space:pre';
    const pre = document.createElement('div'); el.appendChild(pre);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:4px;margin-top:5px';
    for (const n of ['balanced', 'high', 'ultra'] as const) {
      const b = document.createElement('button'); b.textContent = n[0].toUpperCase() + n.slice(1);
      b.style.cssText = 'font:600 10px system-ui;padding:3px 6px;border-radius:6px;border:1px solid #8aa0d0;background:#1b2550;color:#fff';
      b.onclick = (e) => { e.stopPropagation(); onPick(n); };
      row.appendChild(b);
    }
    el.appendChild(row);
    host.appendChild(el);
    this.el = el;
  }
  frame(dtMs: number, now: number, renderer: THREE.WebGLRenderer, troops: number) {
    this.times.push(dtMs); this.all.push(dtMs);
    if (this.times.length > 120) this.times.shift();
    if (this.all.length > 3600) this.all.shift();
    if (now - this.lastShow < 500) return;
    this.lastShow = now;
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    const recent = this.times.slice(-30);
    const sorted = [...this.all].sort((a, b) => b - a);
    const low1 = sorted[Math.floor(sorted.length * 0.01)] ?? 0;
    const c = renderer.domElement;
    const q = this.getQuality();
    const info = renderer.info.render;
    (this.el.firstChild as HTMLDivElement).textContent =
      `FPS ${(1000 / avg(recent)).toFixed(0)}  avg ${(1000 / avg(this.all)).toFixed(0)}  1%low ${(1000 / Math.max(1, low1)).toFixed(0)}\n` +
      `frame ${avg(recent).toFixed(1)} ms  max ${Math.max(...recent).toFixed(1)}\n` +
      `res ${c.width}x${c.height} @${renderer.getPixelRatio().toFixed(2)}x\n` +
      `troops ${troops}  calls ${info.calls}  tris ${(info.triangles / 1000).toFixed(0)}k\n` +
      `profile ${q.label}  msaa ${q.msaa}  shadow ${q.shadows ? q.shadowMapSize : 'off'}\n` +
      `display ${this.getMon().intervalMs ? (1000 / this.getMon().intervalMs).toFixed(0) + ' Hz' : '…'}  auto ${this.getMon().enabled ? 'on' : 'off'}  downgrades ${this.getMon().downgrades}`;
  }
  dispose() { this.el.remove(); }
}
