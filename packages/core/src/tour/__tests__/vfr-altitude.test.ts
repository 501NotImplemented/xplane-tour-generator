import { describe, expect, it } from 'vitest';
import { VfrAltitude, fliesOddThousands, suggestedVfrAltitude } from '../vfr-altitude';

describe('suggested VFR altitude', () => {
  it('splits the compass at 180° magnetic', () => {
    expect(fliesOddThousands(0)).toBe(true);
    expect(fliesOddThousands(179.9)).toBe(true);
    expect(fliesOddThousands(180)).toBe(false);
    expect(fliesOddThousands(-10)).toBe(false);
    expect(fliesOddThousands(370)).toBe(true);
  });

  it('flies 3,500 east and 4,500 west over low country', () => {
    expect(suggestedVfrAltitude(90, [352, 610])).toBe(3500);
    expect(suggestedVfrAltitude(270, [352, 610])).toBe(4500);
  });

  it('climbs to the first level that clears the higher airport', () => {
    // 2,450 ft + 2,000 = 4,450: east 5,500, west 4,500.
    expect(suggestedVfrAltitude(45, [137, 2450])).toBe(5500);
    expect(suggestedVfrAltitude(200, [137, 2450])).toBe(4500);
    // 3,600 ft + 2,000 = 5,600: west 6,500.
    expect(suggestedVfrAltitude(300, [3600, null])).toBe(6500);
  });

  it('gives nothing without elevations or above the VFR ceiling', () => {
    expect(suggestedVfrAltitude(90, [null, undefined])).toBeUndefined();
    expect(suggestedVfrAltitude(90, [VfrAltitude.maximumFeet])).toBeUndefined();
  });
});
