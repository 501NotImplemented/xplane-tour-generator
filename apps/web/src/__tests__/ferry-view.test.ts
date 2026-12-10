import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { FuelUnit, type FerryPlanView } from '@xtour/core';
import { ferryMarkdown, ferryRoute } from '../ferry-view';

const end = (ident: string, latitude: number, longitude: number) => ({
  ident,
  name: ident,
  latitude,
  longitude,
  isoCountry: null,
});
const plan = {
  departure: end('EGPC', 58.5, -3.1),
  destination: end('CYYR', 53.3, -60.4),
  stops: [
    { ...end('BIKF', 64, -22.6), stopClass: 'preferred', purposes: ['fuel'], fuelVerified: false },
  ],
  legs: [
    { from: 'EGPC', to: 'BIKF', alternates: [], day: 1, distanceNm: 600, hours: 3.2 },
    { from: 'BIKF', to: 'CYYR', alternates: [], day: 2, distanceNm: 900, hours: 4.7 },
  ],
  profile: { id: 'p', name: 'Baron', fuelUnit: FuelUnit.gallons, missing: [] },
  briefing: { assumptions: [], missing: [] },
  warnings: [],
  distanceNm: 1500,
  directNm: 1400,
  hours: 7.9,
  days: 2,
} as unknown as FerryPlanView;

describe('ferry view', () => {
  it('draws departure, stops and destination in order', () => {
    expect(ferryRoute(plan).airports.map((airport) => airport.ident)).toEqual([
      'EGPC',
      'BIKF',
      'CYYR',
    ]);
    expect(ferryRoute(plan).legs).toHaveLength(2);
  });

  it('writes the briefing with the fuel unit of the profile', () => {
    const seen: unknown[] = [];
    const t = ((key: string, values?: Record<string, unknown>) => {
      seen.push(values?.unit);
      return key;
    }) as unknown as TFunction;
    expect(ferryMarkdown(plan, t)).toContain('ferryBriefing.legs');
    expect(seen).toContain('gal');
  });
});
