import { describe, expect, it } from 'vitest';
import { initialStart, startFromValue, startValue } from '../FlyLegDialog';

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

describe('the start chosen when the dialog opens', () => {
  const ramp = (name: string) => ({ name }) as never;
  it('takes the suggestion, else the first parking spot, else the first runway', () => {
    const starts = { ident: 'LOAV', ramps: [ramp('GA 1'), ramp('GA 2')], runways: ['09', '27'] };
    expect(initialStart({ starts, suggested: { kind: 'runway', name: '27' } })).toBe(
      startValue({ kind: 'runway', name: '27' }),
    );
    // No suggestion: the select would show GA 1 while nothing was chosen.
    expect(initialStart({ starts, suggested: null })).toBe(
      startValue({ kind: 'ramp', name: 'GA 1' }),
    );
    expect(
      initialStart({ starts: { ident: 'LOAV', ramps: [], runways: ['09'] }, suggested: null }),
    ).toBe(startValue({ kind: 'runway', name: '09' }));
    expect(
      initialStart({ starts: { ident: 'LOAV', ramps: [], runways: [] }, suggested: null }),
    ).toBe('');
  });
});
