// Shared material library. Every material is cached by a key, so all instances
// of a look share GPU programs/textures. Materials get a stylised "toon-ish
// PBR" treatment: soft roughness, gentle wrap lighting and a fresnel rim term
// that gives the chunky cartoon read seen in the reference art.
import * as THREE from 'three';

const matCache = new Map<string, THREE.Material>();

export function toonify<T extends THREE.MeshStandardMaterial>(m: T, rim = 0.35, rimColor = '#a9cdff', ao = false): T {
  const rc = new THREE.Color(rimColor);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = { value: rim }; sh.uniforms.uRimColor = { value: rc };
    if (ao) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLocalY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalY = position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRim; uniform vec3 uRimColor;' + (ao ? '\nvarying float vLocalY;' : ''))
      .replace('#include <color_fragment>', '#include <color_fragment>' + (ao ? '\n diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.75, vLocalY)) * mix(1.0, 1.06, smoothstep(0.9, 1.4, vLocalY));' : ''))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float fr = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
          totalEmissiveRadiance += uRimColor * pow(fr, 2.4) * uRim * (diffuseColor.rgb * 0.9 + 0.22); }`)
      .replace('#include <opaque_fragment>', `{ float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          float band = (floor(lum * 3.0) + smoothstep(0.3, 0.7, fract(lum * 3.0))) / 3.0;
          outgoingLight *= mix(1.0, band / max(lum, 1e-3), 0.3); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `toon${rim.toFixed(2)}${ao ? 'ao' : ''}`;
  return m;
}

export interface MatOpts {
  color: string | number; rough?: number; metal?: number; emissive?: string | number; emissiveIntensity?: number;
  rim?: number; transparent?: boolean; opacity?: number; flat?: boolean; vertexColors?: boolean; map?: THREE.Texture;
  /** MeshPhysicalMaterial extras (fur sheen, ice transmission). */
  sheen?: number; sheenColor?: string; transmission?: number; ior?: number; thickness?: number; clearcoat?: number;
  side?: 'double';
}

export function mat(o: MatOpts): THREE.MeshStandardMaterial {
  const key = JSON.stringify({ ...o, map: o.map?.uuid });
  let m = matCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const base = {
      color: o.color, roughness: o.rough ?? 0.62, metalness: o.metal ?? 0,
      emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1,
      transparent: o.transparent ?? false, opacity: o.opacity ?? 1, flatShading: o.flat ?? false,
      vertexColors: o.vertexColors ?? false, map: o.map ?? null, side: o.side === 'double' ? THREE.DoubleSide : THREE.FrontSide,
    };
    const phys = o.sheen !== undefined || o.transmission !== undefined || o.clearcoat !== undefined;
    m = phys ? new THREE.MeshPhysicalMaterial({ ...base, sheen: o.sheen ?? 0, sheenColor: o.sheenColor ?? '#ffffff', sheenRoughness: 0.6,
      transmission: o.transmission ?? 0, ior: o.ior ?? 1.5, thickness: o.thickness ?? 0, clearcoat: o.clearcoat ?? 0, clearcoatRoughness: 0.2 })
      : new THREE.MeshStandardMaterial(base);
    toonify(m, o.rim ?? 0.35); m.userData.rim = o.rim ?? 0.35;
    matCache.set(key, m);
  }
  return m;
}

// Common named finishes ---------------------------------------------------
export const RED = '#c8102e', GREEN = '#1f8a3b';
export const M = {
  gold: () => mat({ color: '#f5b92e', rough: 0.24, metal: 1, rim: 0.25, clearcoat: 0.5 }),
  goldDark: () => mat({ color: '#c08a22', rough: 0.36, metal: 1 }),
  brass: () => mat({ color: '#d9a24a', rough: 0.34, metal: 1 }),
  steel: () => mat({ color: '#dfe6ee', rough: 0.22, metal: 1, rim: 0.2 }),
  darkSteel: () => mat({ color: '#55585e', rough: 0.45, metal: 0.9 }),
  rustIron: () => mat({ color: '#5c4a40', rough: 0.7, metal: 0.6 }),
  fur: () => mat({ color: '#f6f3ea', rough: 1, rim: 0.6, sheen: 1, sheenColor: '#ffffff' }),
  snow: () => mat({ color: '#f4f8ff', rough: 0.85, rim: 0.5 }),
  coal: () => mat({ color: '#18181f', rough: 0.35, metal: 0.2, clearcoat: 0.6 }),
  black: () => mat({ color: '#1a1820', rough: 0.45 }),
  leather: () => mat({ color: '#6b3d1f', rough: 0.7 }),
  leatherDark: () => mat({ color: '#43260f', rough: 0.7 }),
  wood: () => mat({ color: '#8a5a2e', rough: 0.75 }),
  white: () => mat({ color: '#ffffff', rough: 0.5 }),
  red: () => mat({ color: RED, rough: 0.8 }),
  green: () => mat({ color: GREEN, rough: 0.8 }),
  holly: () => mat({ color: '#18782f', rough: 0.35 }),
  berry: () => mat({ color: '#d0101f', rough: 0.2, rim: 0.2, clearcoat: 1 }),
  skin: () => mat({ color: '#f2b48e', rough: 0.6 }),
  carrot: () => mat({ color: '#f5761a', rough: 0.55 }),
  crystal: () => mat({ color: '#3fa9ff', rough: 0.15, metal: 0.1, emissive: '#1f8cff', emissiveIntensity: 0.4, rim: 0.8, flat: true, clearcoat: 1 }),
  ice: () => mat({ color: '#9fe4ff', rough: 0.08, emissive: '#22c4f0', emissiveIntensity: 0.75, rim: 0.8, transmission: 0.6, ior: 1.3, thickness: 0.4, flat: true }),
  iceSolid: () => mat({ color: '#cfeeff', rough: 0.35, emissive: '#3c8fd8', emissiveIntensity: 0.12, rim: 0.7 }),
  glowBlue: () => mat({ color: '#d6f8ff', emissive: '#5fe8ff', emissiveIntensity: 3, rough: 0.3, rim: 0 }),
  glowRed: () => mat({ color: '#ff1a0a', emissive: '#ff1000', emissiveIntensity: 3, rough: 0.3, rim: 0 }),
  candyWhite: () => mat({ color: '#fff7f2', rough: 0.25, rim: 0.3, clearcoat: 0.8 }),
  candyRed: () => mat({ color: '#e0102c', rough: 0.25, rim: 0.3, clearcoat: 0.8 }),
  bone: () => mat({ color: '#efe2c4', rough: 0.55 }),
};

/** Shared PMREM RoomEnvironment per renderer — set as scene.environment so gold/steel read as metal. */
const envCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
export async function characterEnvironment(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  let t = envCache.get(renderer);
  if (!t) {
    const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
    const pm = new THREE.PMREMGenerator(renderer);
    t = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    envCache.set(renderer, t);
  }
  return t;
}

// ---------------------------------------------------------------------------
// KayKit palette-atlas recolouring. KayKit textures are 1024² atlases split in
// an 8x4 grid of 128x256 gradient swatches (with a thin highlight strip on the
// right of each swatch). We repaint chosen swatches with a gradient derived
// from the requested colour, preserving the vertical shading of the original.
// ---------------------------------------------------------------------------
export type Cell = [number, number]; // [col 0..7, row 0..3]
export interface CellPaint { cell: Cell; color: string; shade?: number /* -1..1 lightness shift */ }

const texCache = new Map<string, THREE.Texture>();

function srcImage(tex: THREE.Texture): CanvasImageSource & { width: number; height: number } {
  return tex.image as any;
}

export function recolorAtlas(base: THREE.Texture, paints: CellPaint[], key: string): THREE.Texture {
  if (!paints.length) return base;
  const k = base.uuid + '|' + key;
  const hit = texCache.get(k); if (hit) return hit;
  const img = srcImage(base);
  const W = img.width, H = img.height;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0);
  const cw = W / 8, ch = H / 4;
  const data = cx.getImageData(0, 0, W, H);
  const c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 }, rgb = { r: 0, g: 0, b: 0 };
  for (const p of paints) {
    c.set(p.color); c.getHSL(hsl, THREE.SRGBColorSpace);
    const x0 = Math.floor(p.cell[0] * cw), y0 = Math.floor(p.cell[1] * ch);
    // luminance range of the original swatch → remap onto the target colour
    for (let y = y0; y < y0 + ch; y++) for (let x = x0; x < x0 + cw; x++) {
      const i = (y * W + x) * 4;
      const t = (y - y0) / ch; // 0 top (light) .. 1 bottom (dark)
      const strip = (x - x0) > cw * 0.82;
      const l = THREE.MathUtils.clamp(hsl.l + (p.shade ?? 0) * 0.25 + (0.5 - t) * 0.22 + (strip ? 0.08 : 0), 0.03, 0.97);
      const s = THREE.MathUtils.clamp(hsl.s * 1.12 * (1 - (0.5 - t) * 0.15), 0, 1);
      c.setHSL(hsl.h, s, l, THREE.SRGBColorSpace);
      const r = c.getRGB(rgb, THREE.SRGBColorSpace);
      data.data[i] = r.r * 255; data.data[i + 1] = r.g * 255; data.data[i + 2] = r.b * 255;
    }
  }
  cx.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = base.flipY; t.magFilter = base.magFilter; t.minFilter = base.minFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.wrapS = base.wrapS; t.wrapT = base.wrapT;
  texCache.set(k, t);
  return t;
}

export function atlasMaterial(base: THREE.MeshStandardMaterial, paints: CellPaint[], key: string): THREE.MeshStandardMaterial {
  const k = 'atlas|' + base.uuid + '|' + key;
  let m = matCache.get(k) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: recolorAtlas(base.map!, paints, key), roughness: 0.78, metalness: 0 });
    toonify(m, 0.5, '#a9cdff', true); m.userData.atlas = true;
    matCache.set(k, m);
  }
  return m;
}

/** Adjust a hex colour's lightness (-1..1) */
export function shadeHex(hex: string, dl: number, ds = 0): string {
  const c = new THREE.Color(hex); const h = { h: 0, s: 0, l: 0 }; c.getHSL(h, THREE.SRGBColorSpace);
  c.setHSL(h.h, THREE.MathUtils.clamp(h.s + ds, 0, 1), THREE.MathUtils.clamp(h.l + dl, 0, 1), THREE.SRGBColorSpace);
  return '#' + c.getHexString(THREE.SRGBColorSpace);
}
