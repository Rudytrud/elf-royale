import { describe, it, expect } from 'vitest';
import { dsin, dcos, datan2, dasin, dhypot } from '../../src/sim/dmath';
describe('deterministic math', () => {
  it('matches Math to ~1e-14', () => {
    let s = 12345;
    const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
    for (let i = 0; i < 20000; i++) {
      const a = r() * 40, y = r() * 30, x = r() * 30, u = r();
      expect(Math.abs(dsin(a) - Math.sin(a))).toBeLessThan(1e-13);
      expect(Math.abs(dcos(a) - Math.cos(a))).toBeLessThan(1e-13);
      expect(Math.abs(datan2(y, x) - Math.atan2(y, x))).toBeLessThan(1e-13);
      expect(Math.abs(dasin(u) - Math.asin(u))).toBeLessThan(1e-12);
      expect(Math.abs(dhypot(x, y) - Math.hypot(x, y))).toBeLessThan(1e-12);
    }
    expect(datan2(0, -1)).toBeCloseTo(Math.PI, 14);
    expect(datan2(1, 0)).toBeCloseTo(Math.PI / 2, 14);
  });
});
