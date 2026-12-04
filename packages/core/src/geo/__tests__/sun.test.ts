import { describe, expect, it } from 'vitest';
import { isCivilDaylight, solarElevationDegrees } from '../sun';

const greenwich = { latitude: 51.4779, longitude: 0 };
const anchorage = { latitude: 61.21, longitude: -149.9 };

describe('sun', () => {
  it('stands at 90° − latitude + declination at noon on the solstice', () => {
    const noon = new Date('2027-06-21T12:02:00Z');
    expect(solarElevationDegrees(greenwich, noon)).toBeCloseTo(90 - 51.4779 + 23.44, 0);
  });

  it('is below the horizon at midnight and civil twilight ends at −6°', () => {
    expect(solarElevationDegrees(greenwich, new Date('2027-06-21T00:00:00Z'))).toBeLessThan(0);
    // Anchorage in January: light at local noon, dark late in the evening.
    expect(isCivilDaylight(anchorage, new Date('2027-01-15T21:00:00Z'))).toBe(true);
    expect(isCivilDaylight(anchorage, new Date('2027-01-16T05:00:00Z'))).toBe(false);
  });
});
