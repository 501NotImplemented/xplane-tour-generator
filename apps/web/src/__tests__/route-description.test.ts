import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import i18next from 'i18next';
import { RouteTopology, type GeneratorAirport, type RouteCandidate } from '@xtour/core';
import {
  alternatesText,
  formatCourse,
  formatUtc,
  legDescription,
  tourDescription,
} from '../route-description';

const airport = (ident: string, name: string): GeneratorAirport => ({
  ident,
  name,
  latitude: 50,
  longitude: 8,
  kind: 'land',
  closed: false,
  isoCountry: 'DE',
  airportType: 'small_airport',
  scheduledService: false,
  installedScenery: false,
  military: false,
  runways: [],
});

const base = airport('EDFE', 'Frankfurt-Egelsbach');
const mannheim = airport('EDFM', 'Mannheim City');
const candidate: RouteCandidate = {
  airports: [base, mannheim, base],
  legs: [
    {
      from: 'EDFE',
      to: 'EDFM',
      distanceNm: 25.4,
      courseTrue: 191.6,
      courseMagnetic: 187.9,
      variation: 3.7,
      departAt: '2027-06-15T07:00:00.000Z',
      arriveAt: '2027-06-15T07:29:00.000Z',
      minutes: 29,
      alternates: [
        {
          ident: 'EDFZ',
          name: 'Mainz-Finthen',
          latitude: 49.97,
          longitude: 8.15,
          distanceNm: 12.2,
          bearingTrue: 300,
          bearingMagnetic: 296.3,
          longestRunwayMeters: 1000,
        },
      ],
    },
    {
      from: 'EDFM',
      to: 'EDFE',
      distanceNm: 25.4,
      courseTrue: 11.6,
      courseMagnetic: 7.9,
      variation: 3.7,
      departAt: '2027-06-15T08:14:00.000Z',
      arriveAt: '2027-06-16T08:43:00.000Z',
      minutes: 29,
      alternates: [],
    },
  ],
  totalNm: 50.8,
  flightMinutes: 58,
  days: 2,
  score: {
    legFit: 1,
    variety: 1,
    scenery: 1,
    gaSuitability: 1,
    alternates: 1,
    spread: 1,
    daylight: 1,
    total: 1,
  },
  warnings: [],
};

/** The value, or a failed test when it is missing. */
function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

async function translator(locale: string) {
  const resources = JSON.parse(
    await readFile(
      path.join(import.meta.dirname, `../../../../locales/${locale}/common.json`),
      'utf8',
    ),
  ) as Record<string, unknown>;
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: locale,
    resources: { [locale]: { common: resources } },
    defaultNS: 'common',
    interpolation: { escapeValue: false },
  });
  return i18n.t;
}

describe('route description', () => {
  it('writes courses with three digits, north as 360', () => {
    expect(formatCourse(7.9)).toBe('008');
    expect(formatCourse(359.7)).toBe('360');
    expect(formatCourse(187.9)).toBe('188');
  });

  it('writes times in UTC', () => {
    expect(formatUtc('2027-06-15T07:00:00.000Z', 'en')).toContain('07:00');
  });

  it('describes the tour and its legs in English', async () => {
    const t = await translator('en');
    expect(tourDescription(candidate, RouteTopology.radialLoop, t)).toBe(
      'Loop from EDFE Frankfurt-Egelsbach through 1 stop and back. ' +
        '2 legs, 51 NM, 0 h 58 min in the air, over 2 days.',
    );
    const leg = legDescription(present(candidate.legs[0]), candidate, t, 'en');
    expect(leg).toContain('EDFE Frankfurt-Egelsbach → EDFM Mannheim City: 25 NM');
    expect(leg).toContain('course 188° M (true 192°)');
    expect(alternatesText(present(candidate.legs[0]), t)).toBe('alternates: EDFZ 12 NM 296° M');
    expect(alternatesText(present(candidate.legs[1]), t)).toBe('no alternates');
  });

  it('uses Ukrainian plural forms', async () => {
    const t = await translator('uk');
    expect(tourDescription({ ...candidate, days: 1 }, RouteTopology.radialLoop, t)).toBe(
      'Коло від EDFE Frankfurt-Egelsbach через 1 зупинку і назад. ' +
        '2 етапи, 51 NM, 0 год 58 хв у повітрі, за 1 день.',
    );
  });
});
