// Deterministic math for the simulation. JS engines may implement Math.sin/cos/atan2/asin/hypot
// differently (V8 vs Safari's JavaScriptCore), which would make an online match drift apart on
// two devices. These use only + - * / and Math.sqrt/floor/abs, which IEEE-754 defines exactly,
// so every browser and the server compute bit-identical results. Accuracy ~1e-15.
const PI = 3.141592653589793;
const HALF_PI = 1.5707963267948966;
const TWO_PI = 6.283185307179586;

function sinPoly(x: number): number { // |x| <= pi/4
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 * (1 / 6227020800 + x2 * (-1 / 1307674368000))))))));
}
function cosPoly(x: number): number { // |x| <= pi/4
  const x2 = x * x;
  return 1 + x2 * (-1 / 2 + x2 * (1 / 24 + x2 * (-1 / 720 + x2 * (1 / 40320 + x2 * (-1 / 3628800 + x2 * (1 / 479001600 + x2 * (-1 / 87178291200 + x2 * (1 / 20922789888000))))))));
}
/** returns [sin, cos] */
function sincos(a: number): [number, number] {
  if (!Number.isFinite(a)) return [NaN, NaN];
  let x = a - TWO_PI * Math.floor(a / TWO_PI + 0.5); // [-pi, pi]
  const q = Math.floor(x / HALF_PI + 0.5); // -2..2
  x -= q * HALF_PI; // [-pi/4, pi/4]
  const s = sinPoly(x), c = cosPoly(x);
  switch (((q % 4) + 4) % 4) {
    case 0: return [s, c];
    case 1: return [c, -s];
    case 2: return [-s, -c];
    default: return [-c, s];
  }
}
export const dsin = (a: number) => sincos(a)[0];
export const dcos = (a: number) => sincos(a)[1];

function atanSmall(t: number): number { // |t| <= ~0.2
  const t2 = t * t;
  let sum = 0, term = t, k = 1;
  for (let i = 0; i < 14; i++) { sum += term / k; term *= -t2; k += 2; }
  return sum;
}
export function datan(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x === Infinity) return HALF_PI;
  if (x === -Infinity) return -HALF_PI;
  const neg = x < 0; let v = neg ? -x : x;
  let r: number;
  if (v > 1) { r = HALF_PI - atanCore(1 / v); } else r = atanCore(v);
  return neg ? -r : r;
  function atanCore(u: number) { // 0 <= u <= 1: two half-angle reductions
    const u1 = u / (1 + Math.sqrt(1 + u * u));
    const u2 = u1 / (1 + Math.sqrt(1 + u1 * u1));
    return 4 * atanSmall(u2);
  }
}
export function datan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x > 0) return datan(y / x);
  if (x < 0) return y >= 0 ? datan(y / x) + PI : datan(y / x) - PI;
  if (y > 0) return HALF_PI;
  if (y < 0) return -HALF_PI;
  return 0;
}
export function dasin(x: number): number {
  if (x >= 1) return HALF_PI;
  if (x <= -1) return -HALF_PI;
  return datan2(x, Math.sqrt(1 - x * x));
}
export const dhypot = (x: number, y: number) => Math.sqrt(x * x + y * y);
