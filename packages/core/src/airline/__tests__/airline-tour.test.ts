import { describe, expect, it } from 'vitest';
import { AircraftClassId, AircraftClasses } from '../../generator/generator.constants';
import type { GeneratorAirport } from '../../generator/generator-types';
import {
  airlineRouteProgress,
  busiestAirport,
  hubOutAndBacks,
  airlineTourStages,
  chainAirlineRoutes,
  type AirlineChainStop,
} from '../airline-tour';

function airport(ident: string, latitude: number, longitude: number): GeneratorAirport {
  return {
    ident,
    name: ident,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: 'PL',
    airportType: 'large_airport',
    scheduledService: true,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 2500, surface: 'asphalt' }],
  };
}

const pool = [
  airport('EPWA', 52.17, 20.97),
  airport('EPKK', 50.08, 19.78),
  airport('EPGD', 54.38, 18.47),
  airport('EPRZ', 50.11, 22.02),
  airport('EPWR', 51.1, 16.89),
  airport('EPPO', 52.42, 16.83),
  airport('EPSC', 53.58, 14.9),
  airport('LKPR', 50.1, 14.26),
  airport('EDDB', 52.36, 13.5),
];
const byIdent = new Map(pool.map((entry) => [entry.ident, entry]));
const options = {
  airport: (ident: string) => byIdent.get(ident),
  aircraft: AircraftClasses[AircraftClassId.jet],
  connectors: pool,
};

/** Each flown route once, as sorted pairs; positioning legs apart. */
function legs(stops: readonly AirlineChainStop[]): { routes: string[]; positioning: string[] } {
  const routes: string[] = [];
  const positioning: string[] = [];
  for (let index = 1; index < stops.length; index += 1) {
    const a = stops[index - 1]?.ident ?? '';
    const b = stops[index]?.ident ?? '';
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    (stops[index]?.positioning === true ? positioning : routes).push(key);
  }
  return { routes: routes.sort(), positioning };
}

describe('the airline network tour', () => {
  it('flies a hub network once, every route, from the end nearest the start', () => {
    const routes = [
      ['EPWA', 'EPKK'],
      ['EPWA', 'EPGD'],
      ['EPWA', 'EPRZ'],
      ['EPWA', 'EPWR'],
    ] as const;
    const chain = chainAirlineRoutes(routes, { ...options, start: 'EPWA' });
    // The hub has four routes: an open path cannot start there without one more positioning leg.
    expect(chain.stops[0]?.ident).toBe('EPGD');
    expect(legs(chain.stops).routes).toEqual(['EPGD-EPWA', 'EPKK-EPWA', 'EPRZ-EPWA', 'EPWA-EPWR']);
    // Four spoke ends are odd: the closest two get a positioning leg, the others are the ends.
    expect(chain.routes).toBe(4);
    expect(chain.positioning).toBe(1);
    expect(chain.jumps).toBe(0);
  });

  it('flies a closed loop with no positioning leg', () => {
    const chain = chainAirlineRoutes(
      [
        ['EPWA', 'EPKK'],
        ['EPKK', 'EPWR'],
        ['EPWR', 'EPWA'],
      ],
      { ...options, start: 'EPKK' },
    );
    expect(chain.stops.map((stop) => stop.ident)).toHaveLength(4);
    expect(chain.stops[0]?.ident).toBe('EPKK');
    expect(chain.stops.at(-1)?.ident).toBe('EPKK');
    expect(chain.positioning).toBe(0);
  });

  it('joins separate parts by a positioning leg and counts a route once', () => {
    const chain = chainAirlineRoutes(
      [
        ['EPWA', 'EPKK'],
        ['EPKK', 'EPWA'],
        ['LKPR', 'EDDB'],
      ],
      { ...options, start: 'EPWA' },
    );
    const flown = legs(chain.stops);
    expect(flown.routes).toEqual(['EDDB-LKPR', 'EPKK-EPWA']);
    expect(flown.positioning).toHaveLength(1);
    expect(chain.stops[0]?.ident).toBe('EPWA');
  });

  it('leaves out routes to unknown airports', () => {
    const chain = chainAirlineRoutes(
      [
        ['EPWA', 'XXXX'],
        ['EPWA', 'EPGD'],
      ],
      options,
    );
    expect(chain.unknown).toEqual([['EPWA', 'XXXX']]);
    expect(chain.routes).toBe(1);
    expect(chainAirlineRoutes([], options).stops).toEqual([]);
  });

  it('bridges a long positioning leg with connecting stops', () => {
    const short = { ...AircraftClasses[AircraftClassId.jet], legNm: { min: 0, max: 250 } };
    const chain = chainAirlineRoutes(
      [
        ['EPGD', 'EPSC'],
        ['EPRZ', 'EPKK'],
      ],
      { ...options, aircraft: short, start: 'EPGD' },
    );
    const idents = chain.stops.map((stop) => stop.ident);
    expect(idents.slice(0, 2)).toEqual(['EPGD', 'EPSC']);
    expect(chain.routes).toBe(2);
    expect(chain.positioning).toBeGreaterThan(1);
    expect(chain.jumps).toBe(0);
  });
});

describe('the airline tour in parts', () => {
  it('cuts the chain every so many legs, each part starting where the last ended', () => {
    const stops = ['EPWA', 'EPKK', 'EPWA', 'EPGD', 'EPWA'].map((ident, index) => ({
      ident,
      positioning: index === 2,
    }));
    const stages = airlineTourStages(stops, 3, (ident) => byIdent.get(ident));
    expect(stages.map((stage) => stage.stops.map((stop) => stop.ident))).toEqual([
      ['EPWA', 'EPKK', 'EPWA', 'EPGD'],
      ['EPGD', 'EPWA'],
    ]);
    expect(stages[0]?.stops[2]?.positioning).toBe(true);
    expect(stages[1]?.distanceNm).toBeGreaterThan(0);
  });
});

describe('airline network progress', () => {
  it('counts a route flown in either direction, in the tour or not, once', () => {
    const progress = airlineRouteProgress(
      [
        ['EPWA', 'EPKK'],
        ['EPKK', 'EPWA'],
        ['EPWA', 'EPGD'],
        ['EPWA', 'EPRZ'],
      ],
      [
        ['epkk', 'EPWA'],
        ['EPGD', 'EPWA'],
        ['EPGD', 'EPWA'],
        ['EPWA', 'LKPR'],
      ],
    );
    expect(progress).toMatchObject({ total: 3, flown: 2, percent: 66 });
    expect(progress.routes.find((route) => route.to === 'EPRZ')?.flown).toBe(false);
  });
});

describe('hub out-and-backs', () => {
  it('flies from the hub to each destination and back, clockwise from north', () => {
    const routes = [
      ['EPKK', 'EPWA'],
      ['EPWA', 'EPGD'],
      ['EPWA', 'EPRZ'],
      ['LKPR', 'EDDB'],
      ['EPWA', 'XXXX'],
    ] as const;
    expect(busiestAirport(routes)).toBe('EPWA');
    const chain = hubOutAndBacks(routes, { airport: (ident) => byIdent.get(ident), hub: 'epwa' });
    expect(chain.stops.map((stop) => stop.ident)).toEqual([
      'EPWA',
      'EPRZ',
      'EPWA',
      'EPKK',
      'EPWA',
      'EPGD',
      'EPWA',
    ]);
    expect(chain.positioning).toBe(0);
    expect(chain.skipped).toEqual([['LKPR', 'EDDB']]);
    expect(chain.unknown).toEqual([['EPWA', 'XXXX']]);
  });
});
