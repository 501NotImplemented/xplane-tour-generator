import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { CommonKey, type AirportDetail } from '@xtour/core';
import { AirportInfoDetail, airportInfoLines, airportTitle } from '../airport-info';

/** Echoes the key and its values, so a test sees what would be translated. */
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction;

function airport(overrides: Partial<AirportDetail> = {}): AirportDetail {
  return {
    ident: 'UKLL',
    name: 'Lviv Danylo Halytskyi',
    city: 'Lviv',
    countryName: 'Ukraine',
    longestRunwayMeters: 3305,
    installedScenery: true,
    closed: false,
    ...overrides,
  } as AirportDetail;
}

describe('airport info', () => {
  it('titles an airport by ident and name', () => {
    expect(airportTitle(airport())).toBe('UKLL Lviv Danylo Halytskyi');
  });

  it('gives the popup place, runway in feet and scenery', () => {
    expect(airportInfoLines(airport(), t, AirportInfoDetail.full)).toEqual([
      'Lviv, Ukraine',
      `${CommonKey.mapLongestRunway} {"feet":10843}`,
      CommonKey.airportsInstalled,
    ]);
  });

  it('keeps the tooltip to runway and status', () => {
    const closed = airport({ closed: true, longestRunwayMeters: null, city: null });
    expect(airportInfoLines(closed, t, AirportInfoDetail.brief)).toEqual([
      CommonKey.airportsClosed,
    ]);
  });
});
