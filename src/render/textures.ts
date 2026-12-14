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
 * The battlefield floor: rounded cobblestones (jittered Voronoi cells) in light grey-blue stone with
 * darker grout + baked AO, lanes a shade lighter, snow drifting in from the edges and river banks.
 * Canvas y=0 corresponds to sim y = rows (top / enemy side).
 */
export function floorTextures(o: FloorOpts) {
  return cached('floor', () => {
    const W = o.cols * o.px, H = o.rows * o.px;
    const cell = o.px * 0.55; // cobble size ~half a tile
    const gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2;
    const rnd = mulberry32(1337);
    const px = new Float32Array(gw * gh), py = new Float32Array(gw * gh), tone = new Float32Array(gw * gh), warmA = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      px[k] = (i - 1 + 0.5 + (rnd() - 0.5) * 0.7) * cell;
      py[k] = (j - 1 + 0.5 + (rnd() - 0.5) * 0.7) * cell;
      tone[k] = (rnd() - 0.5) * 0.12;
      warmA[k] = (rnd() - 0.5) * 0.05;
    }
    const inLane = (sx: number, sy: number) => o.lanes.some((l) => sx >= l.x0 && sx <= l.x1 && sy >= l.y0 && sy <= l.y1);
    const fbm = fbmFactory(7, 32);
    const snowN = fbmFactory(99, 32);
    const height = new Float32Array(W * H);
    const img = new Uint8ClampedArray(W * H * 4);
    const grout = 2.2, bevel = 7;
    for (let y = 0; y < H; y++) {
      const cj = Math.floor(y / cell) + 1;
      for (let x = 0; x < W; x++) {
        const ci = Math.floor(x / cell) + 1;
        let f1 = 1e9, f2 = 1e9, best = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const k = (cj + dj) * gw + (ci + di);
          if (k < 0 || k >= px.length) continue;
          const d = Math.hypot(x - px[k], y - py[k]);
          if (d < f1) { f2 = f1; f1 = d; best = k; } else if (d < f2) f2 = d;
        }
        const edge = (f2 - f1) * 0.5;
        const i = y * W + x;
        const n = fbm(x / 20, y / 20);
        let hgt: number;
        if (edge < grout) hgt = 0.05;
        else if (edge < grout + bevel) hgt = 0.05 + Math.sin(((edge - grout) / bevel) * Math.PI / 2) * 0.8;
        else hgt = 0.85 + Math.min(0.1, (edge - grout - bevel) * 0.01);
        hgt += (n - 0.5) * 0.18;
        const sx = x / o.px, sy = o.rows - y / o.px;
        const lane = inLane(sx, sy);
        // stone colour: light grey-blue, lanes a shade lighter & warmer
        let r = 0.77 + tone[best] + warmA[best], g = 0.80 + tone[best], bl = 0.87 + tone[best] - warmA[best];
        if (lane) { r += 0.07; g += 0.065; bl += 0.04; }
        const ao = edge < grout ? 0.42 : edge < grout + bevel ? 0.62 + 0.38 * ((edge - grout) / bevel) : 1;
        const sh = ao * (0.93 + (n - 0.5) * 0.22);
        r *= sh; g *= sh; bl *= sh;
        if (edge < grout) { r = 0.30; g = 0.33; bl = 0.42; }
        // snow: drifts at the outer edges and river banks, dust in the grout, a few patches
        const dEdge = Math.min(sx, o.cols - sx, sy, o.rows - sy);
        const dRiver = Math.min(Math.abs(sy - o.riverY0), Math.abs(sy - o.riverY1));
        const sn = snowN(x / 40, y / 40);
        let snow = Math.max(1 - dEdge / (0.8 + sn * 1.4), (1 - dRiver / (0.45 + sn * 0.7)) * 0.9, (sn - 0.7) * 3);
        if (edge < grout + 1) snow = Math.max(snow, 0.25 + sn * 0.25);
        if (lane) snow *= 0.5;
        snow = Math.max(0, Math.min(1, snow));
        const sm = snow * snow * (3 - 2 * snow);
        r = r * (1 - sm) + 0.94 * sm; g = g * (1 - sm) + 0.97 * sm; bl = bl * (1 - sm) + 1.0 * sm;
        img[i * 4] = Math.min(1, r) * 255; img[i * 4 + 1] = Math.min(1, g) * 255; img[i * 4 + 2] = Math.min(1, bl) * 255; img[i * 4 + 3] = 255;
        height[i] = hgt * (1 - sm) + (0.9 + sn * 0.2) * sm;
      }
    }
    const cA = canvas(W, H);
    const ctxA = cA.getContext('2d')!;
    const id = ctxA.createImageData(W, H);
    id.data.set(img);
    ctxA.putImageData(id, 0, 0);
    const map = tex(cA, true), normalMap = tex(heightToNormal(height, W, H, 3.0, false), false);
    return { map, normalMap };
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
