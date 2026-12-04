import { describe, expect, it } from 'vitest';
import { LengthUnit, metersIn, toMeters } from '../units.constants';

describe('length units', () => {
  it('shows meters as whole feet or meters', () => {
    expect(metersIn(3305, LengthUnit.feet)).toBe(10843);
    expect(metersIn(3305.4, LengthUnit.meters)).toBe(3305);
  });

  it('turns a filter length back into meters without raising it', () => {
    expect(toMeters(5000, LengthUnit.feet)).toBe(1524);
    expect(toMeters(1500, LengthUnit.meters)).toBe(1500);
  });
});
