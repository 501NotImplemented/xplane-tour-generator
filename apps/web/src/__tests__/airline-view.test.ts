import { describe, expect, it } from 'vitest';
import { CommonKey, RouteGap, ScheduleImportStage, type AirlineRoute } from '@xtour/core';
import type { TFunction } from 'i18next';
import type { AirlineNetwork } from '../api-client';
import {
  boardTitle,
  boardTitles,
  badgeHue,
  countryChoice,
  countryOptions,
  importProgressText,
  GapKeys,
  drawnNetwork,
  routeKey,
  splitRoutes,
  startAirports,
  tickedRoutes,
} from '../airline-view';

const route = (from: string, to: string, gap: AirlineRoute['gap'] = null): AirlineRoute => ({
  from,
  to,
  flights: [],
  distanceNm: 100,
  fleetClass: null,
  gap,
  viaHub: true,
});

const network: AirlineNetwork = {
  airline: { code: 'LOT', name: 'LOT Polish Airlines', icao: 'LOT', iata: 'LO' },
  fetchedAt: '2026-12-07T12:00:00Z',
  source: {
    name: 'VRS standing-data',
    site: 'https://example.org',
    license: 'CC0 1.0',
    caveat: '',
    historic: false,
  },
  hubs: ['EPWA'],
  hubsOnly: true,
  allRoutes: 4,
  routes: [
    route('EPKK', 'EPWA'),
    route('EPGD', 'EPWA'),
    route('EPWA', 'XXXX', RouteGap.unknownAirport),
  ],
  airports: [
    { ident: 'EPWA', name: 'Warsaw', latitude: 52.17, longitude: 20.97 },
    { ident: 'EPKK', name: 'Kraków', latitude: 50.08, longitude: 19.78 },
    { ident: 'EPGD', name: 'Gdańsk', latitude: 54.38, longitude: 18.47 },
  ],
};

describe('the Airlines section', () => {
  it('splits the routes it can fly from the gaps, each gap with its reason', () => {
    const split = splitRoutes(network.routes);
    expect(split.flyable.map(routeKey)).toEqual(['EPKK-EPWA', 'EPGD-EPWA']);
    expect(split.gaps.map(routeKey)).toEqual(['EPWA-XXXX']);
    expect(GapKeys[RouteGap.tooLong]).toBe(CommonKey.airlinesGapTooLong);
  });

  it('draws the ticked routes as separate lines, and nothing when none is ticked', () => {
    const drawn = drawnNetwork(network, new Set(['EPGD-EPWA']));
    expect(drawn?.segments).toEqual([['EPKK', 'EPWA']]);
    expect(drawn?.airports.map((airport) => airport.ident).sort()).toEqual(['EPKK', 'EPWA']);
    expect(drawnNetwork(network, new Set(['EPGD-EPWA', 'EPKK-EPWA']))).toBeUndefined();
  });

  it('gives the ticked routes to the tour, and the hubs first as places to start', () => {
    const routes = tickedRoutes(network.routes, new Set(['EPGD-EPWA']));
    expect(routes).toEqual([['EPKK', 'EPWA']]);
    expect(startAirports([...routes, ['EPGD', 'EPWA']], ['EPWA', 'EPRZ'])).toEqual([
      'EPWA',
      'EPGD',
      'EPKK',
    ]);
  });
});

describe('badgeHue', () => {
  it('gives the same code the same hue, within the wheel', () => {
    expect(badgeHue('PSO')).toBe(badgeHue('PSO'));
    expect(badgeHue('PSO')).not.toBe(badgeHue('AUA'));
    expect(badgeHue('LOT')).toBeGreaterThanOrEqual(0);
    expect(badgeHue('LOT')).toBeLessThan(360);
  });
});

describe('countryOptions', () => {
  it('names the countries in the UI language and sorts them by that name', () => {
    const options = countryOptions(
      [
        { country: 'Ukraine', count: 3 },
        { country: 'Austria', count: 1 },
        { country: 'Germany', count: 2 },
      ],
      'uk',
    );
    expect(options.map((entry) => entry.name)).toEqual(['Австрія', 'Німеччина', 'Україна']);
    expect(options[0]?.country).toBe('Austria');
  });
});

describe('importProgressText', () => {
  const t = ((key: string, values: Record<string, unknown>) =>
    `${key} ${JSON.stringify(values)}`) as unknown as TFunction;

  it('tells which file of how many is being read', () => {
    expect(
      importProgressText(
        { stage: ScheduleImportStage.reading, index: 3, total: 48, file: 'flightlist.csv.gz' },
        t,
      ),
    ).toBe(`${CommonKey.airlinesImportReading} {"index":3,"total":48,"file":"flightlist.csv.gz"}`);
  });

  it('says nothing once done', () => {
    expect(importProgressText({ stage: ScheduleImportStage.done }, t)).toBe('');
  });
});

describe('countryChoice', () => {
  const options = [
    { country: 'Ukraine', name: 'Україна' },
    { country: 'Austria', name: 'Австрія' },
  ];

  it('finds the country the words name, case aside, with or without its count', () => {
    expect(countryChoice(options, 'україна')).toBe('Ukraine');
    expect(countryChoice(options, 'Австрія (12)')).toBe('Austria');
    expect(countryChoice(options, 'Ukraine')).toBe('Ukraine');
  });

  it('chooses none while the words are only the start of a name', () => {
    expect(countryChoice(options, 'Укр')).toBeUndefined();
  });
});

describe('boardTitle', () => {
  const t = ((key: string, values?: Record<string, unknown>) =>
    values === undefined ? key : `${key} ${JSON.stringify(values)}`) as unknown as TFunction;

  it("names a board of the app's by its city in the language, season and year", () => {
    expect(boardTitle({ origin: 'UKLN', season: 'winter', year: 2021 }, t, 'uk')).toBe(
      `${CommonKey.airlinesBoardTitle} ${JSON.stringify({
        city: 'Чернівці',
        ident: 'UKLN',
        season: CommonKey.airlinesSeasonWinter,
        year: 2021,
      })}`,
    );
    expect(boardTitle({ origin: 'UKLN', season: 'summer', year: 2018 }, t, 'en')).toContain(
      '"city":"Chernivtsi"',
    );
  });

  it("keeps the pilot's own title and counts the boards past three", () => {
    expect(boardTitle({ title: 'My timetable' }, t, 'uk')).toBe('My timetable');
    const own = (title: string) => ({ title });
    expect(boardTitles([own('a'), own('b'), own('c'), own('d'), own('e')], t, 'uk')).toBe(
      'a; b; c; +2',
    );
  });
});
