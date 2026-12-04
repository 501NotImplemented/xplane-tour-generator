import { describe, expect, it } from 'vitest';
import { startFromValue, startValue } from '../FlyLegDialog';

describe('start values', () => {
  it('round-trip a ramp whose name has spaces and colons', () => {
    const start = { kind: 'ramp', name: 'GA Parking 3: north' } as const;
    expect(startFromValue(startValue(start))).toEqual(start);
  });

  it('refuse what is not a start', () => {
    expect(startFromValue('')).toBeUndefined();
    expect(startFromValue('gate:A1')).toBeUndefined();
    expect(startFromValue('runway:')).toBeUndefined();
  });
});
