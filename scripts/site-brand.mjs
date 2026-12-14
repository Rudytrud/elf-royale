// Generates the illustrated festive backdrop (night sky, aurora, snowy castle,
// banners, pines, lamps) + the foreground snow/gift strip as layered SVG, then
// rasterises them ONCE with headless Chrome into public/brand/*.webp so pages
// pay for a single image decode instead of a live SVG/WebGL scene.
// Usage: node scripts/site-brand.mjs   (owner: website/UI agent)
import { chromium } from 'playwright';
import fs from 'node:fs';
import sharp from 'sharp';

const OUT = new URL('../public/brand/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

let seed = 20261214;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const R = (a, b) => a + rnd() * (b - a);
const f = (n) => Math.round(n * 10) / 10;

// ---------- reusable primitives ----------
function snowflake(cx, cy, r, sw = 3, color = '#fff') {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const ex = cx + Math.cos(a) * r, ey = cy + Math.sin(a) * r;
    d += `M${f(cx)} ${f(cy)}L${f(ex)} ${f(ey)}`;
    for (const t of [0.45, 0.72]) {
      const bx = cx + Math.cos(a) * r * t, by = cy + Math.sin(a) * r * t;
      const bl = r * (t === 0.45 ? 0.32 : 0.22);
      for (const s of [-1, 1]) {
        const ba = a + s * 0.75;
        d += `M${f(bx)} ${f(by)}L${f(bx + Math.cos(ba) * bl)} ${f(by + Math.sin(ba) * bl)}`;
      }
    }
  }
  return `<path d="${d}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" fill="none"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(sw * 0.9)}" fill="${color}"/>`;
}

// wavy snow cap along a horizontal edge, drips downward
function snowCap(x0, x1, y, thick, drips = true) {
  const n = Math.max(3, Math.round((x1 - x0) / 26));
  let top = `M${f(x0 - 4)} ${f(y + thick * 0.5)}`;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    top += ` Q${f(x - (x1 - x0) / n / 2)} ${f(y - thick * R(0.55, 1.05))} ${f(x)} ${f(y - thick * R(0.15, 0.4))}`;
  }
  let bot = ` L${f(x1 + 4)} ${f(y + thick * 0.5)}`;
  for (let i = n; i >= 0; i--) {
    const x = x0 + ((x1 - x0) * i) / n;
    const dy = drips && rnd() < 0.35 ? thick * R(0.9, 1.7) : thick * R(0.35, 0.6);
    bot += ` Q${f(x + (x1 - x0) / n / 2)} ${f(y + dy)} ${f(x)} ${f(y + thick * 0.4)}`;
  }
  return `<path d="${top}${bot}Z" fill="url(#snowG)"/>` +
    `<path d="${top}" fill="none" stroke="#ffffff" stroke-opacity=".85" stroke-width="2"/>`;
}

function banner(x, y, w, h, opts = {}) {
  const tail = h * 0.16;
  const d = `M${x} ${y}H${x + w}V${y + h - tail}L${x + w / 2} ${y + h}L${x} ${y + h - tail}Z`;
  return `<g filter="${opts.dim ? '' : 'url(#soft)'}" opacity="${opts.op ?? 1}">
  <rect x="${x - w * 0.12}" y="${y - 7}" width="${w * 1.24}" height="9" rx="4" fill="url(#goldG)"/>
  <circle cx="${x - w * 0.12}" cy="${y - 2.5}" r="7" fill="url(#goldG)"/><circle cx="${x + w * 1.12}" cy="${y - 2.5}" r="7" fill="url(#goldG)"/>
  <path d="${d}" fill="url(#bannerG)" stroke="#e8b54a" stroke-width="${Math.max(3, w * 0.05)}" stroke-linejoin="round"/>
  <path d="M${x + w * 0.1} ${y + 6}H${x + w * 0.9}V${y + h - tail * 1.5}L${x + w / 2} ${y + h - tail * 0.55}L${x + w * 0.1} ${y + h - tail * 1.5}Z" fill="none" stroke="#f6d27a" stroke-opacity=".55" stroke-width="2"/>
  ${snowflake(x + w / 2, y + h * 0.43, w * 0.3, Math.max(2.2, w * 0.045), '#fff7ec')}
  <path d="M${x} ${y}H${x + w}V${y + h * 0.25}H${x}Z" fill="#000" opacity=".18"/>
</g>`;
}

function flag(x, y, len, op = 1) {
  // gold pole + waving red pennant with snowflake
  const w = len, h = len * 0.5;
  return `<g opacity="${op}"><rect x="${x - 3}" y="${y}" width="6" height="${len * 0.95}" rx="3" fill="url(#goldG)"/><circle cx="${x}" cy="${y - 4}" r="7" fill="url(#goldG)"/>
  <path d="M${x + 3} ${y + 4} C${x + w * 0.35} ${y - 6} ${x + w * 0.6} ${y + 14} ${x + w} ${y + 4} L${x + w * 0.8} ${y + h * 0.55} L${x + w} ${y + h} C${x + w * 0.6} ${y + h + 10} ${x + w * 0.35} ${y + h - 8} ${x + 3} ${y + h}Z" fill="url(#bannerG)" stroke="#7a110e" stroke-opacity=".5" stroke-width="1.5"/>
  ${snowflake(x + w * 0.38, y + h * 0.52, h * 0.3, 2, '#fff')}</g>`;
}

function windowLit(cx, cy, w, h, glow = true) {
  const r = w / 2;
  return `${glow ? `<ellipse cx="${cx}" cy="${cy}" rx="${w * 1.6}" ry="${h * 1.1}" fill="url(#winGlow)"/>` : ''}
  <path d="M${cx - r} ${cy + h / 2}V${cy - h / 2 + r}A${r} ${r} 0 0 1 ${cx + r} ${cy - h / 2 + r}V${cy + h / 2}Z" fill="#3b2412"/>
  <path d="M${cx - r + 3} ${cy + h / 2 - 2}V${cy - h / 2 + r}A${r - 3} ${r - 3} 0 0 1 ${cx + r - 3} ${cy - h / 2 + r}V${cy + h / 2 - 2}Z" fill="url(#winG)"/>
  <path d="M${cx} ${cy - h / 2 + 4}V${cy + h / 2 - 2}M${cx - r + 3} ${cy + h * 0.05}H${cx + r - 3}" stroke="#7a4a1a" stroke-width="2"/>
  <rect x="${cx - r - 3}" y="${cy + h / 2 - 3}" width="${w + 6}" height="6" rx="2" fill="#8e98b8"/>${snowCap(cx - r - 3, cx + r + 3, cy + h / 2 - 4, 5, false)}`;
}

function tower(x, base, w, h, roofH, o = {}) {
  const top = base - h;
  const L = x - w / 2, Rr = x + w / 2;
  const fog = o.fog ?? 0;
  let s = `<g>`;
  // body
  s += `<rect x="${L}" y="${top}" width="${w}" height="${h}" fill="url(#stoneG)"/>`;
  s += `<rect x="${L}" y="${top}" width="${w}" height="${h}" fill="url(#bricks)" opacity=".55"/>`;
  s += `<rect x="${L}" y="${top}" width="${w}" height="${h}" fill="url(#cylShade)"/>`;
  // windows
  const rows = o.windows ?? Math.max(1, Math.floor(h / 150));
  for (let i = 0; i < rows; i++) {
    const wy = top + 70 + i * 140;
    if (wy > base - 60) break;
    const ww = Math.min(44, w * 0.28);
    s += windowLit(x, wy, ww, ww * 1.45, !fog);
  }
  // crenellation band
  const bandY = top - 26;
  s += `<rect x="${L - 14}" y="${bandY}" width="${w + 28}" height="30" fill="url(#stoneG)"/><rect x="${L - 14}" y="${bandY}" width="${w + 28}" height="30" fill="url(#cylShade)"/>`;
  s += `<rect x="${L - 14}" y="${bandY + 24}" width="${w + 28}" height="7" fill="url(#goldG)" opacity=".9"/>`;
  const merl = Math.max(3, Math.round((w + 28) / 30));
  for (let i = 0; i < merl; i++) {
    const mx = L - 14 + ((w + 28) / merl) * i + 3;
    s += `<rect x="${f(mx)}" y="${bandY - 18}" width="${f((w + 28) / merl - 9)}" height="20" fill="url(#stoneG)"/>`;
  }
  // fairy lights round band
  for (let i = 0; i < 9; i++) {
    const lx = L - 6 + ((w + 12) / 8) * i, ly = bandY + 40 + Math.sin((i / 8) * Math.PI) * 10;
    s += `<circle cx="${f(lx)}" cy="${f(ly)}" r="7" fill="#ffcf6b" opacity=".25"/><circle cx="${f(lx)}" cy="${f(ly)}" r="2.6" fill="#fff2b8"/>`;
  }
  s += snowCap(L - 14, Rr + 14, bandY - 18, 12);
  // roof
  if (roofH > 0) {
    const rb = bandY - 14, pad = 22;
    const d = `M${L - pad} ${rb}L${x} ${rb - roofH}L${Rr + pad} ${rb}Z`;
    s += `<path d="${d}" fill="url(#roofG)"/><path d="${d}" fill="url(#shingles)" opacity=".5"/>`;
    s += `<path d="M${x} ${rb - roofH}L${Rr + pad} ${rb}H${x + (w / 2 + pad) * 0.2}Z" fill="#000" opacity=".22"/>`;
    // snow on roof: cap at apex + skirt
    const capH = roofH * 0.28;
    s += `<path d="M${x} ${rb - roofH - 4}L${x + (w / 2 + pad) * 0.3 + 6} ${rb - roofH + capH}Q${x + 8} ${rb - roofH + capH + 14} ${x} ${rb - roofH + capH * 0.8}Q${x - 10} ${rb - roofH + capH + 16} ${x - (w / 2 + pad) * 0.3 - 6} ${rb - roofH + capH}Z" fill="url(#snowG)"/>`;
    s += snowCap(L - pad - 2, Rr + pad + 2, rb - 4, 16);
    s += flag(x, rb - roofH - 70, o.flagLen ?? 70);
  }
  if (o.banner) s += banner(x - w * 0.2, top + h * 0.18, w * 0.4, Math.min(h * 0.42, w * 0.8));
  return (fog ? s.replace('<g>', `<g filter="url(#fog${Math.round(fog * 100)})">`) : s) + `</g>`;
}

function wall(x0, x1, top, base, o = {}) {
  let s = `<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${base - top}" fill="url(#stoneG)"/><rect x="${x0}" y="${top}" width="${x1 - x0}" height="${base - top}" fill="url(#bricks)" opacity=".5"/>`;
  s += `<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${base - top}" fill="url(#wallShade)"/>`;
  const n = Math.round((x1 - x0) / 46);
  for (let i = 0; i < n; i++) {
    const mx = x0 + ((x1 - x0) / n) * i + 6;
    s += `<rect x="${f(mx)}" y="${top - 26}" width="${f((x1 - x0) / n - 14)}" height="28" fill="url(#stoneG)"/>`;
  }
  s += snowCap(x0, x1, top - 26, 14);
  // garland with lights
  s += `<path d="M${x0} ${top + 22}` + Array.from({ length: 6 }, (_, i) => {
    const a = x0 + ((x1 - x0) / 6) * i, b = x0 + ((x1 - x0) / 6) * (i + 1);
    return ` Q${(a + b) / 2} ${top + 60} ${b} ${top + 22}`;
  }).join('') + `" stroke="#1d5a2c" stroke-width="10" fill="none" stroke-linecap="round"/>`;
  for (let i = 0; i < 30; i++) {
    const t = i / 29, seg = Math.floor(t * 6), lt = t * 6 - seg;
    const a = x0 + ((x1 - x0) / 6) * seg;
    const lx = a + ((x1 - x0) / 6) * lt, ly = top + 22 + 4 * lt * (1 - lt) * 38;
    const c = ['#ffd36b', '#ff6b5a', '#7fe08a', '#ffd36b'][i % 4];
    s += `<circle cx="${f(lx)}" cy="${f(ly + 6)}" r="8" fill="${c}" opacity=".22"/><circle cx="${f(lx)}" cy="${f(ly + 6)}" r="3" fill="${c}"/>`;
  }
  if (o.windows) for (const wx of o.windows) s += windowLit(wx, top + 95, 36, 52);
  return s;
}

function pine(x, base, h, o = {}) {
  const tiers = o.tiers ?? 6;
  let s = `<g opacity="${o.op ?? 1}"><rect x="${x - h * 0.03}" y="${base - h * 0.08}" width="${h * 0.06}" height="${h * 0.1}" fill="#3a2416"/>`;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const ty = base - h * 0.06 - t * h * 0.88;
    const tw = h * 0.42 * (1 - t * 0.78);
    const th = h * 0.26 * (1 - t * 0.35);
    const jag = 5;
    let d = `M${f(x)} ${f(ty - th)}`;
    for (let j = 0; j <= jag; j++) { const k = j / jag; d += ` L${f(x + tw * k)} ${f(ty - th + th * k)} L${f(x + tw * k - tw * 0.06)} ${f(ty - th + th * k - th * 0.06)}`; }
    d += ` Q${f(x)} ${f(ty + th * 0.12)} ${f(x - tw)} ${f(ty)}`;
    for (let j = jag; j >= 0; j--) { const k = j / jag; d += ` L${f(x - tw * k + tw * 0.06)} ${f(ty - th + th * k - th * 0.06)} L${f(x - tw * k)} ${f(ty - th + th * k)}`; }
    s += `<path d="${d}Z" fill="${o.fogged ? '#21406a' : 'url(#pineG)'}"/>`;
    // snow on tier: lumpy band on upper half
    const sw = tw * 0.86;
    s += `<path d="M${f(x)} ${f(ty - th - 2)} Q${f(x + sw * 0.5)} ${f(ty - th * 0.55)} ${f(x + sw)} ${f(ty - th * 0.02)} Q${f(x + sw * 0.75)} ${f(ty - th * 0.22)} ${f(x + sw * 0.55)} ${f(ty - th * 0.12)} Q${f(x + sw * 0.3)} ${f(ty - th * 0.4)} ${f(x)} ${f(ty - th * 0.3)} Q${f(x - sw * 0.3)} ${f(ty - th * 0.38)} ${f(x - sw * 0.55)} ${f(ty - th * 0.1)} Q${f(x - sw * 0.78)} ${f(ty - th * 0.2)} ${f(x - sw)} ${f(ty - th * 0.02)} Q${f(x - sw * 0.5)} ${f(ty - th * 0.55)} ${f(x)} ${f(ty - th - 2)}Z" fill="${o.fogged ? '#7d96c4' : 'url(#pineSnowG)'}"/>`;
  }
  return s + `</g>`;
}

function lamp(x, base, h) {
  const ly = base - h;
  return `<g><ellipse cx="${x}" cy="${ly + 30}" rx="${h * 0.55}" ry="${h * 0.55}" fill="url(#lampGlow)"/>
  <rect x="${x - 9}" y="${ly + 50}" width="18" height="${h - 50}" fill="#1b2236"/><rect x="${x - 16}" y="${base - 24}" width="32" height="24" rx="4" fill="#1b2236"/>
  <rect x="${x - 26}" y="${ly}" width="52" height="64" rx="6" fill="#2a2f45"/>
  <rect x="${x - 19}" y="${ly + 8}" width="38" height="48" rx="3" fill="url(#flameG)"/>
  <path d="M${x - 34} ${ly + 2}L${x} ${ly - 30}L${x + 34} ${ly + 2}Z" fill="#2a2f45"/>${snowCap(x - 36, x + 36, ly - 4, 10, false)}
  <circle cx="${x}" cy="${ly - 34}" r="6" fill="url(#goldG)"/></g>`;
}

function gift(x, base, w, h, body, ribbon, lidDark) {
  const lid = h * 0.22;
  return `<g filter="url(#soft)">
  <rect x="${x}" y="${base - h}" width="${w}" height="${h}" rx="6" fill="${body}"/>
  <rect x="${x}" y="${base - h}" width="${w * 0.35}" height="${h}" rx="6" fill="#fff" opacity=".08"/>
  <rect x="${x + w * 0.62}" y="${base - h}" width="${w * 0.38}" height="${h}" fill="#000" opacity=".18"/>
  <rect x="${x - 8}" y="${base - h - lid * 0.4}" width="${w + 16}" height="${lid}" rx="6" fill="${lidDark}"/>
  <rect x="${x + w / 2 - w * 0.08}" y="${base - h - lid * 0.4}" width="${w * 0.16}" height="${h + lid * 0.4}" fill="${ribbon}"/>
  <rect x="${x - 8}" y="${base - h * 0.55}" width="${w + 16}" height="${h * 0.11}" fill="${ribbon}" opacity=".95"/>
  <path d="M${x + w / 2} ${base - h - lid * 0.3} C${x + w * 0.2} ${base - h - lid * 2.4} ${x - w * 0.05} ${base - h - lid * 0.6} ${x + w / 2} ${base - h - lid * 0.3}Z M${x + w / 2} ${base - h - lid * 0.3} C${x + w * 0.8} ${base - h - lid * 2.4} ${x + w * 1.05} ${base - h - lid * 0.6} ${x + w / 2} ${base - h - lid * 0.3}Z" fill="${ribbon}" stroke="#7d5212" stroke-opacity=".4" stroke-width="2"/>
  ${snowCap(x - 8, x + w + 8, base - h - lid * 0.4, 10, false)}</g>`;
}

const DEFS = `<defs>
<linearGradient id="skyG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#040817"/><stop offset=".35" stop-color="#0b1739"/><stop offset=".62" stop-color="#18305f"/><stop offset="1" stop-color="#2a4b8a"/></linearGradient>
<linearGradient id="stoneG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#737c9a"/><stop offset="1" stop-color="#3a4262"/></linearGradient>
<linearGradient id="cylShade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffd59a" stop-opacity=".16"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity=".15"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>
<linearGradient id="wallShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#0a1230" stop-opacity=".55"/></linearGradient>
<linearGradient id="roofG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2443a"/><stop offset=".55" stop-color="#b3201b"/><stop offset="1" stop-color="#6e0f0c"/></linearGradient>
<linearGradient id="bannerG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8f1611"/><stop offset=".45" stop-color="#cf2a22"/><stop offset="1" stop-color="#8a1410"/></linearGradient>
<linearGradient id="goldG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".45" stop-color="#f2c255"/><stop offset="1" stop-color="#9b6416"/></linearGradient>
<linearGradient id="snowG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e2ecff"/><stop offset="1" stop-color="#a9bde6"/></linearGradient>
<linearGradient id="pineG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1f6b45"/><stop offset=".5" stop-color="#145036"/><stop offset="1" stop-color="#0b3424"/></linearGradient>
<linearGradient id="winG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".6" stop-color="#ffbf47"/><stop offset="1" stop-color="#e0801e"/></linearGradient>
<radialGradient id="winGlow"><stop offset="0" stop-color="#ffb84a" stop-opacity=".55"/><stop offset="1" stop-color="#ffb84a" stop-opacity="0"/></radialGradient>
<radialGradient id="lampGlow"><stop offset="0" stop-color="#ffc86a" stop-opacity=".75"/><stop offset=".4" stop-color="#ffab3a" stop-opacity=".25"/><stop offset="1" stop-color="#ff9a2a" stop-opacity="0"/></radialGradient>
<radialGradient id="flameG" cx=".5" cy=".6"><stop offset="0" stop-color="#fffbe0"/><stop offset=".5" stop-color="#ffd36b"/><stop offset="1" stop-color="#e88a1e"/></radialGradient>
<radialGradient id="moonGlow"><stop offset="0" stop-color="#cfe2ff" stop-opacity=".35"/><stop offset="1" stop-color="#cfe2ff" stop-opacity="0"/></radialGradient>
<linearGradient id="groundG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4e1fb"/><stop offset=".45" stop-color="#8ea6d8"/><stop offset="1" stop-color="#3a5490"/></linearGradient>
<linearGradient id="auroraA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#36f0b0" stop-opacity="0"/><stop offset=".55" stop-color="#2fe6a6" stop-opacity=".55"/><stop offset="1" stop-color="#1ab3c9" stop-opacity="0"/></linearGradient>
<linearGradient id="auroraB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9b5cff" stop-opacity="0"/><stop offset=".5" stop-color="#7d6bff" stop-opacity=".35"/><stop offset="1" stop-color="#2fe6a6" stop-opacity="0"/></linearGradient>
<pattern id="bricks" width="64" height="36" patternUnits="userSpaceOnUse"><rect width="64" height="36" fill="none"/><path d="M0 0.5H64M0 18.5H64M20 0V18M52 0V18M4 18V36M36 18V36" stroke="#1d2440" stroke-width="2.2" opacity=".75"/><path d="M1 2H19M21 2H51M5 20H35M37 20H63" stroke="#b7c1dd" stroke-width="1.5" opacity=".35"/></pattern>
<pattern id="shingles" width="22" height="16" patternUnits="userSpaceOnUse"><path d="M0 16 Q5.5 5 11 16 Q16.5 5 22 16" fill="none" stroke="#5a0b08" stroke-width="2"/></pattern>
<pattern id="streaks" width="18" height="600" patternUnits="userSpaceOnUse"><rect width="18" height="600" fill="#fff" opacity=".7"/><rect x="2" width="6" height="600" fill="#fff" opacity="1"/><rect x="12" width="3" height="600" fill="#fff" opacity=".9"/></pattern>
<mask id="auroraMask"><rect width="2400" height="1350" fill="url(#streaks)"/></mask>
<filter id="fog45"><feFlood flood-color="#1d3672" flood-opacity=".5"/><feComposite in2="SourceGraphic" operator="in"/><feComposite in="SourceGraphic" operator="over" result="x"/><feFlood flood-color="#1d3672" flood-opacity=".5"/><feComposite in2="SourceGraphic" operator="in"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge></filter>
<filter id="fog30"><feFlood flood-color="#1d3672" flood-opacity=".32"/><feComposite in2="SourceGraphic" operator="in"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge></filter>
<linearGradient id="pineSnowG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f8ff"/><stop offset="1" stop-color="#9fb3dd"/></linearGradient>
<filter id="blur30" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="30"/></filter>
<filter id="blur12"><feGaussianBlur stdDeviation="12"/></filter>
<filter id="blur3"><feGaussianBlur stdDeviation="2.5"/></filter>
<filter id="soft" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#000" flood-opacity=".35"/></filter>
</defs>`;

// ---------- backdrop ----------
function backdrop() {
  const W = 2400, H = 1350;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}`;
  s += `<rect width="${W}" height="${H}" fill="url(#skyG)"/>`;
  // stars
  for (let i = 0; i < 420; i++) {
    const x = R(0, W), y = Math.pow(rnd(), 1.4) * 820, r = R(0.6, 2.1);
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#fff" opacity="${f(R(0.25, 0.95))}"/>`;
  }
  // aurora ribbons with vertical streak texture
  s += `<g filter="url(#blur3)"><g mask="url(#auroraMask)"><g filter="url(#blur12)">`;
  s += `<path d="M-100 330 C 300 120, 620 420, 980 250 S 1600 60, 2000 230 S 2400 200, 2550 120 L2550 300 C 2300 380, 2100 330, 1900 420 S 1300 330, 980 470 S 380 330, -100 520Z" fill="url(#auroraA)"/>`;
  s += `<path d="M-100 180 C 360 60, 700 260, 1150 140 S 1800 30, 2550 160 L2550 260 C 2000 150, 1700 260, 1250 270 S 500 210, -100 330Z" fill="url(#auroraB)"/>`;
  s += `</g></g></g>`;
  s += `<path d="M200 380 C 600 200, 900 470, 1300 300 S 2000 180, 2300 300" stroke="#3cf2b4" stroke-opacity=".22" stroke-width="80" fill="none" filter="url(#blur30)"/>`;
  // distant mountains
  s += `<path d="M0 860 L180 700 L300 760 L460 620 L640 760 L780 690 L980 800 L1180 700 L1400 790 L1600 660 L1780 760 L1960 680 L2160 780 L2400 690 L2400 1000 L0 1000Z" fill="#203a6e"/>`;
  s += `<path d="M460 620 L520 660 L490 668 L460 650 L430 672 L410 664Z M1600 660 L1650 700 L1620 704 L1600 690 L1570 706 L1550 700Z M1960 680 L2000 712 L1975 716 L1950 700Z" fill="#9db3df" opacity=".7"/>`;
  // back castle layer (fogged, atmospheric)
  s += tower(860, 900, 120, 380, 170, { fog: 0.45, windows: 2 });
  s += tower(1540, 900, 120, 380, 170, { fog: 0.45, windows: 2 });
  s += tower(1030, 860, 140, 520, 200, { fog: 0.3, windows: 3 });
  s += tower(1370, 860, 140, 520, 200, { fog: 0.3, windows: 3 });
  // central keep
  s += wall(930, 1470, 520, 1000, { windows: [1010, 1390] });
  s += tower(1200, 900, 210, 520, 230, { windows: 2, flagLen: 90 });
  s += banner(1148, 470, 104, 170);
  s += banner(990, 620, 80, 130);
  s += banner(1330, 620, 80, 130);
  // flanking mid towers
  s += tower(760, 1000, 150, 470, 190, { windows: 2 });
  s += tower(1640, 1000, 150, 470, 190, { windows: 2 });
  // big side walls & towers (inner-page frame)
  s += wall(-20, 640, 600, 1120, { windows: [110, 520] });
  s += wall(1760, 2420, 600, 1120, { windows: [1880, 2290] });
  s += tower(320, 1100, 190, 600, 0, { windows: 3 });
  s += banner(270, 560, 100, 190);
  s += tower(2080, 1100, 190, 600, 0, { windows: 3 });
  s += banner(2030, 560, 100, 190);
  s += banner(560, 680, 70, 120);
  s += banner(1770, 680, 70, 120);
  // fog band at castle base
  s += `<rect x="0" y="930" width="${W}" height="180" fill="#5b78b8" opacity=".25" filter="url(#blur30)"/>`;
  // midground pines near the castle base
  for (const [x, h] of [[640, 260], [700, 200], [1720, 250], [1790, 190], [880, 170], [1520, 170]]) s += pine(x, 1080, h);
  // snowy ground
  s += `<path d="M0 1080 C 300 1030, 600 1090, 900 1060 S 1500 1040, 1800 1075 S 2200 1040, 2400 1065 L2400 1350 L0 1350Z" fill="url(#groundG)"/>`;
  s += `<path d="M0 1160 C 400 1120, 800 1180, 1200 1150 S 2000 1120, 2400 1170 L2400 1350 L0 1350Z" fill="#b9cbef" opacity=".35"/>`;
  for (const [x, y, rx] of [[420, 1190, 260], [1200, 1240, 420], [1980, 1190, 260], [800, 1300, 300], [1650, 1310, 320]]) s += `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${rx * 0.12}" fill="#2a4380" opacity=".35" filter="url(#blur12)"/>`;
  // big edge pines
  s += pine(70, 1250, 900, { tiers: 8 });
  s += pine(2330, 1250, 900, { tiers: 8 });
  s += pine(-40, 1300, 620, { tiers: 7 });
  s += pine(2440, 1300, 620, { tiers: 7 });
  // lamps
  s += lamp(200, 1260, 430);
  s += lamp(2200, 1260, 430);
  // ground sparkles
  for (let i = 0; i < 90; i++) s += `<circle cx="${f(R(0, W))}" cy="${f(R(1100, 1340))}" r="${f(R(0.8, 2))}" fill="#fff" opacity="${f(R(0.4, 0.9))}"/>`;
  // vignette
  s += `<radialGradient id="vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#020611" stop-opacity=".6"/></radialGradient><rect width="${W}" height="${H}" fill="url(#vig)"/>`;
  return s + `</svg>`;
}

function foreground() {
  const W = 2400, H = 320;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${DEFS}`;
  // gifts first (behind the front drift)
  s += gift(40, 300, 190, 150, '#c4241f', '#f2c255', '#a11a15');
  s += gift(200, 300, 120, 96, '#1f7a3a', '#e8463f', '#155a2a');
  s += gift(2190, 300, 170, 140, '#c4241f', '#f2c255', '#a11a15');
  s += gift(2080, 300, 110, 84, '#e0a93b', '#c4241f', '#b77d1f');
  // drifts
  s += `<path d="M0 230 C 120 170, 260 220, 380 200 S 640 240, 820 225 S 1100 250, 1300 232 S 1600 215, 1800 236 S 2100 205, 2260 215 S 2380 190, 2400 205 L2400 320 L0 320Z" fill="url(#snowG)"/>`;
  s += `<path d="M0 230 C 120 170, 260 220, 380 200 S 640 240, 820 225 S 1100 250, 1300 232 S 1600 215, 1800 236 S 2100 205, 2260 215 S 2380 190, 2400 205" fill="none" stroke="#fff" stroke-width="3"/>`;
  s += `<path d="M0 275 C 200 250, 420 285, 700 268 S 1200 290, 1500 272 S 2100 262, 2400 280 L2400 320 L0 320Z" fill="#dce7ff"/>`;
  for (let i = 0; i < 140; i++) s += `<circle cx="${f(R(0, W))}" cy="${f(R(215, 318))}" r="${f(R(0.8, 2.4))}" fill="#fff" opacity="${f(R(0.5, 1))}"/>`;
  for (let i = 0; i < 30; i++) s += `<circle cx="${f(R(0, W))}" cy="${f(R(225, 300))}" r="${f(R(2, 4))}" fill="#a8bde8" opacity=".5"/>`;
  return s + `</svg>`;
}

const bd = backdrop();
const fg = foreground();
fs.writeFileSync(OUT + 'backdrop.svg', bd);
fs.writeFileSync(OUT + 'foreground.svg', fg);

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function raster(svg, w, h, out) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  const buf = await p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
  await p.close();
  return buf;
}
const bdPng = await raster(bd, 2400, 1350);
await sharp(bdPng).webp({ quality: 80 }).toFile(OUT + 'backdrop.webp');
await sharp(bdPng).resize(1200).webp({ quality: 78 }).toFile(OUT + 'backdrop-1200.webp');
await sharp(bdPng).resize(1200).jpeg({ quality: 80 }).toFile(OUT + 'backdrop-poster.jpg');
const fgPng = await raster(fg, 2400, 320);
await sharp(fgPng).webp({ quality: 85, alphaQuality: 90 }).toFile(OUT + 'foreground.webp');
await b.close();
for (const n of ['backdrop.webp', 'backdrop-1200.webp', 'foreground.webp']) console.log(n, fs.statSync(OUT + n).size);
