// WebAudio engine: original synthesized SFX + a gentle procedural Christmas-style music loop.
// Nothing plays until unlock() is called from a user gesture (autoplay policy).
export type Sfx = 'deploy' | 'sword' | 'bow' | 'magic' | 'cannon' | 'snowball' | 'towerHit' | 'collapse' | 'hit' | 'click' | 'victory' | 'defeat' | 'error' | 'cardSelect';

const KEY = 'elfroyale.audio';
export interface AudioSettings { music: number; sfx: number }
export function loadAudioSettings(): AudioSettings {
  try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return { music: clamp01(o.music ?? 0.45), sfx: clamp01(o.sfx ?? 0.8) }; } catch { return { music: 0.45, sfx: 0.8 }; }
}
function clamp01(v: number) { return Math.max(0, Math.min(1, Number(v) || 0)); }

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private noiseBuf!: AudioBuffer;
  private last = new Map<Sfx, number>();
  settings = loadAudioSettings();
  private musicOn = false;
  private nextNote = 0;
  private step = 0;
  private timer: number | null = null;
  private reverb!: ConvolverNode;

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);
      this.musicGain = ctx.createGain(); this.sfxGain = ctx.createGain();
      this.musicGain.connect(this.master); this.sfxGain.connect(this.master);
      this.applySettings();
      const len = ctx.sampleRate * 1.0;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // small synthetic room reverb for the music
      this.reverb = ctx.createConvolver();
      const ir = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3); }
      this.reverb.buffer = ir;
      const rg = ctx.createGain(); rg.gain.value = 0.25;
      this.reverb.connect(rg).connect(this.musicGain);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  get unlocked() { return !!this.ctx && this.ctx.state === 'running'; }

  setVolumes(s: Partial<AudioSettings>) {
    this.settings = { ...this.settings, ...s };
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
    this.applySettings();
  }
  private applySettings() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(this.settings.music * 0.55, t, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfx, t, 0.05);
  }

  // ---------------------------------------------------------------- primitives
  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  private tone(type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number, dest: AudioNode, attack = 0.005) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    this.env(g, t, attack, vol, dur);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + attack + dur + 0.05);
  }
  private noise(t: number, dur: number, vol: number, filter: BiquadFilterType, f0: number, f1: number, dest: AudioNode, q = 1, attack = 0.003) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = filter; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); this.env(g, t, attack, vol, dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + attack + dur + 0.05);
  }

  play(name: Sfx, vol = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.settings.sfx <= 0) return;
    const now = this.ctx.currentTime;
    const minGap: Partial<Record<Sfx, number>> = { sword: 0.07, bow: 0.08, towerHit: 0.12, hit: 0.06, snowball: 0.1, magic: 0.1, cannon: 0.15, deploy: 0.05 };
    const lt = this.last.get(name) ?? -1;
    if (now - lt < (minGap[name] ?? 0.03)) return;
    this.last.set(name, now);
    const t = now + 0.005, d = this.sfxGain, v = vol;
    const det = 1 + (Math.random() - 0.5) * 0.08; // slight variation, less repetitive
    switch (name) {
      case 'deploy':
        this.noise(t, 0.35, 0.35 * v, 'bandpass', 400, 2400, d, 1.2, 0.06);
        this.tone('sine', 520 * det, 880 * det, t + 0.05, 0.22, 0.12 * v, d);
        break;
      case 'sword':
        this.noise(t, 0.12, 0.25 * v, 'highpass', 3000, 6000, d, 0.7);
        for (const f of [1870, 2630, 3410]) this.tone('square', f * det, f * det * 0.98, t, 0.18, 0.025 * v, d);
        this.tone('triangle', 180 * det, 90, t, 0.08, 0.12 * v, d);
        break;
      case 'bow':
        this.tone('triangle', 330 * det, 160 * det, t, 0.12, 0.18 * v, d);
        this.noise(t, 0.08, 0.12 * v, 'bandpass', 2500, 900, d, 3);
        break;
      case 'magic':
        for (let i = 0; i < 5; i++) this.tone('sine', (1046 + i * 262) * det, (1568 + i * 262) * det, t + i * 0.035, 0.28, 0.05 * v, d);
        this.noise(t, 0.4, 0.06 * v, 'highpass', 6000, 9000, d, 0.5, 0.05);
        break;
      case 'cannon':
        this.tone('sine', 120 * det, 38, t, 0.45, 0.6 * v, d, 0.002);
        this.noise(t, 0.5, 0.4 * v, 'lowpass', 1600, 120, d, 0.7);
        break;
      case 'snowball':
        this.noise(t, 0.12, 0.2 * v, 'bandpass', 900, 500, d, 1.5);
        this.tone('sine', 300 * det, 150, t, 0.08, 0.08 * v, d);
        break;
      case 'towerHit':
        this.noise(t, 0.18, 0.28 * v, 'bandpass', 700, 300, d, 2);
        this.tone('triangle', 140 * det, 90, t, 0.15, 0.2 * v, d);
        break;
      case 'hit':
        this.noise(t, 0.08, 0.15 * v, 'bandpass', 1500, 700, d, 2);
        break;
      case 'collapse':
        this.tone('sine', 70, 28, t, 1.4, 0.7 * v, d, 0.01);
        this.noise(t, 1.6, 0.55 * v, 'lowpass', 2200, 90, d, 0.6, 0.01);
        for (let i = 0; i < 6; i++) this.noise(t + 0.15 + i * 0.12 + Math.random() * 0.08, 0.12, 0.18 * v, 'bandpass', 900 + Math.random() * 900, 400, d, 2);
        break;
      case 'click':
        this.tone('sine', 1320, 1100, t, 0.05, 0.12 * v, d);
        break;
      case 'cardSelect':
        this.tone('sine', 880, 1175, t, 0.07, 0.1 * v, d);
        break;
      case 'error':
        this.tone('square', 220, 180, t, 0.12, 0.06 * v, d);
        this.tone('square', 185, 150, t + 0.11, 0.16, 0.06 * v, d);
        break;
      case 'victory': {
        const notes = [523, 659, 784, 1046, 784, 1046, 1318];
        notes.forEach((f, i) => { this.bell(f, t + i * 0.14, 0.5, 0.16 * v, d); this.tone('triangle', f / 2, f / 2, t + i * 0.14, 0.25, 0.08 * v, d); });
        for (let i = 0; i < 8; i++) this.sleigh(t + 0.98 + i * 0.07, 0.1 * v, d);
        break;
      }
      case 'defeat': {
        [392, 349, 311, 262].forEach((f, i) => this.tone('triangle', f, f * 0.99, t + i * 0.3, 0.5, 0.14 * v, d, 0.02));
        this.tone('sine', 131, 120, t + 1.2, 1.2, 0.12 * v, d, 0.05);
        break;
      }
    }
  }
  private bell(f: number, t: number, dur: number, vol: number, dest: AudioNode) {
    this.tone('sine', f, f, t, dur, vol, dest, 0.003);
    this.tone('sine', f * 2.76, f * 2.76, t, dur * 0.4, vol * 0.25, dest, 0.002);
    this.tone('sine', f * 5.4, f * 5.4, t, dur * 0.2, vol * 0.1, dest, 0.002);
  }
  private sleigh(t: number, vol: number, dest: AudioNode) {
    this.noise(t, 0.09, vol, 'bandpass', 7500, 6500, dest, 4, 0.002);
    this.tone('sine', 4200 + Math.random() * 400, 4000, t, 0.06, vol * 0.25, dest, 0.002);
  }

  // ---------------------------------------------------------------- music
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.nextNote = this.ctx.currentTime + 0.2;
    this.step = 0;
    const tick = () => {
      if (!this.ctx || !this.musicOn) return;
      while (this.nextNote < this.ctx.currentTime + 0.25) { this.scheduleStep(this.step, this.nextNote); this.nextNote += 60 / 104 / 2; this.step++; }
      this.timer = window.setTimeout(tick, 60);
    };
    tick();
  }
  stopMusic() { this.musicOn = false; if (this.timer) clearTimeout(this.timer); this.timer = null; }

  // Original 8-bar progression in F major (F – Dm – Bb – C – F – Am – Bb/C – F), 8th-note grid.
  private scheduleStep(step: number, t: number) {
    const out = this.musicGain, rv = this.reverb;
    const bar = Math.floor(step / 8) % 8, s8 = step % 8;
    const chords = [[53, 57, 60], [50, 53, 57], [46, 50, 53], [48, 52, 55], [53, 57, 60], [45, 48, 52], [46, 50, 55], [48, 53, 57]];
    const mf = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    const ch = chords[bar];
    if (s8 === 0) {
      // soft pad
      for (const n of ch) { this.tone('triangle', mf(n), mf(n), t, 2.1, 0.028, out, 0.25); this.tone('sine', mf(n + 12), mf(n + 12), t, 2.0, 0.012, rv, 0.3); }
      this.tone('sine', mf(ch[0] - 12), mf(ch[0] - 12), t, 0.9, 0.09, out, 0.01);
    }
    if (s8 === 4) this.tone('sine', mf(ch[0] - 12 + 7), mf(ch[0] - 12 + 7), t, 0.8, 0.07, out, 0.01);
    // celesta-like melody: a fixed original phrase built on chord tones
    const phrase = [[2, -1, 1, -1, 0, -1, 1, 2], [2, -1, 1, 0, -1, -1, 0, -1], [1, -1, 2, -1, 3, -1, 2, 1], [0, -1, 1, -1, 2, -1, -1, -1], [2, -1, 3, -1, 4, -1, 3, 2], [1, -1, 0, -1, 1, -1, 2, -1], [3, -1, 2, -1, 1, -1, 0, -1], [0, -1, -1, -1, -1, -1, -1, -1]];
    const deg = phrase[bar][s8];
    if (deg >= 0) {
      const scale = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[0] + 24, ch[1] + 24];
      const f = mf(scale[deg] + 12);
      this.bell(f, t, 0.7, 0.05, rv);
      this.bell(f, t, 0.5, 0.035, out);
    }
    // sleigh bells on the offbeats, accent on beat
    if (s8 % 2 === 1 || s8 === 0) this.sleigh(t, s8 === 0 ? 0.035 : 0.022, out);
  }
}

export const audio = new AudioEngine();
