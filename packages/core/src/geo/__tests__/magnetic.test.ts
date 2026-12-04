import { describe, expect, it } from 'vitest';
import { magneticVariation, toMagnetic } from '../magnetic';

describe('magnetic variation', () => {
  it('is a few degrees east in Germany and much more in Alaska (WMM2025)', () => {
    const at = new Date('2027-06-15T00:00:00Z');
    const egelsbach = magneticVariation({ latitude: 49.96, longitude: 8.64 }, at);
    const anchorage = magneticVariation({ latitude: 61.21, longitude: -149.9 }, at);
    expect(egelsbach).toBeGreaterThan(3);
    expect(egelsbach).toBeLessThan(6);
    expect(anchorage).toBeGreaterThan(12);
    expect(anchorage).toBeLessThan(17);
  });

  it('holds dates outside the model to its validity period', () => {
    const point = { latitude: 50, longitude: 30 };
    const last = magneticVariation(point, new Date('2029-12-31T23:59:00Z'));
    expect(magneticVariation(point, new Date('2035-01-01T00:00:00Z'))).toBeCloseTo(last, 3);
  });

  it('subtracts east variation and wraps around north', () => {
    expect(toMagnetic(100, 5)).toBe(95);
    expect(toMagnetic(10, 15)).toBe(355);
    expect(toMagnetic(355, -10)).toBe(5);
  });
});
