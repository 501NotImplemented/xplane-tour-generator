import { describe, expect, it } from 'vitest';
import { BriefingFactField, CommonKey, type AirportDetail } from '@xtour/core';
import type { TFunction } from 'i18next';
import { airportFactText } from '../airport-fact';

// A made-up airfield.
const airport = {
  ident: 'ZZAA',
  name: 'Testfield',
  elevationFeet: 1071.4,
  runways: [
    { kind: 'land', name: '13/31', lengthMeters: 2510.2, widthMeters: 45, surface: 'asphalt' },
    { kind: 'helipad', name: 'H1', lengthMeters: 20, widthMeters: 20, surface: 'concrete' },
  ],
  frequencies: [
    { kind: 'tower', megahertz: 118.1, name: 'Testfield Tower' },
    { kind: 'unicom', megahertz: 122.5, name: 'Testfield Radio' },
  ],
} as unknown as AirportDetail;

/** Keys and values, so the test sees what would be translated. */
const t = ((key: string, values?: Record<string, unknown>) =>
  values === undefined ? key : `${key}${JSON.stringify(values)}`) as unknown as TFunction;

describe('airportFactText', () => {
  it('gives the name and ident, and the elevation in whole feet', () => {
    expect(airportFactText(airport, BriefingFactField.name, t)).toBe('Testfield (ZZAA)');
    expect(airportFactText(airport, BriefingFactField.elevation, t)).toBe(
      `${CommonKey.unitLength}{"length":1071,"symbol":"${CommonKey.unitFeet}"}`,
    );
  });

  it('lists runways without helipads, and frequencies by their calls', () => {
    expect(airportFactText(airport, BriefingFactField.runways, t)).toBe(
      `${CommonKey.legsRunway}{"name":"13/31","length":2510,"width":45,"surface":"${CommonKey.legsSurfaceAsphalt}"}`,
    );
    expect(airportFactText(airport, BriefingFactField.frequencies, t)).toBe(
      'TWR 118.100, Testfield Radio 122.500',
    );
  });
});
