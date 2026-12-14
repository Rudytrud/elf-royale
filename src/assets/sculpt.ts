// Code-sculpted attachments (original work). Units are KayKit model units
// (a humanoid is ~2.2 tall before the global scale). Head-space parts assume the
// KayKit "head" bone frame: +Y up, +Z forward (face), +X = character's left;
// head centre ≈ (0, 0.45, 0), half-width ≈ 0.54, crown of head ≈ y 0.95–1.07.
import * as THREE from 'three';
import { cached, lathe, smoothProfile, taperedTube, rbox, furRing, displace, extrudeShape, snowflakeShape, heaterShape, hollyShape, merge, xf, blob, fbm } from './geo';
import { M, mat, shadeHex } from './materials';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export function mesh(g: THREE.BufferGeometry, m: THREE.Material, p?: [number, number, number], r?: [number, number, number], s?: number | [number, number, number]): THREE.Mesh {
  const o = new THREE.Mesh(g, m); o.castShadow = true;
  if (p) o.position.set(...p); if (r) o.rotation.set(...r);
  if (s !== undefined) typeof s === 'number' ? o.scale.setScalar(s) : o.scale.set(...s);
  return o;
}
export function group(...c: THREE.Object3D[]): THREE.Group { const g = new THREE.Group(); c.forEach((x) => g.add(x)); return g; }

// ---------------------------------------------------------------- crowns & bands
/** Closed band whose top edge height = h(angle). Used for crowns and hat bands. */
export function bandGeo(R: number, thick: number, h: (a: number) => number, n = 120, bottom = 0): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), H = h(a);
    const Ro = R + thick;
    pos.push(s * Ro, bottom, c * Ro, s * Ro, H, c * Ro, s * R, H, c * R, s * R, bottom, c * R);
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), a2 = a + 4, b2 = b + 4;
    idx.push(a, a2, b, b, a2, b2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function crown(R = 0.6, opts: { points?: number; height?: number; gem?: string } = {}): THREE.Group {
  const n = opts.points ?? 5, H = opts.height ?? 0.34;
  const g = cached(`crown${R}${n}${H}`, () => {
    const band = bandGeo(R, 0.06, (a) => { const f = ((a / (Math.PI * 2)) * n + 0.5) % 1; const t = 1 - Math.abs(f - 0.5) * 2; return H * 0.42 + H * 0.58 * Math.pow(Math.max(0, t), 1.6); }, 200);
    const rimB = xf(new THREE.TorusGeometry(R + 0.035, 0.045, 10, 64), { r: [Math.PI / 2, 0, 0] });
    const rimT = xf(new THREE.TorusGeometry(R + 0.035, 0.03, 8, 64), { r: [Math.PI / 2, 0, 0], p: [0, H * 0.4, 0] });
    const balls: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; balls.push(xf(new THREE.SphereGeometry(0.06, 14, 10), { p: [Math.sin(a) * (R + 0.03), H + 0.03, Math.cos(a) * (R + 0.03)] })); }
    return merge([band, rimB, rimT, ...balls]);
  });
  const out = group(mesh(g, M.gold()));
  // gems: big front gem + side gems
  const gemM = mat({ color: opts.gem ?? '#1fae4b', rough: 0.15, metal: 0.2, emissive: opts.gem ?? '#1fae4b', emissiveIntensity: 0.25, rim: 0.6 });
  const redM = mat({ color: '#d4142a', rough: 0.15, metal: 0.2, emissive: '#6a0010', emissiveIntensity: 0.4, rim: 0.6 });
  const gemG = cached('gem', () => new THREE.OctahedronGeometry(0.075, 1));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2; const r = R + 0.085;
    out.add(mesh(gemG, i === 0 ? gemM : redM, [Math.sin(a) * r, H * 0.22, Math.cos(a) * r], [0, a, 0], i === 0 ? [1.25, 1.25, 0.6] : [0.8, 0.8, 0.5]));
  }
  return out;
}

// ---------------------------------------------------------------- hats
/** Floppy elf hat: tapered tube curling back, fur/knit brim, pom-pom. */
export function elfHat(color: string): THREE.Group {
  const g = cached('elfhat', () => taperedTube(
    [V(0, -0.02, 0.03), V(0, 0.45, -0.06), V(0.05, 0.85, -0.25), V(0.22, 1.02, -0.58), V(0.5, 0.86, -0.86), V(0.72, 0.5, -0.98), V(0.8, 0.18, -0.95)],
    (t) => 0.66 * (1 - Math.pow(t, 0.75)) * (1 - t * 0.12) + 0.035, 56, 28));
  const hat = mesh(g, mat({ color, rough: 0.85, rim: 0.5 }));
  hat.scale.set(1.02, 0.8, 0.98);
  const brim = mesh(cached('elfbrim', () => furRing(0.62, 0.075, 5)), mat({ color: shadeHex(color, -0.08), rough: 0.85, rim: 0.4 }), [0, 0.03, 0.02]);
  const pom = mesh(cached('pom3', () => displace(new THREE.IcosahedronGeometry(0.24, 4), 0.035, 9, 7)), M.fur(), [0.8, 0.12, -0.95]);
  return group(hat, brim, pom);
}

export function santaHat(color = '#c8202a'): THREE.Group {
  const g = cached('santahat', () => taperedTube(
    [V(0, -0.02, 0), V(0, 0.34, -0.06), V(0.05, 0.62, -0.24), V(0.25, 0.68, -0.52), V(0.45, 0.5, -0.64)],
    (t) => 0.64 * (1 - Math.pow(t, 0.8)) * (1 - t * 0.15) + 0.04, 36, 28));
  const brim = mesh(cached('santabrim', () => furRing(0.62, 0.13, 9)), M.fur(), [0, 0.02, 0.02]);
  const pom = mesh(cached('pom', () => displace(new THREE.IcosahedronGeometry(0.17, 4), 0.03, 9, 7)), M.fur(), [0.47, 0.42, -0.64]);
  return group(mesh(g, mat({ color, rough: 0.75, rim: 0.45 })), brim, pom);
}

/** Toy-soldier shako: tall black flared cylinder, gold bands, gold plate, red plume, chin strap. */
export function shako(): THREE.Group {
  const body = cached('shako', () => lathe(smoothProfile([[0.001, 1.05], [0.5, 1.06], [0.58, 1.03], [0.6, 0.98], [0.57, 0.5], [0.54, 0.05], [0.53, 0.0]], 30), 48));
  const out = group(mesh(body, mat({ color: '#15151b', rough: 0.35, rim: 0.3 })));
  out.add(mesh(cached('shakoband0', () => xf(new THREE.TorusGeometry(0.545, 0.05, 10, 64), { r: [Math.PI / 2, 0, 0] })), M.gold(), [0, 0.06, 0]));
  out.add(mesh(cached('shakoband1', () => xf(new THREE.TorusGeometry(0.6, 0.045, 10, 64), { r: [Math.PI / 2, 0, 0] })), M.gold(), [0, 0.99, 0]));
  out.add(mesh(cached('shakobrim', () => lathe([[0.4, 0.0], [0.6, -0.02], [0.66, -0.06], [0.6, -0.09], [0.4, -0.05]], 40)), mat({ color: '#101015', rough: 0.25 }), [0, 0.02, 0.08], [0.12, 0, 0], [1, 1, 1]));
  // gold plate: heater shape with star burst + red gem
  const plate = mesh(cached('shakoplate', () => extrudeShape(heaterShape(0.42, 0.5), 0.03, 0.02)), M.gold(), [0, 0.55, 0.56], [-0.04, 0, 0]);
  const gem = mesh(cached('gem', () => new THREE.OctahedronGeometry(0.075, 1)), mat({ color: '#d4142a', rough: 0.15, emissive: '#6a0010', emissiveIntensity: 0.4 }), [0, 0.58, 0.62], [0, 0, 0], [1, 1, 0.5]);
  const plume = mesh(cached('plume', () => displace(blob(0.17, 1, 1.35, 1, 24), 0.025, 8, 11)), mat({ color: '#d61f2b', rough: 0.8, rim: 0.5 }), [0, 1.2, 0.18]);
  const plumeBase = mesh(cached('plumebase', () => lathe([[0.001, 0], [0.08, 0.0], [0.09, 0.06], [0.05, 0.12], [0.001, 0.13]], 20)), M.gold(), [0, 1.04, 0.18]);
  const strap = mesh(cached('chinstrap', () => xf(new THREE.TorusGeometry(0.56, 0.03, 8, 40, Math.PI), { r: [0, Math.PI / 2, Math.PI] })), M.gold(), [0, -0.05, 0.05], [0.35, 0, 0], [1, 0.95, 0.95]);
  out.add(plate, gem, plume, plumeBase, strap);
  return out;
}

export function topHat(withHolly = true): THREE.Group {
  const body = cached('tophat', () => lathe(smoothProfile([[0.001, 0.82], [0.4, 0.82], [0.43, 0.78], [0.41, 0.5], [0.38, 0.12], [0.39, 0.06]], 24), 40));
  const brim = cached('tophatbrim', () => lathe(smoothProfile([[0.3, 0.07], [0.6, 0.06], [0.68, 0.09], [0.7, 0.05], [0.62, 0.0], [0.3, 0.0]], 16), 48));
  const band = cached('tophatband', () => lathe([[0.395, 0.1], [0.4, 0.1], [0.4, 0.26], [0.395, 0.26]], 40));
  const out = group(mesh(body, mat({ color: '#16161c', rough: 0.4 })), mesh(brim, mat({ color: '#16161c', rough: 0.4 })), mesh(band, M.red(), [0, 0, 0], [0, 0, 0], [1.03, 1, 1.03]));
  if (withHolly) { const h = holly(); h.position.set(0.28, 0.2, 0.3); h.rotation.set(0.2, 0.7, 0); out.add(h); }
  return out;
}

export function holly(scale = 1): THREE.Group {
  const leaf = cached('hollyleaf', () => extrudeShape(hollyShape(0.32, 0.17), 0.015, 0.012));
  const berry = cached('berry', () => new THREE.SphereGeometry(0.055, 14, 10));
  const g = group(
    mesh(leaf, M.holly(), [0, 0, 0], [0.2, 0, 0.5]), mesh(leaf, M.holly(), [0, 0, 0], [-0.2, 0, 2.5]), mesh(leaf, M.holly(), [0, 0, 0], [0.1, 0.3, 1.5]),
    mesh(berry, M.berry(), [0.02, 0.04, 0.05]), mesh(berry, M.berry(), [-0.06, -0.02, 0.05]), mesh(berry, M.berry(), [0.05, -0.05, 0.04]));
  g.scale.setScalar(scale);
  return g;
}

// ---------------------------------------------------------------- heads
export function elfEars(skin: string): THREE.Group {
  const ear = cached('elfear', () => {
    const t = taperedTube([V(0, 0, 0), V(0.16, 0.06, -0.02), V(0.32, 0.17, -0.06), V(0.46, 0.33, -0.1)], (u) => 0.13 * Math.pow(1 - u, 0.9) + 0.012, 20, 14);
    t.scale(1, 1, 0.5); return t;
  });
  const m = mat({ color: skin, rough: 0.6 });
  const inner = mat({ color: shadeHex(skin, -0.12, 0.1), rough: 0.6 });
  const l = group(mesh(ear, m), mesh(ear, inner, [0.03, 0.0, 0.035], [0, 0, 0], [0.75, 0.75, 0.6])); l.position.set(0.5, 0.36, -0.02); l.rotation.set(0, -0.25, 0.05);
  const r = l.clone(); r.scale.x = -1; r.position.x = -0.5; r.rotation.set(0, 0.25, -0.05);
  return group(l, r);
}

export function hornPair(kind: 'goat' | 'small' | 'antler', color = '#5a4632', spread = 0.3): THREE.Group {
  const g = cached('horn' + kind + color, () => {
    let geo: THREE.BufferGeometry;
    if (kind === 'antler') {
      const main = taperedTube([V(0, 0, 0), V(0.08, 0.2, -0.02), V(0.2, 0.4, -0.1), V(0.28, 0.58, -0.2)], (t) => 0.05 * (1 - t * 0.6), 24, 10);
      const t1 = taperedTube([V(0.09, 0.2, -0.02), V(0.12, 0.32, 0.08), V(0.1, 0.42, 0.12)], (t) => 0.032 * (1 - t * 0.7), 10, 8);
      const t2 = taperedTube([V(0.2, 0.4, -0.1), V(0.3, 0.5, -0.05), V(0.36, 0.6, -0.02)], (t) => 0.03 * (1 - t * 0.7), 10, 8);
      geo = merge([main, t1, t2]);
    } else {
      const big = kind === 'goat';
      const pts = big
        ? [V(0, 0, 0), V(0.14, 0.22, -0.04), V(0.36, 0.36, -0.12), V(0.58, 0.32, -0.22), V(0.7, 0.14, -0.2), V(0.68, -0.04, -0.06), V(0.58, -0.1, 0.06)]
        : [V(0, 0, 0), V(0.06, 0.16, -0.02), V(0.16, 0.28, -0.1), V(0.28, 0.3, -0.2)];
      const r0 = big ? 0.2 : 0.1;
      geo = taperedTube(pts, (t) => r0 * (1 - t * 0.88) * (1 + 0.1 * Math.sin(t * 38)), big ? 60 : 24, 14);
    }
    const p = geo.attributes.position; const col = new Float32Array(p.count * 3); const c = new THREE.Color();
    const n = p.count; for (let i = 0; i < n; i++) { const t = i / n; c.set(color).lerp(new THREE.Color('#efe2c4'), Math.pow(t, 1.8) * (kind === 'antler' ? 0.5 : 0.9)); col.set([c.r, c.g, c.b], i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  });
  const m = mat({ color: '#ffffff', rough: 0.5, vertexColors: true });
  const l = mesh(g, m, [spread, 0, 0]); const r = mesh(g, m, [-spread, 0, 0]); r.scale.x = -1;
  return group(l, r);
}

/** Glowing eyes (emissive) placed over KayKit painted eyes. */
export function glowEyes(color: 'red' | 'blue' | 'yellow', x = 0.2, y = 0.4, z = 0.52, r = 0.075): THREE.Group {
  const m = color === 'red' ? M.glowRed() : color === 'blue' ? M.glowBlue() : mat({ color: '#fff27a', emissive: '#ffc400', emissiveIntensity: 1.6, rough: 0.3 });
  const g = cached('glow-eye', () => blob(1, 1, 0.8, 0.45, 18));
  return group(mesh(g, m, [x, y, z], [0, 0, 0], r), mesh(g, m, [-x, y, z], [0, 0, 0], r));
}

/** Big fluffy beard volume (displaced) for Santa. */
export function bigBeard(color = '#fbfbf7'): THREE.Group {
  const g = cached('bigbeard2', () => {
    const parts: THREE.BufferGeometry[] = [];
    const lobe = (x: number, y: number, z: number, r: number, sy: number) => { const b = new THREE.SphereGeometry(r, 22, 16); b.scale(1, sy, 0.75); b.translate(x, y, z); parts.push(b); };
    lobe(0, -0.05, 0.02, 0.3, 1.0); lobe(-0.22, 0.0, -0.02, 0.2, 1.1); lobe(0.22, 0.0, -0.02, 0.2, 1.1);
    lobe(-0.12, -0.25, 0.0, 0.2, 1.2); lobe(0.12, -0.25, 0.0, 0.2, 1.2); lobe(0, -0.42, 0.0, 0.16, 1.4);
    const m = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p.toNonIndexed(); }), false)!;
    return displace(m, 0.035, 7, 21, 3);
  });
  const mous = cached('moustache', () => {
    const half = (k: number) => taperedTube([V(0, 0, 0.02), V(0.15 * k, -0.04, 0.02), V(0.3 * k, -0.06, -0.01), V(0.42 * k, 0.03, -0.05), V(0.4 * k, 0.11, -0.06), V(0.33 * k, 0.09, -0.05)], (t) => 0.1 * (1 - t * 0.7) + 0.012, 30, 12);
    return merge([half(1), half(-1)]);
  });
  const m = mat({ color, rough: 1, rim: 0.55, sheen: 0.8 });
  return group(mesh(g, m, [0, 0.0, 0.42]), mesh(mous, m, [0, 0.24, 0.58]));
}

export function cheeks(color = '#ff8a8a', x = 0.3, y = 0.3, z = 0.5): THREE.Group {
  const g = cached('facecheek', () => blob(0.09, 1, 0.75, 0.35, 16));
  const m = mat({ color, rough: 0.8, transparent: true, opacity: 0.75 });
  return group(mesh(g, m, [x, y, z], [0, 0.5, 0]), mesh(g, m, [-x, y, z], [0, -0.5, 0]));
}

// ---------------------------------------------------------------- neck / torso dressing
export function scarf(color: string, long = false, stripes = false): THREE.Group {
  const ring = cached('scarfring', () => {
    const t = new THREE.TorusGeometry(0.4, 0.12, 16, 56); t.rotateX(Math.PI / 2); t.scale(1, 1.1, 0.92);
    return displace(t, 0.02, 12, 4, 2);
  });
  const tail = cached('scarftail' + long, () => {
    const L = long ? 0.85 : 0.55;
    const t = taperedTube([V(0, 0, 0), V(0.04, -L * 0.35, 0.06), V(0.08, -L * 0.7, 0.03), V(0.1, -L, 0.0)], (u) => 0.1 * (1 - u * 0.15), 18, 14);
    t.scale(1.25, 1, 0.45); return t;
  });
  const m = mat({ color, rough: 0.9, rim: 0.4 });
  const out = group(mesh(ring, m), mesh(tail, m, [0.2, -0.04, 0.34], [0.15, 0.25, 0.25]));
  if (long) out.add(mesh(tail, m, [0.06, -0.06, 0.4], [0.3, -0.2, 0.1], [0.95, 0.8, 1]));
  if (stripes) {
    const s = cached('scarfstripe', () => { const t = new THREE.TorusGeometry(0.105, 0.012, 6, 24); return t; });
    const w = M.candyWhite();
    for (const y of [-0.15, -0.3, -0.45]) out.add(mesh(s, w, [0.2 + y * -0.08, y, 0.36 + y * 0.05], [Math.PI / 2 + 0.15, 0, 0.2], [1.25, 0.5, 1]));
  }
  return out;
}

export function furCollar(R = 0.42): THREE.Mesh { return mesh(cached('furcollar' + R, () => furRing(R, 0.12, 13, 1, 0.9)), M.fur()); }
export function furCuff(R = 0.16): THREE.Mesh { return mesh(cached('furcuff' + R, () => furRing(R, 0.065, 17)), M.fur()); }

/** Flared coat skirt (hem) worn on hips; optional jagged tattered hem. */
export function coatSkirt(color: string, opts: { length?: number; tattered?: boolean; fur?: boolean; flare?: number } = {}): THREE.Group {
  const L = opts.length ?? 0.32, F = opts.flare ?? 0.1, tat = !!opts.tattered;
  const g = cached(`skirt${L}${F}${tat}`, () => {
    const prof: [number, number][] = [[0.44, 0.05], [0.45, -0.02], [0.47 + F * 0.4, -L * 0.5], [0.48 + F, -L]];
    const geo = lathe(smoothProfile(prof, 10), 64);
    // open shell → give it thickness by also adding an inner copy
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const a = Math.atan2(x, z);
      let yy = y;
      if (y < -L * 0.8 && tat) yy += (Math.abs(((a * 7) / Math.PI) % 2 - 1) - 0.5) * 0.12 + fbm(x * 4, 0, z * 4, 2) * 0.04;
      p.setXYZ(i, x * (1 + 0.05 * Math.sin(a * 6) * (-y / L)), yy, z * 0.86);
    }
    geo.computeVertexNormals();
    return geo;
  });
  const m = mat({ color, rough: 0.7, rim: 0.4 });
  (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const out = group(mesh(g, m));
  if (opts.fur) out.add(mesh(cached('skirtfur' + L + F, () => furRing(0.48 + F, 0.07, 23, 1, 0.86)), M.fur(), [0, -L, 0]));
  return out;
}

export function beltBuckle(): THREE.Group {
  const frame = cached('buckle', () => { const s = new THREE.Shape(); s.moveTo(-0.13, -0.1); s.lineTo(0.13, -0.1); s.lineTo(0.13, 0.1); s.lineTo(-0.13, 0.1); s.lineTo(-0.13, -0.1);
    const h = new THREE.Path(); h.moveTo(-0.07, -0.05); h.lineTo(-0.07, 0.05); h.lineTo(0.07, 0.05); h.lineTo(0.07, -0.05); h.lineTo(-0.07, -0.05); s.holes.push(h);
    return extrudeShape(s, 0.03, 0.02); });
  return group(mesh(frame, M.gold()));
}

/** Gumdrop / candy button. */
export function candyButton(color: string): THREE.Mesh {
  return mesh(cached('gumdrop', () => lathe(smoothProfile([[0.001, 0.09], [0.05, 0.085], [0.075, 0.04], [0.08, 0.0], [0.001, 0.0]], 10), 20)), mat({ color, rough: 0.2, rim: 0.4 }), undefined, [Math.PI / 2, 0, 0]);
}

/** Wavy piped icing ring (wrists, ankles). */
export function icingRing(R: number, color: string, r = 0.05): THREE.Mesh {
  const g = cached(`icing${R}${r}`, () => {
    const pts: THREE.Vector3[] = []; const n = 64;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; pts.push(V(Math.sin(a) * R, Math.sin(a * 8) * 0.04, Math.cos(a) * R)); }
    return taperedTube(pts, () => r, 160, 8, false);
  });
  return mesh(g, mat({ color, rough: 0.55, rim: 0.12 }));
}

/** Icing smile arc on the face. */
export function icingSmile(color: string): THREE.Mesh {
  const g = cached('smile', () => taperedTube([V(-0.2, 0.05, 0), V(-0.1, -0.04, 0.02), V(0, -0.07, 0.03), V(0.1, -0.04, 0.02), V(0.2, 0.05, 0)], (t) => 0.03 + 0.005 * Math.sin(t * Math.PI), 24, 8));
  return mesh(g, mat({ color, rough: 0.35 }));
}

// ---------------------------------------------------------------- armor
export function pauldron(kind: 'leather' | 'gold' | 'plate' | 'ice' | 'fur', color?: string): THREE.Group {
  const dome = cached('pauldron', () => { const s = new THREE.SphereGeometry(0.26, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55); s.scale(1, 0.75, 1.05); return s; });
  const out = new THREE.Group();
  if (kind === 'leather') { out.add(mesh(dome, M.leather())); out.add(mesh(cached('prim', () => xf(new THREE.TorusGeometry(0.235, 0.035, 8, 40), { r: [Math.PI / 2, 0, 0], s: [1, 1.05, 1] })), M.gold(), [0, 0.04, 0])); out.add(mesh(cached('pstud', () => new THREE.SphereGeometry(0.045, 10, 8)), M.gold(), [0, 0.2, 0.02])); }
  if (kind === 'gold') { // epaulette with fringe
    out.add(mesh(cached('epaul', () => { const s = new THREE.SphereGeometry(0.24, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.4); s.scale(1, 0.55, 1.1); return s; }), M.gold()));
    const fr = cached('fringe', () => taperedTube([V(0, 0, 0), V(0, -0.08, 0), V(0, -0.16, 0)], () => 0.028, 6, 8));
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; out.add(mesh(fr, M.goldDark(), [Math.sin(a) * 0.21, 0.06, Math.cos(a) * 0.23])); }
  }
  if (kind === 'plate') { out.add(mesh(dome, M.steel())); out.add(mesh(cached('prim2', () => xf(new THREE.TorusGeometry(0.24, 0.035, 8, 40), { r: [Math.PI / 2, 0, 0], s: [1, 1.05, 1] })), M.gold(), [0, 0.03, 0])); }
  if (kind === 'fur') out.add(mesh(cached('furpad', () => displace(blob(0.28, 1, 0.75, 1.05, 24), 0.06, 6, 31)), mat({ color: color ?? '#5a4030', rough: 0.95, rim: 0.5 })));
  if (kind === 'ice') out.add(crystalCluster(5, 0.45, 9));
  return out;
}

export function crystal(len: number, rad: number): THREE.BufferGeometry {
  return cached(`crystal${len}${rad}`, () => {
    const g = lathe([[0.0001, 0], [rad, len * 0.18], [rad * 0.92, len * 0.78], [0.0001, len]], 6);
    return g.toNonIndexed();
  });
}

/** Cluster of ice crystals pointing up/outward. */
export function crystalCluster(n: number, size: number, seed: number): THREE.Group {
  const out = new THREE.Group(); const iceM = M.crystal();
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s % 1000) / 1000; };
  for (let i = 0; i < n; i++) {
    const L = size * (0.55 + rnd() * 0.6); const g = crystal(+L.toFixed(2), +(L * 0.22).toFixed(2));
    const m = mesh(g, iceM);
    m.rotation.set((rnd() - 0.5) * 1.1, rnd() * 6.28, (rnd() - 0.5) * 1.1);
    m.position.set((rnd() - 0.5) * size * 0.4, 0, (rnd() - 0.5) * size * 0.4);
    out.add(m);
  }
  out.traverse((o) => { o.userData.noOutline = true; });
  return out;
}

export function chainLinks(points: THREE.Vector3[], linkR = 0.07): THREE.Group {
  const curve = new THREE.CatmullRomCurve3(points); const L = curve.getLength(); const n = Math.floor(L / (linkR * 1.6));
  const link = cached('link' + linkR, () => { const t = new THREE.TorusGeometry(linkR, linkR * 0.32, 8, 16); t.scale(1, 1.5, 1); return t; });
  const m = M.darkSteel(); const out = new THREE.Group();
  for (let i = 0; i <= n; i++) {
    const t = i / n; const p = curve.getPointAt(t); const tan = curve.getTangentAt(t);
    const o = mesh(link, m, [p.x, p.y, p.z]); o.quaternion.setFromUnitVectors(V(0, 1, 0), tan); if (i % 2) o.rotateY(Math.PI / 2);
    out.add(o);
  }
  return out;
}

// ---------------------------------------------------------------- weapons (authored along +Y, guard along X, thin in Z: KayKit grip convention)
export function sword(kind: 'royal' | 'sabre' | 'candy' | 'rider'): THREE.Group {
  const out = new THREE.Group();
  if (kind === 'candy') {
    const shaft = cached('candyblade', () => taperedTube([V(0, 0.15, 0), V(0, 0.7, 0), V(0, 1.2, 0), V(0, 1.42, 0)], (t) => 0.075 * (1 - t * 0.3), 30, 16));
    out.add(mesh(shaft, candyStripeMat()));
    out.add(mesh(cached('candyguard', () => xf(new THREE.TorusGeometry(0.16, 0.045, 10, 30), { r: [Math.PI / 2, 0, 0], s: [1, 1, 0.6] })), M.gold(), [0, 0.15, 0]));
    out.add(mesh(cached('grip', () => taperedTube([V(0, -0.3, 0), V(0, 0.12, 0)], () => 0.05, 6, 12)), M.leatherDark()));
    out.add(mesh(cached('pommel', () => new THREE.SphereGeometry(0.075, 16, 12)), M.gold(), [0, -0.32, 0]));
    return out;
  }
  const len = kind === 'sabre' ? 1.35 : kind === 'rider' ? 1.2 : 1.55;
  const blade = cached('blade' + kind, () => {
    const s = new THREE.Shape(); const w = kind === 'sabre' ? 0.12 : 0.2;
    if (kind === 'sabre') { s.moveTo(-w / 2, 0); s.quadraticCurveTo(-w * 0.6, len * 0.6, -w * 0.1 - 0.12, len); s.quadraticCurveTo(w * 0.3, len * 0.7, w / 2, 0); }
    else { s.moveTo(-w / 2, 0); s.lineTo(-w / 2, len * 0.82); s.lineTo(0, len); s.lineTo(w / 2, len * 0.82); s.lineTo(w / 2, 0); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: 2, curveSegments: 12 });
    g.translate(0, 0.18, -0.006); g.computeVertexNormals(); return g;
  });
  out.add(mesh(blade, M.steel()));
  out.add(mesh(cached('fuller' + kind, () => rbox(0.03, len * 0.55, 0.05, 0.012)), mat({ color: '#9fb0c4', rough: 0.25, metal: 0.9 }), [kind === 'sabre' ? -0.02 : 0, 0.18 + len * 0.36, 0]));
  const guard = cached('guard' + kind, () => taperedTube([V(-0.3, 0.06, 0), V(-0.15, 0.15, 0), V(0, 0.17, 0), V(0.15, 0.15, 0), V(0.3, 0.06, 0)], (t) => 0.05 + 0.03 * Math.sin(t * Math.PI), 24, 12));
  out.add(mesh(guard, M.gold()));
  out.add(mesh(cached('gem', () => new THREE.OctahedronGeometry(0.075, 1)), mat({ color: '#d4142a', rough: 0.15, emissive: '#6a0010', emissiveIntensity: 0.4 }), [0, 0.16, 0.05], [0, 0, 0], [0.9, 0.9, 0.6]));
  out.add(mesh(cached('grip', () => taperedTube([V(0, -0.3, 0), V(0, 0.12, 0)], () => 0.05, 6, 12)), M.leatherDark()));
  out.add(mesh(cached('pommel', () => new THREE.SphereGeometry(0.075, 16, 12)), M.gold(), [0, -0.32, 0]));
  if (kind === 'sabre') out.add(mesh(cached('knuckle', () => taperedTube([V(0.28, 0.08, 0), V(0.25, -0.12, 0), V(0.1, -0.3, 0), V(0, -0.32, 0)], () => 0.025, 16, 8)), M.gold()));
  return out;
}

/** Heater shield, face toward +Z, centred at origin. */
export function shield(face: string, emblem: 'snowflake' | 'star' | 'none' = 'snowflake'): THREE.Group {
  const out = new THREE.Group();
  const rim = cached('shieldrim', () => extrudeShape(heaterShape(0.92, 1.08), 0.08, 0.04, 16));
  const body = cached('shieldbody', () => { const g = extrudeShape(heaterShape(0.76, 0.92), 0.08, 0.04, 16); g.translate(0, 0.01, 0.05); return g; });
  out.add(mesh(rim, M.gold()), mesh(body, mat({ color: face, rough: 0.45, rim: 0.35 })));
  if (emblem === 'snowflake') out.add(mesh(cached('flakeemb', () => { const g = merge(snowflakeShape(0.26, 0.055).map((s) => extrudeShape(s, 0.02, 0.012))); return g; }), M.candyWhite(), [0, 0.04, 0.12]));
  if (emblem === 'star') out.add(mesh(cached('staremb', () => extrudeShape(starShape(0.26, 0.11, 5), 0.02, 0.015)), M.gold(), [0, 0.04, 0.12]));
  // studs
  const stud = cached('stud', () => new THREE.SphereGeometry(0.035, 10, 8));
  for (const [x, y] of [[-0.38, 0.42], [0.38, 0.42], [0, 0.5], [-0.33, -0.05], [0.33, -0.05], [0, -0.48]] as const) out.add(mesh(stud, M.goldDark(), [x, y, 0.07]));
  return out;
}

export function starShape(R: number, r: number, n: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2; const rr = i % 2 ? r : R; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; i ? s.lineTo(x, y) : s.moveTo(x, y); }
  return s;
}

let stripeTex: THREE.Texture | null = null;
export function candyStripeMat(): THREE.MeshStandardMaterial {
  if (!stripeTex) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d')!;
    x.fillStyle = '#fff6f0'; x.fillRect(0, 0, 64, 256); x.fillStyle = '#d8182a';
    for (let i = -4; i < 12; i++) { x.beginPath(); x.moveTo(0, i * 32); x.lineTo(64, i * 32 + 30); x.lineTo(64, i * 32 + 50); x.lineTo(0, i * 32 + 20); x.fill(); }
    stripeTex = new THREE.CanvasTexture(c); stripeTex.colorSpace = THREE.SRGBColorSpace; stripeTex.wrapS = stripeTex.wrapT = THREE.RepeatWrapping; stripeTex.repeat.set(1, 2);
  }
  return mat({ color: '#ffffff', rough: 0.25, rim: 0.3, map: stripeTex });
}

/** taperedTube with UVs (u around, v along) so stripe textures wrap. */
export function uvTube(points: THREE.Vector3[], radius: (t: number) => number, tub = 48, rad = 14): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, tub, 1, rad, false);
  // rescale radius per ring
  const p = g.attributes.position; const P = new THREE.Vector3();
  for (let i = 0; i <= tub; i++) { const t = i / tub; curve.getPointAt(t, P); const r = radius(t);
    for (let j = 0; j <= rad; j++) { const k = i * (rad + 1) + j; const x = p.getX(k) - P.x, y = p.getY(k) - P.y, z = p.getZ(k) - P.z; p.setXYZ(k, P.x + x * r, P.y + y * r, P.z + z * r); } }
  g.computeVertexNormals();
  return g;
}

/** Candy-cane bow: curved limbs (striped), grip, string. Authored vertical along Y, string toward -Z. */
export function candyBow(): THREE.Group {
  const limb = cached('bowlimb', () => uvTube([V(0, 0, 0), V(0, 0.3, 0.14), V(0, 0.6, 0.16), V(0, 0.84, 0.02), V(0, 0.95, -0.12)], (t) => 0.085 * (1 - t * 0.35), 40, 12));
  const sm = candyStripeMat();
  const out = group(mesh(limb, sm), mesh(limb, sm, [0, 0, 0], [0, 0, 0], [1, -1, 1]));
  out.add(mesh(cached('bowgrip', () => taperedTube([V(0, -0.14, 0.02), V(0, 0.14, 0.02)], () => 0.07, 6, 12)), M.leather()));
  // curled candy tips
  const curl = cached('bowcurl', () => taperedTube([V(0, 0, 0), V(0, 0.08, -0.06), V(0, 0.06, -0.14), V(0, -0.01, -0.12)], () => 0.035, 12, 10));
  out.add(mesh(curl, M.candyRed(), [0, 0.88, -0.1]), mesh(curl, M.candyRed(), [0, -0.88, -0.1], [0, 0, 0], [1, -1, 1]));
  const str = cached('bowstring', () => taperedTube([V(0, 0.89, -0.13), V(0, 0, -0.13), V(0, -0.89, -0.13)], () => 0.008, 4, 5));
  out.add(mesh(str, mat({ color: '#f4efe6', rough: 0.6 })));
  return out;
}

export function arrow(): THREE.Group {
  const shaft = cached('arrowshaft', () => taperedTube([V(0, 0, 0), V(0, 0.75, 0)], () => 0.018, 4, 6));
  const tip = cached('arrowtip', () => lathe([[0.0001, 0.17], [0.05, 0.02], [0.02, 0], [0.0001, 0]], 4));
  const fl = cached('fletch', () => extrudeShape((() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.06, 0.03); s.lineTo(0.06, 0.16); s.lineTo(0, 0.2); return s; })(), 0.004, 0.003));
  const out = group(mesh(shaft, M.candyWhite()), mesh(tip, M.candyRed(), [0, 0.74, 0]));
  for (let i = 0; i < 3; i++) out.add(mesh(fl, i ? M.candyWhite() : M.candyRed(), [0, 0.02, 0], [0, (i * Math.PI * 2) / 3, 0]));
  return out;
}

export function staff(kind: 'snowflake' | 'star'): THREE.Group {
  const shaft = cached('staffshaft2', () => taperedTube([V(0, -0.55, 0), V(0.015, 0.1, 0), V(-0.01, 0.7, 0), V(0, 1.15, 0)], (t) => 0.058 + 0.008 * Math.sin(t * 20), 32, 12));
  const out = group(mesh(shaft, kind === 'snowflake' ? M.wood() : candyStripeMat()));
  out.add(mesh(cached('staffcollar', () => lathe(smoothProfile([[0.06, 0], [0.11, 0.04], [0.12, 0.1], [0.07, 0.16]], 10), 20)), M.gold(), [0, 1.1, 0]));
  out.add(mesh(cached('stafffoot', () => lathe(smoothProfile([[0.0001, -0.08], [0.06, -0.06], [0.07, 0.04], [0.05, 0.08]], 8), 16)), M.gold(), [0, -0.58, 0]));
  if (kind === 'snowflake') {
    // one closed mesh: six tapered arms with barbs (all capped tubes), merged
    const flake = cached('staffflake2', () => {
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2; const d = V(Math.sin(a), Math.cos(a), 0);
        parts.push(taperedTube([V(0, 0, 0), d.clone().multiplyScalar(0.2), d.clone().multiplyScalar(0.36)], (t) => 0.045 * (1 - t * 0.55), 10, 8));
        for (const k of [0.16, 0.26]) for (const sd of [-1, 1]) {
          const b = d.clone().applyAxisAngle(V(0, 0, 1), sd * 0.8); const p0 = d.clone().multiplyScalar(k);
          parts.push(taperedTube([p0, p0.clone().addScaledVector(b, 0.09)], (t) => 0.026 * (1 - t * 0.5), 4, 6));
        }
      }
      return merge(parts);
    });
    out.add(mesh(flake, mat({ color: '#e6faff', rough: 0.15, emissive: '#8fe3ff', emissiveIntensity: 1.6, rim: 0.3 }), [0, 1.52, 0]));
    out.add(mesh(cached('orb2', () => new THREE.IcosahedronGeometry(0.13, 3)), M.gold(), [0, 1.52, 0]));
    out.add(mesh(cached('orbgem', () => new THREE.IcosahedronGeometry(0.08, 2)), M.glowBlue(), [0, 1.52, 0.09]));
  } else {
    out.add(mesh(cached('wandstar', () => extrudeShape(starShape(0.26, 0.11, 5), 0.06, 0.03)), mat({ color: '#ffd34d', rough: 0.2, metal: 0.6, emissive: '#ffb300', emissiveIntensity: 0.8 }), [0, 1.48, 0]));
  }
  return out;
}

/** Coal shovel (Grump). Blade authored along +Y. */
export function coalShovel(): THREE.Group {
  const out = group(mesh(cached('shovhaft', () => taperedTube([V(0, -0.35, 0), V(0, 0.75, 0)], () => 0.04, 6, 10)), M.wood()));
  out.add(mesh(cached('shovgrip', () => xf(new THREE.TorusGeometry(0.09, 0.03, 8, 20), {})), M.darkSteel(), [0, -0.42, 0]));
  out.add(mesh(cached('shovblade', () => { const g = rbox(0.34, 0.4, 0.05, 0.02, 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, p.getZ(i) + x * x * 1.2); } g.computeVertexNormals(); return g; }), mat({ color: '#5a5f66', rough: 0.45, metal: 0.8 }), [0, 0.95, 0.02]));
  const lump = cached('coal-lump', () => displace(new THREE.IcosahedronGeometry(0.11, 0), 0.02, 6, 233).toNonIndexed());
  out.add(mesh(lump, mat({ color: '#1d1d24', rough: 0.35, metal: 0.3, flat: true }), [0.04, 0.95, 0.09], [1, 2, 0], 0.9));
  return out;
}
export function coalLump(s = 1): THREE.Mesh { return mesh(cached('coal-lump', () => displace(new THREE.IcosahedronGeometry(0.11, 0), 0.02, 6, 233).toNonIndexed()), mat({ color: '#1d1d24', rough: 0.35, metal: 0.3, flat: true }), undefined, undefined, s * 1.6); }

export function greatAxe(rusty = true): THREE.Group {
  const out = new THREE.Group(); const iron = rusty ? M.rustIron() : M.darkSteel(); const edgeM = rusty ? mat({ color: '#a7a29a', rough: 0.4, metal: 0.9 }) : M.steel();
  out.add(mesh(cached('axehaft', () => taperedTube([V(0, -0.45, 0), V(0, 0.4, 0), V(0, 1.35, 0)], (t) => 0.06 - t * 0.008, 10, 12)), M.wood()));
  for (const y of [-0.2, 0.05]) out.add(mesh(cached('wrap', () => xf(new THREE.TorusGeometry(0.065, 0.02, 8, 20), { r: [Math.PI / 2, 0, 0] })), M.leatherDark(), [0, y, 0]));
  const headShape = new THREE.Shape(); // double-bit crescent
  headShape.moveTo(0.05, -0.18); headShape.quadraticCurveTo(0.35, -0.35, 0.62, -0.42); headShape.quadraticCurveTo(0.52, 0, 0.62, 0.42); headShape.quadraticCurveTo(0.35, 0.35, 0.05, 0.18); headShape.lineTo(0.05, -0.18);
  const head = cached('axehead', () => extrudeShape(headShape, 0.05, 0.035, 16));
  out.add(mesh(head, iron, [0, 1.08, 0]), mesh(head, iron, [0, 1.08, 0], [0, Math.PI, 0]));
  out.add(mesh(cached('axeedge', () => taperedTube([V(0.6, -0.4, 0), V(0.53, 0, 0), V(0.6, 0.4, 0)], () => 0.03, 16, 6)), M.steel(), [0, 1.08, 0]));
  out.add(mesh(cached('axecore', () => rbox(0.2, 0.42, 0.16, 0.05)), iron, [0, 1.08, 0]));
  out.add(mesh(cached('axespike', () => lathe([[0.0001, 0.3], [0.06, 0.0], [0.0001, 0]], 8)), iron, [0, 1.28, 0]));
  return out;
}

export function maul(): THREE.Group {
  const out = new THREE.Group();
  out.add(mesh(cached('axehaft', () => taperedTube([V(0, -0.45, 0), V(0, 0.4, 0), V(0, 1.35, 0)], (t) => 0.06 - t * 0.008, 10, 12)), candyStripeMat()));
  const head = cached('maulhead', () => lathe(smoothProfile([[0.0001, -0.32], [0.22, -0.3], [0.26, -0.22], [0.26, 0.22], [0.22, 0.3], [0.0001, 0.32]], 16), 32));
  const h = mesh(head, mat({ color: '#f6f1ea', rough: 0.25 }), [0, 1.2, 0], [0, 0, Math.PI / 2]);
  out.add(h);
  for (const x of [-0.2, 0, 0.2]) out.add(mesh(cached('maulband', () => xf(new THREE.TorusGeometry(0.262, 0.03, 8, 32), {})), M.candyRed(), [x, 1.2, 0], [0, Math.PI / 2, 0]));
  return out;
}

export function dagger(icicle = true): THREE.Group {
  const out = new THREE.Group();
  const blade = cached('icicle', () => { const g = lathe([[0.0001, 0.75], [0.03, 0.6], [0.075, 0.2], [0.085, 0.08], [0.06, 0.0]], 7); return g.toNonIndexed(); });
  out.add(mesh(blade, icicle ? mat({ color: '#bfeaff', rough: 0.08, emissive: '#3d9ee8', emissiveIntensity: 0.4, rim: 0.9, flat: true }) : M.steel(), [0, 0.12, 0]));
  out.add(mesh(cached('dguard', () => taperedTube([V(-0.16, 0.1, 0), V(0, 0.13, 0), V(0.16, 0.1, 0)], () => 0.035, 10, 8)), M.darkSteel()));
  out.add(mesh(cached('dgrip', () => taperedTube([V(0, -0.2, 0), V(0, 0.1, 0)], () => 0.042, 4, 10)), M.leatherDark()));
  out.add(mesh(cached('dpommel', () => new THREE.SphereGeometry(0.055, 12, 8)), M.darkSteel(), [0, -0.22, 0]));
  return out;
}

export function lance(): THREE.Group {
  const out = new THREE.Group();
  const cone = cached('lancecone', () => uvTube([V(0, 0.0, 0), V(0, 0.6, 0), V(0, 1.3, 0), V(0, 1.95, 0)], (t) => 0.15 * (1 - t) + 0.012, 40, 16));
  out.add(mesh(cone, candyStripeMat(), [0, 0.3, 0]));
  out.add(mesh(cached('vamplate', () => lathe(smoothProfile([[0.06, -0.05], [0.28, 0.12], [0.26, 0.2], [0.07, 0.22]], 12), 32)), M.gold(), [0, 0.12, 0]));
  out.add(mesh(cached('lgrip', () => taperedTube([V(0, -0.55, 0), V(0, 0.15, 0)], () => 0.05, 4, 10)), M.leatherDark()));
  out.add(mesh(cached('lpommel', () => new THREE.SphereGeometry(0.07, 14, 10)), M.gold(), [0, -0.57, 0]));
  return out;
}

export function snowball(r = 0.14): THREE.Mesh {
  return mesh(cached('snowball' + r, () => displace(new THREE.IcosahedronGeometry(r, 3), r * 0.08, 10, 3)), M.snow());
}

/** Mitten (for winter wrap). */
export function mitten(color: string): THREE.Group {
  const g = cached('mitten', () => displace(blob(0.16, 1, 1.15, 0.9, 20), 0.01, 10, 12));
  const t = cached('thumb', () => blob(0.07, 1, 1.4, 1, 14));
  return group(mesh(g, mat({ color, rough: 0.9, rim: 0.4 })), mesh(t, mat({ color, rough: 0.9 }), [0.12, 0.04, 0.05], [0, 0, -0.5]), mesh(cached('mitcuff', () => furRing(0.13, 0.05, 41)), M.fur(), [0, -0.15, 0]));
}

export function bell(): THREE.Mesh {
  return mesh(cached('bell', () => lathe(smoothProfile([[0.0001, 0.17], [0.05, 0.16], [0.08, 0.1], [0.1, 0.0], [0.12, -0.03], [0.1, -0.035], [0.0001, -0.02]], 14), 24)), M.gold());
}

/** Gingerbread cookie head: smooth baked dome with darker baked rim, icing eyes, smile and cheeks. */
export function gingerHead(icing: string): THREE.Group {
  const g = cached('gingerhead', () => {
    const s = new THREE.SphereGeometry(0.5, 48, 36); s.scale(1.0, 0.95, 0.82);
    const d = displace(s, 0.006, 14, 201, 2);
    const p = d.attributes.position, n = d.attributes.normal; const col = new Float32Array(p.count * 3); const c = new THREE.Color();
    const light = new THREE.Color('#c97a3a'), dark = new THREE.Color('#8a4a1e');
    for (let i = 0; i < p.count; i++) { const f = Math.max(0, n.getZ(i)); c.copy(dark).lerp(light, Math.pow(f, 0.6) * 0.9 + 0.1 * (fbm(p.getX(i) * 20, p.getY(i) * 20, p.getZ(i) * 20, 3, 2) + 0.5)); col.set([c.r, c.g, c.b], i * 3); }
    d.setAttribute('color', new THREE.BufferAttribute(col, 3)); return d;
  });
  const out = group(mesh(g, mat({ color: '#ffffff', vertexColors: true, rough: 0.7, rim: 0.4 }), [0, 0.45, 0]));
  const white = mat({ color: icing, rough: 0.5, rim: 0.15 });
  const eyeW = cached('ginger-eyew', () => blob(0.1, 1, 1.15, 0.35, 20));
  const pupil = cached('ginger-pupil', () => blob(0.06, 1, 1.1, 0.45, 16));
  for (const x of [-0.17, 0.17]) {
    out.add(mesh(eyeW, white, [x, 0.55, 0.37], [-0.1, x * 1.4, 0]));
    out.add(mesh(pupil, mat({ color: '#15100d', rough: 0.15, rim: 0.2 }), [x * 1.05, 0.54, 0.41], [-0.1, x * 1.4, 0]));
    out.add(mesh(cached('glint', () => new THREE.SphereGeometry(0.016, 8, 6)), M.white(), [x * 1.05 + 0.02, 0.57, 0.435]));
    out.add(mesh(cached('ginger-brow', () => taperedTube([V(-0.07, 0, 0), V(0, 0.025, 0.01), V(0.07, 0, 0)], () => 0.018, 8, 6)), white, [x, 0.7, 0.34], [-0.3, x * 1.2, 0]));
  }
  const smile = icingSmile(icing); smile.position.set(0, 0.31, 0.39); smile.scale.set(1.05, 1.3, 1); smile.rotation.x = -0.35; out.add(smile);
  const ck = cached('ginger-cheek', () => blob(0.06, 1, 1, 0.4, 14));
  for (const x of [-0.29, 0.29]) out.add(mesh(ck, mat({ color: '#ff6f7d', rough: 0.4 }), [x, 0.38, 0.32], [0, x * 1.9, 0]));
  return out;
}

/** Spiky fur tufts on top of a head. */
export function furTufts(color: string, n = 5, seed = 1): THREE.Group {
  const out = new THREE.Group(); const m = mat({ color, rough: 0.95, rim: 0.55 });
  const tuft = cached('tuft', () => { const g = taperedTube([V(0, 0, 0), V(0.02, 0.12, 0.01), V(0.08, 0.24, -0.04), V(0.16, 0.3, -0.1)], (t) => 0.1 * (1 - t * 0.9), 14, 10); return g; });
  for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 2.2; const o = mesh(tuft, m, [Math.sin(a) * 0.3, 0, Math.cos(a) * 0.1 - 0.05], [0.0, a * 0.6 + Math.PI / 2 * (seed % 2), -a * 0.5]); o.scale.setScalar(0.8 + ((i * 37 + seed) % 5) * 0.08); out.add(o); }
  return out;
}

/** Pointy furry gremlin ears. */
export function gremlinEars(skin: string, fur: string): THREE.Group {
  const ear = cached('gremear', () => { const t = taperedTube([V(0, 0, 0), V(0.18, 0.08, -0.04), V(0.36, 0.2, -0.1), V(0.5, 0.24, -0.16)], (u) => 0.14 * Math.pow(1 - u, 0.8) + 0.01, 18, 12); t.scale(1, 1, 0.45); return t; });
  const m = mat({ color: skin, rough: 0.7 }); const inner = mat({ color: '#c27a8e', rough: 0.7 }); const fm = mat({ color: fur, rough: 0.95, rim: 0.5 });
  const mk = (s: number) => { const g = group(mesh(ear, m), mesh(ear, inner, [0.03, 0.0, 0.04], [0, 0, 0], [0.7, 0.7, 0.5]), mesh(cached('eartuft', () => displace(blob(0.07, 1.4, 0.8, 0.8, 12), 0.02, 14, 211)), fm, [0.48, 0.25, -0.16])); g.position.set(s * 0.52, 0.4, -0.04); g.rotation.set(0, s > 0 ? -0.2 : 0.2, s > 0 ? 0.1 : -0.1); if (s < 0) g.scale.x = -1; return g; };
  return group(mk(1), mk(-1));
}

// ================================================================ FACE SYSTEM
export type BrowStyle = 'determined' | 'jolly' | 'wide' | 'scowl' | 'none';
export type MouthStyle = 'smirk' | 'smile' | 'grin' | 'frown' | 'open' | 'none';
export interface FaceOpts {
  x?: number; y?: number; z?: number; r?: number;
  iris: string; irisGlow?: boolean; pupil?: boolean;
  brow: BrowStyle; browColor: string; browThick?: number; unibrow?: boolean;
  mouth: MouthStyle; mouthY?: number; mouthColor?: string; mouthW?: number;
  cheeks?: string | null; lid?: string | null; lidAmount?: number;
}
/** Large expressive sculpted eyes (sclera, iris, pupil, catch-light), expression brows, mouth, blush.
 *  Authored in KayKit head-bone space; covers the small painted KayKit eyes. */
export function face(o: FaceOpts): THREE.Group {
  const x = o.x ?? 0.2, y = o.y ?? 0.42, z = o.z ?? 0.5, r = o.r ?? 0.115;
  const out = new THREE.Group(); out.userData.face = true;
  const sclera = cached('f-sclera', () => blob(1, 1, 1.12, 0.42, 24));
  const irisG = cached('f-iris', () => blob(1, 1, 1.08, 0.3, 20));
  const pupG = cached('f-pupil', () => blob(1, 1, 1.05, 0.3, 16));
  const glintG = cached('f-glint', () => new THREE.SphereGeometry(1, 10, 8));
  const white = mat({ color: '#fbfbf8', rough: 0.25, rim: 0.05, clearcoat: 0.6 });
  const irisM = o.irisGlow ? mat({ color: o.iris, emissive: o.iris, emissiveIntensity: 2.2, rough: 0.3, rim: 0 }) : mat({ color: o.iris, rough: 0.2, rim: 0.05, clearcoat: 0.8 });
  const pupM = mat({ color: '#0c0a0c', rough: 0.15, rim: 0 });
  const glintM = mat({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.6, rough: 0.2, rim: 0 });
  for (const s of [1, -1]) {
    const e = new THREE.Group(); e.position.set(s * x, y, z); e.rotation.y = s * 0.28;
    e.add(mesh(sclera, white, [0, 0, 0], [0, 0, 0], r));
    if (!o.irisGlow || o.pupil !== false) e.add(mesh(irisG, irisM, [-s * r * 0.08, -r * 0.05, r * 0.3], [0, 0, 0], r * 0.66));
    if (!o.irisGlow) e.add(mesh(pupG, pupM, [-s * r * 0.08, -r * 0.05, r * 0.38], [0, 0, 0], r * 0.34));
    e.add(mesh(glintG, glintM, [s * r * 0.18 - s * r * 0.08, r * 0.28, r * 0.44], [0, 0, 0], r * 0.13));
    if (o.lid) e.add(mesh(cached('f-lid', () => { const g = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42); g.scale(1.12, 1.15, 0.5); return g; }), mat({ color: o.lid, rough: 0.7 }), [0, r * (0.35 - (o.lidAmount ?? 0.4) * 0.6), 0.01], [0.35 + (o.lidAmount ?? 0.4), 0, s * 0.32], r * 1.06));
    out.add(e);
  }
  // brows
  const bt = o.browThick ?? 0.032;
  const browPts: Record<Exclude<BrowStyle, 'none'>, [THREE.Vector3[], number]> = {
    determined: [[V(-0.12, -0.03, 0), V(0, 0.015, 0.015), V(0.12, 0.03, 0)], 0.16],
    jolly: [[V(-0.12, -0.02, 0), V(0, 0.05, 0.015), V(0.12, 0.0, 0)], 0.19],
    wide: [[V(-0.11, -0.02, 0), V(0, 0.07, 0.015), V(0.12, 0.02, 0)], 0.25],
    scowl: [[V(-0.13, -0.07, 0), V(0, -0.005, 0.02), V(0.13, 0.04, 0)], 0.12],
  };
  if (o.brow !== 'none') {
    const [pts, dy] = browPts[o.brow];
    const bg = cached('f-brow' + o.brow + bt, () => taperedTube(pts, (t) => bt * (1.15 - t * 0.45), 14, 8));
    const bm = mat({ color: o.browColor, rough: 0.8, rim: 0.2 });
    // brow inner end is the -x end in local space; mirror for left
    if (o.unibrow) out.add(mesh(cached('f-uni' + bt, () => taperedTube([V(-0.32, 0.03, -0.02), V(-0.14, -0.04, 0.02), V(0, -0.06, 0.03), V(0.14, -0.04, 0.02), V(0.32, 0.03, -0.02)], (t) => bt * (1.1 + 0.35 * Math.sin(t * Math.PI)), 24, 8)), bm, [0, y + 0.15, z + 0.03]));
    else for (const s of [1, -1]) { const b = mesh(bg, bm, [s * (x + 0.005), y + dy, z + 0.02], [0, s * 0.25, 0]); b.scale.x = s; out.add(b); }
  }
  // mouth
  if (o.mouth !== 'none') {
    const w = o.mouthW ?? 0.15; const my = o.mouthY ?? 0.2;
    const shapes: Record<Exclude<MouthStyle, 'none'>, THREE.Vector3[]> = {
      smirk: [V(-w, 0.0, 0), V(-w * 0.3, -0.035, 0.02), V(w * 0.4, -0.02, 0.02), V(w * 1.05, 0.045, 0)],
      smile: [V(-w, 0.035, 0), V(-w * 0.45, -0.035, 0.02), V(w * 0.45, -0.035, 0.02), V(w, 0.035, 0)],
      grin: [V(-w * 1.2, 0.05, 0), V(-w * 0.5, -0.05, 0.02), V(w * 0.5, -0.05, 0.02), V(w * 1.2, 0.05, 0)],
      frown: [V(-w, -0.03, 0), V(-w * 0.4, 0.025, 0.02), V(w * 0.4, 0.025, 0.02), V(w, -0.03, 0)],
      open: [V(-w, 0.02, 0), V(-w * 0.4, -0.03, 0.02), V(w * 0.4, -0.03, 0.02), V(w, 0.02, 0)],
    };
    const mg = cached('f-mouth' + o.mouth + w, () => taperedTube(shapes[o.mouth as Exclude<MouthStyle, 'none'>], (t) => 0.018 + 0.008 * Math.sin(t * Math.PI), 18, 8));
    out.add(mesh(mg, mat({ color: o.mouthColor ?? '#5a2018', rough: 0.6, rim: 0 }), [0, my, z + 0.035]));
    if (o.mouth === 'open' || o.mouth === 'grin') out.add(mesh(cached('f-mouthin' + w, () => blob(1, 1.6, 0.6, 0.3, 16)), mat({ color: '#4a1414', rough: 0.8 }), [0, my - 0.03, z + 0.02], [0, 0, 0], w * 0.55));
  }
  if (o.cheeks) { const ck = cached('f-cheek', () => blob(1, 1, 0.8, 0.3, 14)); const cm = mat({ color: o.cheeks, rough: 0.8, rim: 0, transparent: true, opacity: 0.8 }); for (const s of [1, -1]) out.add(mesh(ck, cm, [s * (x + 0.1), y - 0.13, z - 0.01], [0, s * 0.45, 0], 0.075)); }
  out.traverse((c) => { c.userData.noOutline = true; });
  return out;
}

/** Shaggy layered fur: many drooping cones over an ellipsoid, dark roots → light tips (vertex colours). */
export function shag(rx: number, ry: number, rz: number, count: number, root: string, tip: string, len = 0.16, seed = 1, droop = 0.6, cover = 0.25): THREE.Mesh {
  const g = cached(`shag${rx}${ry}${rz}${count}${root}${tip}${len}${seed}${droop}${cover}`, () => {
    const geos: THREE.BufferGeometry[] = []; let s = seed * 9973 + 17;
    const rnd = () => { s = (s * 16807) % 2147483647; return (s % 10000) / 10000; };
    const cR = new THREE.Color(root), cT = new THREE.Color(tip);
    for (let i = 0; i < count; i++) {
      const u = rnd(), v = cover + rnd() * (1 - cover); // v: 0 bottom..1 top coverage
      const th = u * Math.PI * 2, ph = Math.acos(1 - 2 * v) ; // polar from top
      const n = V(Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th));
      const p = V(n.x * rx, n.y * ry, n.z * rz);
      const L = len * (0.7 + rnd() * 0.6);
      const c = new THREE.ConeGeometry(L * 0.32, L, 5, 1); c.translate(0, L / 2, 0);
      const dir = n.clone().lerp(V(0, -1, 0), droop * (0.6 + rnd() * 0.4)).normalize();
      c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir)); c.translate(p.x, p.y, p.z);
      const pos = c.attributes.position; const col = new Float32Array(pos.count * 3); const cc = new THREE.Color();
      for (let k = 0; k < pos.count; k++) { const d = V(pos.getX(k) - p.x, pos.getY(k) - p.y, pos.getZ(k) - p.z).dot(dir) / L; cc.copy(cR).lerp(cT, THREE.MathUtils.clamp(d, 0, 1)); col.set([cc.r, cc.g, cc.b], k * 3); }
      c.setAttribute('color', new THREE.BufferAttribute(col, 3)); c.deleteAttribute('uv');
      geos.push(c.toNonIndexed());
    }
    const body = new THREE.SphereGeometry(1, 20, 14); body.scale(rx * 0.98, ry * 0.98, rz * 0.98); body.deleteAttribute('uv');
    const bc = new Float32Array(body.attributes.position.count * 3); const r0 = new THREE.Color(root); for (let k = 0; k < bc.length; k += 3) bc.set([r0.r, r0.g, r0.b], k);
    body.setAttribute('color', new THREE.BufferAttribute(bc, 3)); geos.push(body.toNonIndexed());
    return merge2(geos);
  });
  const sm = mesh(g, mat({ color: '#ffffff', vertexColors: true, rough: 1, rim: 0.55, sheen: 0.6, sheenColor: tip })); sm.userData.noOutline = true; return sm;
}
function merge2(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // keep colour attribute (merge() strips non position/normal attributes)
  for (const g of geos) if (!g.attributes.normal) g.computeVertexNormals();
  return mergeGeometries(geos, false)!;
}

/** Big curled handlebar moustache. */
export function handlebar(color: string, w = 1): THREE.Mesh {
  const g = cached('handlebar' + w, () => {
    const half = (k: number) => taperedTube([V(0, 0, 0.02), V(0.12 * k * w, -0.03, 0.02), V(0.26 * k * w, -0.02, -0.01), V(0.34 * k * w, 0.06, -0.03), V(0.3 * k * w, 0.12, -0.03), V(0.24 * k * w, 0.09, -0.02)], (t) => 0.07 * (1 - t * 0.75) + 0.01, 28, 12);
    return merge([half(1), half(-1)]);
  });
  return mesh(g, mat({ color, rough: 0.9, rim: 0.5, sheen: 0.8 }));
}

/** Small gold circlet crown (sits on a hat band). */
export function circlet(R: number): THREE.Group { const c = crown(R, { points: 5, height: 0.2 }); return c; }

/** Flight cap with ear flaps + goggles (Reindeer Rider). */
export function flightCap(): THREE.Group {
  const tan = mat({ color: '#b98a55', rough: 0.85, rim: 0.4 }); const dark = mat({ color: '#6b4a2a', rough: 0.8 });
  const out = group(mesh(cached('fcap', () => { const g = new THREE.SphereGeometry(0.6, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55); g.scale(1, 0.85, 1.02); return g; }), tan));
  out.add(mesh(cached('fcapseam', () => xf(new THREE.TorusGeometry(0.6, 0.035, 8, 48, Math.PI), { r: [0, Math.PI / 2, 0] })), dark, [0, 0, 0], [0, 0, Math.PI / 2], [1, 0.85, 1.02]));
  for (const s of [1, -1]) out.add(mesh(cached('fflap', () => { const g = blob(0.2, 0.5, 1.3, 0.9, 18); return g; }), tan, [s * 0.56, -0.22, 0.02], [0, 0, s * 0.15]));
  out.add(mesh(cached('fband', () => xf(new THREE.TorusGeometry(0.6, 0.045, 8, 48), { r: [Math.PI / 2, 0, 0] })), dark, [0, 0.12, 0], [0.05, 0, 0]));
  const rimG = cached('goggle', () => new THREE.TorusGeometry(0.11, 0.035, 10, 24)); const glass = mat({ color: '#9fe0ff', rough: 0.05, metal: 0.3, emissive: '#2a6080', emissiveIntensity: 0.3, clearcoat: 1 });
  for (const s of [1, -1]) { out.add(mesh(rimG, M.brass(), [s * 0.15, 0.2, 0.55], [-0.35, s * 0.2, 0])); out.add(mesh(cached('goggleglass', () => blob(0.1, 1, 1, 0.35, 16)), glass, [s * 0.15, 0.2, 0.56], [-0.35, s * 0.2, 0])); }
  return out;
}

/** Patched floppy nightcap (The Grump). */
export function nightcap(color: string): THREE.Group {
  const g = cached('nightcap', () => taperedTube([V(0, -0.02, 0), V(0, 0.3, -0.05), V(0.08, 0.55, -0.22), V(0.35, 0.55, -0.42), V(0.55, 0.25, -0.5), V(0.58, 0.0, -0.4)], (t) => 0.64 * (1 - Math.pow(t, 0.75)) * (1 - t * 0.1) + 0.035, 40, 26));
  const capM = mat({ color, rough: 0.95, rim: 0.4 });
  const out = group(mesh(g, capM));
  out.add(mesh(cached('nightbrim', () => furRing(0.62, 0.07, 221)), mat({ color: shadeHex(color, -0.08), rough: 1 }), [0, 0.02, 0]));
  const patch = cached('patch', () => rbox(0.18, 0.15, 0.03, 0.02, 2));
  out.add(mesh(patch, mat({ color: '#6d6b5e', rough: 1 }), [0.32, 0.32, 0.4], [-0.3, 0.6, 0.2]), mesh(patch, mat({ color: '#4f5b6b', rough: 1 }), [-0.28, 0.4, -0.38], [0.4, 2.6, -0.3], 0.8));
  out.add(mesh(cached('pom', () => displace(new THREE.IcosahedronGeometry(0.17, 4), 0.03, 9, 7)), mat({ color: '#9a9aa0', rough: 1, sheen: 0.5 }), [0.58, -0.04, -0.4]));
  return out;
}

/** Burlap coal sack with lumps of coal poking out. */
export function coalSack(): THREE.Group {
  const sack = mesh(cached('sack', () => { const g = displace(blob(0.42, 1, 1.15, 0.8, 28), 0.04, 5, 231); return g; }), mat({ color: '#8a7350', rough: 1, rim: 0.4 }));
  const out = group(sack);
  out.add(mesh(cached('sackneck', () => taperedTube([V(0, 0.42, 0), V(0, 0.52, 0.02), V(0, 0.6, 0)], (t) => 0.2 - t * 0.05, 6, 16)), mat({ color: '#7a6444', rough: 1 })));
  out.add(mesh(cached('sacktie', () => xf(new THREE.TorusGeometry(0.17, 0.03, 8, 24), { r: [Math.PI / 2, 0, 0] })), M.red(), [0, 0.5, 0.01]));
  const lump = cached('coal-lump', () => displace(new THREE.IcosahedronGeometry(0.11, 0), 0.02, 6, 233).toNonIndexed());
  const coalM = mat({ color: '#1d1d24', rough: 0.35, metal: 0.3, flat: true });
  for (const [x, y, z, s] of [[0.0, 0.66, 0, 1.1], [0.1, 0.62, 0.06, 0.8], [-0.1, 0.63, -0.04, 0.9], [0.04, 0.72, -0.06, 0.7]] as const) out.add(mesh(lump, coalM, [x, y, z], [x * 9, y * 7, z * 5], s));
  return out;
}

/** Candle-snuffer: long handle with a brass bell cup (Grump's weapon). */
export function snuffer(): THREE.Group {
  const out = group(mesh(cached('snufhandle', () => taperedTube([V(0, -0.3, 0), V(0, 0.4, 0), V(0, 0.85, 0.04)], () => 0.035, 10, 8)), M.darkSteel()));
  out.add(mesh(cached('snufcup', () => lathe(smoothProfile([[0.0001, 0.2], [0.05, 0.19], [0.11, 0.08], [0.14, -0.02], [0.13, -0.04], [0.0001, 0.0]], 12), 20)), M.brass(), [0, 0.98, 0.1], [Math.PI * 0.6, 0, 0]));
  out.add(mesh(cached('snufring', () => new THREE.TorusGeometry(0.07, 0.02, 8, 16)), M.brass(), [0, -0.33, 0]));
  return out;
}

/** Birch switch bundle tied with red ribbon (Krampus alt). */
export function rustyAxe(): THREE.Group { return greatAxe(true); }

/** Long curling ram horns that sweep out to the sides and curl forward — readable from the front. */
export function ramHorns(): THREE.Group {
  const g = cached('ramhorn', () => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40; const a = t * Math.PI * 1.55; const R = 0.42 * (1 - t * 0.45);
      pts.push(V(0.2 + t * 0.32 + Math.sin(a) * 0.04, Math.sin(a) * R * 0.95, -Math.cos(a) * R * 0.8 + R * 0.8 - 0.05 + t * 0.12)); }
    const geo = taperedTube(pts, (t) => 0.17 * (1 - t * 0.8) * (1 + 0.07 * Math.sin(t * 60)), 90, 14);
    const p = geo.attributes.position; const col = new Float32Array(p.count * 3); const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const t = i / p.count; c.set('#7a6650').lerp(new THREE.Color('#f1e6cc'), Math.pow(t, 1.2) * 0.9); col.set([c.r, c.g, c.b], i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  });
  const m = mat({ color: '#ffffff', rough: 0.45, vertexColors: true, clearcoat: 0.4 });
  const l = mesh(g, m, [0.12, 0, 0], [0, 0, -0.15]); const r = mesh(g, m, [-0.12, 0, 0], [0, 0, 0.15]); r.scale.x = -1;
  return group(l, r);
}
