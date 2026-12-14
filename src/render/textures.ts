// Procedurally generated canvas textures (albedo + normal maps). Generated once and cached.
import * as THREE from 'three';

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise on a grid (period p). */
function makeNoise(seed: number, p: number) {
  const r = mulberry32(seed);
  const g = new Float32Array(p * p);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = s(x - xi), yf = s(y - yi);
    const i0 = ((xi % p) + p) % p, j0 = ((yi % p) + p) % p;
    const i1 = (i0 + 1) % p, j1 = (j0 + 1) % p;
    const a = g[j0 * p + i0], b = g[j0 * p + i1], c = g[j1 * p + i0], d = g[j1 * p + i1];
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}
export function fbmFactory(seed: number, period = 16) {
  const n1 = makeNoise(seed, period), n2 = makeNoise(seed + 1, period * 2), n3 = makeNoise(seed + 2, period * 4), n4 = makeNoise(seed + 3, period * 8);
  return (x: number, y: number) => n1(x, y) * 0.5 + n2(x * 2, y * 2) * 0.25 + n3(x * 4, y * 4) * 0.15 + n4(x * 8, y * 8) * 0.1;
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** Height (0..1) Float32Array -> normal map canvas. */
function heightToNormal(h: Float32Array, w: number, hh: number, strength: number, wrap: boolean): HTMLCanvasElement {
  const c = canvas(w, hh);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, hh);
  const at = (x: number, y: number) => {
    if (wrap) { x = (x + w) % w; y = (y + hh) % hh; } else { x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(hh - 1, y)); }
    return h[y * w + x];
  };
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const nx = -dx, ny = dy, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    const i = (y * w + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255;
    img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255;
    img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function tex(c: HTMLCanvasElement, srgb: boolean, repeat = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

export interface FloorOpts { cols: number; rows: number; px: number; lanes: { x0: number; x1: number; y0: number; y1: number }[]; riverY0: number; riverY1: number }

/**
 * The battlefield floor: large pale lavender-grey flagstones (one per tile, some merged 2x1),
 * subtle light grout, per-stone tint variation; lanes a touch warmer/darker; snow drifts by mask.
 * Canvas y=0 corresponds to sim y = rows (top / enemy side).
 */
export function floorTextures(o: FloorOpts) {
  return cached('floor', () => {
    const W = o.cols * o.px, H = o.rows * o.px;
    const rnd = mulberry32(1337);
    const fbm = fbmFactory(7, 32);
    const snowN = fbmFactory(99, 32);
    const height = new Float32Array(W * H);
    const img = new Uint8ClampedArray(W * H * 4);
    const inLane = (sx: number, sy: number) => o.lanes.some((l) => sx >= l.x0 && sx <= l.x1 && sy >= l.y0 && sy <= l.y1);
    // stone layout: rows of 1x1 tiles with random horizontal 2x1 merges
    const used = new Uint8Array(o.cols * o.rows);
    const stones: { x0: number; y0: number; w: number; h: number; tone: number; warm: number }[] = [];
    for (let ty = 0; ty < o.rows; ty++) for (let tx = 0; tx < o.cols; tx++) {
      if (used[ty * o.cols + tx]) continue;
      const wide = tx + 1 < o.cols && !used[ty * o.cols + tx + 1] && rnd() < 0.28;
      const tall = !wide && ty + 1 < o.rows && rnd() < 0.12;
      const w = wide ? 2 : 1, h = tall ? 2 : 1;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[(ty + j) * o.cols + tx + i] = 1;
      stones.push({ x0: tx * o.px, y0: ty * o.px, w: w * o.px, h: h * o.px, tone: (rnd() - 0.5) * 0.13, warm: (rnd() - 0.5) * 0.03 });
    }
    const grout = 1.6, bevel = 5;
    for (const st of stones) {
      const tilt = (rnd() - 0.5) * 0.12;
      for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
        const px = st.x0 + x, py = st.y0 + y;
        if (px >= W || py >= H) continue;
        const ex = Math.min(x, st.w - 1 - x), ey = Math.min(y, st.h - 1 - y);
        let e = Math.min(ex, ey);
        const cr = 6;
        if (ex < cr && ey < cr) e = cr - Math.hypot(cr - ex, cr - ey);
        const i = py * W + px;
        const n = fbm(px / 30, py / 30);
        let hgt = e < grout ? 0.1 : e < grout + bevel ? 0.1 + Math.sin(((e - grout) / bevel) * Math.PI / 2) * 0.8 : 0.9;
        hgt += (n - 0.5) * 0.08 + tilt * (x / st.w - 0.5);
        const sx = px / o.px, sy = o.rows - py / o.px;
        const lane = inLane(sx, sy);
        let r = 0.74 + st.tone + st.warm, g = 0.77 + st.tone, bl = 0.84 + st.tone - st.warm;
        if (lane) { r -= 0.06; g -= 0.08; bl -= 0.1; }
        const chip = e < grout + bevel + 3 && fbm(px / 5, py / 5) > 0.68 ? 0.8 : 1;
        const sh = (e < grout ? 0.62 : e < grout + bevel ? 0.8 + 0.2 * ((e - grout) / bevel) : 1) * (0.95 + (n - 0.5) * 0.14) * chip;
        r *= sh; g *= sh; bl *= sh;
        const dEdge = Math.min(sx, o.cols - sx, sy, o.rows - sy);
        const dRiver = Math.min(Math.abs(sy - o.riverY0), Math.abs(sy - o.riverY1));
        const sn = snowN(px / 46, py / 46);
        let snow = Math.max(1 - dEdge / (0.7 + sn * 1.3), (1 - dRiver / (0.35 + sn * 0.6)) * 0.85, (sn - 0.74) * 3);
        if (e < grout + 1) snow = Math.max(snow, 0.18);
        if (lane) snow *= 0.5;
        snow = Math.max(0, Math.min(1, snow));
        const sm = snow * snow * (3 - 2 * snow);
        r = r * (1 - sm) + 0.95 * sm; g = g * (1 - sm) + 0.97 * sm; bl = bl * (1 - sm) + 1.0 * sm;
        img[i * 4] = Math.min(1, r) * 255; img[i * 4 + 1] = Math.min(1, g) * 255; img[i * 4 + 2] = Math.min(1, bl) * 255; img[i * 4 + 3] = 255;
        height[i] = hgt * (1 - sm) + (0.95 + sn * 0.1) * sm;
      }
    }
    const cA = canvas(W, H);
    const ctxA = cA.getContext('2d')!;
    const id = ctxA.createImageData(W, H);
    id.data.set(img);
    ctxA.putImageData(id, 0, 0);
    return { map: tex(cA, true), normalMap: tex(heightToNormal(height, W, H, 2.2, false), false) };
  });
}

/** Tileable stone-block (ashlar) texture for walls, towers and castle. */
export function stoneBlockTextures() {
  return cached('stoneblock', () => {
    const S = 256, rows = 4;
    const rnd = mulberry32(42);
    const fbm = fbmFactory(3, 16);
    const h = new Float32Array(S * S);
    const c = canvas(S, S);
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(S, S);
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 0.5;
      const n = 2;
      const bw = S / n;
      for (let b = -1; b < n + 1; b++) {
        const x0 = (b + off) * bw, y0 = r * rh;
        const v = (rnd() - 0.5) * 0.16, warm = (rnd() - 0.5) * 0.05;
        for (let y = 0; y < rh; y++) for (let x = 0; x < bw; x++) {
          const px = Math.floor(x0 + x), py = Math.floor(y0 + y);
          if (px < 0 || px >= S) continue;
          const e = Math.min(x, bw - 1 - x, y, rh - 1 - y);
          let hv = e < 3 ? 0 : e < 10 ? Math.sin(((e - 3) / 7) * Math.PI / 2) : 1;
          const nn = fbm(px / 16, py / 16);
          hv += (nn - 0.5) * 0.35;
          const i = py * S + px;
          h[i] = hv;
          const shade = e < 3 ? 0.5 : 0.92 + (nn - 0.5) * 0.3;
          img.data[i * 4] = (0.84 + v + warm) * shade * 255;
          img.data[i * 4 + 1] = (0.83 + v) * shade * 255;
          img.data[i * 4 + 2] = (0.88 + v - warm) * shade * 255;
          img.data[i * 4 + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return { map: tex(c, true, true), normalMap: tex(heightToNormal(h, S, S, 4, true), false, true) };
  });
}

/** Tileable wood planks (vertical grain along v). */
export function woodTextures() {
  return cached('wood', () => {
    const S = 256;
    const fbm = fbmFactory(11, 8);
    const rnd = mulberry32(5);
    const h = new Float32Array(S * S);
    const c = canvas(S, S);
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(S, S);
    const planks = 4, pw = S / planks;
    const tones = Array.from({ length: planks }, () => (rnd() - 0.5) * 0.12);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const p = Math.floor(x / pw);
      const lx = x - p * pw;
      const e = Math.min(lx, pw - 1 - lx);
      const grain = Math.sin((x * 0.9 + fbm(x / 64, y / 8) * 30) * 0.7) * 0.5 + 0.5;
      let hv = e < 2 ? 0 : e < 5 ? (e - 2) / 3 : 1;
      hv -= grain * 0.15;
      const i = y * S + x;
      h[i] = hv;
      const s = (e < 2 ? 0.45 : 1) * (0.85 + grain * 0.15 + tones[p]);
      img.data[i * 4] = 0.55 * s * 255;
      img.data[i * 4 + 1] = 0.36 * s * 255;
      img.data[i * 4 + 2] = 0.20 * s * 255;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return { map: tex(c, true, true), normalMap: tex(heightToNormal(h, S, S, 3, true), false, true) };
  });
}

/** Snow surface: lumpy normal map, white-blue tonal noise and sparkle glints. */
export function snowTextures() {
  return cached('snow', () => {
    const S = 256;
    const fbm = fbmFactory(21, 16);
    const r = mulberry32(31);
    const h = new Float32Array(S * S);
    const c = canvas(S, S);
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = fbm(x / 16, y / 16);
      const i = y * S + x;
      h[i] = n;
      const v = 0.9 + n * 0.1;
      img.data[i * 4] = v * 0.94 * 255; img.data[i * 4 + 1] = v * 0.97 * 255; img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255;
    }
    for (let k = 0; k < 220; k++) { const i = Math.floor(r() * S * S); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; h[i] += 0.4; }
    ctx.putImageData(img, 0, 0);
    return { map: tex(c, true, true), normalMap: tex(heightToNormal(h, S, S, 2.4, true), false, true) };
  });
}

/** Ice-burst sprite (six shards) for frost hits. */
export function iceBurstTexture() {
  return cached('iceburst', () => {
    const c = canvas(128, 128);
    const ctx = c.getContext('2d')!;
    ctx.translate(64, 64);
    for (let k = 0; k < 6; k++) {
      ctx.rotate(Math.PI / 3);
      const g = ctx.createLinearGradient(0, 0, 0, -58);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(140,220,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(0, -60); ctx.lineTo(9, 0); ctx.closePath(); ctx.fill();
    }
    const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(160,230,255,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill();
    return tex(c, true);
  });
}

/** Radial glow (additive) used for lantern halos and fake light pools. */
export function glowTexture(inner = 'rgba(255,214,140,1)', outer = 'rgba(255,150,60,0)') {
  return cached('glow' + inner + outer, () => {
    const c = canvas(128, 128);
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.45)'));
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return tex(c, true);
  });
}

/** Soft round dot for snowflakes / puffs. */
export function dotTexture() {
  return cached('dot', () => {
    const c = canvas(64, 64);
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return tex(c, true);
  });
}

/** Puffy smoke/snow cloud texture (lumpy). */
export function puffTexture() {
  return cached('puff', () => {
    const c = canvas(128, 128);
    const ctx = c.getContext('2d')!;
    const r = mulberry32(8);
    for (let i = 0; i < 9; i++) {
      const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 50, rad = 22 + r() * 18;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(255,255,255,0.8)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
    return tex(c, true);
  });
}

/** Ring texture for splash rings & deploy circle. */
export function ringTexture() {
  return cached('ring', () => {
    const c = canvas(128, 128);
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 40, 64, 64, 63);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.8, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return tex(c, true);
  });
}

/** Banner cloth emblem texture (snowflake or crown) on a team colour. */
export function bannerTexture(kind: 'snowflake' | 'crown', bg: string, fg: string) {
  return cached('banner' + kind + bg, () => {
    const c = canvas(128, 256);
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, shade(bg, -0.25)); g.addColorStop(0.5, bg); g.addColorStop(1, shade(bg, -0.25));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    // gold trim
    ctx.strokeStyle = '#e8b84a'; ctx.lineWidth = 8; ctx.strokeRect(6, -10, 116, 250);
    ctx.fillStyle = fg; ctx.strokeStyle = fg; ctx.lineWidth = 7; ctx.lineCap = 'round';
    const cx = 64, cy = 112;
    if (kind === 'snowflake') {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const ex = cx + Math.cos(a) * 38, ey = cy + Math.sin(a) * 38;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
        for (const s of [0.55, 0.8]) {
          const bx = cx + Math.cos(a) * 38 * s, by = cy + Math.sin(a) * 38 * s;
          for (const d of [-1, 1]) {
            const b2 = a + d * 0.8;
            ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(b2) * 11, by + Math.sin(b2) * 11); ctx.stroke();
          }
        }
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 40, cy + 26); ctx.lineTo(cx - 44, cy - 22); ctx.lineTo(cx - 20, cy); ctx.lineTo(cx, cy - 34);
      ctx.lineTo(cx + 20, cy); ctx.lineTo(cx + 44, cy - 22); ctx.lineTo(cx + 40, cy + 26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(fg, -0.3); ctx.fillRect(cx - 40, cy + 20, 80, 10);
    }
    // swallow-tail cut
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.moveTo(0, 256); ctx.lineTo(64, 206); ctx.lineTo(128, 256); ctx.closePath(); ctx.fill();
    return tex(c, true);
  });
}

export function shade(hex: string, amt: number) {
  const c = new THREE.Color(hex);
  if (amt < 0) c.multiplyScalar(1 + amt); else c.lerp(new THREE.Color(1, 1, 1), amt);
  return '#' + c.getHexString();
}

/** Striped awning texture. */
export function stripeTexture(a = '#d8262c', b = '#fbf3e6', n = 8) {
  return cached('stripe' + a + b + n, () => {
    const c = canvas(256, 64);
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? b : a; ctx.fillRect((i * 256) / n, 0, 256 / n + 1, 64); }
    return tex(c, true, true);
  });
}

/** Roof shingles (tileable). */
export function shingleTexture(color = '#8a2d2a') {
  return cached('shingle' + color, () => {
    const S = 128;
    const c = canvas(S, S);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = shade(color, -0.35); ctx.fillRect(0, 0, S, S);
    const r = mulberry32(4);
    const rows = 6, rh = S / rows;
    for (let y = 0; y < rows; y++) for (let x = -1; x < 5; x++) {
      const ox = (y % 2) * 16 + x * 32;
      ctx.fillStyle = shade(color, (r() - 0.5) * 0.25);
      ctx.beginPath(); ctx.roundRect(ox + 1, y * rh + 1, 30, rh + 4, [0, 0, 10, 10]); ctx.fill();
    }
    return tex(c, true, true);
  });
}
